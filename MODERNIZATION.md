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

## BitchX compatibility and Windows implementation

The offline .NET Framework preview under `windows-prototype` explores the UI
and configuration experience. It is not yet an IRC client or a port of the
original C engine. Decide which preview components to retain after the native
C build and portability spike; avoid treating the demo as feature parity.

Work in this order, testing each feature on Windows and the Unix baseline:

1. Inventory upstream commands, settings, aliases, hooks, scripts, plugins,
   terminal behavior, network and DCC features. Record supported, planned,
   platform-specific and intentionally unsupported behavior with test cases.
2. Make the original build reproducible and add automated tests for IRC parsing,
   command handling, config and reconnect behavior. Test the Windows event
   loop and terminal backend separately before connecting the layers.
3. Deliver a usable connection: verified TLS, capability negotiation, SASL,
   channel and private messaging, nick lists, ping/pong, errors and reconnects.
   Test success and failure against a controlled server, including malformed
   input, slow connections and invalid certificates.
4. Port aliases, scripting, hooks, channel management, notifications, logging,
   file transfers and remaining commands in measured groups. Test existing
   scripts and document incompatibilities. Review security and license terms
   before enabling legacy plugins, scripts or DCC features by default.
5. Profile startup, memory, scrolling and message throughput on real workloads;
   optimize demonstrated bottlenecks. Add Windows release packaging and CI.

Do not promise complete compatibility until the inventory has been exercised;
the preview's INI options and server profiles are not legacy BitchX syntax.

## Current environment

The checkout was created on Windows. The upstream installation instructions
describe a Unix-style build and mention Cygwin for Windows. This machine did
not report an installed WSL distribution or `gcc`/`make` on PATH. No build or
live IRC connection has been verified yet.

The public fork is at https://github.com/thediamondsaint/bitchx-next. Check
the local Git remotes before pushing so changes go to the intended repository.
