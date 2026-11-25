// Kale — tarayıcı içi uçtan uca şifreleme.
//
//  Yönetici parolası ──PBKDF2-SHA256 (600k)──► 64 bayt
//      ├─ ilk 32 bayt  → auth_key  (sunucuya gider, orada argon2 ile tekrar hash'lenir)
//      └─ son 32 bayt  → KEK       (asla sunucuya gitmez)
//
//  Şirket veri anahtarı (DK, 256 bit rastgele) tarayıcıda üretilir.
//  Sunucuya yalnızca KEK ile sarılmış (şifrelenmiş) hâli gider.
//  Personel DK'yı davet bağlantısının "#" kısmından alır — bu kısım HTTP
//  isteğine hiç eklenmez, yani sunucuya ulaşmaz.
//  Tüm içerik DK ile AES-256-GCM şifrelenir.

const enc = new TextEncoder();
const dec = new TextDecoder();
const PBKDF2_ITER = 600000;

export function b64(bytes) {
  let s = "";
  const b = new Uint8Array(bytes);
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
export function unb64(str) {
  const s = atob(str);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
export const b64url = (bytes) => b64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const unb64url = (s) => unb64(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));

export function randomBytes(n) {
  return crypto.getRandomValues(new Uint8Array(n));
}

export function cryptoAvailable() {
  return !!(window.isSecureContext && window.crypto && crypto.subtle);
}

export function nameKey(name) {
  return name.trim().split(/\s+/).join(" ").replace(/[İIı]/g, "i").toLowerCase();  // I/ı/İ/i aynı harf (sunucudaki name_key ile aynı kural)
}

async function deriveMaterial(password, salt) {
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITER }, base, 512)
  );
  const authKey = bits.slice(0, 32);
  const kek = await crypto.subtle.importKey("raw", bits.slice(32), "AES-GCM", false, ["encrypt", "decrypt"]);
  bits.fill(0);
  return { authKey, kek };
}

const WRAP_AAD = enc.encode("kale:v1:dk-wrap");

/** Yeni şirket: tuz + veri anahtarı üretir, sarar. */
export async function setupCompanyKeys(password) {
  const salt = randomBytes(16);
  const { authKey, kek } = await deriveMaterial(password, salt);
  const dk = randomBytes(32);
  const iv = randomBytes(12);
  const wrapped = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: WRAP_AAD }, kek, dk);
  return {
    dk,
    payload: { auth_key: b64(authKey), kdf_salt: b64(salt), wrapped_dk: b64(wrapped), wrap_iv: b64(iv) },
  };
}

/** Yönetici girişi: auth_key türetir; sonra sarılmış anahtarı çözmek için KEK'i döndürür. */
export async function ownerDerive(password, saltB64) {
  return deriveMaterial(password, unb64(saltB64));
}

export async function unwrapDk(kek, wrappedB64, ivB64) {
  const raw = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: unb64(ivB64), additionalData: WRAP_AAD },
    kek,
    unb64(wrappedB64)
  );
  return new Uint8Array(raw);
}

// ---- Anahtar saklama (sadece bu cihazda) ----
const storeKey = (company) => "kale.dk." + nameKey(company);

export function saveDk(company, dk) {
  try { localStorage.setItem(storeKey(company), b64(dk)); return true; } catch { return false; }
}
export function loadDk(company) {
  try {
    const v = localStorage.getItem(storeKey(company));
    return v ? unb64(v) : null;
  } catch { return null; }
}
export function forgetDk(company) {
  try { localStorage.removeItem(storeKey(company)); } catch { /* yok */ }
}

export async function fingerprint(dk) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", dk));
  return Array.from(h.slice(0, 6), (x) => x.toString(16).padStart(2, "0")).join("").toUpperCase().match(/.{4}/g).join("-");
}

// ---- Davet bağlantısı ----
export function inviteLink(company, dk) {
  return `${new URL("giris.html", location.href).href}#davet=${b64url(enc.encode(company))}.${b64url(dk)}`;
}
export function parseInvite(hashOrLink) {
  const m = String(hashOrLink).match(/davet=([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)/);
  if (!m) return null;
  try {
    const company = dec.decode(unb64url(m[1]));
    const dk = unb64url(m[2]);
    if (dk.length !== 32 || !company) return null;
    return { company, dk };
  } catch { return null; }
}

// ---- İçerik şifreleme ----
async function dkKey(dk) {
  return crypto.subtle.importKey("raw", dk, "AES-GCM", false, ["encrypt", "decrypt"]);
}
const itemAad = (kind) => enc.encode("kale:v1:item:" + kind);

export async function encryptItem(dk, kind, obj) {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: itemAad(kind) },
    await dkKey(dk),
    enc.encode(JSON.stringify(obj))
  );
  return { kind, iv: b64(iv), ct: b64(ct) };
}

export async function decryptItem(dk, item) {
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: unb64(item.iv), additionalData: itemAad(item.kind) },
    await dkKey(dk),
    unb64(item.ct)
  );
  return JSON.parse(dec.decode(pt));
}
