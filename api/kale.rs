//! Vercel sunucusuz fonksiyonu: /api/* isteklerinin hepsi buraya yönlenir (bkz. vercel.json).
//! Web sayfaları Vercel'in CDN'inden statik olarak sunulur; veritabanı Supabase (Postgres).

use axum::{body::Body, http::{Request, Uri}};
use kale::{api_router, AppState};
use tower::ServiceBuilder;
use vercel_runtime::{axum::VercelLayer, Error};

/// vercel.json, `/api/me` gibi istekleri `/api/kale?__p=me` olarak bu fonksiyona yönlendirir.
/// İstek yolunu, yönlendirici yol seçmeden ÖNCE özgün hâline geri çevirir
/// (yol zaten özgünse dokunmaz).
fn restore_path(mut req: Request<Body>) -> Request<Body> {
    if let Some(uri) = original_uri(req.uri()) {
        *req.uri_mut() = uri;
    }
    req
}

fn original_uri(uri: &Uri) -> Option<Uri> {
    if uri.path() != "/api/kale" {
        return None;
    }
    let query = uri.query().unwrap_or("");
    let mut path = None;
    let mut rest = Vec::new();
    for pair in query.split('&').filter(|p| !p.is_empty()) {
        match pair.strip_prefix("__p=") {
            Some(p) => path = Some(percent_decode(p)),
            None => rest.push(pair),
        }
    }
    let path = path?;
    let mut s = format!("/api/{path}");
    if !rest.is_empty() {
        s.push('?');
        s.push_str(&rest.join("&"));
    }
    s.parse().ok()
}

/// `login%2Fstaff` → `login/staff` (Vercel sorgu değerinde "/" işaretini kodlayabilir)
fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(if b[i] == b'+' { b' ' } else { b[i] });
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[tokio::main]
async fn main() -> Result<(), Error> {
    // Her fonksiyon kopyası az sayıda eşzamanlı istek işler; birkaç bağlantı yeter.
    let state = AppState::from_env(3).await.map_err(|e| -> Error { e.into() })?;
    let svc = ServiceBuilder::new()
        .layer(VercelLayer::new())
        .map_request(restore_path)
        .service(api_router(state));
    vercel_runtime::run(svc).await
}

#[cfg(test)]
mod tests {
    use super::original_uri;
    #[test]
    fn restores_rewritten_paths() {
        let u = |s: &str| s.parse().unwrap();
        assert_eq!(original_uri(&u("/api/kale?__p=me")).unwrap(), "/api/me");
        assert_eq!(original_uri(&u("/api/kale?__p=sessions/0123456789abcdef/ban")).unwrap(), "/api/sessions/0123456789abcdef/ban");
        assert_eq!(original_uri(&u("/api/kale?name=Acme&__p=companies/salt")).unwrap(), "/api/companies/salt?name=Acme");
        assert_eq!(original_uri(&u("/api/kale?__p=login%2Fstaff")).unwrap(), "/api/login/staff");
        assert_eq!(original_uri(&u("/api/kale?__p=items%2F12%2Fack")).unwrap(), "/api/items/12/ack");
        assert!(original_uri(&u("/api/me")).is_none(), "özgün yol olduğu gibi kalır");
    }
}
