//! Vercel sunucusuz fonksiyonu: /api/* isteklerinin hepsi buraya yönlenir (bkz. vercel.json).
//! Web sayfaları Vercel'in CDN'inden statik olarak sunulur; veritabanı Supabase (Postgres).

use std::{convert::Infallible, sync::OnceLock};

use axum::{
    body::Body,
    http::{Request, StatusCode, Uri},
    response::{IntoResponse, Response},
    Json, Router,
};
use kale::{api_router, AppState};
use tower::{ServiceBuilder, ServiceExt};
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

/// Uygulama fonksiyon açılırken bir kez kurulur. Veritabanına bağlanılamazsa fonksiyon çökmez:
/// her istek, sorunun ne olduğunu söyleyen bir JSON hata alır (Vercel bir sonraki soğuk
/// başlangıçta yeniden dener).
static APP: OnceLock<Result<Router, String>> = OnceLock::new();

/// Kullanıcıya gösterilen açıklama: parola ya da adres gibi gizli bilgi içermez.
fn public_reason(e: &str) -> &'static str {
    if e.contains("Veritabanı adresi yok") {
        "Sunucu ayarı eksik: Vercel'de DATABASE_URL tanımlı değil."
    } else if e.contains("password authentication") || e.contains("Tenant or user not found") || e.contains("does not exist") {
        "Veritabanı parolası ya da kullanıcı adı hatalı (DATABASE_URL)."
    } else if e.contains("invalid") || e.contains("URL") || e.contains("url") {
        "DATABASE_URL adresi geçersiz görünüyor."
    } else {
        "Sunucu veritabanına bağlanamadı. Biraz sonra tekrar deneyin."
    }
}

async fn handle(req: Request<Body>) -> Result<Response, Infallible> {
    let req = restore_path(req);
    match APP.get().expect("başlatıldı") {
        Ok(router) => router.clone().oneshot(req).await,
        Err(e) => Ok((
            StatusCode::SERVICE_UNAVAILABLE,
            Json(serde_json::json!({ "error": public_reason(e) })),
        )
            .into_response()),
    }
}

#[tokio::main]
async fn main() -> Result<(), Error> {
    let app = AppState::from_env(3).await.map(api_router).map_err(|e| {
        eprintln!("Kale başlatılamadı: {e}"); // ayrıntı yalnızca Vercel günlüğünde
        e
    });
    let _ = APP.set(app);
    let svc = ServiceBuilder::new().layer(VercelLayer::new()).service(tower::service_fn(handle));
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
