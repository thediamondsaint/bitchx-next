# BitchX Next showcase

**[Visit the GitHub Pages site](https://thediamondsaint.github.io/bitchx-next/)** · **[Open the installable client](https://bitchx-next-client.vercel.app/)** (Vercel sign-in required) · **[Web client source and audit](https://github.com/thediamondsaint/bitchx-next/pull/2)**

Original BitchX ANSI artwork in a foreground IRC client. Connects to TwistedNET over TLS, with channel tabs that wait for a real join, user lists, inline images, and a phone-friendly composer. Includes optional IRC account sign-in. The app disconnects when closed; this branch is the static showcase, not an IRC backend.

![Original ANSI startup in BitchX Next](assets/desktop-boot.png)

| Desktop chat | Phone chat |
| --- | --- |
| [![Desktop chat with a sample image and member list](assets/desktop-channel.png)](assets/desktop-channel.png) | [![Phone chat with a wrapping draft and inline sample image](assets/phone-channel.png)](assets/phone-channel.png) |

Screenshots were captured from the running client with sample messages and a local image fixture. No real conversations are shown. Original startup art: Panasync. [Artwork license](assets/legacy-art-license.txt).

## Try these commands

| Command | What it does |
| --- | --- |
| `/connect [nick]` · `/disconnect` · `/reconnect` | Manage the foreground connection. |
| `/join #channel [key]` · `/part [#channel]` | Join or leave a channel. |
| `/list` · `/names` · `/server` | List channels, members, or show the network. |
| `/msg nick text` · `/me action` · `/whois nick` | Direct message, channel action, or nickname lookup. |
| `/images on` · `/images off` | Control automatic channel image previews. |
| `/theme classic` · `/theme powershell` · `/theme amber` | Change palette. |
| `/art on` · `/art off` · `/find [text]` | Show the startup art or search scrollback. |
| `/install` · `/help` | Installation steps or the command list. |

See the Pages site for the complete reference. On iPhone, open the client in Safari → Share → Add to Home Screen → Open as Web App.
