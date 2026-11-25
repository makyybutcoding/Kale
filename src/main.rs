//! Tek başına sunucu: API + web sayfaları. (Vercel'de bunun yerine api/kale.rs çalışır.)
//!
//!   DATABASE_URL=postgres://...  PORT=8080  KALE_WEB=web  ./kale

use std::net::SocketAddr;

use axum::http::{header, HeaderValue};
use kale::{api_router, AppState, CSP};
use tower_http::{services::ServeDir, set_header::SetResponseHeaderLayer};

#[tokio::main]
async fn main() {
    // `kale test-parolasi`: standart girdiden okunan parolanın özetini yazar (test kapısı için)
    if std::env::args().nth(1).as_deref() == Some("test-parolasi") {
        let mut p = String::new();
        std::io::stdin().read_line(&mut p).expect("parola okunamadı");
        println!("{}", kale::argon_hash_sync(p.trim()));
        return;
    }
    let web_dir = std::env::var("KALE_WEB").unwrap_or_else(|_| "web".into());
    let port: u16 = std::env::var("PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(8080);

    let state = match AppState::from_env(10).await {
        Ok(s) => s,
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(1);
        }
    };

    let app = api_router(state)
        .fallback_service(ServeDir::new(&web_dir).append_index_html_on_directories(true))
        .layer(SetResponseHeaderLayer::overriding(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static(CSP)))
        .layer(SetResponseHeaderLayer::overriding(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff")))
        .layer(SetResponseHeaderLayer::overriding(header::REFERRER_POLICY, HeaderValue::from_static("no-referrer")))
        .layer(SetResponseHeaderLayer::overriding(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY")));

    // Sunucuda Caddy arkasında çalışırken KALE_HOST=127.0.0.1: dışarıdan yalnızca HTTPS ile erişilir.
    let host: std::net::IpAddr = std::env::var("KALE_HOST").ok().and_then(|h| h.parse().ok()).unwrap_or([0, 0, 0, 0].into());
    let addr = SocketAddr::new(host, port);
    println!("Kale çalışıyor → http://localhost:{port}");
    let listener = tokio::net::TcpListener::bind(addr).await.expect("port açılamadı");
    axum::serve(listener, app).await.unwrap();
}
