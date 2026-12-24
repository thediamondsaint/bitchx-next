use serde::{Deserialize, Serialize};
use std::{
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};

static LAST_ENTRY: AtomicU64 = AtomicU64::new(0);

pub const ROOMS: [&str; 2] = ["#twisted", "#dev"];
pub const LIMIT: usize = 128;

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Entry {
    pub room: String,
    pub nick: String,
    pub text: String,
    pub id: u64,
    pub time: u64,
}

impl Entry {
    pub fn new(room: String, nick: String, text: String) -> Self {
        let time = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;
        let prev = LAST_ENTRY
            .try_update(Ordering::Relaxed, Ordering::Relaxed, |value| {
                Some((value + 1).max(time * 1000))
            })
            .expect("allocate message id");
        let id = (prev + 1).max(time * 1000);
        Self {
            room,
            nick,
            text,
            id,
            time,
        }
    }
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Compose {
    pub room: String,
    pub text: String,
}

pub fn normalize(mut input: Compose) -> Option<Compose> {
    if !ROOMS.contains(&input.room.as_str())
        || input.text.chars().any(char::is_control)
        || input.text.trim().is_empty()
        || input.text.len() > 400
    {
        return None;
    }
    input.text = input.text.trim().to_owned();
    Some(input)
}

#[cfg(unix)]
pub mod ipc {
    use super::{Compose, Entry};
    use serde::{Deserialize, Serialize};
    use std::{
        io::{self, Read, Write},
        os::unix::net::UnixStream,
        path::Path,
        time::Duration,
    };

    #[derive(Deserialize, Serialize)]
    #[serde(tag = "request", content = "data", rename_all = "snake_case")]
    pub enum Request {
        Snapshot,
        Send(Compose),
    }

    #[derive(Deserialize, Serialize)]
    #[serde(tag = "result", rename_all = "snake_case")]
    pub enum Reply {
        Snapshot {
            entries: Vec<Entry>,
            status: String,
            fixture: bool,
        },
        Written,
        Unavailable,
        Invalid,
        Unconfirmed,
    }

    pub fn exchange(path: &Path, request: Request) -> io::Result<Reply> {
        use std::net::Shutdown;
        let mut stream = UnixStream::connect(path)?;
        stream.set_read_timeout(Some(Duration::from_secs(5)))?;
        stream.set_write_timeout(Some(Duration::from_secs(1)))?;
        stream.write_all(&serde_json::to_vec(&request)?)?;
        stream.shutdown(Shutdown::Write)?;
        let mut bytes = Vec::new();
        stream.take(512 * 1024).read_to_end(&mut bytes)?;
        Ok(serde_json::from_slice(&bytes)?)
    }
}
