#[cfg(not(unix))]
fn main() {
    eprintln!("The preview session service requires a Unix host.");
    std::process::exit(1);
}

#[cfg(unix)]
mod daemon {
    use bitchx_web_preview::{
        ipc::{Reply, Request},
        normalize, Compose, Entry, LIMIT, ROOMS,
    };
    use std::{
        collections::{HashSet, VecDeque},
        fs,
        io::{self, Read, Write},
        net::{SocketAddr, TcpStream, ToSocketAddrs},
        os::unix::{
            fs::PermissionsExt,
            net::{UnixListener, UnixStream},
        },
        path::Path,
        sync::{mpsc, Arc, Mutex},
        thread,
        time::{Duration, Instant},
    };

    const IRC_HOST: &str = "irc.twistednet.org";
    const IRC_PORT: u16 = 6697;
    const MAX_WIRE_LINE: usize = 8192;
    type Shared = Arc<Mutex<Session>>;
    type Outgoing = (Compose, mpsc::SyncSender<Reply>);

    struct Session {
        history: VecDeque<Entry>,
        state: &'static str,
    }

    impl Session {
        fn append(&mut self, entry: Entry) {
            if self.history.len() == LIMIT {
                self.history.pop_front();
            }
            self.history.push_back(entry);
        }
    }

    enum Mode {
        Fixture(u16),
        TwistedNet,
    }

    trait ReadWrite: Read + Write {}
    impl<T: Read + Write> ReadWrite for T {}

    impl Mode {
        fn connect(&self) -> io::Result<Box<dyn ReadWrite>> {
            let tcp = match *self {
                Mode::Fixture(port) => connect_one(SocketAddr::from(([127, 0, 0, 1], port)))?,
                Mode::TwistedNet => {
                    let addresses = (IRC_HOST, IRC_PORT).to_socket_addrs()?;
                    addresses
                        .take(4)
                        .find_map(|addr| connect_one(addr).ok())
                        .ok_or_else(|| {
                            io::Error::other("could not connect to configured IRC server")
                        })?
                }
            };
            tcp.set_read_timeout(Some(Duration::from_secs(5)))?;
            tcp.set_write_timeout(Some(Duration::from_secs(2)))?;
            let cloned = tcp.try_clone()?;
            let client: Box<dyn ReadWrite> = match self {
                Mode::Fixture(_) => Box::new(tcp),
                Mode::TwistedNet => {
                    let connector = native_tls::TlsConnector::new()
                        .map_err(|_| io::Error::other("IRC TLS setup failed"))?;
                    Box::new(connector.connect(IRC_HOST, tcp).map_err(|_| {
                        io::Error::other("IRC TLS handshake or verification failed")
                    })?)
                }
            };
            cloned.set_read_timeout(Some(Duration::from_millis(200)))?;
            Ok(client)
        }
    }

    fn connect_one(addr: SocketAddr) -> io::Result<TcpStream> {
        TcpStream::connect_timeout(&addr, Duration::from_secs(4))
    }

    fn valid_nick(nick: &str) -> bool {
        let extra = |c: u8| b"[]\\`_^{|}".contains(&c);
        let mut bytes = nick.bytes();
        let starter = bytes
            .next()
            .is_some_and(|b| b.is_ascii_alphabetic() || extra(b));
        starter
            && nick.len() <= 23
            && bytes.all(|b| b.is_ascii_alphanumeric() || extra(b) || b == b'-')
    }

    fn wire(client: &mut dyn ReadWrite, line: &str) -> io::Result<()> {
        if line.contains(['\r', '\n', '\0']) || line.len() > MAX_WIRE_LINE - 2 {
            return Err(io::Error::other("invalid IRC line"));
        }
        client.write_all(line.as_bytes())?;
        client.write_all(b"\r\n")?;
        client.flush()
    }

    fn parse_line(line: &str) -> Option<(&str, &str, &str)> {
        let line = if let Some(tags) = line.strip_prefix('@') {
            tags.split_once(' ')?.1
        } else {
            line
        };
        let (prefix, rest) = if let Some(source) = line.strip_prefix(':') {
            source.split_once(' ')?
        } else {
            ("", line)
        };
        let rest = rest.trim_start_matches(' ');
        let (command, args) = rest.split_once(' ').unwrap_or((rest, ""));
        Some((prefix, command, args.trim_start_matches(' ')))
    }

    // This opt-in smoke check validates STARTUP through 001 without joining
    // or sending chat. The ordinary daemon uses the same verified TLS and wire helpers.
    fn check_registration() -> io::Result<()> {
        let mut client = Mode::TwistedNet.connect()?;
        let nonce = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis()
            % 10_000_000;
        let nick = format!("BXNext{nonce:07}");
        wire(&mut *client, &format!("NICK {nick}"))?;
        wire(
            &mut *client,
            "USER bxprobe 0 * :BitchX Next registration test",
        )?;
        let deadline = Instant::now() + Duration::from_secs(12);
        let mut pending = Vec::new();
        let mut chunk = [0; 2048];
        while Instant::now() < deadline {
            match client.read(&mut chunk) {
                Ok(0) => break,
                Ok(n) => pending.extend_from_slice(&chunk[..n]),
                Err(e)
                    if matches!(
                        e.kind(),
                        io::ErrorKind::TimedOut
                            | io::ErrorKind::WouldBlock
                            | io::ErrorKind::Interrupted
                    ) =>
                {
                    continue
                }
                Err(e) => return Err(e),
            }
            while let Some(end) = pending.iter().position(|b| *b == b'\n') {
                if end >= MAX_WIRE_LINE {
                    return Err(io::Error::other("oversized IRC response"));
                }
                let bytes: Vec<_> = pending.drain(..=end).collect();
                let decoded = String::from_utf8_lossy(&bytes);
                let Some((_, command, args)) = parse_line(decoded.trim_end_matches(['\r', '\n']))
                else {
                    continue;
                };
                match command {
                    "PING" if !args.is_empty() => wire(&mut *client, &format!("PONG {args}"))?,
                    "001"
                        if args
                            .split_whitespace()
                            .next()
                            .is_some_and(|n| n.eq_ignore_ascii_case(&nick)) =>
                    {
                        let _ = wire(
                            &mut *client,
                            "QUIT :BitchX Next registration check complete",
                        );
                        println!("Verified TwistedNET TLS and IRC registration (001). No channels joined; no chat sent.");
                        return Ok(());
                    }
                    "433" | "465" | "ERROR" => {
                        return Err(io::Error::other(format!(
                            "IRC registration rejected ({command})"
                        )))
                    }
                    _ => {}
                }
            }
            if pending.len() >= MAX_WIRE_LINE {
                return Err(io::Error::other("unterminated IRC response"));
            }
        }
        Err(io::Error::other(
            "TwistedNET did not acknowledge IRC registration before timeout",
        ))
    }

    fn canonical_room(room: &str) -> Option<&'static str> {
        ROOMS.iter().copied().find(|r| r.eq_ignore_ascii_case(room))
    }

    fn irc_loop(
        client: &mut dyn ReadWrite,
        nick: &str,
        shared: &Shared,
        rx: &mpsc::Receiver<Outgoing>,
    ) -> io::Result<()> {
        wire(client, &format!("NICK {nick}"))?;
        wire(client, "USER bitchxweb 0 * :BitchX Next Web")?;
        let mut joined = HashSet::new();
        let mut did_register = false;
        let mut last_read = Instant::now();
        let started = last_read;
        let mut input = Vec::new();
        let mut chunk = [0; 2048];
        loop {
            if (!did_register && started.elapsed() > Duration::from_secs(25))
                || last_read.elapsed() > Duration::from_secs(240)
            {
                return Err(io::Error::other(
                    "IRC connection is idle or registration timed out",
                ));
            }
            for _ in 0..8 {
                let Ok((request, result)) = rx.try_recv() else {
                    break;
                };
                if !joined.contains(request.room.as_str()) {
                    let _ = result.try_send(Reply::Unavailable);
                    continue;
                }
                let wrote = wire(
                    client,
                    &format!("PRIVMSG {} :{}", request.room, request.text),
                );
                match wrote {
                    Ok(()) => {
                        shared.lock().expect("session").append(Entry::new(
                            request.room,
                            nick.into(),
                            request.text,
                        ));
                        let _ = result.try_send(Reply::Written);
                    }
                    Err(error) => {
                        let _ = result.try_send(Reply::Unconfirmed);
                        return Err(error);
                    }
                }
            }
            match client.read(&mut chunk) {
                Ok(0) => return Err(io::Error::other("IRC closed the connection")),
                Ok(n) => {
                    last_read = Instant::now();
                    input.extend_from_slice(&chunk[..n]);
                }
                Err(e)
                    if matches!(
                        e.kind(),
                        io::ErrorKind::TimedOut
                            | io::ErrorKind::WouldBlock
                            | io::ErrorKind::Interrupted
                    ) =>
                {
                    continue
                }
                Err(e) => return Err(e),
            }
            while let Some(end) = input.iter().position(|b| *b == b'\n') {
                if end >= MAX_WIRE_LINE {
                    return Err(io::Error::other("oversized IRC message"));
                }
                let bytes: Vec<_> = input.drain(..=end).collect();
                let decoded = String::from_utf8_lossy(&bytes);
                let Some((prefix, command, args)) =
                    parse_line(decoded.trim_end_matches(['\r', '\n']))
                else {
                    continue;
                };
                let actor = prefix.split('!').next().unwrap_or("");
                match command {
                    "PING" if !args.is_empty() => wire(client, &format!("PONG {args}"))?,
                    "001" if !did_register => {
                        did_register = true;
                        for room in ROOMS {
                            wire(client, &format!("JOIN {room}"))?;
                        }
                    }
                    "433" if !did_register => {
                        return Err(io::Error::other("IRC nickname is in use"))
                    }
                    "JOIN" if actor.eq_ignore_ascii_case(nick) => {
                        if let Some(room) = canonical_room(
                            args.trim_start_matches(':').split(' ').next().unwrap_or(""),
                        ) {
                            joined.insert(room);
                            shared.lock().expect("session").state = if joined.len() == ROOMS.len() {
                                "Connected"
                            } else {
                                "Connected · joining channels"
                            };
                        }
                    }
                    "PART" if actor.eq_ignore_ascii_case(nick) => {
                        if let Some(room) = canonical_room(args.split(' ').next().unwrap_or("")) {
                            joined.remove(room);
                            shared.lock().expect("session").state =
                                "Connected · some channels unavailable";
                        }
                    }
                    "KICK" => {
                        let mut params = args.split_whitespace();
                        if let (Some(room), Some(target)) =
                            (params.next().and_then(canonical_room), params.next())
                        {
                            if target.eq_ignore_ascii_case(nick) {
                                joined.remove(room);
                                shared.lock().expect("session").state =
                                    "Connected · some channels unavailable";
                            }
                        }
                    }
                    "PRIVMSG" => {
                        if let Some((target, text)) = args.split_once(" :") {
                            if let Some(room) =
                                canonical_room(target).filter(|room| joined.contains(room))
                            {
                                if !actor.is_empty() && !text.starts_with('\u{1}') {
                                    shared.lock().expect("session").append(Entry::new(
                                        room.into(),
                                        actor
                                            .chars()
                                            .filter(|c| !c.is_control())
                                            .take(64)
                                            .collect(),
                                        text.chars()
                                            .filter(|c| !c.is_control())
                                            .take(500)
                                            .collect(),
                                    ));
                                }
                            }
                        }
                    }
                    "ERROR" => return Err(io::Error::other("IRC server closed the session")),
                    _ => {}
                }
            }
            if input.len() >= MAX_WIRE_LINE {
                return Err(io::Error::other("unterminated IRC message"));
            }
        }
    }

    fn service_connection(
        mut peer: UnixStream,
        shared: &Shared,
        tx: &mpsc::SyncSender<Outgoing>,
        fixture: bool,
    ) -> io::Result<()> {
        peer.set_read_timeout(Some(Duration::from_secs(1)))?;
        peer.set_write_timeout(Some(Duration::from_secs(1)))?;
        let mut bytes = Vec::new();
        (&mut peer).take(4097).read_to_end(&mut bytes)?;
        let request = if bytes.len() <= 4096 {
            serde_json::from_slice::<Request>(&bytes).ok()
        } else {
            None
        };
        let reply = match request {
            Some(Request::Snapshot) => {
                let state = shared.lock().expect("session");
                Reply::Snapshot {
                    entries: state.history.iter().cloned().collect(),
                    status: state.state.into(),
                    fixture,
                }
            }
            Some(Request::Send(message)) => {
                if let Some(message) = normalize(message) {
                    if shared
                        .lock()
                        .expect("session")
                        .state
                        .starts_with("Connected")
                    {
                        let (ack_tx, ack_rx) = mpsc::sync_channel(1);
                        match tx.try_send((message, ack_tx)) {
                            Ok(()) => ack_rx
                                .recv_timeout(Duration::from_secs(3))
                                .unwrap_or(Reply::Unconfirmed),
                            Err(_) => Reply::Unavailable,
                        }
                    } else {
                        Reply::Unavailable
                    }
                } else {
                    Reply::Invalid
                }
            }
            None => Reply::Invalid,
        };
        peer.write_all(&serde_json::to_vec(&reply)?)
    }

    fn validate_parent(path: &Path) -> io::Result<()> {
        let parent = path
            .parent()
            .filter(|p| p.is_absolute())
            .ok_or_else(|| io::Error::other("use an absolute socket path"))?;
        let checked = fs::symlink_metadata(parent)?;
        if !checked.is_dir() || checked.permissions().mode() & 0o077 != 0 {
            return Err(io::Error::other(
                "socket parent must be a private directory (chmod 700)",
            ));
        }
        Ok(())
    }

    pub fn run() -> Result<(), Box<dyn std::error::Error>> {
        let args: Vec<_> = std::env::args().skip(1).collect();
        if args.as_slice() == ["--check-twistednet-registration"] {
            return check_registration().map_err(Into::into);
        }
        if args.as_slice() == ["--check-twistednet"] {
            let _connection = Mode::TwistedNet.connect()?;
            println!("Verified TLS to {IRC_HOST}:{IRC_PORT}. No IRC identity or channel messages were sent.");
            return Ok(());
        }

        let (socket, mode, nick) = match args.as_slice() {
            [socket, flag, port, nick] if flag == "--fixture" => (socket, Mode::Fixture(port.parse()?), nick),
            [socket, flag, nick] if flag == "--twistednet" => (socket, Mode::TwistedNet, nick),
            _ => return Err("usage: sessiond ABSOLUTE_SOCKET --fixture PORT NICK | sessiond ABSOLUTE_SOCKET --twistednet NICK".into()),
        };
        if !valid_nick(nick) {
            return Err("invalid IRC nickname".into());
        }
        let path = Path::new(socket);
        validate_parent(path)?;
        let listener = UnixListener::bind(path)?;
        fs::set_permissions(path, fs::Permissions::from_mode(0o600))?;
        let state = Arc::new(Mutex::new(Session {
            history: VecDeque::new(),
            state: "Connecting",
        }));
        let (tx, rx) = mpsc::sync_channel::<Outgoing>(8);
        let copy = state.clone();
        let fixture = matches!(mode, Mode::Fixture(_));
        let nick = nick.to_owned();
        thread::spawn(move || {
            let mut backoff = 2;
            loop {
                copy.lock().expect("session").state = "Connecting";
                let start = Instant::now();
                let outcome = mode
                    .connect()
                    .and_then(|mut client| irc_loop(&mut *client, &nick, &copy, &rx));
                if let Err(e) = outcome {
                    eprintln!("IRC session disconnected: {e}");
                }
                copy.lock().expect("session").state = "Disconnected · reconnecting";
                while let Ok((_, reply)) = rx.try_recv() {
                    let _ = reply.try_send(Reply::Unavailable);
                }
                if start.elapsed() > Duration::from_secs(60) {
                    backoff = 2;
                }
                thread::sleep(Duration::from_secs(backoff));
                backoff = (backoff * 2).min(60);
            }
        });
        for peer in listener.incoming().flatten() {
            if let Err(error) = service_connection(peer, &state, &tx, fixture) {
                eprintln!("local session request failed: {error}");
            }
        }
        Ok(())
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        #[test]
        fn nick_and_tagged_lines() {
            assert!(valid_nick("Soretta[dot]"));
            assert!(!valid_nick("z\r\nJOIN"));
            assert!(!valid_nick("9not"));
            assert_eq!(
                parse_line("@time=t :demo!u@h PRIVMSG  #dev :hello world"),
                Some(("demo!u@h", "PRIVMSG", "#dev :hello world"))
            );
            assert_eq!(parse_line("PING :abc"), Some(("", "PING", ":abc")));
            assert_eq!(canonical_room("#DEV"), Some("#dev"));
        }
    }
}

#[cfg(unix)]
fn main() {
    if let Err(error) = daemon::run() {
        eprintln!("{error}");
        std::process::exit(1);
    }
}
