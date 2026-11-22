// Kale — dönen erişim kodu motoru (C++)
// Rust tarafı bu fonksiyonları FFI ile çağırır.
#pragma once
#include <cstddef>
#include <cstdint>

extern "C" {

// secret ile, verilen zaman adımı (counter) için 6 haneli kod üretir.
// HOTP (RFC 4226) mantığı, HMAC-SHA256 ile.
uint32_t kale_hotp(const uint8_t* secret, size_t secret_len, uint64_t counter);

// unix_time ve period (saniye) için o anki kodu üretir (TOTP, RFC 6238).
uint32_t kale_totp(const uint8_t* secret, size_t secret_len, uint64_t unix_time,
                   uint64_t period);

// Girilen kodu doğrular. Rotasyondan sonraki `grace` saniye boyunca bir önceki
// kod da kabul edilir. Karşılaştırma sabit zamanlıdır.
// Dönüş: 1 = geçerli, 0 = geçersiz.
int kale_verify(const uint8_t* secret, size_t secret_len, uint64_t unix_time,
                uint64_t period, uint64_t grace, uint32_t candidate);

// HMAC-SHA256 (out en az 32 bayt olmalı). Test ve oturum imzası için dışa açık.
void kale_hmac_sha256(const uint8_t* key, size_t key_len, const uint8_t* msg,
                      size_t msg_len, uint8_t* out);
}
