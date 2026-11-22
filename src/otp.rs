//! C++ kod motoruna (cpp/otp.cpp) güvenli Rust sarmalayıcısı.

use std::time::{SystemTime, UNIX_EPOCH};

extern "C" {
    fn kale_totp(secret: *const u8, len: usize, unix_time: u64, period: u64) -> u32;
    fn kale_verify(
        secret: *const u8,
        len: usize,
        unix_time: u64,
        period: u64,
        grace: u64,
        candidate: u32,
    ) -> i32;
    fn kale_hmac_sha256(key: *const u8, key_len: usize, msg: *const u8, msg_len: usize, out: *mut u8);
    #[cfg(test)]
    fn kale_hotp(secret: *const u8, len: usize, counter: u64) -> u32;
}

/// Rotasyondan sonra eski kodun kabul edildiği süre (saniye).
pub const GRACE_SECS: u64 = 90;

pub fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

/// O anki 6 haneli kod.
pub fn current_code(secret: &[u8], period: u64) -> u32 {
    // SAFETY: işaretçi + uzunluk geçerli bir dilimden geliyor; C++ tarafı sadece okur.
    unsafe { kale_totp(secret.as_ptr(), secret.len(), now(), period) }
}

/// Girilen kod geçerli mi? (sabit zamanlı karşılaştırma C++ tarafında)
pub fn verify(secret: &[u8], period: u64, candidate: u32) -> bool {
    if candidate > 999_999 {
        return false;
    }
    // SAFETY: yukarıdakiyle aynı.
    unsafe { kale_verify(secret.as_ptr(), secret.len(), now(), period, GRACE_SECS, candidate) == 1 }
}

/// Bir sonraki rotasyona kalan saniye.
pub fn seconds_remaining(period: u64) -> u64 {
    period - (now() % period)
}

pub fn hmac_sha256(key: &[u8], msg: &[u8]) -> [u8; 32] {
    let mut out = [0u8; 32];
    // SAFETY: out 32 bayt; key ve msg geçerli dilimler.
    unsafe { kale_hmac_sha256(key.as_ptr(), key.len(), msg.as_ptr(), msg.len(), out.as_mut_ptr()) };
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hex(b: &[u8]) -> String {
        b.iter().map(|x| format!("{x:02x}")).collect()
    }

    #[test]
    fn hmac_sha256_rfc4231_case1() {
        let key = [0x0bu8; 20];
        let mac = hmac_sha256(&key, b"Hi There");
        assert_eq!(hex(&mac), "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7");
    }

    #[test]
    fn hmac_sha256_rfc4231_case2() {
        let mac = hmac_sha256(b"Jefe", b"what do ya want for nothing?");
        assert_eq!(hex(&mac), "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
    }

    #[test]
    fn hmac_sha256_long_key() {
        // RFC 4231 case 6: 131 baytlık anahtar (blok boyutundan uzun).
        let key = [0xaau8; 131];
        let mac = hmac_sha256(&key, b"Test Using Larger Than Block-Size Key - Hash Key First");
        assert_eq!(hex(&mac), "60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54");
    }

    #[test]
    fn totp_rfc6238_sha256_vectors() {
        // RFC 6238 Ek B, SHA-256 sütunu (8 hane → son 6 hane).
        let secret = b"12345678901234567890123456789012";
        let cases: [(u64, u32); 4] = [
            (59, 46119246),
            (1111111109, 68084774),
            (1234567890, 91819424),
            (2000000000, 90698825),
        ];
        for (t, expected8) in cases {
            let code = unsafe { kale_hotp(secret.as_ptr(), secret.len(), t / 30) };
            assert_eq!(code, expected8 % 1_000_000, "t={t}");
        }
    }

    #[test]
    fn verify_accepts_current_rejects_wrong() {
        let secret = [7u8; 32];
        let code = current_code(&secret, 1800);
        assert!(verify(&secret, 1800, code));
        assert!(!verify(&secret, 1800, (code + 1) % 1_000_000));
        assert!(!verify(&secret, 1800, 1_000_000));
    }
}
