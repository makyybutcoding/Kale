//! SQLite şeması. Şirket içeriği yalnızca şifreli (ciphertext) olarak saklanır.

use rusqlite::Connection;

pub fn open(path: &str) -> rusqlite::Result<Connection> {
    let conn = Connection::open(path)?;
    conn.execute_batch(
        r#"
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS companies (
            id           INTEGER PRIMARY KEY,
            name         TEXT NOT NULL,
            name_key     TEXT NOT NULL UNIQUE,
            auth_hash    TEXT NOT NULL,      -- argon2(tarayıcıda türetilen auth anahtarı)
            kdf_salt     TEXT NOT NULL,      -- PBKDF2 tuzu (gizli değil)
            wrapped_dk   TEXT NOT NULL,      -- şirket veri anahtarı, yönetici parolasıyla şifreli
            wrap_iv      TEXT NOT NULL,
            otp_secret   BLOB NOT NULL,      -- dönen kodun sırrı
            period       INTEGER NOT NULL,   -- saniye: 1800 veya 3600
            plan         TEXT NOT NULL,      -- 'aylik' | 'yillik'
            created_at   INTEGER NOT NULL,
            trial_until  INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
            token_hash   TEXT PRIMARY KEY,   -- HMAC(sunucu anahtarı, token); token'ın kendisi saklanmaz
            company_id   INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
            role         TEXT NOT NULL,      -- 'owner' | 'staff'
            display_name TEXT NOT NULL,
            created_at   INTEGER NOT NULL,
            last_seen    INTEGER NOT NULL,
            expires_at   INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS items (
            id           INTEGER PRIMARY KEY,
            company_id   INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
            kind         TEXT NOT NULL,      -- 'duyuru' | 'toplanti' | 'veri'
            iv           TEXT NOT NULL,
            ct           TEXT NOT NULL,      -- AES-256-GCM şifreli içerik
            author       TEXT NOT NULL,
            created_at   INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS items_by_company ON items(company_id, kind, created_at);

        CREATE TABLE IF NOT EXISTS acks (
            item_id      INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
            reader       TEXT NOT NULL,
            PRIMARY KEY (item_id, reader)
        );
        "#,
    )?;
    Ok(conn)
}
