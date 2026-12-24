# BitchX Next

An installable IRC client with the original BitchX terminal and ANSI artwork.

- [Showcase, screenshots, and commands](https://thediamondsaint.github.io/bitchx-next/)
- [Screenshot gallery on GitHub](https://github.com/thediamondsaint/bitchx-next/tree/gh-pages)
- [Open the web client](https://bitchx-next-client.vercel.app/) (Vercel sign-in required)
- [Web client source, tests, and audit](https://github.com/thediamondsaint/bitchx-next/tree/feat/cryptirc-style-web/web/client)

TwistedNET is the current IRC network. The web client runs a foreground session; it does not stay connected when closed.

## Native connection security

Native IRC TLS verifies the certificate chain and the requested host. SASL PLAIN requires verified TLS and both account credentials; a rejected sign-in closes the connection rather than silently connecting as a guest. Legacy DCC SSL is disabled because it could not authenticate peers. Plain DCC is still available and is not encrypted. The Windows x64 Cygwin ZIP is a CI artifact, not a published release.

## Original BitchX1.3

Time to fix the rest of the bugs.
