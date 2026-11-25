//! Kale masaüstü uygulaması (Windows).
//!
//! Kale'yi kendi penceresinde açar: sunucu, veritabanı (Supabase) ve uçtan uca şifreleme web
//! sürümüyle aynıdır; içerik yine bu bilgisayarda şifrelenir/çözülür. Siteye hiçbir yerel yetki
//! (dosya, komut, sistem) verilmez: uygulama yalnızca güvenli bir pencere ve açılış ekranıdır.
//!
//! Sunucu adresi derleme sırasında KALE_URL ile değiştirilebilir (ör. domain alınınca).

// Windows'ta arkada boş bir konsol penceresi açılmasın
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

const KALE_URL: &str = match option_env!("KALE_URL") {
    Some(u) => u,
    None => "https://kale-wine.vercel.app",
};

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
        .setup(|app| {
            // Önce yerel açılış ekranı (bağlantıyı denetler), sonra Kale sitesi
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
