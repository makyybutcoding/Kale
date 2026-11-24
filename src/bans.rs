//! Kademeli engelleme.
//!
//! Engel cihaza (IP) değil HESABA konur: personelde "şirket + kişinin adı", yönetici
//! girişinde "şirket". Bir hesaba 4 kez yanlış şifre girilirse hesap engellenir; her yeni
//! engel bir öncekinden uzundur: 30 dk → 1 saat → 3 saat → 1 gün → 1 hafta → kalıcı.
//! Engeller veritabanında tutulur; sunucu yeniden başlasa da sürer. Başkası bilerek
//! bir hesabı kilitleyebileceği için yöneticiler panelden engeli kaldırabilir.

use rusqlite::{params, Connection, OptionalExtension};

/// Bir engel basamağını tetikleyen hatalı deneme sayısı.
pub const FAILS_PER_STEP: i64 = 4;
/// Basamak süreleri (saniye). Bunlar bitince bir sonraki engel kalıcıdır.
pub const STEPS: [i64; 5] = [30 * 60, 3600, 3 * 3600, 24 * 3600, 7 * 24 * 3600];
/// `banned_until` için kalıcı engel işareti.
pub const PERMANENT: i64 = -1;
/// Son hatalı denemeden bu kadar süre sonra sayaç sıfırlanır (seviye korunur).
const FAILS_RESET_AFTER: i64 = 24 * 3600;

pub fn init(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS bans (
            id           INTEGER PRIMARY KEY,
            key          TEXT NOT NULL UNIQUE,   -- tür:şirket:kişi
            kind         TEXT NOT NULL,          -- 'staff' | 'owner'
            company_id   INTEGER,                -- var olmayan şirket adlarında boş
            who          TEXT NOT NULL,          -- personelin girdiği ad; yönetici girişinde 'Ana yönetici' 
            fails        INTEGER NOT NULL DEFAULT 0,
            level        INTEGER NOT NULL DEFAULT 0,
            banned_until INTEGER NOT NULL DEFAULT 0,
            last_fail    INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS bans_by_company ON bans(company_id);
        "#,
    )
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Status {
    Free,
    Until(i64),
    Permanent,
}

/// `who_key`: personel için adın küçük harfli, boşlukları sadeleştirilmiş hâli.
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

pub fn status(conn: &Connection, key: &str, now: i64) -> rusqlite::Result<Status> {
    let until: Option<i64> = conn
        .query_row("SELECT banned_until FROM bans WHERE key = ?1", params![key], |r| r.get(0))
        .optional()?;
    Ok(until.map(|u| decode(u, now)).unwrap_or(Status::Free))
}

/// Hatalı denemeyi kaydeder. Dönen değer: yeni durum ve (engel yoksa) kalan deneme hakkı.
pub fn fail(
    conn: &Connection,
    key: &str,
    kind: &str,
    company_id: Option<i64>,
    who: &str,
    now: i64,
) -> rusqlite::Result<(Status, i64)> {
    let row: Option<(i64, i64, i64)> = conn
        .query_row(
            "SELECT fails, level, last_fail FROM bans WHERE key = ?1",
            params![key],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    let (mut fails, mut level, last_fail) = row.unwrap_or((0, 0, 0));
    if now - last_fail > FAILS_RESET_AFTER {
        fails = 0;
    }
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
    conn.execute(
        "INSERT INTO bans (key, kind, company_id, who, fails, level, banned_until, last_fail)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT(key) DO UPDATE SET fails = ?5, level = ?6, banned_until = ?7, last_fail = ?8,
                                        company_id = COALESCE(?3, company_id)",
        params![key, kind, company_id, who, fails, level, banned_until, now],
    )?;
    Ok((decode(banned_until, now), FAILS_PER_STEP - fails))
}

/// Yöneticinin elle koyduğu engel ('manual'). Kademe ilerlemez; kaldırılınca sıfırlanır.
pub fn manual(conn: &Connection, key: &str, company_id: i64, who: &str, until: i64, now: i64) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO bans (key, kind, company_id, who, fails, level, banned_until, last_fail)
         VALUES (?1, 'manual', ?2, ?3, 0, 0, ?4, ?5)
         ON CONFLICT(key) DO UPDATE SET kind = 'manual', company_id = ?2, who = ?3, fails = 0, banned_until = ?4, last_fail = ?5",
        params![key, company_id, who, until, now],
    )?;
    Ok(())
}

/// Başarılı girişte hatalı deneme sayacı sıfırlanır; ceza seviyesi korunur.
pub fn success(conn: &Connection, key: &str) -> rusqlite::Result<()> {
    conn.execute("UPDATE bans SET fails = 0 WHERE key = ?1", params![key])?;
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
        Status::Until(u) => format!(
            "Bu hesap {} süreyle engellendi.",
            duration_tr(u - now)
        ),
        Status::Free => String::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn db() -> Connection {
        let c = Connection::open_in_memory().unwrap();
        init(&c).unwrap();
        c
    }

    #[test]
    fn escalates_30m_1h_3h_1d_1w_then_permanent() {
        let c = db();
        let k = key("staff", "acme", "ayşe yılmaz");
        let mut now = 1_000_000;
        let expected = [1800, 3600, 3 * 3600, 86400, 7 * 86400];
        for (i, secs) in expected.iter().enumerate() {
            for attempt in 1..FAILS_PER_STEP {
                let (st, left) = fail(&c, &k, "staff", Some(1), "Ayşe Yılmaz", now).unwrap();
                assert_eq!(st, Status::Free, "basamak {i}, deneme {attempt}");
                assert_eq!(left, FAILS_PER_STEP - attempt);
            }
            let (st, _) = fail(&c, &k, "staff", Some(1), "Ayşe Yılmaz", now).unwrap();
            assert_eq!(st, Status::Until(now + secs), "basamak {i}");
            assert_eq!(status(&c, &k, now + secs - 1).unwrap(), Status::Until(now + secs));
            now += secs; // engel biter
            assert_eq!(status(&c, &k, now).unwrap(), Status::Free);
        }
        for _ in 0..FAILS_PER_STEP {
            fail(&c, &k, "staff", Some(1), "Ayşe Yılmaz", now).unwrap();
        }
        assert_eq!(status(&c, &k, now + 10 * 365 * 86400).unwrap(), Status::Permanent);
    }

    #[test]
    fn success_resets_counter_but_keeps_level() {
        let c = db();
        let k = key("staff", "acme", "can");
        for _ in 0..3 {
            fail(&c, &k, "staff", None, "Can", 100).unwrap();
        }
        success(&c, &k).unwrap();
        let (_, left) = fail(&c, &k, "staff", None, "Can", 101).unwrap();
        assert_eq!(left, FAILS_PER_STEP - 1, "başarılı girişten sonra sayaç baştan başlamalı");
    }

    #[test]
    fn accounts_are_separate() {
        let c = db();
        for _ in 0..FAILS_PER_STEP {
            fail(&c, &key("staff", "a", "ayşe"), "staff", None, "Ayşe", 10).unwrap();
        }
        assert!(matches!(status(&c, &key("staff", "a", "ayşe"), 11).unwrap(), Status::Until(_)));
        assert_eq!(status(&c, &key("staff", "a", "mehmet"), 11).unwrap(), Status::Free, "başka kişi etkilenmez");
        assert_eq!(status(&c, &key("staff", "b", "ayşe"), 11).unwrap(), Status::Free, "başka şirket etkilenmez");
        assert_eq!(status(&c, &key("owner", "a", "-"), 11).unwrap(), Status::Free, "yönetici girişi ayrı");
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

    #[test]
    fn manual_ban_blocks_and_does_not_escalate() {
        let c = db();
        manual(&c, "staff:a:veli", 1, "Veli", 1000 + 3600, 1000).unwrap();
        assert_eq!(status(&c, "staff:a:veli", 1001).unwrap(), Status::Until(4600));
        assert_eq!(status(&c, "staff:a:veli", 5000).unwrap(), Status::Free);
        manual(&c, "staff:a:veli", 1, "Veli", PERMANENT, 6000).unwrap();
        assert_eq!(status(&c, "staff:a:veli", 9_999_999).unwrap(), Status::Permanent);
        let level: i64 = c.query_row("SELECT level FROM bans WHERE key = 'staff:a:veli'", [], |r| r.get(0)).unwrap();
        assert_eq!(level, 0);
    }
}
