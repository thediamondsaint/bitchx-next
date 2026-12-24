# Foreground IRC audit

## Findings and changes
- Previously the default channel and #dev looked joined while signed out. /join created a tab even if the server denied or never acknowledged it. Now the only permanent view is Status. A channel tab requires a JOIN with our current nickname; other users' JOINs and numeric errors cannot open tabs. Users retain their draft if they try composing in Status or before a join.
- Previously stale tabs survived PART and disconnect. Own PART or KICK removes the tab. Dropped and deliberately paused connections clear all joined tabs; successful reconnect rejoins only confirmed, non-keyed channels and waits for fresh acknowledgements. No message is replayed. Pending joins expire independently.
- The terminal now surfaces channel topic, user roster, unread counts, nickname colors, and a dedicated manual Join control. Private messages stay in Status instead of opening a separate tab. Channel keys, private messages and mode arguments are excluded from command recall.
- Added optional IRCv3 SASL PLAIN over verified TLS. The password field clears on submit; credentials are held only in memory for this running session, never saved to disk or sent to the channel. Failed or unsupported authentication does not silently fall back to guest access.
- Added conventional LIST, WHOIS, TOPIC, AWAY, NOTICE, /me, channel MODE, INVITE and KICK. The server still decides permissions. The relay uses an explicit IRC command allowlist and a fixed TwistedNET TLS destination; no source host or arbitrary raw command can be supplied.

## Verification
- Node tests check line framing and limits, socket cleanup, cross-origin handshake rejection, and command validation.
- A real browser running at iPhone 13 dimensions with a controlled IRC peer tests delayed/denied JOIN, non-self JOIN, sends, unread indicators, private messages without tabs, live topic, NAMES snapshot, NICK update, PART/KICK, reconnect, keyboard navigation and offline relaunch.
- The earlier protected Vercel registration diagnostic received TwistedNET numeric 001. The regression suite does not post to live IRC, and physical iPhone Safari installation is not covered.

## Not yet a desktop parity client
One active network (TwistedNET); no multi-network profiles, DCC, file transfers, IRCv3 history, arbitrary raw commands, or background presence. Scrollback is temporary. The foreground hosting connection has a finite invocation lifetime and will reconnect while the app is in use.

## Phone wrapping and Send key

Regression checks at 320px and 390px cover complete words, long unbroken URLs, Unicode chat, capped draft expansion, no sideways overflow, and both keyboard and on-screen Send. The keyboard hint requests Send on supported mobile keyboards. Tests emulate the browser, not a physical iPhone keyboard.

## Opt-in image privacy checks

- A fresh app session makes no automatic image requests. Only an explicit saved On preference enables previews in the foreground view of a joined channel. Inbox/Status images, including private messages, stay click-to-view. Preview candidates must be direct HTTPS raster-looking URLs on named hosts; explicit local/IP hosts, URL credentials, nonstandard ports and non-image paths do not get a preview. At most twelve recent image-bearing lines in the active channel can be loaded automatically. Requests go from the browser to the external host with no referrer; the host can still see the viewer's IP. No backend fetch or upload is added. Phone-size regression tests use intercepted fixture images, not real IRC or external image hosts.

## Input and viewport audit

- Outbound messages are counted in UTF-8 including the IRC command and destination. The composer shows a byte meter and keeps drafts that exceed the 510-byte wire limit, rather than truncating or sending them. Paste is normalized to one IRC line and the local editor retains at most 2,048 UTF-16 units.
- The TLS bridge frames upstream input in a fixed 8 KiB buffer (plus a CR), preserves UTF-8 across chunks, applies browser socket backpressure, and rejects overlong input. Browser scrollback is limited to 400 lines and 384 KiB of estimated entry data. Chat bursts coalesce updates per animation frame.
- The app follows the visual viewport at normal zoom. Chrome controls and scrollback scroll inside the window instead of growing the page. Draft height is bounded; Send remains in the dock. Intentional pinch zoom is preserved.
- Stress fixtures cover 280px through 568px wide, landscape, 214px and 160px simulated keyboard heights, 500-message bursts, 8 joined channels, long topics, exact-limit multibyte input, and on-screen and keyboard Send. This is browser emulation; the physical iPhone keyboard was not inspected.
