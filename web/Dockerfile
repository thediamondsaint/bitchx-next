FROM rust:1.100.1-slim-trixie AS build
RUN apt-get update && apt-get install -y --no-install-recommends pkg-config libssl-dev && rm -rf /var/lib/apt/lists/*
WORKDIR /build
COPY Cargo.toml Cargo.lock ./
COPY src/ src/
COPY public/ public/
RUN cargo build --locked --release --bins

FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libssl3t64 tini && rm -rf /var/lib/apt/lists/* \
    && useradd --uid 10001 --no-create-home bx
COPY --from=build /build/target/release/sessiond /build/target/release/bitchx-web-preview /usr/local/bin/
COPY --chmod=755 deploy/container-entry.sh /usr/local/bin/bx-start
USER 10001
EXPOSE 8765
ENTRYPOINT ["/usr/bin/tini","-g","--","/usr/local/bin/bx-start"]
