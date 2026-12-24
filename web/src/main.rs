use axum::{
    extract::{DefaultBodyLimit, State},
    http::{header, HeaderMap, StatusCode},
    response::{Html, IntoResponse},
    routing::get,
    Json, Router,
};
#[cfg(unix)]
use bitchx_web_preview::ipc::{self, Reply, Request};
use bitchx_web_preview::{normalize, Compose, Entry, LIMIT, ROOMS};
use serde::Serialize;
#[cfg(unix)]
use std::path::PathBuf;
use std::{
    collections::VecDeque,
    sync::{Arc, Mutex},
};
use subtle::ConstantTimeEq;

const ADDRESS: &str = "127.0.0.1:8765";
const ORIGIN: &str = "http://127.0.0.1:8765";
type Store = Arc<Mutex<VecDeque<Entry>>>;

#[derive(Clone)]
enum Backend {
    Demo(Store),
    #[cfg(unix)]
    Daemon(PathBuf),
}

#[derive(Serialize)]
struct View {
    entries: Vec<Entry>,
    status: String,
    mode: &'static str,
}

fn initial() -> Store {
    Arc::new(Mutex::new(VecDeque::from([
        Entry::new(
            ROOMS[0].into(),
            "system".into(),
            "Local preview. These are not live TwistedNET messages.".into(),
        ),
        Entry::new(
            ROOMS[1].into(),
            "system".into(),
            "Try the composer here. Nothing leaves this computer.".into(),
        ),
    ])))
}

#[cfg(unix)]
async fn daemon_call(path: PathBuf, request: Request) -> Result<Reply, StatusCode> {
    tokio::task::spawn_blocking(move || ipc::exchange(&path, request))
        .await
        .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?
        .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)
}

async fn history(State(backend): State<Backend>) -> Result<impl IntoResponse, StatusCode> {
    let view = match backend {
        Backend::Demo(store) => View {
            entries: store
                .lock()
                .expect("preview store")
                .iter()
                .cloned()
                .collect(),
            mode: "LOCAL DEMO",
            status: "Local session available".into(),
        },
        #[cfg(unix)]
        Backend::Daemon(path) => {
            let Reply::Snapshot {
                entries,
                status,
                fixture,
            } = daemon_call(path, Request::Snapshot).await?
            else {
                return Err(StatusCode::BAD_GATEWAY);
            };
            View {
                entries,
                status,
                mode: if fixture { "IRC FIXTURE" } else { "TWISTEDNET" },
            }
        }
    };
    Ok(([(header::CACHE_CONTROL, "no-store")], Json(view)))
}

async fn compose(
    State(backend): State<Backend>,
    headers: HeaderMap,
    Json(data): Json<Compose>,
) -> Result<StatusCode, StatusCode> {
    if headers.get(header::ORIGIN).and_then(|h| h.to_str().ok()) != Some(ORIGIN) {
        return Err(StatusCode::FORBIDDEN);
    }
    let input = normalize(data).ok_or(StatusCode::BAD_REQUEST)?;
    match backend {
        Backend::Demo(store) => {
            let mut entries = store.lock().expect("preview store");
            if entries.len() == LIMIT {
                entries.pop_front();
            }
            entries.push_back(Entry::new(input.room, "you".into(), input.text));
        }
        #[cfg(unix)]
        Backend::Daemon(path) => match daemon_call(path, Request::Send(input)).await {
            Ok(Reply::Written) => {}
            Ok(Reply::Unavailable) => return Err(StatusCode::SERVICE_UNAVAILABLE),
            Ok(Reply::Invalid) => return Err(StatusCode::BAD_REQUEST),
            _ => return Err(StatusCode::GATEWAY_TIMEOUT),
        },
    }
    Ok(StatusCode::CREATED)
}
#[derive(Clone)]
enum Boundary {
    Local,
    Gateway(Arc<str>),
}

async fn host_guard(
    State(boundary): State<Boundary>,
    request: axum::extract::Request,
    next: axum::middleware::Next,
) -> axum::response::Response {
    let headers = request.headers();
    let allowed = match boundary {
        Boundary::Local => headers.get(header::HOST).and_then(|h| h.to_str().ok()) == Some(ADDRESS),
        Boundary::Gateway(expected) => {
            let mut values = headers.get_all("x-bx-container-key").iter();
            let matched = values
                .next()
                .is_some_and(|v| bool::from(v.as_bytes().ct_eq(expected.as_bytes())));
            matched && values.next().is_none()
        }
    };
    if !allowed {
        return StatusCode::FORBIDDEN.into_response();
    }
    let headers = request;
    let mut resp = next.run(headers).await;
    resp.headers_mut().insert(header::CONTENT_SECURITY_POLICY, header::HeaderValue::from_static("default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"));
    resp.headers_mut().insert(
        header::X_CONTENT_TYPE_OPTIONS,
        header::HeaderValue::from_static("nosniff"),
    );
    resp
}

#[tokio::main]
async fn main() {
    let gateway_key = std::env::var_os("BX_CONTAINER_KEY");
    let (boundary, listen) = match gateway_key {
        Some(key) => {
            let key = key.into_string().expect("gateway secret must be text");
            assert!(
                key.len() == 64 && key.bytes().all(|b| b.is_ascii_hexdigit()),
                "gateway secret must be 64 hexadecimal characters"
            );
            (Boundary::Gateway(Arc::from(key)), "0.0.0.0:8765")
        }
        None => (Boundary::Local, ADDRESS),
    };
    let socket = std::env::var_os("BX_SESSION_SOCKET");
    let backend = match socket {
        None => Backend::Demo(initial()),
        #[cfg(unix)]
        Some(path) => Backend::Daemon(path.into()),
        #[cfg(not(unix))]
        Some(_) => panic!("BX_SESSION_SOCKET requires a Unix host"),
    };
    let app = Router::new()
        .route(
            "/",
            get(|| async { Html(include_str!("../public/index.html")) }),
        )
        .route(
            "/app.js",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
                    include_str!("../public/app.js"),
                )
            }),
        )
        .route(
            "/style.css",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/css; charset=utf-8")],
                    include_str!("../public/style.css"),
                )
            }),
        )
        .route(
            "/manifest.webmanifest",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "application/manifest+json")],
                    include_str!("../public/manifest.webmanifest"),
                )
            }),
        )
        .route(
            "/icon.svg",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "image/svg+xml")],
                    include_str!("../public/icon.svg"),
                )
            }),
        )
        .route(
            "/sw.js",
            get(|| async {
                (
                    [
                        (header::CONTENT_TYPE, "text/javascript; charset=utf-8"),
                        (header::CACHE_CONTROL, "no-cache"),
                    ],
                    include_str!("../public/sw.js"),
                )
            }),
        )
        .route(
            "/legacy-art-license.txt",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/plain; charset=utf-8")],
                    include_str!("../public/legacy-art-license.txt"),
                )
            }),
        )
        .route("/api/history", get(history).post(compose))
        .layer(DefaultBodyLimit::max(4096))
        .layer(axum::middleware::from_fn_with_state(boundary, host_guard))
        .with_state(backend);
    let listener = tokio::net::TcpListener::bind(listen)
        .await
        .expect("bind loopback");
    println!("BitchX Next Web: {ORIGIN}");
    axum::serve(listener, app).await.expect("serve preview");
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn accepts_only_fixture_rooms_and_bounded_single_lines() {
        for (room, body, want) in [
            ("#dev", " hey ", true),
            ("#else", "hey", false),
            ("#dev", " ", false),
            ("#dev", "hello\nworld", false),
            ("#dev", "\nhello", false),
        ] {
            assert_eq!(
                normalize(Compose {
                    room: room.into(),
                    text: body.into()
                })
                .is_some(),
                want
            );
        }
        assert!(normalize(Compose {
            room: "#dev".into(),
            text: "é".repeat(201)
        })
        .is_none());
    }
}
