# BitchX Next Web

A loopback-only Rust/Axum and PWA preview, inspired by [CryptIRC's architecture](https://github.com/gh0st68/CryptIRC). The classic C client is unchanged and no CryptIRC source is included.

## Run the preview

From the repo root: `cargo run --locked --manifest-path web/Cargo.toml --bin bitchx-web-preview`. Then open http://127.0.0.1:8765. Use the exact URL: the server rejects other Host values and requires a matching Origin for writes. The default is a demo without IRC traffic.

The optional Unix session daemon owns one IRC connection independently of the web service. That connection can continue when the browser or even the web process is closed. When you reopen the web UI, it fetches the daemon's latest scrollback. The daemon holds up to 128 messages in memory (including both rooms); quitting the daemon clears them. The service worker caches the app shell only, not chat.

## Test without contacting any live IRC network

From the repo root, build with `cargo build --locked --manifest-path web/Cargo.toml`, then run `python3 web/session_smoke.py`. This starts both services and a local IRC fixture that checks registration, both room joins, send, keepalive, web restart continuity, and IRC reconnection. Unit tests: `cargo test --locked --manifest-path web/Cargo.toml`.

## Optional single-user TwistedNET mode

The daemon only supports TwistedNET over verified TLS or an explicit plaintext fixture on 127.0.0.1. It joins #twisted and #dev. It does not accept arbitrary endpoints, raw commands, DMs, or credentials through the browser. Choose your own unoccupied nickname. This starts a real IRC connection and joins those channels:

```sh
BX_HOME="$(mktemp -d)"
export BX_SESSION_SOCKET="$BX_HOME/session.sock"
web/target/debug/sessiond "$BX_SESSION_SOCKET" --twistednet YourNick &
web/target/debug/bitchx-web-preview
```

Run both processes under your own Unix account. Start in a fresh private directory (mode 0700); the socket is mode 0600. Keep the daemon running to preserve the session, and stop it separately when finished. A send indicates a socket write, not delivery to another person. Live TwistedNET and mobile installation are not covered by the fixture.

**Do not publish this preview or put it behind a reverse proxy.** Loopback-only HTTP is not account authentication. Before an internet beta, add an authenticated HTTPS gateway, account/device separation, opt-in durable history, abuse controls, and mobile installation tests. DMs, encrypted logs, notification settings, and signed Windows packaging are separate milestones. TLS to an IRC server does not make an IRC channel or DM end-to-end encrypted.

## Terminal controls and hosting

The terminal UI has a classic ANSI-inspired color palette and optional PowerShell blue or amber themes. Type `/help` at the prompt. Use `/join #dev` or click a channel window, `/find` to filter the current view, `/clear` to hide the current viewport (not erase storage), and arrow keys to recall input. Tab completes an unambiguous command. The browser interprets these supported commands locally; it does not forward arbitrary slash commands to IRC.

See [private hosting staging](deploy/cloudflare/README.md). The Vercel UI demo sends no live messages.

## Original startup artwork

The fullscreen startup screen uses the case-0 BitchX logo from `source/art.c`, converted into inert colored ASCII. The original authorship and redistribution terms are reproduced in `public/legacy-art-license.txt`. To regenerate from the repository root: `python3 web/deploy/ansi_logo.py source/art.c web/public/index.html`. The phone layout uses a compact crop of the same logo. `/art` restores the startup art; `/server` prints the default TwistedNET TLS endpoint and current mode.

For a TLS-only network preflight, run `web/target/debug/sessiond --check-twistednet` after building. That opens the configured TLS connection and verifies trust and hostname without sending an IRC nickname, joining a room, or sending any chat.

`--check-twistednet-registration` additionally performs one bounded IRC registration using a temporary test nick and waits for welcome numeric 001. It sends no chat and joins no channels. Do not schedule or repeatedly loop this live probe.
