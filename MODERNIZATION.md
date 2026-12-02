# BitchX Next (working title)

This project starts from BitchX/BitchX1.3, commit `b081e19`. Preserve BitchX's existing
copyright notices and review component licenses before distributing builds;
`COPYRIGHT` notes that the Europa plugin is GPLv2.

## Direction

Keep the keyboard-driven, colorful BitchX experience while making the client
easier to install, connect, and use on current systems. The product name,
platform priorities, and compatibility guarantees are still open decisions.

## First milestones

1. Establish a reproducible build and smoke test of the unmodified upstream.
   Document toolchain versions and any platform-specific issues.
2. Audit the existing network and TLS implementation and its dependencies.
   Verify certificate and hostname checking before recommending public use.
3. Make connecting and joining a channel straightforward; retain familiar
   slash commands and keyboard navigation.
4. Add or improve IRCv3 capability negotiation and SASL only after checking
   existing support. Test against a controlled local IRC server.
5. Package and test releases for the chosen platforms, accounting for bundled
   component licenses and platform-specific terminal behavior.

## Current environment

The checkout was created on Windows. The upstream installation instructions
describe a Unix-style build and mention Cygwin for Windows. This machine did
not report an installed WSL distribution or `gcc`/`make` on PATH. No build or
live IRC connection has been verified yet.

The public fork is at https://github.com/thediamondsaint/bitchx-next. Check
the local Git remotes before pushing so changes go to the intended repository.

