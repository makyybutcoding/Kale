fn main() {
    // Uygulamanın kendi komutları yalnızca capabilities/ dosyasında izin verilen yerden (yerel açılış
    // ekranı) çağrılabilsin; Kale sitesinin (uzak adres) hiçbir komuta erişimi yok.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&["guncelleme_denetle", "guncelle"]),
    ))
    .expect("tauri-build başarısız");
}
