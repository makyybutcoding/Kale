//! Kademeli engelleme.
//!
//! Engel cihaza (IP) değil HESABA konur: personelde "şirket + kişinin adı", yönetici
//! girişinde "şirket". Bir hesaba 4 kez yanlış şifre girilirse hesap engellenir; her yeni
//! engel bir öncekinden uzundur: 30 dk → 1 saat → 3 saat → 1 gün → 1 hafta → kalıcı.
//! Engeller veritabanında tutulur; sunucu yeniden başlasa da sürer. Başkası bilerek
//! bir hesabı kilitleyebileceği için yöneticiler panelden engeli kaldırabilir.

use sqlx::{PgPool, Row};

/// Bir engel basamağını tetikleyen hatalı deneme sayısı.
pub const FAILS_PER_STEP: i64 = 4;
/// Basamak süreleri (saniye). Bunlar bitince bir sonraki engel kalıcıdır.
pub const STEPS: [i64; 5] = [30 * 60, 3600, 3 * 3600, 24 * 3600, 7 * 24 * 3600];
/// `banned_until` için kalıcı engel işareti.
pub const PERMANENT: i64 = -1;
/// Son hatalı denemeden bu kadar süre sonra sayaç sıfırlanır (seviye korunur).
const FAILS_RESET_AFTER: i64 = 24 * 3600;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Status {
    Free,
    Until(i64),
    Permanent,
}

/// `who_key`: personel için adın sadeleştirilmiş hâli.
pub fn key(kind: &str, company_key: &str, who_key: &str) -> String {
    format!("{kind}:{company_key}:{who_key}")
}

fn decode(banned_until: i64, now: i64) -> Status {
    if banned_until == PERMANENT {
        Status::Permanent
    } else if banned_until > now {
        Status::Until(banned_until)
    } else {
        Status::Free
    }
}

/// Bir hatalı denemenin sonucu (veritabanından bağımsız kural): (fails, level, banned_until).
pub fn step(fails: i64, level: i64, last_fail: i64, now: i64) -> (i64, i64, i64) {
    let mut fails = if now - last_fail > FAILS_RESET_AFTER { 0 } else { fails };
    let mut level = level;
    fails += 1;
    let mut banned_until = 0;
    if fails >= FAILS_PER_STEP {
        level += 1;
        banned_until = match STEPS.get((level - 1) as usize) {
            Some(secs) => now + secs,
            None => PERMANENT,
        };
        fails = 0;
    }
    (fails, level, banned_until)
}

pub async fn status(db: &PgPool, key: &str, now: i64) -> sqlx::Result<Status> {
    let until: Option<i64> = sqlx::query_scalar("SELECT banned_until FROM bans WHERE key = $1")
        .bind(key)
        .fetch_optional(db)
        .await?;
    Ok(until.map(|u| decode(u, now)).unwrap_or(Status::Free))
}

/// Hatalı denemeyi kaydeder. Dönen değer: yeni durum ve (engel yoksa) kalan deneme hakkı.
/// Aynı anda gelen denemeler birbirini ezmesin diye satır kilitlenir.
pub async fn fail(
    db: &PgPool,
    key: &str,
    kind: &str,
    company_id: Option<i64>,
    who: &str,
    now: i64,
) -> sqlx::Result<(Status, i64)> {
    let mut tx = db.begin().await?;
    sqlx::query("INSERT INTO bans (key, kind, company_id, who) VALUES ($1, $2, $3, $4) ON CONFLICT (key) DO NOTHING")
        .bind(key)
        .bind(kind)
        .bind(company_id)
        .bind(who)
        .execute(&mut *tx)
        .await?;
    let row = sqlx::query("SELECT fails, level, last_fail FROM bans WHERE key = $1 FOR UPDATE")
        .bind(key)
        .fetch_one(&mut *tx)
        .await?;
    let (fails, level, banned_until) = step(row.get(0), row.get(1), row.get(2), now);
    sqlx::query(
        "UPDATE bans SET fails = $2, level = $3, banned_until = $4, last_fail = $5,
                         company_id = COALESCE($6, company_id) WHERE key = $1",
    )
    .bind(key)
    .bind(fails)
    .bind(level)
    .bind(banned_until)
    .bind(now)
    .bind(company_id)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok((decode(banned_until, now), FAILS_PER_STEP - fails))
}

/// Yöneticinin elle koyduğu engel ('manual'). Kademe ilerlemez; kaldırılınca sıfırlanır.
pub async fn manual(db: &PgPool, key: &str, company_id: i64, who: &str, until: i64, now: i64) -> sqlx::Result<()> {
    sqlx::query(
        "INSERT INTO bans (key, kind, company_id, who, fails, level, banned_until, last_fail)
         VALUES ($1, 'manual', $2, $3, 0, 0, $4, $5)
         ON CONFLICT (key) DO UPDATE SET kind = 'manual', company_id = $2, who = $3, fails = 0,
                                         banned_until = $4, last_fail = $5",
    )
    .bind(key)
    .bind(company_id)
    .bind(who)
    .bind(until)
    .bind(now)
    .execute(db)
    .await?;
    Ok(())
}

/// Başarılı girişte hatalı deneme sayacı sıfırlanır; ceza seviyesi korunur.
pub async fn success(db: &PgPool, key: &str) -> sqlx::Result<()> {
    sqlx::query("UPDATE bans SET fails = 0 WHERE key = $1").bind(key).execute(db).await?;
    Ok(())
}

/// Kalan süreyi Türkçe yazar: "25 dakika", "3 saat", "6 gün".
pub fn duration_tr(secs: i64) -> String {
    let secs = secs.max(1);
    if secs >= 24 * 3600 {
        format!("{} gün", (secs + 24 * 3600 - 1) / (24 * 3600))
    } else if secs >= 3600 {
        format!("{} saat", (secs + 3599) / 3600)
    } else {
        format!("{} dakika", ((secs + 59) / 60).max(1))
    }
}

pub fn message(st: Status, now: i64) -> String {
    match st {
        Status::Permanent => "Bu hesap kalıcı olarak engellendi. \
             Şirket yöneticinizden engeli kaldırmasını isteyin."
            .to_string(),
        Status::Until(u) => format!("Bu hesap {} süreyle engellendi.", duration_tr(u - now)),
        Status::Free => String::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Kuralların kendisi: veritabanı gerektirmez.
    #[test]
    fn escalates_30m_1h_3h_1d_1w_then_permanent() {
        let (mut fails, mut level, mut last) = (0, 0, 0);
        let mut now = 1_000_000;
        for (i, secs) in [1800, 3600, 3 * 3600, 86400, 7 * 86400].iter().enumerate() {
            for attempt in 1..FAILS_PER_STEP {
                let (f, l, until) = step(fails, level, last, now);
                assert_eq!(until, 0, "basamak {i}, deneme {attempt}");
                assert_eq!(FAILS_PER_STEP - f, FAILS_PER_STEP - attempt);
                (fails, level, last) = (f, l, now);
            }
            let (f, l, until) = step(fails, level, last, now);
            assert_eq!(until, now + secs, "basamak {i}");
            (fails, level, last) = (f, l, now);
            now += secs;
        }
        for _ in 0..FAILS_PER_STEP - 1 {
            let (f, l, _) = step(fails, level, last, now);
            (fails, level, last) = (f, l, now);
        }
        assert_eq!(step(fails, level, last, now).2, PERMANENT);
    }

    #[test]
    fn counter_resets_after_a_quiet_day_but_level_stays() {
        let (f, l, _) = step(3, 2, 0, 24 * 3600 + 1);
        assert_eq!((f, l), (1, 2));
    }

    #[test]
    fn turkish_durations() {
        assert_eq!(duration_tr(1800), "30 dakika");
        assert_eq!(duration_tr(3600), "1 saat");
        assert_eq!(duration_tr(3 * 3600), "3 saat");
        assert_eq!(duration_tr(86400), "1 gün");
        assert_eq!(duration_tr(7 * 86400), "7 gün");
        assert_eq!(duration_tr(20), "1 dakika");
    }

    /// Veritabanıyla: KALE_TEST_DATABASE_URL verilmişse çalışır (ör. yerel Postgres).
    async fn test_db() -> Option<PgPool> {
        let url = std::env::var("KALE_TEST_DATABASE_URL").ok()?;
        Some(crate::db::connect(&url, 2).await.expect("test veritabanı"))
    }

    fn uniq(p: &str) -> String {
        format!("test:{p}:{}", crate::hex(&crate::random_bytes::<6>()))
    }

    #[tokio::test]
    async fn db_accounts_are_separate_and_success_resets() {
        let Some(db) = test_db().await else { return };
        let (a, b) = (uniq("ayse"), uniq("mehmet"));
        for _ in 0..FAILS_PER_STEP {
            fail(&db, &a, "staff", None, "Ayşe", 10).await.unwrap();
        }
        assert!(matches!(status(&db, &a, 11).await.unwrap(), Status::Until(_)));
        assert_eq!(status(&db, &b, 11).await.unwrap(), Status::Free);
        let c = uniq("can");
        for _ in 0..3 {
            fail(&db, &c, "staff", None, "Can", 100).await.unwrap();
        }
        success(&db, &c).await.unwrap();
        let (_, left) = fail(&db, &c, "staff", None, "Can", 101).await.unwrap();
        assert_eq!(left, FAILS_PER_STEP - 1);
    }

    #[tokio::test]
    async fn db_concurrent_failures_are_all_counted() {
        let Some(db) = test_db().await else { return };
        let k = uniq("paralel");
        let jobs: Vec<_> = (0..FAILS_PER_STEP)
            .map(|_| {
                let (db, k) = (db.clone(), k.clone());
                tokio::spawn(async move { fail(&db, &k, "staff", None, "X", 50).await.unwrap() })
            })
            .collect();
        for j in jobs {
            j.await.unwrap();
        }
        assert_eq!(status(&db, &k, 51).await.unwrap(), Status::Until(50 + STEPS[0]));
    }

    #[tokio::test]
    async fn db_manual_ban_does_not_escalate() {
        let Some(db) = test_db().await else { return };
        let k = uniq("veli");
        sqlx::query("INSERT INTO companies (name, name_key, auth_hash, kdf_salt, wrapped_dk, wrap_iv, otp_secret, period, plan, created_at, trial_until) VALUES ($1,$1,'','','','',''::bytea,1800,'aylik',0,0) ON CONFLICT DO NOTHING")
            .bind(&k).execute(&db).await.unwrap();
        let cid: i64 = sqlx::query_scalar("SELECT id FROM companies WHERE name_key = $1").bind(&k).fetch_one(&db).await.unwrap();
        manual(&db, &k, cid, "Veli", 1000 + 3600, 1000).await.unwrap();
        assert_eq!(status(&db, &k, 1001).await.unwrap(), Status::Until(4600));
        manual(&db, &k, cid, "Veli", PERMANENT, 6000).await.unwrap();
        assert_eq!(status(&db, &k, 9_999_999).await.unwrap(), Status::Permanent);
        let level: i64 = sqlx::query_scalar("SELECT level FROM bans WHERE key = $1").bind(&k).fetch_one(&db).await.unwrap();
        assert_eq!(level, 0);
        sqlx::query("DELETE FROM companies WHERE id = $1").bind(cid).execute(&db).await.unwrap();
    }
}
