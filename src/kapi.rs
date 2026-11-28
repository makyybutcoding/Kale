//! Test kapısı (isteğe bağlı): site yeniden kapalı teste alınırsa yalnızca parolayı bilenler girebilsin.
//!
//! - Varsayılan KAPALI: Kale herkese açık. Açmak için KALE_TEST_GATE=1.
//! - Açıkken parolasız her API isteği reddedilir; sayfa ilk API isteğinde kapı sayfasına
//!   (kilit.html) yönlenir ve parola girilince kaldığı yere (davet anahtarı dahil) döner.
//! - Parolanın kendisi kodda yok; yalnızca argon2 özeti var. Değiştirmek için:
//!   `kale test-parolasi` ile yeni özeti üretip KALE_TEST_PASSWORD_HASH ortam değişkenine
//!   yazın (ya da aşağıdaki VARSAYILAN_OZET'i değiştirin).

use std::sync::Arc;

use axum::{
    extract::{Request, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    middleware::Next,
    response::{IntoResponse, Response},
    Json,
};
use serde::Deserialize;
use serde_json::json;

use crate::{argon_verify, hex, otp, rate_hit, AppState};

/// Test parolasının argon2 özeti (parolanın kendisi değil).
pub const VARSAYILAN_OZET: &str = "$argon2id$v=19$m=19456,t=2,p=1$YX3mdBR/u7q+9jIzgLmZQQ$lQ0hD7XhTGu0sPTY827HzhZ0I/HVwazo3LsEOSp23Kw";

pub const CEREZ: &str = "kale_test";
/// Tarayıcının okuyabildiği işaret: sayfalar kapıya yönlendirip yönlendirmeyeceğini buna bakarak seçer.
/// Asıl denetim sunucuda, HttpOnly çerezle yapılır.
pub const ISARET: &str = "kale_test_ok";
const SURE: u64 = 30 * 24 * 3600;
/// Kaba kuvvete karşı yavaşlatma (engel değil): bağlantı başına 10 dakikada 20 deneme.
const DENEME_PENCERESI: i64 = 600;
const DENEME_SINIRI: i64 = 20;

pub struct Kapi {
    ozet: String,
    jeton: String,
}

impl Kapi {
    /// Ortama göre kapıyı kurar; kapalıysa None.
    pub fn from_env(server_key: &[u8; 32]) -> Option<Arc<Kapi>> {
        let acik = match std::env::var("KALE_TEST_GATE").ok().as_deref() {
            Some("1") | Some("true") => true,
            _ => false, // Kale herkese açık: kapı yalnızca açıkça istenirse
        };
        if !acik {
            return None;
        }
        let ozet = std::env::var("KALE_TEST_PASSWORD_HASH")
            .ok()
            .filter(|s| s.starts_with("$argon2"))
            .unwrap_or_else(|| VARSAYILAN_OZET.to_string());
        // Parola değişince eski çerezler kendiliğinden geçersiz olur
        let jeton = hex(&otp::hmac_sha256(server_key, format!("kale-test-kapisi:{ozet}").as_bytes()));
        Some(Arc::new(Kapi { ozet, jeton }))
    }

    fn gecerli(&self, headers: &HeaderMap) -> bool {
        cerez(headers, CEREZ).is_some_and(|v| sabit_zamanli_esit(v.as_bytes(), self.jeton.as_bytes()))
    }
}

fn sabit_zamanli_esit(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

fn cerez<'a>(headers: &'a HeaderMap, ad: &str) -> Option<&'a str> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(';'))
        .filter_map(|kv| kv.trim().split_once('='))
        .find(|(k, _)| *k == ad)
        .map(|(_, v)| v)
}

/// Kapı açıkken /api/test-kapisi dışındaki her isteği parolalı çerez olmadan reddeder.
pub async fn denetle(State(state): State<AppState>, req: Request, next: Next) -> Response {
    if let Some(kapi) = &state.kapi {
        let yol = req.uri().path();
        if yol.starts_with("/api/") && yol != "/api/test-kapisi" && !kapi.gecerli(req.headers()) {
            return (
                StatusCode::UNAUTHORIZED,
                Json(json!({ "error": "Bu test sürümü parolalıdır. Önce test parolasını girin.", "test_kapisi": true })),
            )
                .into_response();
        }
    }
    next.run(req).await
}

pub async fn durum(State(state): State<AppState>, headers: HeaderMap) -> Json<serde_json::Value> {
    match &state.kapi {
        None => Json(json!({ "acik": false, "girildi": true })),
        Some(k) => Json(json!({ "acik": true, "girildi": k.gecerli(&headers) })),
    }
}

#[derive(Deserialize)]
pub struct Giris {
    parola: String,
}

fn istemci(headers: &HeaderMap) -> String {
    headers
        .get("x-forwarded-for")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split(',').next())
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|| "yerel".into())
}

pub async fn gir(State(state): State<AppState>, headers: HeaderMap, Json(req): Json<Giris>) -> Response {
    let Some(kapi) = state.kapi.clone() else {
        return Json(json!({ "ok": true })).into_response();
    };
    let anahtar = format!("kapi:{}", istemci(&headers));
    match rate_hit(&state.db, &anahtar, DENEME_PENCERESI).await {
        Ok(n) if n > DENEME_SINIRI => {
            return (StatusCode::TOO_MANY_REQUESTS, Json(json!({ "error": "Çok fazla deneme. Birkaç dakika sonra tekrar deneyin." }))).into_response()
        }
        Err(e) => {
            eprintln!("veritabanı hatası: {e}");
            return (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": "Sunucu hatası, lütfen tekrar deneyin." }))).into_response();
        }
        _ => {}
    }
    let parola: String = req.parola.trim().chars().take(200).collect();
    if !argon_verify(parola, kapi.ozet.clone()).await {
        return (StatusCode::UNAUTHORIZED, Json(json!({ "error": "Test parolası hatalı." }))).into_response();
    }
    let secure = if state.secure_cookie { "; Secure" } else { "" };
    let c1 = format!("{CEREZ}={}; HttpOnly; SameSite=Lax; Path=/; Max-Age={SURE}{secure}", kapi.jeton);
    let c2 = format!("{ISARET}=1; SameSite=Lax; Path=/; Max-Age={SURE}{secure}");
    let mut res = Json(json!({ "ok": true })).into_response();
    for c in [c1, c2] {
        if let Ok(v) = HeaderValue::from_str(&c) {
            res.headers_mut().append(header::SET_COOKIE, v);
        }
    }
    res
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn varsayilan_ozet_argon2() {
        assert!(VARSAYILAN_OZET.starts_with("$argon2id$"));
    }
    #[test]
    fn sabit_zamanli() {
        assert!(sabit_zamanli_esit(b"abc", b"abc"));
        assert!(!sabit_zamanli_esit(b"abc", b"abd"));
        assert!(!sabit_zamanli_esit(b"abc", b"ab"));
    }
}
