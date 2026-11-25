// Testlerin veritabanına doğrudan bakması için: psql ile sorgu çalıştırır.
// Adres KALE_TEST_DB ortam değişkeninden (ör. postgres://postgres:kale@127.0.0.1:5432/t_roller).
const { execFileSync } = require('child_process');
module.exports = function sql(q) {
  const url = process.env.KALE_TEST_DB;
  if (!url) throw new Error('KALE_TEST_DB ayarlı değil');
  return execFileSync('psql', [url, '-At', '-F', '|', '-c', q]).toString().trim();
};
