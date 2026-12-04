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

## Default-on image privacy checks

A fresh app session previews images only in the foreground view of a joined channel. A saved Off preference is not overridden. Inbox/Status images, including private messages, stay click-to-view. Preview candidates must be direct HTTPS raster-looking URLs on named hosts; explicit local/IP hosts, URL credentials, nonstandard ports and non-image paths do not get a preview. At most twelve recent image-bearing lines in the active channel can be loaded automatically. Requests go from the browser to the external host with no referrer; the host can still see the viewer's IP. No backend fetch or upload is added. Phone-size regression tests use intercepted fixture images, not real IRC or external image hosts.
