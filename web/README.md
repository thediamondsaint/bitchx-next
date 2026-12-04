# BitchX Next Web

A loopback-only Rust/Axum and PWA prototype, inspired by [CryptIRC's architecture](https://github.com/gh0st68/CryptIRC). No CryptIRC code is included and the classic C client is unchanged.

Run `cargo run --manifest-path web/Cargo.toml` from the repo root, then open http://127.0.0.1:8765. Use the exact URL: the server rejects other Host values and requires a matching Origin for writes. This is a single-user local demo. **Do not publish it or put it behind a reverse proxy.** Channel names are fixtures. Nothing dials an IRC server. Local scrollback is shared across views, capped at 128 lines and cleared when the process stops. The service worker caches the shell only, not chat history.

The intended production architecture is an installable HTTPS web UI (and optional signed desktop shell) in front of an authenticated web service, with a separate Rust IRC daemon that owns TLS connections independently. The next milestone is a local IRC fixture covering registration, channel routing, reconnect and separate frontend/daemon lifecycles. Only then add authenticated HTTPS and test TwistedNET explicitly. No portable account sync, durable history, end-to-end encryption, or legacy script compatibility is implemented here. Use established, reviewed libraries and make transport encryption, encryption at rest, and end-to-end encryption distinct features.
