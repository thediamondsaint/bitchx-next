use axum::{extract::{DefaultBodyLimit, State}, http::{header, HeaderMap, StatusCode}, response::{Html, IntoResponse}, routing::get, Json, Router};
use serde::{Deserialize, Serialize};
use std::{collections::VecDeque, sync::{Arc, Mutex}};

const ADDRESS: &str = "127.0.0.1:8765";
const ORIGIN: &str = "http://127.0.0.1:8765";
const ROOMS: [&str; 2] = ["#twisted", "#dev"];
const LIMIT: usize = 128;

#[derive(Clone, Serialize)]
struct Entry { room: String, nick: &'static str, text: String }
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Compose { room: String, text: String }
type Store = Arc<Mutex<VecDeque<Entry>>>;

fn initial() -> Store {
    Arc::new(Mutex::new(VecDeque::from([
        Entry { room: ROOMS[0].into(), nick: "system", text: "Local preview. These are not live TwistedNET messages.".into() },
        Entry { room: ROOMS[1].into(), nick: "system", text: "Try the composer here. Nothing leaves this computer.".into() }
    ])))
}
async fn history(State(store): State<Store>) -> impl IntoResponse {
    let entries = store.lock().expect("preview store").clone();
    ([(header::CACHE_CONTROL, "no-store")], Json(entries))
}
async fn compose(State(store): State<Store>, headers: HeaderMap, Json(data): Json<Compose>) -> Result<StatusCode, StatusCode> {
    if headers.get(header::ORIGIN).and_then(|h| h.to_str().ok()) != Some(ORIGIN) {
        return Err(StatusCode::FORBIDDEN);
    }
    let entry = entry_for(data).ok_or(StatusCode::BAD_REQUEST)?;
    let mut entries = store.lock().expect("preview store");
    if entries.len() == LIMIT { entries.pop_front(); }
    entries.push_back(entry);
    Ok(StatusCode::CREATED)
}
fn entry_for(data: Compose) -> Option<Entry> {
    let text = data.text.trim();
    if !ROOMS.contains(&data.room.as_str()) || text.is_empty() || text.len() > 400 || data.text.chars().any(char::is_control) { return None; }
    Some(Entry { room: data.room, nick: "you", text: text.into() })
}
async fn host_guard(headers: axum::extract::Request, next: axum::middleware::Next) -> axum::response::Response {
    if headers.headers().get(header::HOST).and_then(|h| h.to_str().ok()) != Some(ADDRESS) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let mut resp = next.run(headers).await;
    resp.headers_mut().insert(header::CONTENT_SECURITY_POLICY, header::HeaderValue::from_static("default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"));
    resp.headers_mut().insert(header::X_CONTENT_TYPE_OPTIONS, header::HeaderValue::from_static("nosniff"));
    resp
}

#[tokio::main]
async fn main() {
    let app = Router::new()
        .route("/", get(|| async { Html(include_str!("../public/index.html")) }))
        .route("/app.js", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8")], include_str!("../public/app.js")) }))
        .route("/style.css", get(|| async { ([(header::CONTENT_TYPE, "text/css; charset=utf-8")], include_str!("../public/style.css")) }))
        .route("/manifest.webmanifest", get(|| async { ([(header::CONTENT_TYPE, "application/manifest+json")], include_str!("../public/manifest.webmanifest")) }))
        .route("/icon.svg", get(|| async { ([(header::CONTENT_TYPE, "image/svg+xml")], include_str!("../public/icon.svg")) }))
        .route("/sw.js", get(|| async { ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8"),(header::CACHE_CONTROL, "no-cache")], include_str!("../public/sw.js")) }))
        .route("/api/history", get(history).post(compose))
        .layer(DefaultBodyLimit::max(4096))
        .layer(axum::middleware::from_fn(host_guard))
        .with_state(initial());
    let listener = tokio::net::TcpListener::bind(ADDRESS).await.expect("bind loopback");
    println!("BitchX Next Web demo: {ORIGIN}");
    axum::serve(listener, app).await.expect("serve preview");
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn accepts_only_fixture_rooms_and_bounded_single_lines() {
        for (room, body, want) in [("#dev", " hey ", true), ("#else", "hey", false), ("#dev", " ", false), ("#dev", "hello\nworld", false), ("#dev", "\nhello", false)] {
            assert_eq!(entry_for(Compose { room: room.into(), text: body.into() }).is_some(), want);
        }
        assert!(entry_for(Compose { room: "#dev".into(), text: "é".repeat(201) }).is_none());
    }
}
