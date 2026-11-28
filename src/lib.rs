//! Kale — şirket içi, uçtan uca şifreli iletişim platformu.
//!
//! Sunucu hiçbir zaman düz metin şirket verisi görmez: duyurular, toplantılar, kayıtlar ve
//! mesajlar tarayıcıda AES-256-GCM ile şifrelenir, buraya yalnızca şifreli hâli gelir.
//! Şifre çözme anahtarı sunucuya asla gönderilmez.
//!
//! Aynı kod iki şekilde çalışır:
//!  - `src/main.rs`: tek başına sunucu (VPS, Railway, Docker, yerel geliştirme)
//!  - `api/kale.rs`: Vercel'de sunucusuz fonksiyon; veritabanı Supabase (Postgres)

pub mod bans;
pub mod db;
pub mod kapi;
pub mod otp;

use std::sync::Arc;

use argon2::{
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use axum::{
    extract::{Path, Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    routing::{delete, get, post, put},
    Json, Router,
};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use rand::{rngs::OsRng, RngCore};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::{PgPool, Row};
use tower_http::set_header::SetResponseHeaderLayer;

const COOKIE: &str = "kale_sid";
const STAFF_SESSION_SECS: u64 = 12 * 3600;
const OWNER_SESSION_SECS: u64 = 7 * 24 * 3600;
/// Yöneticilerin oturumu kullandıkça uzar: 90 gün hiç girmezse kapanır.
const ADMIN_SESSION_SECS: u64 = 90 * 24 * 3600;
const MAX_CT_LEN: usize = 512 * 1024;
const KINDS: [&str; 3] = ["duyuru", "toplanti", "veri"];

/// Tarayıcıya giden sayfalar için güvenlik başlıkları (Vercel'de aynıları vercel.json'da).
pub const CSP: &str = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; \
                       connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; \
                       frame-ancestors 'none'; form-action 'self'";

// ---------------------------------------------------------------------------
// Durum ve hata tipi
// ---------------------------------------------------------------------------

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub server_key: Arc<[u8; 32]>,
    pub secure_cookie: bool,
    /// Test kapısı (parolalı test sürümü); kapalıysa None.
    pub kapi: Option<Arc<kapi::Kapi>>,
}

impl AppState {
    /// Ortam değişkenlerinden kurar: veritabanı adresi (bkz. db::database_url),
    /// KALE_SECURE=1 (HTTPS arkasında; Vercel'de kendiliğinden açık).
    pub async fn from_env(max_connections: u32) -> Result<Self, String> {
        let url = db::database_url().ok_or_else(|| {
            "Veritabanı adresi yok: DATABASE_URL (veya Supabase entegrasyonunun POSTGRES_URL'si) ayarlanmalı.".to_string()
        })?;
        let pool = db::connect(&url, max_connections).await.map_err(|e| format!("Veritabanına bağlanılamadı: {e}"))?;
        migrate_name_keys(&pool).await.map_err(|e| format!("Şirket adları güncellenemedi: {e}"))?;
        let server_key = load_server_key(&pool).await.map_err(|e| format!("Sunucu anahtarı okunamadı: {e}"))?;
        let secure_cookie = std::env::var("KALE_SECURE").as_deref() == Ok("1") || std::env::var("VERCEL").is_ok();
        let kapi = kapi::Kapi::from_env(&server_key);
        Ok(AppState { db: pool, server_key: Arc::new(server_key), secure_cookie, kapi })
    }
}

struct AppError(StatusCode, &'static str);

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        (self.0, Json(json!({ "error": self.1 }))).into_response()
    }
}

impl From<sqlx::Error> for AppError {
    fn from(e: sqlx::Error) -> Self {
        eprintln!("veritabanı hatası: {e}");
        AppError(StatusCode::INTERNAL_SERVER_ERROR, "Sunucu hatası, lütfen tekrar deneyin.")
    }
}

type ApiResult<T> = Result<T, AppError>;

fn bad(msg: &'static str) -> AppError {
    AppError(StatusCode::BAD_REQUEST, msg)
}

fn is_unique_violation(e: &sqlx::Error) -> bool {
    e.as_database_error().and_then(|d| d.code()).as_deref() == Some("23505")
}

fn now() -> i64 {
    otp::now() as i64
}

// ---------------------------------------------------------------------------
// Kısa süreli sayaçlar (veritabanında; sunucusuz ortamda kopyalar arasında ortak)
// ---------------------------------------------------------------------------

/// Sayaç penceresi içindeki değeri bir artırır ve yeni değeri döner.
pub(crate) async fn rate_hit(db: &PgPool, key: &str, window: i64) -> sqlx::Result<i64> {
    let t = now();
    if random_bytes::<1>()[0] < 3 {
        // ara sıra eski sayaçları temizle
        sqlx::query("DELETE FROM rate WHERE start < $1").bind(t - 3600).execute(db).await?;
    }
    sqlx::query_scalar(
        "INSERT INTO rate (key, start, n) VALUES ($1, $2, 1)
         ON CONFLICT (key) DO UPDATE SET
           start = CASE WHEN $2 - rate.start >= $3 THEN $2 ELSE rate.start END,
           n     = CASE WHEN $2 - rate.start >= $3 THEN 1  ELSE rate.n + 1 END
         RETURNING n",
    )
    .bind(key)
    .bind(t)
    .bind(window)
    .fetch_one(db)
    .await
}

async fn rate_count(db: &PgPool, key: &str, window: i64) -> sqlx::Result<i64> {
    let n: Option<i64> = sqlx::query_scalar("SELECT n FROM rate WHERE key = $1 AND $2 - start < $3")
        .bind(key)
        .bind(now())
        .bind(window)
        .fetch_optional(db)
        .await?;
    Ok(n.unwrap_or(0))
}

// ---------------------------------------------------------------------------
// Kaba kuvvet koruması
//  - Hesap bazında kademeli engel: bans.rs (kalıcı, veritabanında)
//  - Şirket genelinde kısa süreli tavan: farklı adlarla art arda denemelere karşı
// ---------------------------------------------------------------------------

const LIMIT_WINDOW: i64 = 300;
const LIMIT_PER_COMPANY: i64 = 40;

async fn company_blocked(db: &PgPool, company: &str) -> sqlx::Result<bool> {
    Ok(rate_count(db, &format!("co:{company}"), LIMIT_WINDOW).await? >= LIMIT_PER_COMPANY)
}

fn json_error(status: StatusCode, msg: String, extra: Value) -> Response {
    let mut body = json!({ "error": msg });
    if let (Some(b), Some(e)) = (body.as_object_mut(), extra.as_object()) {
        for (k, v) in e {
            b.insert(k.clone(), v.clone());
        }
    }
    (status, Json(body)).into_response()
}

/// Engelliyse 429 yanıtı döner.
fn ban_response(st: bans::Status, now: i64) -> Option<Response> {
    match st {
        bans::Status::Free => None,
        bans::Status::Until(u) => Some(json_error(
            StatusCode::TOO_MANY_REQUESTS,
            bans::message(st, now),
            json!({ "banned_until": u, "permanent": false }),
        )),
        bans::Status::Permanent => Some(json_error(
            StatusCode::TOO_MANY_REQUESTS,
            bans::message(st, now),
            json!({ "permanent": true }),
        )),
    }
}

/// Hatalı denemeyi işler: ya kalan hakkı söyleyen 401 ya da yeni engeli bildiren 429.
async fn record_bad_attempt(
    state: &AppState,
    bkey: &str,
    kind: &str,
    company_key: &str,
    company_id: Option<i64>,
    who: &str,
    base_msg: &str,
) -> ApiResult<Response> {
    rate_hit(&state.db, &format!("co:{company_key}"), LIMIT_WINDOW).await?;
    let t = now();
    let (st, left) = bans::fail(&state.db, bkey, kind, company_id, who, t).await?;
    if let Some(r) = ban_response(st, t) {
        return Ok(r);
    }
    let hint = if left <= 2 {
        format!(" {left} deneme hakkınız kaldı; sonra hesabınız geçici olarak engellenir.")
    } else {
        String::new()
    };
    Ok(json_error(StatusCode::UNAUTHORIZED, format!("{base_msg}{hint}"), json!({ "attempts_left": left })))
}

// ---------------------------------------------------------------------------
// Yardımcılar
// ---------------------------------------------------------------------------

/// Şirket ve kişi adlarını karşılaştırmak için sadeleştirir: boşlukları teke indirir,
/// küçük harfe çevirir. Türkçede I/ı/İ/i karışıklığı yüzünden ("İKİ", "iki", "IKI") dördü
/// de aynı harf sayılır; Rust'ın standart küçültmesi "İ"yi noktalı bir "i̇"ye çevirdiği için
/// bu harfler elle eşlenir.
pub fn name_key(name: &str) -> String {
    name.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .flat_map(|c| match c {
            'İ' | 'I' | 'ı' => vec!['i'],
            other => other.to_lowercase().collect(),
        })
        .collect()
}

pub(crate) fn random_bytes<const N: usize>() -> [u8; N] {
    let mut b = [0u8; N];
    OsRng.fill_bytes(&mut b);
    b
}

pub(crate) fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn token_hash(state: &AppState, token: &str) -> String {
    hex(&otp::hmac_sha256(state.server_key.as_slice(), token.as_bytes()))
}

fn b64_len_ok(s: &str, min: usize, max: usize) -> bool {
    match B64.decode(s) {
        Ok(v) => v.len() >= min && v.len() <= max,
        Err(_) => false,
    }
}

fn session_cookie(state: &AppState, token: &str, max_age: u64) -> HeaderValue {
    let secure = if state.secure_cookie { "; Secure" } else { "" };
    HeaderValue::from_str(&format!(
        "{COOKIE}={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age={max_age}{secure}"
    ))
    .expect("geçerli çerez")
}

fn read_cookie(headers: &HeaderMap) -> Option<String> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(';'))
        .filter_map(|kv| kv.trim().split_once('='))
        .find(|(k, _)| *k == COOKIE)
        .map(|(_, v)| v.to_string())
}

struct Session {
    hash: String,
    company_id: i64,
    role: String,
    display_name: String,
}

impl Session {
    /// Ana yönetici: şirketi açan, parolayla giren kişi.
    fn is_owner(&self) -> bool {
        self.role == "owner"
    }
    /// Ana yönetici veya onun yetkilendirdiği yönetici.
    fn is_manager(&self) -> bool {
        self.role == "owner" || self.role == "admin"
    }
}

async fn require_session(state: &AppState, headers: &HeaderMap) -> ApiResult<Session> {
    let unauth = || AppError(StatusCode::UNAUTHORIZED, "Oturum bulunamadı veya süresi doldu.");
    let token = read_cookie(headers).ok_or_else(unauth)?;
    let hash = token_hash(state, &token);
    let t = now();
    // Yönetici oturumu kullanıldıkça uzar; kod yenilense de kapanmaz.
    let row = sqlx::query(
        "UPDATE sessions SET last_seen = $2,
                expires_at = CASE WHEN role = 'admin' THEN $3 ELSE expires_at END
         WHERE token_hash = $1 AND expires_at > $2
         RETURNING company_id, role, display_name",
    )
    .bind(&hash)
    .bind(t)
    .bind(t + ADMIN_SESSION_SECS as i64)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(unauth)?;
    Ok(Session { hash, company_id: row.get(0), role: row.get(1), display_name: row.get(2) })
}

async fn require_owner(state: &AppState, headers: &HeaderMap) -> ApiResult<Session> {
    let s = require_session(state, headers).await?;
    if !s.is_owner() {
        return Err(AppError(StatusCode::FORBIDDEN, "Bu işlem yalnızca ana yöneticiye açıktır."));
    }
    Ok(s)
}

async fn require_manager(state: &AppState, headers: &HeaderMap) -> ApiResult<Session> {
    let s = require_session(state, headers).await?;
    if !s.is_manager() {
        return Err(AppError(StatusCode::FORBIDDEN, "Bu işlem yalnızca yöneticilere açıktır."));
    }
    Ok(s)
}

async fn create_session(state: &AppState, company_id: i64, role: &str, display_name: &str) -> ApiResult<(String, u64)> {
    let token = hex(&random_bytes::<32>());
    let hash = token_hash(state, &token);
    let t = otp::now();
    let ttl = if role == "owner" { OWNER_SESSION_SECS } else { STAFF_SESSION_SECS };
    sqlx::query("DELETE FROM sessions WHERE expires_at <= $1").bind(t as i64).execute(&state.db).await?;
    sqlx::query(
        "INSERT INTO sessions (token_hash, company_id, role, display_name, created_at, last_seen, expires_at)
         VALUES ($1, $2, $3, $4, $5, $5, $6)",
    )
    .bind(&hash)
    .bind(company_id)
    .bind(role)
    .bind(display_name)
    .bind(t as i64)
    .bind((t + ttl) as i64)
    .execute(&state.db)
    .await?;
    Ok((token, ttl))
}

async fn argon_hash(secret: String) -> ApiResult<String> {
    tokio::task::spawn_blocking(move || {
        let salt = SaltString::generate(&mut OsRng);
        Argon2::default().hash_password(secret.as_bytes(), &salt).map(|h| h.to_string())
    })
    .await
    .map_err(|_| bad("İşlem başarısız."))?
    .map_err(|_| bad("İşlem başarısız."))
}

pub(crate) async fn argon_verify(secret: String, stored: String) -> bool {
    tokio::task::spawn_blocking(move || {
        PasswordHash::new(&stored)
            .map(|h| Argon2::default().verify_password(secret.as_bytes(), &h).is_ok())
            .unwrap_or(false)
    })
    .await
    .unwrap_or(false)
}

// ---------------------------------------------------------------------------
// Şirket oluşturma ve giriş
// ---------------------------------------------------------------------------

#[derive(Deserialize)]
struct CreateCompany {
    name: String,
    auth_key: String,   // base64, tarayıcıda PBKDF2 ile türetilir
    kdf_salt: String,   // base64
    wrapped_dk: String, // base64, AES-GCM ile sarılmış veri anahtarı
    wrap_iv: String,    // base64
    /// Kale ücretsiz: alan yalnızca eski istemcilerle uyum için (yoksa "ucretsiz").
    #[serde(default)]
    plan: Option<String>,
    period: u64,
}

async fn create_company(State(state): State<AppState>, Json(req): Json<CreateCompany>) -> ApiResult<Response> {
    let name = req.name.trim().to_string();
    let key = name_key(&name);
    if key.chars().count() < 2 || key.chars().count() > 64 {
        return Err(bad("Şirket adı 2–64 karakter olmalıdır."));
    }
    // Kale tamamen ücretsiz: tek plan var. Eski istemcilerin gönderdiği plan adları da kabul edilir.
    let plan = req.plan.as_deref().unwrap_or("ucretsiz");
    if !matches!(plan, "ucretsiz" | "aylik" | "yillik") {
        return Err(bad("Geçersiz plan."));
    }
    if !matches!(req.period, 1800 | 3600) {
        return Err(bad("Kod yenilenme süresi 30 veya 60 dakika olmalıdır."));
    }
    if !b64_len_ok(&req.auth_key, 32, 32)
        || !b64_len_ok(&req.kdf_salt, 16, 64)
        || !b64_len_ok(&req.wrapped_dk, 32, 128)
        || !b64_len_ok(&req.wrap_iv, 12, 12)
    {
        return Err(bad("Şifreleme verileri geçersiz."));
    }
    let exists: Option<i64> = sqlx::query_scalar("SELECT id FROM companies WHERE name_key = $1")
        .bind(&key)
        .fetch_optional(&state.db)
        .await?;
    if exists.is_some() {
        return Err(AppError(StatusCode::CONFLICT, "Bu isimde bir şirket zaten kayıtlı."));
    }

    let auth_hash = argon_hash(req.auth_key).await?;
    let t = otp::now();
    let res: Result<i64, sqlx::Error> = sqlx::query_scalar(
        "INSERT INTO companies (name, name_key, auth_hash, kdf_salt, wrapped_dk, wrap_iv, otp_secret, period, plan, created_at, trial_until)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id",
    )
    .bind(&name)
    .bind(&key)
    .bind(auth_hash)
    .bind(&req.kdf_salt)
    .bind(&req.wrapped_dk)
    .bind(&req.wrap_iv)
    .bind(random_bytes::<32>().to_vec())
    .bind(req.period as i64)
    .bind("ucretsiz")
    .bind(t as i64)
    .bind(0_i64) // deneme süresi yok
    .fetch_one(&state.db)
    .await;
    let company_id = match res {
        Ok(id) => id,
        Err(e) if is_unique_violation(&e) => {
            return Err(AppError(StatusCode::CONFLICT, "Bu isimde bir şirket zaten kayıtlı."))
        }
        Err(e) => return Err(e.into()),
    };

    let (token, ttl) = create_session(&state, company_id, "owner", "Yönetim").await?;
    Ok((
        [(header::SET_COOKIE, session_cookie(&state, &token, ttl))],
        Json(json!({ "ok": true, "company": name })),
    )
        .into_response())
}

#[derive(Deserialize)]
struct SaltQuery {
    name: String,
}

/// Yönetici girişi için PBKDF2 tuzunu döndürür. Kayıtlı olmayan isimler için
/// de deterministik sahte bir tuz döner; böylece hangi şirketlerin var olduğu
/// bu uçtan anlaşılamaz.
async fn company_salt(State(state): State<AppState>, Query(q): Query<SaltQuery>) -> ApiResult<Json<Value>> {
    let key = name_key(&q.name);
    let salt: Option<String> = sqlx::query_scalar("SELECT kdf_salt FROM companies WHERE name_key = $1")
        .bind(&key)
        .fetch_optional(&state.db)
        .await?;
    let salt = salt.unwrap_or_else(|| {
        let fake = otp::hmac_sha256(state.server_key.as_slice(), format!("salt:{key}").as_bytes());
        B64.encode(&fake[..16])
    });
    Ok(Json(json!({ "kdf_salt": salt })))
}

#[derive(Deserialize)]
struct OwnerLogin {
    name: String,
    auth_key: String,
}

async fn login_owner(State(state): State<AppState>, Json(req): Json<OwnerLogin>) -> ApiResult<Response> {
    let key = name_key(&req.name);
    const FAIL: &str = "Şirket adı veya yönetici parolası hatalı.";
    const OWNER_WHO: &str = "Ana yönetici";
    let bkey = bans::key("owner", &key, "-");
    let t = now();
    if let Some(r) = ban_response(bans::status(&state.db, &bkey, t).await?, t) {
        return Ok(r);
    }
    let ckey = format!("owner:{key}");
    if company_blocked(&state.db, &ckey).await? {
        return Err(AppError(StatusCode::TOO_MANY_REQUESTS, "Bu şirkete çok sayıda deneme yapıldı. Birkaç dakika sonra tekrar deneyin."));
    }
    let row = sqlx::query("SELECT id, name, auth_hash, wrapped_dk, wrap_iv FROM companies WHERE name_key = $1")
        .bind(&key)
        .fetch_optional(&state.db)
        .await?;
    let Some(row) = row else {
        return record_bad_attempt(&state, &bkey, "owner", &ckey, None, OWNER_WHO, FAIL).await;
    };
    let (id, name, auth_hash, wrapped_dk, wrap_iv): (i64, String, String, String, String) =
        (row.get(0), row.get(1), row.get(2), row.get(3), row.get(4));
    if !argon_verify(req.auth_key, auth_hash).await {
        return record_bad_attempt(&state, &bkey, "owner", &ckey, Some(id), OWNER_WHO, FAIL).await;
    }
    bans::success(&state.db, &bkey).await?;
    let (token, ttl) = create_session(&state, id, "owner", "Yönetim").await?;
    Ok((
        [(header::SET_COOKIE, session_cookie(&state, &token, ttl))],
        Json(json!({ "ok": true, "company": name, "wrapped_dk": wrapped_dk, "wrap_iv": wrap_iv })),
    )
        .into_response())
}

#[derive(Deserialize)]
struct StaffLogin {
    name: String,
    code: String,
    display_name: String,
}

async fn login_staff(State(state): State<AppState>, Json(req): Json<StaffLogin>) -> ApiResult<Response> {
    let key = name_key(&req.name);
    let display: String = req.display_name.trim().chars().take(48).collect();
    if display.chars().count() < 2 {
        return Err(bad("Lütfen adınızı ve soyadınızı girin."));
    }
    let code_str: String = req.code.chars().filter(|c| !c.is_whitespace()).collect();
    if code_str.len() != 6 || !code_str.chars().all(|c| c.is_ascii_digit()) {
        return Err(bad("Şirket şifresi 6 haneli olmalıdır."));
    }
    let code: u32 = code_str.parse().map_err(|_| bad("Şirket şifresi 6 haneli olmalıdır."))?;

    let bkey = bans::key("staff", &key, &name_key(&display));
    let t = now();
    if let Some(r) = ban_response(bans::status(&state.db, &bkey, t).await?, t) {
        return Ok(r);
    }
    if company_blocked(&state.db, &key).await? {
        return Err(AppError(StatusCode::TOO_MANY_REQUESTS, "Bu şirkete çok sayıda deneme yapıldı. Birkaç dakika sonra tekrar deneyin."));
    }
    let row = sqlx::query("SELECT id, name, otp_secret, period FROM companies WHERE name_key = $1")
        .bind(&key)
        .fetch_optional(&state.db)
        .await?;
    let ok = match &row {
        Some(r) => otp::verify(&r.get::<Vec<u8>, _>(2), r.get::<i64, _>(3) as u64, code),
        None => false,
    };
    if !ok {
        let company_id = row.as_ref().map(|r| r.get::<i64, _>(0));
        return record_bad_attempt(&state, &bkey, "staff", &key, company_id, &display, "Şirket adı veya şirket şifresi hatalı.").await;
    }
    let row = row.unwrap();
    let (id, name): (i64, String) = (row.get(0), row.get(1));
    bans::success(&state.db, &bkey).await?;
    let (token, ttl) = create_session(&state, id, "staff", &display).await?;
    Ok((
        [(header::SET_COOKIE, session_cookie(&state, &token, ttl))],
        Json(json!({ "ok": true, "company": name })),
    )
        .into_response())
}

async fn logout(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Response> {
    if let Some(token) = read_cookie(&headers) {
        let hash = token_hash(&state, &token);
        sqlx::query("DELETE FROM sessions WHERE token_hash = $1").bind(hash).execute(&state.db).await?;
    }
    Ok(([(header::SET_COOKIE, session_cookie(&state, "", 0))], Json(json!({ "ok": true }))).into_response())
}

async fn me(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Json<Value>> {
    let s = require_session(&state, &headers).await?;
    let r = sqlx::query("SELECT name, period, plan, trial_until FROM companies WHERE id = $1")
        .bind(s.company_id)
        .fetch_one(&state.db)
        .await?;
    let mut v = json!({
        "role": s.role,
        "display_name": s.display_name,
        "company": r.get::<String, _>(0),
        "period": r.get::<i64, _>(1),
    });
    if s.is_owner() {
        v["plan"] = json!(r.get::<String, _>(2));
        v["trial_until"] = json!(r.get::<i64, _>(3));
    }
    Ok(Json(v))
}

// ---------------------------------------------------------------------------
// Yönetici: kod, ayarlar, oturumlar
// ---------------------------------------------------------------------------

async fn current_code(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Json<Value>> {
    let s = require_manager(&state, &headers).await?;
    let r = sqlx::query("SELECT otp_secret, period FROM companies WHERE id = $1")
        .bind(s.company_id)
        .fetch_one(&state.db)
        .await?;
    let (secret, period): (Vec<u8>, i64) = (r.get(0), r.get(1));
    let period = period as u64;
    Ok(Json(json!({
        "code": format!("{:06}", otp::current_code(&secret, period)),
        "period": period,
        "remaining": otp::seconds_remaining(period),
    })))
}

#[derive(Deserialize)]
struct Settings {
    period: Option<u64>,
    rotate_secret: Option<bool>,
}

async fn update_settings(State(state): State<AppState>, headers: HeaderMap, Json(req): Json<Settings>) -> ApiResult<Json<Value>> {
    // Şifreyi hemen yenilemek (sızma şüphesi) her yöneticiye açık; yenilenme sıklığı ana yöneticide.
    let s = require_manager(&state, &headers).await?;
    if req.period.is_some() && !s.is_owner() {
        return Err(AppError(StatusCode::FORBIDDEN, "Yenilenme sıklığını yalnızca ana yönetici değiştirebilir."));
    }
    if let Some(p) = req.period {
        if !matches!(p, 1800 | 3600) {
            return Err(bad("Kod yenilenme süresi 30 veya 60 dakika olmalıdır."));
        }
        sqlx::query("UPDATE companies SET period = $1 WHERE id = $2").bind(p as i64).bind(s.company_id).execute(&state.db).await?;
    }
    if req.rotate_secret == Some(true) {
        // Kod sırrını yenile: o anki kod derhal geçersiz olur.
        sqlx::query("UPDATE companies SET otp_secret = $1 WHERE id = $2")
            .bind(random_bytes::<32>().to_vec())
            .bind(s.company_id)
            .execute(&state.db)
            .await?;
    }
    Ok(Json(json!({ "ok": true })))
}

/// Şirketin engellenen hesapları (yöneticiler görür).
async fn list_bans(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Json<Value>> {
    let s = require_manager(&state, &headers).await?;
    let rows = sqlx::query(
        "SELECT id, kind, who, level, banned_until, last_fail FROM bans
         WHERE company_id = $1 AND (banned_until = -1 OR banned_until > $2)
         ORDER BY last_fail DESC",
    )
    .bind(s.company_id)
    .bind(now())
    .fetch_all(&state.db)
    .await?;
    let bans: Vec<Value> = rows
        .iter()
        .map(|r| {
            let until: i64 = r.get(4);
            json!({
                "id": r.get::<i64, _>(0),
                "kind": r.get::<String, _>(1),
                "who": r.get::<String, _>(2),
                "level": r.get::<i64, _>(3),
                "permanent": until == bans::PERMANENT,
                "banned_until": until,
                "last_fail": r.get::<i64, _>(5),
            })
        })
        .collect();
    Ok(Json(json!({ "bans": bans })))
}

/// Engeli kaldırır ve ceza seviyesini sıfırlar. Her yönetici kaldırabilir; ana yönetici girişi
/// kilitlenmişse (başkası bilerek kilitlemiş olabilir) yöneticiler de açabilsin diye.
async fn unban(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<i64>) -> ApiResult<Json<Value>> {
    let s = require_manager(&state, &headers).await?;
    let n = sqlx::query("DELETE FROM bans WHERE id = $1 AND company_id = $2")
        .bind(id)
        .bind(s.company_id)
        .execute(&state.db)
        .await?
        .rows_affected();
    if n == 0 {
        return Err(AppError(StatusCode::NOT_FOUND, "Engel bulunamadı."));
    }
    Ok(Json(json!({ "ok": true })))
}

/// Oturumun dışarıya gösterilen kimliği: token'ın HMAC'inden türetilir, token'ı açığa çıkarmaz.
fn public_id(hash: &str) -> &str {
    &hash[..16]
}

async fn list_sessions(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Json<Value>> {
    let s = require_manager(&state, &headers).await?;
    let rows = sqlx::query(
        "SELECT token_hash, display_name, role, created_at, last_seen FROM sessions
         WHERE company_id = $1 AND role IN ('staff', 'admin') AND expires_at > $2
         ORDER BY (role = 'admin') DESC, last_seen DESC",
    )
    .bind(s.company_id)
    .bind(now())
    .fetch_all(&state.db)
    .await?;
    let sessions: Vec<Value> = rows
        .iter()
        .map(|r| {
            let hash: String = r.get(0);
            json!({
                "id": public_id(&hash),
                "display_name": r.get::<String, _>(1),
                "role": r.get::<String, _>(2),
                "created_at": r.get::<i64, _>(3),
                "last_seen": r.get::<i64, _>(4),
                "me": hash == s.hash,
            })
        })
        .collect();
    Ok(Json(json!({ "sessions": sessions })))
}

/// "Tüm personeli çıkar": yalnızca personel oturumlarını kapatır, yöneticilere dokunmaz.
async fn revoke_sessions(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Json<Value>> {
    let s = require_manager(&state, &headers).await?;
    let n = sqlx::query("DELETE FROM sessions WHERE company_id = $1 AND role = 'staff'")
        .bind(s.company_id)
        .execute(&state.db)
        .await?
        .rows_affected();
    Ok(Json(json!({ "ok": true, "revoked": n })))
}

async fn find_session(state: &AppState, company_id: i64, id: &str) -> ApiResult<(String, String, String)> {
    let not_found = || AppError(StatusCode::NOT_FOUND, "Oturum bulunamadı.");
    if id.len() != 16 || !id.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(not_found());
    }
    let r = sqlx::query(
        "SELECT token_hash, role, display_name FROM sessions
         WHERE company_id = $1 AND substr(token_hash, 1, 16) = $2 AND expires_at > $3",
    )
    .bind(company_id)
    .bind(id)
    .bind(now())
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(not_found)?;
    Ok((r.get(0), r.get(1), r.get(2)))
}

/// Ana yönetici, kanaldaki bir personeli yönetici yapar. Yetki o kişinin bu cihazdaki
/// oturumuna verilir; böylece şifreyi duyan başka biri aynı adla girip yönetici olamaz.
async fn promote_session(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    let s = require_owner(&state, &headers).await?;
    let (hash, role, _) = find_session(&state, s.company_id, &id).await?;
    if role != "staff" && role != "admin" {
        return Err(bad("Bu oturumun yetkisi değiştirilemez."));
    }
    sqlx::query("UPDATE sessions SET role = 'admin', expires_at = $1 WHERE token_hash = $2")
        .bind(now() + ADMIN_SESSION_SECS as i64)
        .bind(hash)
        .execute(&state.db)
        .await?;
    Ok(Json(json!({ "ok": true })))
}

/// Yöneticilik yetkisini geri alır; kişi normal personel olarak kanalda kalır.
async fn demote_session(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    let s = require_owner(&state, &headers).await?;
    let (hash, role, _) = find_session(&state, s.company_id, &id).await?;
    if role != "admin" {
        return Err(bad("Bu kişi zaten yönetici değil."));
    }
    sqlx::query("UPDATE sessions SET role = 'staff', expires_at = LEAST(expires_at, $1) WHERE token_hash = $2")
        .bind(now() + STAFF_SESSION_SECS as i64)
        .bind(hash)
        .execute(&state.db)
        .await?;
    Ok(Json(json!({ "ok": true })))
}

/// Tek bir kişiyi kanaldan çıkarır. Yöneticiler personeli, ana yönetici herkesi çıkarabilir.
async fn kick_session(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    let s = require_manager(&state, &headers).await?;
    let (hash, role, _) = find_session(&state, s.company_id, &id).await?;
    if role == "owner" || (role == "admin" && !s.is_owner()) {
        return Err(AppError(StatusCode::FORBIDDEN, "Yöneticileri yalnızca ana yönetici çıkarabilir."));
    }
    sqlx::query("DELETE FROM sessions WHERE token_hash = $1").bind(hash).execute(&state.db).await?;
    Ok(Json(json!({ "ok": true })))
}

/// "Şifre sızdı": şirket şifresini anında yeniler ve herkesi kanaldan çıkarır.
/// Ana yönetici basarsa diğer yöneticiler de çıkar; yönetici basarsa personel çıkar
/// (yöneticileri yalnızca ana yönetici çıkarabilir). Basan kişi kanalda kalır.
async fn lockdown(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Json<Value>> {
    let s = require_manager(&state, &headers).await?;
    let mut tx = state.db.begin().await?;
    sqlx::query("UPDATE companies SET otp_secret = $1 WHERE id = $2")
        .bind(random_bytes::<32>().to_vec())
        .bind(s.company_id)
        .execute(&mut *tx)
        .await?;
    let roles: &[&str] = if s.is_owner() { &["staff", "admin"] } else { &["staff"] };
    let n = sqlx::query("DELETE FROM sessions WHERE company_id = $1 AND role = ANY($2) AND token_hash <> $3")
        .bind(s.company_id)
        .bind(roles)
        .bind(&s.hash)
        .execute(&mut *tx)
        .await?
        .rows_affected();
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "revoked": n })))
}

#[derive(Deserialize)]
struct BanReq {
    /// Saniye; -1 kalıcı. İzin verilenler: 1 saat, 1 gün, 1 hafta, kalıcı.
    duration: i64,
}

/// Kişiyi kanaldan çıkarır ve hesabını (şirket + ad) engeller. Aynı adla açık başka
/// oturumları da kapanır. Engeli her yönetici "Engellenen hesaplar"dan kaldırabilir.
async fn ban_session(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<BanReq>,
) -> ApiResult<Json<Value>> {
    if !matches!(req.duration, 3600 | 86400 | 604800 | bans::PERMANENT) {
        return Err(bad("Geçersiz engel süresi."));
    }
    let s = require_manager(&state, &headers).await?;
    let (hash, role, display) = find_session(&state, s.company_id, &id).await?;
    if role == "owner" || (role == "admin" && !s.is_owner()) {
        return Err(AppError(StatusCode::FORBIDDEN, "Yöneticileri yalnızca ana yönetici engelleyebilir."));
    }
    let company_name: String = sqlx::query_scalar("SELECT name FROM companies WHERE id = $1")
        .bind(s.company_id)
        .fetch_one(&state.db)
        .await?;
    let who = name_key(&display);
    let t = now();
    let until = if req.duration == bans::PERMANENT { bans::PERMANENT } else { t + req.duration };
    bans::manual(&state.db, &bans::key("staff", &name_key(&company_name), &who), s.company_id, &display, until, t).await?;

    // Aynı adla açık tüm personel oturumları (yönetici ise yalnızca hedef oturum)
    let rows = sqlx::query("SELECT token_hash, display_name, role FROM sessions WHERE company_id = $1")
        .bind(s.company_id)
        .fetch_all(&state.db)
        .await?;
    let victims: Vec<String> = rows
        .iter()
        .map(|r| (r.get::<String, _>(0), r.get::<String, _>(1), r.get::<String, _>(2)))
        .filter(|(h, d, r)| *h == hash || (r == "staff" && name_key(d) == who))
        .map(|(h, _, _)| h)
        .collect();
    sqlx::query("DELETE FROM sessions WHERE token_hash = ANY($1)").bind(&victims).execute(&state.db).await?;
    Ok(Json(json!({ "ok": true, "closed": victims.len() })))
}

// ---------------------------------------------------------------------------
// Şifreli içerik (duyuru / toplantı / veri)
// ---------------------------------------------------------------------------

#[derive(Deserialize)]
struct ItemsQuery {
    kind: Option<String>,
}

async fn list_items(State(state): State<AppState>, headers: HeaderMap, Query(q): Query<ItemsQuery>) -> ApiResult<Json<Value>> {
    let s = require_session(&state, &headers).await?;
    let reader = name_key(&s.display_name);
    let rows = sqlx::query(
        "SELECT i.id, i.kind, i.iv, i.ct, i.author, i.created_at,
                (SELECT COUNT(*) FROM acks a WHERE a.item_id = i.id),
                EXISTS(SELECT 1 FROM acks a WHERE a.item_id = i.id AND a.reader = $3)
         FROM items i
         WHERE i.company_id = $1 AND ($2::text IS NULL OR i.kind = $2)
         ORDER BY i.created_at DESC, i.id DESC LIMIT 500",
    )
    .bind(s.company_id)
    .bind(q.kind)
    .bind(reader)
    .fetch_all(&state.db)
    .await?;
    let items: Vec<Value> = rows
        .iter()
        .map(|r| {
            json!({
                "id": r.get::<i64, _>(0),
                "kind": r.get::<String, _>(1),
                "iv": r.get::<String, _>(2),
                "ct": r.get::<String, _>(3),
                "author": r.get::<String, _>(4),
                "created_at": r.get::<i64, _>(5),
                "reads": r.get::<i64, _>(6),
                "read_by_me": r.get::<bool, _>(7),
            })
        })
        .collect();
    Ok(Json(json!({ "items": items })))
}

#[derive(Deserialize)]
struct NewItem {
    kind: String,
    iv: String,
    ct: String,
}

async fn create_item(State(state): State<AppState>, headers: HeaderMap, Json(req): Json<NewItem>) -> ApiResult<Json<Value>> {
    let s = require_manager(&state, &headers).await?;
    if !KINDS.contains(&req.kind.as_str()) {
        return Err(bad("Geçersiz içerik türü."));
    }
    if !b64_len_ok(&req.iv, 12, 12) || req.ct.len() > MAX_CT_LEN || !b64_len_ok(&req.ct, 17, MAX_CT_LEN) {
        return Err(bad("Şifreli içerik geçersiz veya çok büyük."));
    }
    let id: i64 = sqlx::query_scalar(
        "INSERT INTO items (company_id, kind, iv, ct, author, created_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
    )
    .bind(s.company_id)
    .bind(&req.kind)
    .bind(&req.iv)
    .bind(&req.ct)
    .bind(&s.display_name)
    .bind(now())
    .fetch_one(&state.db)
    .await?;
    Ok(Json(json!({ "ok": true, "id": id })))
}

async fn delete_item(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<i64>) -> ApiResult<Json<Value>> {
    let s = require_manager(&state, &headers).await?;
    let n = sqlx::query("DELETE FROM items WHERE id = $1 AND company_id = $2")
        .bind(id)
        .bind(s.company_id)
        .execute(&state.db)
        .await?
        .rows_affected();
    if n == 0 {
        return Err(AppError(StatusCode::NOT_FOUND, "İçerik bulunamadı."));
    }
    Ok(Json(json!({ "ok": true })))
}

async fn ack_item(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<i64>) -> ApiResult<Json<Value>> {
    let s = require_session(&state, &headers).await?;
    let owned: Option<i64> = sqlx::query_scalar("SELECT id FROM items WHERE id = $1 AND company_id = $2")
        .bind(id)
        .bind(s.company_id)
        .fetch_optional(&state.db)
        .await?;
    if owned.is_none() {
        return Err(AppError(StatusCode::NOT_FOUND, "İçerik bulunamadı."));
    }
    if !s.is_manager() {
        sqlx::query("INSERT INTO acks (item_id, reader) VALUES ($1, $2) ON CONFLICT DO NOTHING")
            .bind(id)
            .bind(name_key(&s.display_name))
            .execute(&state.db)
            .await?;
    }
    Ok(Json(json!({ "ok": true })))
}

// ---------------------------------------------------------------------------
// Mesajlar: herkes yazar, herkes yanıtlar; içerik şirket anahtarıyla şifreli
// ---------------------------------------------------------------------------

const MAX_MSG_CT: usize = 64 * 1024;
const MSG_PER_MINUTE: i64 = 20;

async fn list_messages(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Json<Value>> {
    let s = require_session(&state, &headers).await?;
    // Son 300 konuşma ve bunların tüm yanıtları
    let rows = sqlx::query(
        "WITH roots AS (SELECT id FROM messages WHERE company_id = $1 AND parent_id IS NULL ORDER BY id DESC LIMIT 300)
         SELECT id, parent_id, iv, ct, author, author_role, author_sess, created_at FROM messages
         WHERE company_id = $1 AND (id IN (SELECT id FROM roots) OR parent_id IN (SELECT id FROM roots))
         ORDER BY id",
    )
    .bind(s.company_id)
    .fetch_all(&state.db)
    .await?;
    let messages: Vec<Value> = rows
        .iter()
        .map(|r| {
            json!({
                "id": r.get::<i64, _>(0),
                "parent_id": r.get::<Option<i64>, _>(1),
                "iv": r.get::<String, _>(2),
                "ct": r.get::<String, _>(3),
                "author": r.get::<String, _>(4),
                "author_role": r.get::<String, _>(5),
                "mine": r.get::<String, _>(6) == s.hash,
                "created_at": r.get::<i64, _>(7),
            })
        })
        .collect();
    Ok(Json(json!({ "messages": messages })))
}

#[derive(Deserialize)]
struct NewMessage {
    iv: String,
    ct: String,
    parent_id: Option<i64>,
}

async fn create_message(State(state): State<AppState>, headers: HeaderMap, Json(req): Json<NewMessage>) -> ApiResult<Json<Value>> {
    let s = require_session(&state, &headers).await?;
    if !b64_len_ok(&req.iv, 12, 12) || req.ct.len() > MAX_MSG_CT || !b64_len_ok(&req.ct, 17, MAX_MSG_CT) {
        return Err(bad("Mesaj geçersiz veya çok uzun."));
    }
    // Sel koruması: oturum başına dakikada en fazla 20 mesaj
    if rate_hit(&state.db, &format!("msg:{}", s.hash), 60).await? > MSG_PER_MINUTE {
        return Err(AppError(StatusCode::TOO_MANY_REQUESTS, "Çok hızlı mesaj gönderiyorsunuz. Biraz bekleyip tekrar deneyin."));
    }
    if let Some(pid) = req.parent_id {
        // Yanıt, aynı şirketteki bir konuşmanın ilk mesajına verilir
        let root: Option<Option<i64>> = sqlx::query_scalar("SELECT parent_id FROM messages WHERE id = $1 AND company_id = $2")
            .bind(pid)
            .bind(s.company_id)
            .fetch_optional(&state.db)
            .await?;
        match root {
            None => return Err(AppError(StatusCode::NOT_FOUND, "Yanıtlanan mesaj bulunamadı.")),
            Some(Some(_)) => return Err(bad("Yanıtlar konuşmanın ilk mesajına verilir.")),
            Some(None) => {}
        }
    }
    let id: i64 = sqlx::query_scalar(
        "INSERT INTO messages (company_id, parent_id, iv, ct, author, author_role, author_sess, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id",
    )
    .bind(s.company_id)
    .bind(req.parent_id)
    .bind(&req.iv)
    .bind(&req.ct)
    .bind(&s.display_name)
    .bind(&s.role)
    .bind(&s.hash)
    .bind(now())
    .fetch_one(&state.db)
    .await?;
    Ok(Json(json!({ "ok": true, "id": id })))
}

/// Kişi kendi mesajını (bu cihazdaki oturumundan) silebilir; yöneticiler her mesajı silebilir.
/// Konuşmanın ilk mesajı silinirse yanıtları da silinir.
async fn delete_message(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<i64>) -> ApiResult<Json<Value>> {
    let s = require_session(&state, &headers).await?;
    let owner: Option<String> = sqlx::query_scalar("SELECT author_sess FROM messages WHERE id = $1 AND company_id = $2")
        .bind(id)
        .bind(s.company_id)
        .fetch_optional(&state.db)
        .await?;
    let owner = owner.ok_or(AppError(StatusCode::NOT_FOUND, "Mesaj bulunamadı."))?;
    if owner != s.hash && !s.is_manager() {
        return Err(AppError(StatusCode::FORBIDDEN, "Yalnızca kendi mesajınızı silebilirsiniz."));
    }
    sqlx::query("DELETE FROM messages WHERE (id = $1 OR parent_id = $1) AND company_id = $2")
        .bind(id)
        .bind(s.company_id)
        .execute(&state.db)
        .await?;
    Ok(Json(json!({ "ok": true })))
}

// ---------------------------------------------------------------------------
// Başlatma
// ---------------------------------------------------------------------------

/// Oturum token'larını karmalamak için gizli anahtar. KALE_SERVER_KEY (64 hex) verilmişse o,
/// yoksa ilk açılışta rastgele üretilip veritabanında saklanır (sunucusuz kopyalar ortak kullanır).
async fn load_server_key(db: &PgPool) -> sqlx::Result<[u8; 32]> {
    if let Ok(h) = std::env::var("KALE_SERVER_KEY") {
        let bytes: Vec<u8> = (0..h.len())
            .step_by(2)
            .filter_map(|i| h.get(i..i + 2).and_then(|x| u8::from_str_radix(x, 16).ok()))
            .collect();
        if bytes.len() == 32 {
            let mut k = [0u8; 32];
            k.copy_from_slice(&bytes);
            return Ok(k);
        }
        eprintln!("uyarı: KALE_SERVER_KEY 64 hex karakter olmalı; veritabanındaki anahtar kullanılıyor");
    }
    sqlx::query("INSERT INTO kv (key, value) VALUES ('server_key', $1) ON CONFLICT (key) DO NOTHING")
        .bind(random_bytes::<32>().to_vec())
        .execute(db)
        .await?;
    let v: Vec<u8> = sqlx::query_scalar("SELECT value FROM kv WHERE key = 'server_key'").fetch_one(db).await?;
    let mut k = [0u8; 32];
    k.copy_from_slice(&v[..32]);
    Ok(k)
}

/// Ad eşleştirme kuralı değiştiğinde var olan şirketlerin anahtarlarını yeniden hesaplar.
async fn migrate_name_keys(db: &PgPool) -> sqlx::Result<()> {
    let rows = sqlx::query("SELECT id, name, name_key FROM companies").fetch_all(db).await?;
    for r in rows {
        let (id, name, old): (i64, String, String) = (r.get(0), r.get(1), r.get(2));
        let new = name_key(&name);
        if new != old {
            if let Err(e) = sqlx::query("UPDATE companies SET name_key = $1 WHERE id = $2").bind(&new).bind(id).execute(db).await {
                eprintln!("uyarı: '{name}' adı yeni kurala taşınamadı (aynı adlı başka şirket var): {e}");
            }
        }
    }
    Ok(())
}

/// /api altındaki uçlar (yollar "/api" ile başlar).
/// Parolanın argon2 özetini üretir (test kapısı parolasını değiştirmek için).
pub fn argon_hash_sync(secret: &str) -> String {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default().hash_password(secret.as_bytes(), &salt).expect("özet").to_string()
}

pub fn api_router(state: AppState) -> Router {
    let gate_state = state.clone();
    let api = Router::new()
        .route("/test-kapisi", get(kapi::durum).post(kapi::gir))
        .route("/companies", post(create_company))
        .route("/companies/salt", get(company_salt))
        .route("/login/owner", post(login_owner))
        .route("/login/staff", post(login_staff))
        .route("/logout", post(logout))
        .route("/me", get(me))
        .route("/code", get(current_code))
        .route("/settings", put(update_settings))
        .route("/sessions", get(list_sessions))
        .route("/sessions/revoke", post(revoke_sessions))
        .route("/sessions/lockdown", post(lockdown))
        .route("/sessions/{id}/ban", post(ban_session))
        .route("/sessions/{id}", delete(kick_session))
        .route("/bans", get(list_bans))
        .route("/bans/{id}", delete(unban))
        .route("/sessions/{id}/promote", post(promote_session))
        .route("/sessions/{id}/demote", post(demote_session))
        .route("/items", get(list_items).post(create_item))
        .route("/items/{id}", delete(delete_item))
        .route("/items/{id}/ack", post(ack_item))
        .route("/messages", get(list_messages).post(create_message))
        .route("/messages/{id}", delete(delete_message))
        .layer(SetResponseHeaderLayer::overriding(header::CACHE_CONTROL, HeaderValue::from_static("no-store")))
        .with_state(state);
    Router::new()
        .nest("/api", api)
        .layer(axum::middleware::from_fn_with_state(gate_state, kapi::denetle))
}

#[cfg(test)]
mod name_tests {
    use super::name_key;
    #[test]
    fn turkish_i_variants_match() {
        assert_eq!(name_key("SONNET İKİ LTD."), name_key("Sonnet İki Ltd."));
        assert_eq!(name_key("Sonnet IKI Ltd."), name_key("sonnet ıkı ltd."));
        assert_eq!(name_key("  deneme   KİŞİ "), "deneme kişi");
        assert_eq!(name_key("Test A.Ş."), "test a.ş.");
        assert_eq!(name_key("ÇAĞLAR ÖZÜŞ"), "çağlar özüş");
    }
}
