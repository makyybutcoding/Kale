# Yayına alma

Kale bir Rust sunucusu + Postgres veritabanıdır. Üç hazır yol:

| Yol | Ücret | Kart | Uğraş | Rehber |
|---|---|---|---|---|
| **Vercel + Supabase** | 0 ₺ | Gerekmez | Tarayıcıdan, ~15 dk | [VERCEL.md](VERCEL.md) |
| **Railway** | ~5 $ / ay | Gerekir | Tarayıcıdan, ~10 dk | [RAILWAY.md](RAILWAY.md) |
| **Oracle / kendi VPS'iniz** | 0 ₺ (Oracle) | Oracle doğrulama ister | Tek komut | [ORACLE.md](ORACLE.md) |

Hepsinde şifreleme aynıdır: içerik tarayıcıda şifrelenir, sunucu ve veritabanı yalnızca okunamaz hâlini görür.

## Dosyalar
- `oracle-kur.sh`: herhangi bir Ubuntu 24.04 sunucusunda Postgres + Kale + Caddy (otomatik HTTPS) kurar.
  Oracle dışında Hetzner, DigitalOcean, Türk VPS'ler için de aynen çalışır: `sudo bash dagitim/oracle-kur.sh [domain]`
- `oracle-otomatik.sh`: Oracle'da sunucu oluştururken yapıştırılan, terminalsiz kurulum.
- `kale.service`, `Caddyfile`, `yedekle.sh`: betiğin kurduğu hizmet, HTTPS ve gece yedeği (pg_dump).
- Kökteki `Dockerfile`: Railway / Docker; `vercel.json` + `api/kale.rs`: Vercel.
