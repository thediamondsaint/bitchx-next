# BitchX Next: foreground IRC client

This is the installable web client, not the device-only demo or the always-on Rust service. Deploy this directory as the Vercel project root with Vercel Authentication enabled for **all** deployments. No paid background service, database, or background history is required. The browser connects only on request and uses a same-origin WebSocket; its Vercel Function opens one verified TLS connection to TwistedNET on port 6697. The bridge is fixed to TwistedNET, not a general-purpose TCP proxy. The Function expires after five minutes; the foreground client reconnects and rejoins selected channels, without replaying messages. Closing or backgrounding the app pauses the session. Scrollback is in memory; only nickname, theme and timestamp preference are saved.

On iPhone, open the app in Safari, use Share → Add to Home Screen, enable Open as Web App, then Add. Sign in to Vercel if prompted. Choose a nickname and connect. `#twisted` is the default channel; tap `#dev` or use `/join #channel`. There is no persistent history, native notification, end-to-end encryption, or IRC server discovery in this edition.

## Verify locally

Install Node 24, then `npm ci` and `npm test`. Run `NODE_ENV=test npm run dev` for local-only HTTP origin testing (the standard Vercel endpoint requires HTTPS). With Python Playwright and Chromium installed, `python browser_smoke.py` tests the UI with a fixture and sends nothing to TwistedNET. `python make-icons.py` regenerates the checked-in PNG install icons. The original BitchX startup banner attribution and license are included in `public/legacy-art-license.txt`.

## Channel tabs and audited scope

Status is the only permanent view. Channel tabs open only on your own server-confirmed JOIN and close on PART, KICK, or disconnect. The Join control and /join support channel discovery by name; /list and /whois show results in Status. Private messages also stay in Status. Read [AUDIT.md](AUDIT.md) for the coverage and remaining limits.
