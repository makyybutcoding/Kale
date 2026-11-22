// Kale — dönen erişim kodu motoru (C++17)
//
// Harici bağımlılık yok: SHA-256 ve HMAC burada uygulanmıştır.
// Kod üretimi RFC 4226 / RFC 6238 ile aynı "dynamic truncation" yöntemini
// kullanır; sadece özet fonksiyonu SHA-256'dır.

#include "otp.h"

#include <array>
#include <cstring>

namespace {

class Sha256 {
 public:
  Sha256() { reset(); }

  void reset() {
    static constexpr std::array<uint32_t, 8> kInit = {
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
        0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19};
    state_ = kInit;
    bit_len_ = 0;
    buf_len_ = 0;
  }

  void update(const uint8_t* data, size_t len) {
    for (size_t i = 0; i < len; ++i) {
      buf_[buf_len_++] = data[i];
      if (buf_len_ == 64) {
        transform(buf_.data());
        bit_len_ += 512;
        buf_len_ = 0;
      }
    }
  }

  void finish(uint8_t out[32]) {
    uint64_t total_bits = bit_len_ + static_cast<uint64_t>(buf_len_) * 8;
    uint8_t pad = 0x80;
    update(&pad, 1);
    uint8_t zero = 0;
    while (buf_len_ != 56) update(&zero, 1);
    uint8_t len_be[8];
    for (int i = 0; i < 8; ++i)
      len_be[i] = static_cast<uint8_t>(total_bits >> (56 - 8 * i));
    update(len_be, 8);
    for (int i = 0; i < 8; ++i) {
      out[4 * i + 0] = static_cast<uint8_t>(state_[i] >> 24);
      out[4 * i + 1] = static_cast<uint8_t>(state_[i] >> 16);
      out[4 * i + 2] = static_cast<uint8_t>(state_[i] >> 8);
      out[4 * i + 3] = static_cast<uint8_t>(state_[i]);
    }
  }

 private:
  static uint32_t rotr(uint32_t x, int n) { return (x >> n) | (x << (32 - n)); }

  void transform(const uint8_t* block) {
    static constexpr uint32_t k[64] = {
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
        0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
        0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
        0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
        0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
        0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
        0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
        0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
        0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2};
    uint32_t w[64];
    for (int i = 0; i < 16; ++i)
      w[i] = (uint32_t(block[4 * i]) << 24) | (uint32_t(block[4 * i + 1]) << 16) |
             (uint32_t(block[4 * i + 2]) << 8) | uint32_t(block[4 * i + 3]);
    for (int i = 16; i < 64; ++i) {
      uint32_t s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >> 3);
      uint32_t s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >> 10);
      w[i] = w[i - 16] + s0 + w[i - 7] + s1;
    }
    uint32_t a = state_[0], b = state_[1], c = state_[2], d = state_[3];
    uint32_t e = state_[4], f = state_[5], g = state_[6], h = state_[7];
    for (int i = 0; i < 64; ++i) {
      uint32_t S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      uint32_t ch = (e & f) ^ (~e & g);
      uint32_t t1 = h + S1 + ch + k[i] + w[i];
      uint32_t S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      uint32_t maj = (a & b) ^ (a & c) ^ (b & c);
      uint32_t t2 = S0 + maj;
      h = g; g = f; f = e; e = d + t1;
      d = c; c = b; b = a; a = t1 + t2;
    }
    state_[0] += a; state_[1] += b; state_[2] += c; state_[3] += d;
    state_[4] += e; state_[5] += f; state_[6] += g; state_[7] += h;
  }

  std::array<uint32_t, 8> state_{};
  std::array<uint8_t, 64> buf_{};
  uint64_t bit_len_ = 0;
  size_t buf_len_ = 0;
};

void hmac_sha256(const uint8_t* key, size_t key_len, const uint8_t* msg,
                 size_t msg_len, uint8_t out[32]) {
  uint8_t k0[64] = {0};
  if (key_len > 64) {
    Sha256 h;
    h.update(key, key_len);
    h.finish(k0);
  } else if (key_len > 0) {
    std::memcpy(k0, key, key_len);
  }
  uint8_t ipad[64], opad[64];
  for (int i = 0; i < 64; ++i) {
    ipad[i] = k0[i] ^ 0x36;
    opad[i] = k0[i] ^ 0x5c;
  }
  uint8_t inner[32];
  Sha256 hi;
  hi.update(ipad, 64);
  hi.update(msg, msg_len);
  hi.finish(inner);
  Sha256 ho;
  ho.update(opad, 64);
  ho.update(inner, 32);
  ho.finish(out);
  // Hassas ara değerleri temizle.
  volatile uint8_t* p = k0;
  for (int i = 0; i < 64; ++i) p[i] = 0;
}

// Sabit zamanlı eşitlik: dallanma yok, zamanlama sızıntısı yok.
int ct_equal_u32(uint32_t a, uint32_t b) {
  uint32_t diff = a ^ b;
  return static_cast<int>(1 & ((diff - 1) >> 31) & ~(diff >> 31));
}

}  // namespace

extern "C" {

void kale_hmac_sha256(const uint8_t* key, size_t key_len, const uint8_t* msg,
                      size_t msg_len, uint8_t* out) {
  hmac_sha256(key, key_len, msg, msg_len, out);
}

uint32_t kale_hotp(const uint8_t* secret, size_t secret_len, uint64_t counter) {
  uint8_t msg[8];
  for (int i = 7; i >= 0; --i) {
    msg[i] = static_cast<uint8_t>(counter & 0xff);
    counter >>= 8;
  }
  uint8_t mac[32];
  hmac_sha256(secret, secret_len, msg, sizeof msg, mac);
  int offset = mac[31] & 0x0f;
  uint32_t bin = (uint32_t(mac[offset] & 0x7f) << 24) |
                 (uint32_t(mac[offset + 1]) << 16) |
                 (uint32_t(mac[offset + 2]) << 8) | uint32_t(mac[offset + 3]);
  return bin % 1000000u;
}

uint32_t kale_totp(const uint8_t* secret, size_t secret_len, uint64_t unix_time,
                   uint64_t period) {
  if (period == 0) period = 1800;
  return kale_hotp(secret, secret_len, unix_time / period);
}

int kale_verify(const uint8_t* secret, size_t secret_len, uint64_t unix_time,
                uint64_t period, uint64_t grace, uint32_t candidate) {
  if (period == 0) period = 1800;
  uint64_t step = unix_time / period;
  int ok = ct_equal_u32(kale_hotp(secret, secret_len, step), candidate);
  // Rotasyondan hemen sonra eski kodu yazmakta olan personel için tolerans.
  if (step > 0 && (unix_time % period) < grace) {
    ok |= ct_equal_u32(kale_hotp(secret, secret_len, step - 1), candidate);
  }
  return ok;
}

}  // extern "C"
