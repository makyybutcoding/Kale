# Kale — tek kapsayıcı (Railway, Render, Fly, kendi sunucunuz). Veritabanı: DATABASE_URL (Postgres).
FROM rust:1-bookworm AS build
WORKDIR /src
COPY Cargo.toml Cargo.lock build.rs ./
COPY cpp cpp
COPY src src
COPY api api
RUN cargo build --release --bin kale && cargo test --release --lib --quiet

FROM debian:bookworm-slim
# TLS kök sertifikaları programın içinde (webpki-roots); ek paket gerekmez.
RUN useradd --system --uid 10001 kale
COPY --from=build /src/target/release/kale /app/kale
COPY web /app/web
WORKDIR /app
ENV KALE_WEB=/app/web KALE_SECURE=1 PORT=8080
EXPOSE 8080
USER kale
CMD ["/app/kale"]
