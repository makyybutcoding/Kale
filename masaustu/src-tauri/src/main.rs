//! Kale masaüstü uygulaması (Windows).
//!
//! Kale'yi kendi penceresinde açar: sunucu, veritabanı (Supabase) ve uçtan uca şifreleme web
//! sürümüyle aynıdır; içerik yine bu bilgisayarda şifrelenir/çözülür. Siteye hiçbir yerel yetki
//! (dosya, komut, sistem) verilmez: uygulama yalnızca güvenli bir pencere ve açılış ekranıdır.
//!
//! Otomatik güncelleme: açılış ekranı her açılışta `<KALE_URL>/indir/latest.json`'a bakar; yeni sürüm
//! varsa indirir, imzasını (tauri.conf.json'daki açık anahtar) doğrular, kurar ve yeniden açar.
//! İmzası tutmayan dosya kurulmaz. Denetim başarısızsa (internet yok vb.) uygulama normal açılır.
//!
//! Sunucu adresi derleme sırasında KALE_URL ile değiştirilebilir (ör. domain alınınca).

// Windows'ta arkada boş bir konsol penceresi açılmasın
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::time::Duration;

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_updater::{Update, UpdaterExt};

const KALE_URL: &str = match option_env!("KALE_URL") {
    Some(u) => u,
    None => "https://kale-wine.vercel.app",
};

async fn yeni_surum(app: &AppHandle, sure: Duration) -> Result<Option<Update>, String> {
    let adres = format!("{KALE_URL}/indir/latest.json");
    let adres = adres.parse().map_err(|e| format!("adres: {e}"))?;
    app.updater_builder()
        .endpoints(vec![adres])
        .map_err(|e| e.to_string())?
        .timeout(sure)
        .build()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())
}

/// Yeni sürüm varsa numarasını döndürür (yoksa null).
#[tauri::command]
async fn guncelleme_denetle(app: AppHandle) -> Result<Option<String>, String> {
    Ok(yeni_surum(&app, Duration::from_secs(8)).await?.map(|u| u.version))
}

/// Yeni sürümü indirir, imzasını doğrular, kurar ve uygulamayı yeniden açar.
#[tauri::command]
async fn guncelle(app: AppHandle) -> Result<(), String> {
    let Some(u) = yeni_surum(&app, Duration::from_secs(120)).await? else {
        return Ok(());
    };
    u.download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| e.to_string())?;
    app.restart();
}

fn main() {
    tauri::Builder::default()
        // İkinci kez açılırsa yeni pencere yerine var olan öne gelsin
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        // Pencerenin boyutu ve konumu hatırlansın
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![guncelleme_denetle, guncelle])
        .setup(|app| {
            // Önce yerel açılış ekranı (güncelleme + bağlantı denetimi), sonra Kale sitesi
            let url = WebviewUrl::App(format!("index.html#{KALE_URL}").into());
            WebviewWindowBuilder::new(app, "main", url)
                .title("Kale")
                .inner_size(1280.0, 820.0)
                .min_inner_size(380.0, 600.0)
                .center()
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Kale başlatılamadı");
}
