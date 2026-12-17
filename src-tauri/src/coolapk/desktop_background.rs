//! 桌面端后台通知轮询调度。
//!
//! 前端的通知轮询定时器在窗口隐藏（最小化到托盘）时会被 WebView 节流甚至暂停，
//! 导致后台收不到新通知。这里由 Rust 侧维持一个不依赖 WebView 定时器的闹钟，
//! 在窗口不可见时定时发出 `desktop-background-poll` 事件，唤醒前端执行已有的
//! `fetchNotificationCount`（计数校正、去重、系统通知、跳转逻辑都集中在前端，直接复用）。
//!
//! 这样 Android 继续走原生后台任务，桌面端走本模块，移动端 Web 预览不启用。

use std::sync::atomic::{AtomicU64, Ordering};

#[derive(Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopBackgroundConfig {
    pub enabled: bool,
    pub interval_minutes: u64,
}

#[tauri::command]
pub async fn configure_desktop_background_polling(
    app: tauri::AppHandle,
    config: DesktopBackgroundConfig,
) -> Result<(), String> {
    #[cfg(desktop)]
    {
        use tauri::{Emitter, Manager};
        static GENERATION: AtomicU64 = AtomicU64::new(0);
        let generation = GENERATION.fetch_add(1, Ordering::SeqCst) + 1;

        if !config.enabled {
            return Ok(());
        }

        let interval_secs = config.interval_minutes.clamp(1, 60) * 60;
        tauri::async_runtime::spawn(async move {
            loop {
                tokio::time::sleep(std::time::Duration::from_secs(interval_secs)).await;
                if GENERATION.load(Ordering::SeqCst) != generation {
                    break;
                }
                // 窗口可见时前端自己的定时器在工作，无需重复触发；
                // 仅在主窗口不可见（最小化到托盘/隐藏）时唤醒前端。
                let main_visible = app
                    .get_webview_window("main")
                    .and_then(|window| window.is_visible().ok())
                    .unwrap_or(false);
                if !main_visible {
                    let _ = app.emit("desktop-background-poll", ());
                }
            }
        });
        Ok(())
    }
    #[cfg(not(desktop))]
    {
        let _ = (app, config);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn config_fields_are_read() {
        let config = DesktopBackgroundConfig {
            enabled: true,
            interval_minutes: 30,
        };
        assert!(config.enabled);
        assert_eq!(config.interval_minutes, 30);
    }
}
