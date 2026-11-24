//! Kale — şirket içi, uçtan uca şifreli iletişim platformu.
//!
//! Sunucu hiçbir zaman düz metin şirket verisi görmez: duyurular, toplantılar ve
//! kayıtlar tarayıcıda AES-256-GCM ile şifrelenir, buraya yalnızca şifreli hâli
//! gelir. Şifre çözme anahtarı sunucuya asla gönderilmez.

mod bans;
mod db;
mod otp;

use std::{
    collections::HashMap,
    net::SocketAddr,
    path::PathBuf,
    sync::{Arc, Mutex},
};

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
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};
use tower_http::{services::ServeDir, set_header::SetResponseHeaderLayer};

const COOKIE: &str = "kale_sid";
const STAFF_SESSION_SECS: u64 = 12 * 3600;
const OWNER_SESSION_SECS: u64 = 7 * 24 * 3600;
/// Yöneticilerin oturumu kullandıkça uzar: 90 gün hiç girmezse kapanır.
const ADMIN_SESSION_SECS: u64 = 90 * 24 * 3600;
const TRIAL_SECS: u64 = 14 * 24 * 3600;
const MAX_CT_LEN: usize = 512 * 1024;
const KINDS: [&str; 3] = ["duyuru", "toplanti", "veri"];

// ---------------------------------------------------------------------------
// Durum ve hata tipi
// ---------------------------------------------------------------------------

#[derive(Clone)]
struct AppState {
    msg_rate: Arc<Mutex<HashMap<String, (u64, u32)>>>, // oturum -> (dakika, mesaj sayısı)
    db: Arc<Mutex<Connection>>,
    server_key: Arc<[u8; 32]>,
    limiter: Arc<Mutex<Limiter>>,
    secure_cookie: bool,
}

struct AppError(StatusCode, &'static str);

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        (self.0, Json(json!({ "error": self.1 }))).into_response()
    }
}

impl From<rusqlite::Error> for AppError {
    fn from(e: rusqlite::Error) -> Self {
        eprintln!("veritabanı hatası: {e}");
        AppError(StatusCode::INTERNAL_SERVER_ERROR, "Sunucu hatası, lütfen tekrar deneyin.")
    }
}

type ApiResult<T> = Result<T, AppError>;

fn bad(msg: &'static str) -> AppError {
    AppError(StatusCode::BAD_REQUEST, msg)
}

// ---------------------------------------------------------------------------
// Kaba kuvvet koruması
//  - Hesap bazında kademeli engel: bans.rs (kalıcı, veritabanında)
//  - Şirket genelinde kısa süreli tavan: farklı adlarla art arda denemelere karşı
// ---------------------------------------------------------------------------

#[derive(Default)]
struct Limiter {
    hits: HashMap<String, (u64, u32)>, // şirket -> (pencere başlangıcı, sayaç)
}

const LIMIT_WINDOW: u64 = 300;
const LIMIT_PER_COMPANY: u32 = 40;

impl Limiter {
    fn blocked(&mut self, company: &str) -> bool {
        let now = otp::now();
        matches!(self.hits.get(company), Some(&(start, n)) if now - start < LIMIT_WINDOW && n >= LIMIT_PER_COMPANY)
    }
    fn record_failure(&mut self, company: &str) {
        let now = otp::now();
        let e = self.hits.entry(company.to_string()).or_insert((now, 0));
        if now - e.0 >= LIMIT_WINDOW {
            *e = (now, 0);
        }
        e.1 += 1;
        if self.hits.len() > 100_000 {
            self.hits.retain(|_, (s, _)| now - *s < LIMIT_WINDOW);
        }
    }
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
fn record_bad_attempt(
    state: &AppState,
    bkey: &str,
    kind: &str,
    company_key: &str,
    company_id: Option<i64>,
    who: &str,
    base_msg: &str,
) -> ApiResult<Response> {
    state.limiter.lock().unwrap().record_failure(company_key);
    let now = otp::now() as i64;
    let (st, left) = bans::fail(&state.db.lock().unwrap(), bkey, kind, company_id, who, now)?;
    if let Some(r) = ban_response(st, now) {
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
fn name_key(name: &str) -> String {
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

fn random_bytes<const N: usize>() -> [u8; N] {
    let mut b = [0u8; N];
    OsRng.fill_bytes(&mut b);
    b
}

fn hex(b: &[u8]) -> String {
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

fn require_session(state: &AppState, headers: &HeaderMap) -> ApiResult<Session> {
    let unauth = AppError(StatusCode::UNAUTHORIZED, "Oturum bulunamadı veya süresi doldu.");
    let token = read_cookie(headers).ok_or(AppError(unauth.0, unauth.1))?;
    let hash = token_hash(state, &token);
    let now = otp::now() as i64;
    let conn = state.db.lock().unwrap();
    let row = conn
        .query_row(
            "SELECT company_id, role, display_name FROM sessions WHERE token_hash = ?1 AND expires_at > ?2",
            params![hash, now],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?)),
        )
        .optional()?;
    let (company_id, role, display_name) = row.ok_or(unauth)?;
    if role == "admin" {
        // Yönetici oturumu kullanıldıkça uzar; kod yenilense de kapanmaz.
        conn.execute(
            "UPDATE sessions SET last_seen = ?1, expires_at = ?2 WHERE token_hash = ?3",
            params![now, now + ADMIN_SESSION_SECS as i64, hash],
        )?;
    } else {
        conn.execute("UPDATE sessions SET last_seen = ?1 WHERE token_hash = ?2", params![now, hash])?;
    }
    Ok(Session { hash, company_id, role, display_name })
}

fn require_owner(state: &AppState, headers: &HeaderMap) -> ApiResult<Session> {
    let s = require_session(state, headers)?;
    if !s.is_owner() {
        return Err(AppError(StatusCode::FORBIDDEN, "Bu işlem yalnızca ana yöneticiye açıktır."));
    }
    Ok(s)
}

fn require_manager(state: &AppState, headers: &HeaderMap) -> ApiResult<Session> {
    let s = require_session(state, headers)?;
    if !s.is_manager() {
        return Err(AppError(StatusCode::FORBIDDEN, "Bu işlem yalnızca yöneticilere açıktır."));
    }
    Ok(s)
}

fn create_session(
    state: &AppState,
    company_id: i64,
    role: &str,
    display_name: &str,
) -> ApiResult<(String, u64)> {
    let token = hex(&random_bytes::<32>());
    let hash = token_hash(state, &token);
    let now = otp::now();
    let ttl = if role == "owner" { OWNER_SESSION_SECS } else { STAFF_SESSION_SECS };
    let conn = state.db.lock().unwrap();
    conn.execute("DELETE FROM sessions WHERE expires_at <= ?1", params![now as i64])?;
    conn.execute(
        "INSERT INTO sessions (token_hash, company_id, role, display_name, created_at, last_seen, expires_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6)",
        params![hash, company_id, role, display_name, now as i64, (now + ttl) as i64],
    )?;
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

async fn argon_verify(secret: String, stored: String) -> bool {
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
    plan: String,
    period: u64,
}

async fn create_company(
    State(state): State<AppState>,
    Json(req): Json<CreateCompany>,
) -> ApiResult<Response> {
    let name = req.name.trim().to_string();
    let key = name_key(&name);
    if key.chars().count() < 2 || key.chars().count() > 64 {
        return Err(bad("Şirket adı 2–64 karakter olmalıdır."));
    }
    if !matches!(req.plan.as_str(), "aylik" | "yillik") {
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

    {
        let conn = state.db.lock().unwrap();
        let exists: bool = conn
            .query_row("SELECT 1 FROM companies WHERE name_key = ?1", params![key], |_| Ok(true))
            .optional()?
            .unwrap_or(false);
        if exists {
            return Err(AppError(StatusCode::CONFLICT, "Bu isimde bir şirket zaten kayıtlı."));
        }
    }

    let auth_hash = argon_hash(req.auth_key).await?;
    let otp_secret = random_bytes::<32>();
    let now = otp::now();
    let company_id = {
        let conn = state.db.lock().unwrap();
        let res = conn.execute(
            "INSERT INTO companies (name, name_key, auth_hash, kdf_salt, wrapped_dk, wrap_iv, otp_secret, period, plan, created_at, trial_until)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![
                name, key, auth_hash, req.kdf_salt, req.wrapped_dk, req.wrap_iv,
                otp_secret.to_vec(), req.period as i64, req.plan, now as i64, (now + TRIAL_SECS) as i64
            ],
        );
        match res {
            Ok(_) => conn.last_insert_rowid(),
            Err(rusqlite::Error::SqliteFailure(e, _))
                if e.code == rusqlite::ErrorCode::ConstraintViolation =>
            {
                return Err(AppError(StatusCode::CONFLICT, "Bu isimde bir şirket zaten kayıtlı."));
            }
            Err(e) => return Err(e.into()),
        }
    };

    let (token, ttl) = create_session(&state, company_id, "owner", "Yönetim")?;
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
async fn company_salt(
    State(state): State<AppState>,
    Query(q): Query<SaltQuery>,
) -> ApiResult<Json<Value>> {
    let key = name_key(&q.name);
    let conn = state.db.lock().unwrap();
    let salt: Option<String> = conn
        .query_row("SELECT kdf_salt FROM companies WHERE name_key = ?1", params![key], |r| r.get(0))
        .optional()?;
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

async fn login_owner(
    State(state): State<AppState>,
    Json(req): Json<OwnerLogin>,
) -> ApiResult<Response> {
    let key = name_key(&req.name);
    const FAIL: &str = "Şirket adı veya yönetici parolası hatalı.";
    const OWNER_WHO: &str = "Ana yönetici";
    let bkey = bans::key("owner", &key, "-");
    let now = otp::now() as i64;
    if let Some(r) = ban_response(bans::status(&state.db.lock().unwrap(), &bkey, now)?, now) {
        return Ok(r);
    }
    if state.limiter.lock().unwrap().blocked(&format!("owner:{key}")) {
        return Err(AppError(StatusCode::TOO_MANY_REQUESTS, "Bu şirkete çok sayıda deneme yapıldı. Birkaç dakika sonra tekrar deneyin."));
    }
    let row = {
        let conn = state.db.lock().unwrap();
        conn.query_row(
            "SELECT id, name, auth_hash, wrapped_dk, wrap_iv FROM companies WHERE name_key = ?1",
            params![key],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?, r.get::<_, String>(4)?)),
        )
        .optional()?
    };
    let Some((id, name, auth_hash, wrapped_dk, wrap_iv)) = row else {
        return record_bad_attempt(&state, &bkey, "owner", &format!("owner:{key}"), None, OWNER_WHO, FAIL);
    };
    if !argon_verify(req.auth_key, auth_hash).await {
        return record_bad_attempt(&state, &bkey, "owner", &format!("owner:{key}"), Some(id), OWNER_WHO, FAIL);
    }
    bans::success(&state.db.lock().unwrap(), &bkey)?;
    let (token, ttl) = create_session(&state, id, "owner", "Yönetim")?;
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

async fn login_staff(
    State(state): State<AppState>,
    Json(req): Json<StaffLogin>,
) -> ApiResult<Response> {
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
    let now = otp::now() as i64;
    if let Some(r) = ban_response(bans::status(&state.db.lock().unwrap(), &bkey, now)?, now) {
        return Ok(r);
    }
    if state.limiter.lock().unwrap().blocked(&key) {
        return Err(AppError(StatusCode::TOO_MANY_REQUESTS, "Bu şirkete çok sayıda deneme yapıldı. Birkaç dakika sonra tekrar deneyin."));
    }
    let row = {
        let conn = state.db.lock().unwrap();
        conn.query_row(
            "SELECT id, name, otp_secret, period FROM companies WHERE name_key = ?1",
            params![key],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, Vec<u8>>(2)?, r.get::<_, i64>(3)?)),
        )
        .optional()?
    };
    let ok = match &row {
        Some((_, _, secret, period)) => otp::verify(secret, *period as u64, code),
        None => false,
    };
    if !ok {
        let company_id = row.as_ref().map(|r| r.0);
        return record_bad_attempt(&state, &bkey, "staff", &key, company_id, &display, "Şirket adı veya şirket şifresi hatalı.");
    }
    let (id, name, _, _) = row.unwrap();
    bans::success(&state.db.lock().unwrap(), &bkey)?;
    let (token, ttl) = create_session(&state, id, "staff", &display)?;
    Ok((
        [(header::SET_COOKIE, session_cookie(&state, &token, ttl))],
        Json(json!({ "ok": true, "company": name })),
    )
        .into_response())
}

async fn logout(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Response> {
    if let Some(token) = read_cookie(&headers) {
        let hash = token_hash(&state, &token);
        state.db.lock().unwrap().execute("DELETE FROM sessions WHERE token_hash = ?1", params![hash])?;
    }
    Ok(([(header::SET_COOKIE, session_cookie(&state, "", 0))], Json(json!({ "ok": true }))).into_response())
}

async fn me(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Json<Value>> {
    let s = require_session(&state, &headers)?;
    let conn = state.db.lock().unwrap();
    let (name, period, plan, trial_until): (String, i64, String, i64) = conn.query_row(
        "SELECT name, period, plan, trial_until FROM companies WHERE id = ?1",
        params![s.company_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )?;
    let mut v = json!({
        "role": s.role,
        "display_name": s.display_name,
        "company": name,
        "period": period,
    });
    if s.is_owner() {
        v["plan"] = json!(plan);
        v["trial_until"] = json!(trial_until);
    }
    Ok(Json(v))
}

// ---------------------------------------------------------------------------
// Yönetici: kod, ayarlar, oturumlar
// ---------------------------------------------------------------------------

async fn current_code(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Json<Value>> {
    let s = require_manager(&state, &headers)?;
    let conn = state.db.lock().unwrap();
    let (secret, period): (Vec<u8>, i64) = conn.query_row(
        "SELECT otp_secret, period FROM companies WHERE id = ?1",
        params![s.company_id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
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

async fn update_settings(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<Settings>,
) -> ApiResult<Json<Value>> {
    // Şifreyi hemen yenilemek (sızma şüphesi) her yöneticiye açık; yenilenme sıklığı ana yöneticide.
    let s = require_manager(&state, &headers)?;
    if req.period.is_some() && !s.is_owner() {
        return Err(AppError(StatusCode::FORBIDDEN, "Yenilenme sıklığını yalnızca ana yönetici değiştirebilir."));
    }
    let conn = state.db.lock().unwrap();
    if let Some(p) = req.period {
        if !matches!(p, 1800 | 3600) {
            return Err(bad("Kod yenilenme süresi 30 veya 60 dakika olmalıdır."));
        }
        conn.execute("UPDATE companies SET period = ?1 WHERE id = ?2", params![p as i64, s.company_id])?;
    }
    if req.rotate_secret == Some(true) {
        // Kod sırrını yenile: o anki kod derhal geçersiz olur.
        conn.execute(
            "UPDATE companies SET otp_secret = ?1 WHERE id = ?2",
            params![random_bytes::<32>().to_vec(), s.company_id],
        )?;
    }
    Ok(Json(json!({ "ok": true })))
}

/// Şirketin engellenen cihazları (yöneticiler görür).
async fn list_bans(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Json<Value>> {
    let s = require_manager(&state, &headers)?;
    let now = otp::now() as i64;
    let conn = state.db.lock().unwrap();
    let mut stmt = conn.prepare(
        "SELECT id, kind, who, level, banned_until, last_fail FROM bans
         WHERE company_id = ?1 AND (banned_until = -1 OR banned_until > ?2)
         ORDER BY last_fail DESC",
    )?;
    let rows = stmt
        .query_map(params![s.company_id, now], |r| {
            let until: i64 = r.get(4)?;
            Ok(json!({
                "id": r.get::<_, i64>(0)?,
                "kind": r.get::<_, String>(1)?,
                "who": r.get::<_, String>(2)?,
                "level": r.get::<_, i64>(3)?,
                "permanent": until == bans::PERMANENT,
                "banned_until": until,
                "last_fail": r.get::<_, i64>(5)?,
            }))
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(Json(json!({ "bans": rows })))
}

/// Engeli kaldırır ve ceza seviyesini sıfırlar. Her yönetici kaldırabilir; ana yönetici girişi
/// kilitlenmişse (başkası bilerek kilitlemiş olabilir) yöneticiler de açabilsin diye.
async fn unban(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<i64>,
) -> ApiResult<Json<Value>> {
    let s = require_manager(&state, &headers)?;
    let conn = state.db.lock().unwrap();
    let found: Option<i64> = conn
        .query_row("SELECT id FROM bans WHERE id = ?1 AND company_id = ?2", params![id, s.company_id], |r| r.get(0))
        .optional()?;
    found.ok_or(AppError(StatusCode::NOT_FOUND, "Engel bulunamadı."))?;
    conn.execute("DELETE FROM bans WHERE id = ?1", params![id])?;
    Ok(Json(json!({ "ok": true })))
}

/// Oturumun dışarıya gösterilen kimliği: token'ın HMAC'inden türetilir, token'ı açığa çıkarmaz.
fn public_id(hash: &str) -> &str {
    &hash[..16]
}

async fn list_sessions(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Json<Value>> {
    let s = require_manager(&state, &headers)?;
    let conn = state.db.lock().unwrap();
    let mut stmt = conn.prepare(
        "SELECT token_hash, display_name, role, created_at, last_seen FROM sessions
         WHERE company_id = ?1 AND role IN ('staff', 'admin') AND expires_at > ?2
         ORDER BY role = 'admin' DESC, last_seen DESC",
    )?;
    let me = s.hash.clone();
    let rows = stmt
        .query_map(params![s.company_id, otp::now() as i64], |r| {
            let hash: String = r.get(0)?;
            Ok(json!({
                "id": public_id(&hash),
                "display_name": r.get::<_, String>(1)?,
                "role": r.get::<_, String>(2)?,
                "created_at": r.get::<_, i64>(3)?,
                "last_seen": r.get::<_, i64>(4)?,
                "me": hash == me,
            }))
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(Json(json!({ "sessions": rows })))
}

/// "Tüm personeli çıkar": yalnızca personel oturumlarını kapatır, yöneticilere dokunmaz.
async fn revoke_sessions(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Json<Value>> {
    let s = require_manager(&state, &headers)?;
    let n = state.db.lock().unwrap().execute(
        "DELETE FROM sessions WHERE company_id = ?1 AND role = 'staff'",
        params![s.company_id],
    )?;
    Ok(Json(json!({ "ok": true, "revoked": n })))
}

fn find_session(conn: &Connection, company_id: i64, id: &str) -> ApiResult<(String, String)> {
    if id.len() != 16 || !id.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(AppError(StatusCode::NOT_FOUND, "Oturum bulunamadı."));
    }
    conn.query_row(
        "SELECT token_hash, role FROM sessions WHERE company_id = ?1 AND substr(token_hash, 1, 16) = ?2 AND expires_at > ?3",
        params![company_id, id, otp::now() as i64],
        |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)),
    )
    .optional()?
    .ok_or(AppError(StatusCode::NOT_FOUND, "Oturum bulunamadı."))
}

/// Ana yönetici, kanaldaki bir personeli yönetici yapar. Yetki o kişinin bu cihazdaki
/// oturumuna verilir; böylece şifreyi duyan başka biri aynı adla girip yönetici olamaz.
async fn promote_session(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> ApiResult<Json<Value>> {
    let s = require_owner(&state, &headers)?;
    let conn = state.db.lock().unwrap();
    let (hash, role) = find_session(&conn, s.company_id, &id)?;
    if role != "staff" && role != "admin" {
        return Err(bad("Bu oturumun yetkisi değiştirilemez."));
    }
    conn.execute(
        "UPDATE sessions SET role = 'admin', expires_at = ?1 WHERE token_hash = ?2",
        params![(otp::now() + ADMIN_SESSION_SECS) as i64, hash],
    )?;
    Ok(Json(json!({ "ok": true })))
}

/// Yöneticilik yetkisini geri alır; kişi normal personel olarak kanalda kalır.
async fn demote_session(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> ApiResult<Json<Value>> {
    let s = require_owner(&state, &headers)?;
    let conn = state.db.lock().unwrap();
    let (hash, role) = find_session(&conn, s.company_id, &id)?;
    if role != "admin" {
        return Err(bad("Bu kişi zaten yönetici değil."));
    }
    let now = otp::now();
    conn.execute(
        "UPDATE sessions SET role = 'staff', expires_at = MIN(expires_at, ?1) WHERE token_hash = ?2",
        params![(now + STAFF_SESSION_SECS) as i64, hash],
    )?;
    Ok(Json(json!({ "ok": true })))
}

/// Tek bir kişiyi kanaldan çıkarır. Yöneticiler personeli, ana yönetici herkesi çıkarabilir.
async fn kick_session(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> ApiResult<Json<Value>> {
    let s = require_manager(&state, &headers)?;
    let conn = state.db.lock().unwrap();
    let (hash, role) = find_session(&conn, s.company_id, &id)?;
    if role == "owner" || (role == "admin" && !s.is_owner()) {
        return Err(AppError(StatusCode::FORBIDDEN, "Yöneticileri yalnızca ana yönetici çıkarabilir."));
    }
    conn.execute("DELETE FROM sessions WHERE token_hash = ?1", params![hash])?;
    Ok(Json(json!({ "ok": true })))
}

/// "Şifre sızdı": şirket şifresini anında yeniler ve herkesi kanaldan çıkarır.
/// Ana yönetici basarsa diğer yöneticiler de çıkar; yönetici basarsa personel çıkar
/// (yöneticileri yalnızca ana yönetici çıkarabilir). Basan kişi kanalda kalır.
async fn lockdown(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Json<Value>> {
    let s = require_manager(&state, &headers)?;
    let conn = state.db.lock().unwrap();
    conn.execute(
        "UPDATE companies SET otp_secret = ?1 WHERE id = ?2",
        params![random_bytes::<32>().to_vec(), s.company_id],
    )?;
    let roles = if s.is_owner() { "('staff', 'admin')" } else { "('staff')" };
    let n = conn.execute(
        &format!("DELETE FROM sessions WHERE company_id = ?1 AND role IN {roles} AND token_hash != ?2"),
        params![s.company_id, s.hash],
    )?;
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
    let s = require_manager(&state, &headers)?;
    let conn = state.db.lock().unwrap();
    let (hash, role) = find_session(&conn, s.company_id, &id)?;
    if role == "owner" || (role == "admin" && !s.is_owner()) {
        return Err(AppError(StatusCode::FORBIDDEN, "Yöneticileri yalnızca ana yönetici engelleyebilir."));
    }
    let display: String = conn.query_row("SELECT display_name FROM sessions WHERE token_hash = ?1", params![hash], |r| r.get(0))?;
    let company_name: String = conn.query_row("SELECT name FROM companies WHERE id = ?1", params![s.company_id], |r| r.get(0))?;
    let who = name_key(&display);
    let now = otp::now() as i64;
    let until = if req.duration == bans::PERMANENT { bans::PERMANENT } else { now + req.duration };
    bans::manual(&conn, &bans::key("staff", &name_key(&company_name), &who), s.company_id, &display, until, now)?;

    // Aynı adla açık tüm oturumlar (yönetici olmayanlar; yönetici ise yalnızca hedef oturum)
    let mut stmt = conn.prepare("SELECT token_hash, display_name, role FROM sessions WHERE company_id = ?1")?;
    let victims: Vec<String> = stmt
        .query_map(params![s.company_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?)))?
        .filter_map(Result::ok)
        .filter(|(h, d, r)| *h == hash || (r == "staff" && name_key(d) == who))
        .map(|(h, _, _)| h)
        .collect();
    for h in &victims {
        conn.execute("DELETE FROM sessions WHERE token_hash = ?1", params![h])?;
    }
    Ok(Json(json!({ "ok": true, "closed": victims.len() })))
}

// ---------------------------------------------------------------------------
// Şifreli içerik (duyuru / toplantı / veri)
// ---------------------------------------------------------------------------

#[derive(Deserialize)]
struct ItemsQuery {
    kind: Option<String>,
}

async fn list_items(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(q): Query<ItemsQuery>,
) -> ApiResult<Json<Value>> {
    let s = require_session(&state, &headers)?;
    let reader = name_key(&s.display_name);
    let conn = state.db.lock().unwrap();
    let mut stmt = conn.prepare(
        "SELECT i.id, i.kind, i.iv, i.ct, i.author, i.created_at,
                (SELECT COUNT(*) FROM acks a WHERE a.item_id = i.id),
                EXISTS(SELECT 1 FROM acks a WHERE a.item_id = i.id AND a.reader = ?3)
         FROM items i
         WHERE i.company_id = ?1 AND (?2 IS NULL OR i.kind = ?2)
         ORDER BY i.created_at DESC LIMIT 500",
    )?;
    let rows = stmt
        .query_map(params![s.company_id, q.kind, reader], |r| {
            Ok(json!({
                "id": r.get::<_, i64>(0)?,
                "kind": r.get::<_, String>(1)?,
                "iv": r.get::<_, String>(2)?,
                "ct": r.get::<_, String>(3)?,
                "author": r.get::<_, String>(4)?,
                "created_at": r.get::<_, i64>(5)?,
                "reads": r.get::<_, i64>(6)?,
                "read_by_me": r.get::<_, bool>(7)?,
            }))
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(Json(json!({ "items": rows })))
}

#[derive(Deserialize)]
struct NewItem {
    kind: String,
    iv: String,
    ct: String,
}

async fn create_item(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<NewItem>,
) -> ApiResult<Json<Value>> {
    let s = require_manager(&state, &headers)?;
    if !KINDS.contains(&req.kind.as_str()) {
        return Err(bad("Geçersiz içerik türü."));
    }
    if !b64_len_ok(&req.iv, 12, 12) || req.ct.len() > MAX_CT_LEN || !b64_len_ok(&req.ct, 17, MAX_CT_LEN) {
        return Err(bad("Şifreli içerik geçersiz veya çok büyük."));
    }
    let conn = state.db.lock().unwrap();
    conn.execute(
        "INSERT INTO items (company_id, kind, iv, ct, author, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![s.company_id, req.kind, req.iv, req.ct, s.display_name, otp::now() as i64],
    )?;
    Ok(Json(json!({ "ok": true, "id": conn.last_insert_rowid() })))
}

async fn delete_item(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<i64>,
) -> ApiResult<Json<Value>> {
    let s = require_manager(&state, &headers)?;
    let n = state.db.lock().unwrap().execute(
        "DELETE FROM items WHERE id = ?1 AND company_id = ?2",
        params![id, s.company_id],
    )?;
    if n == 0 {
        return Err(AppError(StatusCode::NOT_FOUND, "İçerik bulunamadı."));
    }
    Ok(Json(json!({ "ok": true })))
}

// ---------------------------------------------------------------------------
// Mesajlar: herkes yazar, herkes yanıtlar; içerik şirket anahtarıyla şifreli
// ---------------------------------------------------------------------------

const MAX_MSG_CT: usize = 64 * 1024;
const MSG_PER_MINUTE: u32 = 20;

async fn list_messages(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Json<Value>> {
    let s = require_session(&state, &headers)?;
    let conn = state.db.lock().unwrap();
    // Son 300 konuşma ve bunların tüm yanıtları
    let mut stmt = conn.prepare(
        "SELECT id, parent_id, iv, ct, author, author_role, author_sess, created_at FROM messages
         WHERE company_id = ?1 AND (
           (parent_id IS NULL AND id IN (SELECT id FROM messages WHERE company_id = ?1 AND parent_id IS NULL ORDER BY id DESC LIMIT 300))
           OR parent_id IN (SELECT id FROM messages WHERE company_id = ?1 AND parent_id IS NULL ORDER BY id DESC LIMIT 300))
         ORDER BY id",
    )?;
    let rows = stmt
        .query_map(params![s.company_id], |r| {
            Ok(json!({
                "id": r.get::<_, i64>(0)?,
                "parent_id": r.get::<_, Option<i64>>(1)?,
                "iv": r.get::<_, String>(2)?,
                "ct": r.get::<_, String>(3)?,
                "author": r.get::<_, String>(4)?,
                "author_role": r.get::<_, String>(5)?,
                "mine": r.get::<_, String>(6)? == s.hash,
                "created_at": r.get::<_, i64>(7)?,
            }))
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(Json(json!({ "messages": rows })))
}

#[derive(Deserialize)]
struct NewMessage {
    iv: String,
    ct: String,
    parent_id: Option<i64>,
}

async fn create_message(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<NewMessage>,
) -> ApiResult<Json<Value>> {
    let s = require_session(&state, &headers)?;
    if !b64_len_ok(&req.iv, 12, 12) || req.ct.len() > MAX_MSG_CT || !b64_len_ok(&req.ct, 17, MAX_MSG_CT) {
        return Err(bad("Mesaj geçersiz veya çok uzun."));
    }
    // Sel koruması: oturum başına dakikada en fazla 20 mesaj
    {
        let minute = otp::now() / 60;
        let mut rate = state.msg_rate.lock().unwrap();
        let e = rate.entry(s.hash.clone()).or_insert((minute, 0));
        if e.0 != minute {
            *e = (minute, 0);
        }
        if e.1 >= MSG_PER_MINUTE {
            return Err(AppError(StatusCode::TOO_MANY_REQUESTS, "Çok hızlı mesaj gönderiyorsunuz. Biraz bekleyip tekrar deneyin."));
        }
        e.1 += 1;
        if rate.len() > 50_000 {
            rate.retain(|_, (m, _)| *m == minute);
        }
    }
    let conn = state.db.lock().unwrap();
    if let Some(pid) = req.parent_id {
        // Yanıt, aynı şirketteki bir konuşmanın ilk mesajına verilir (yanıta yanıt da o konuşmaya eklenir)
        let root: Option<Option<i64>> = conn
            .query_row(
                "SELECT parent_id FROM messages WHERE id = ?1 AND company_id = ?2",
                params![pid, s.company_id],
                |r| r.get(0),
            )
            .optional()?;
        match root {
            None => return Err(AppError(StatusCode::NOT_FOUND, "Yanıtlanan mesaj bulunamadı.")),
            Some(Some(_)) => return Err(bad("Yanıtlar konuşmanın ilk mesajına verilir.")),
            Some(None) => {}
        }
    }
    conn.execute(
        "INSERT INTO messages (company_id, parent_id, iv, ct, author, author_role, author_sess, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![s.company_id, req.parent_id, req.iv, req.ct, s.display_name, s.role, s.hash, otp::now() as i64],
    )?;
    Ok(Json(json!({ "ok": true, "id": conn.last_insert_rowid() })))
}

/// Kişi kendi mesajını (bu cihazdaki oturumundan) silebilir; yöneticiler her mesajı silebilir.
/// Konuşmanın ilk mesajı silinirse yanıtları da silinir.
async fn delete_message(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<i64>,
) -> ApiResult<Json<Value>> {
    let s = require_session(&state, &headers)?;
    let conn = state.db.lock().unwrap();
    let owner: Option<String> = conn
        .query_row("SELECT author_sess FROM messages WHERE id = ?1 AND company_id = ?2", params![id, s.company_id], |r| r.get(0))
        .optional()?;
    let owner = owner.ok_or(AppError(StatusCode::NOT_FOUND, "Mesaj bulunamadı."))?;
    if owner != s.hash && !s.is_manager() {
        return Err(AppError(StatusCode::FORBIDDEN, "Yalnızca kendi mesajınızı silebilirsiniz."));
    }
    conn.execute("DELETE FROM messages WHERE id = ?1 OR parent_id = ?1", params![id])?;
    Ok(Json(json!({ "ok": true })))
}

async fn ack_item(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<i64>,
) -> ApiResult<Json<Value>> {
    let s = require_session(&state, &headers)?;
    let conn = state.db.lock().unwrap();
    let owned: bool = conn
        .query_row("SELECT 1 FROM items WHERE id = ?1 AND company_id = ?2", params![id, s.company_id], |_| Ok(true))
        .optional()?
        .unwrap_or(false);
    if !owned {
        return Err(AppError(StatusCode::NOT_FOUND, "İçerik bulunamadı."));
    }
    if !s.is_manager() {
        conn.execute(
            "INSERT OR IGNORE INTO acks (item_id, reader) VALUES (?1, ?2)",
            params![id, name_key(&s.display_name)],
        )?;
    }
    Ok(Json(json!({ "ok": true })))
}

// ---------------------------------------------------------------------------
// Başlatma
// ---------------------------------------------------------------------------

fn load_server_key(dir: &PathBuf) -> [u8; 32] {
    let path = dir.join("server.key");
    if let Ok(bytes) = std::fs::read(&path) {
        if bytes.len() == 32 {
            let mut k = [0u8; 32];
            k.copy_from_slice(&bytes);
            return k;
        }
    }
    let k = random_bytes::<32>();
    std::fs::write(&path, k).expect("sunucu anahtarı yazılamadı");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
    }
    k
}

/// Ad eşleştirme kuralı değiştiğinde var olan şirketlerin anahtarlarını yeniden hesaplar.
fn migrate_name_keys(conn: &Connection) -> rusqlite::Result<()> {
    let rows: Vec<(i64, String, String)> = conn
        .prepare("SELECT id, name, name_key FROM companies")?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<Result<_, _>>()?;
    for (id, name, old) in rows {
        let new = name_key(&name);
        if new != old {
            if let Err(e) = conn.execute("UPDATE companies SET name_key = ?1 WHERE id = ?2", params![new, id]) {
                eprintln!("uyarı: '{name}' adı yeni kurala taşınamadı (aynı adlı başka şirket var): {e}");
            }
        }
    }
    Ok(())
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

#[tokio::main]
async fn main() {
    let data_dir = PathBuf::from(std::env::var("KALE_DATA").unwrap_or_else(|_| "data".into()));
    std::fs::create_dir_all(&data_dir).expect("veri klasörü oluşturulamadı");
    let web_dir = std::env::var("KALE_WEB").unwrap_or_else(|_| "web".into());
    let port: u16 = std::env::var("PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(8080);

    let conn = db::open(data_dir.join("kale.db").to_str().unwrap()).expect("veritabanı açılamadı");
    bans::init(&conn).expect("engel tablosu oluşturulamadı");
    migrate_name_keys(&conn).expect("şirket adları güncellenemedi");
    let state = AppState {
        db: Arc::new(Mutex::new(conn)),
        server_key: Arc::new(load_server_key(&data_dir)),
        limiter: Arc::new(Mutex::new(Limiter::default())),
        msg_rate: Arc::new(Mutex::new(HashMap::new())),
        secure_cookie: std::env::var("KALE_SECURE").as_deref() == Ok("1"),
    };

    let api = Router::new()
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
        .layer(SetResponseHeaderLayer::overriding(header::CACHE_CONTROL, HeaderValue::from_static("no-store")));

    let csp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; \
               connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; \
               frame-ancestors 'none'; form-action 'self'";

    let app = Router::new()
        .nest("/api", api)
        .fallback_service(ServeDir::new(&web_dir).append_index_html_on_directories(true))
        .layer(SetResponseHeaderLayer::overriding(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static(csp)))
        .layer(SetResponseHeaderLayer::overriding(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff")))
        .layer(SetResponseHeaderLayer::overriding(header::REFERRER_POLICY, HeaderValue::from_static("no-referrer")))
        .layer(SetResponseHeaderLayer::overriding(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY")))
        .with_state(state);

    // Sunucuda Caddy arkasında çalışırken KALE_HOST=127.0.0.1: dışarıdan yalnızca HTTPS ile erişilir.
    let host: std::net::IpAddr = std::env::var("KALE_HOST").ok().and_then(|h| h.parse().ok()).unwrap_or([0, 0, 0, 0].into());
    let addr = SocketAddr::new(host, port);
    println!("Kale çalışıyor → http://localhost:{port}");
    let listener = tokio::net::TcpListener::bind(addr).await.expect("port açılamadı");
    axum::serve(listener, app.into_make_service_with_connect_info::<SocketAddr>())
        .await
        .unwrap();
}
