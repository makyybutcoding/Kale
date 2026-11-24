# Kale — tek kapsayıcı. Railway, Render, Fly vb. bu dosyayı otomatik bulur ve derler.
FROM rust:1-bookworm AS build
WORKDIR /src
COPY Cargo.toml Cargo.lock build.rs ./
COPY cpp cpp
COPY src src
RUN cargo build --release && cargo test --release --quiet

FROM debian:bookworm-slim
RUN useradd --system --uid 10001 kale && mkdir -p /data && chown kale /data
COPY --from=build /src/target/release/kale /app/kale
COPY web /app/web
WORKDIR /app
ENV KALE_DATA=/data KALE_WEB=/app/web KALE_SECURE=1 PORT=8080
# /data kalıcı disk (volume) olmalı: veritabanı ve sunucu anahtarı burada
VOLUME /data
EXPOSE 8080
# Barındırma servislerinin diskleri root sahipli bağlanır: önce sahipliği düzelt, sonra yetkisiz kullanıcıya geç.
CMD ["sh", "-c", "chown -R kale /data && exec setpriv --reuid=kale --regid=kale --init-groups /app/kale"]
