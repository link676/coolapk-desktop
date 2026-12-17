//! 桌面端多窗口 / 任意页签独立窗口支持。
//!
//! 前端路由使用 hash 模式，因此新窗口只要加载应用根地址并带上 `#<route>`，
//! 即可直接定位到指定页面。账号、设置、收藏等数据由共享的 Tauri Store 与
//! localStorage 恢复，无需在本模块传递任何凭据。
//!
//! 便携模式下新窗口必须复用主窗口的 WebView2 数据目录，否则登录态不通。

use std::sync::atomic::{AtomicU64, Ordering};

static WINDOW_SEQ: AtomicU64 = AtomicU64::new(0);

/// 生成一个未被占用的标签窗口 label。
fn next_tab_label() -> String {
    let seq = WINDOW_SEQ.fetch_add(1, Ordering::SeqCst) + 1;
    format!("tab-{seq}")
}

#[tauri::command]
pub fn open_tab_window(app: tauri::AppHandle, route: String, title: Option<String>) -> Result<String, String> {
    #[cfg(desktop)]
    {
        use tauri::{Emitter, WebviewUrl, WebviewWindowBuilder};

        let label = next_tab_label();
        // hash 路由：'/' 开头直接作为 hash 内容，避免生成 /// 之类的路径。
        let hash_route = if route.starts_with('#') {
            route.clone()
        } else if route.starts_with('/') {
            format!("#{route}")
        } else {
            format!("#/{route}")
        };
        let url = format!("index.html{hash_route}");
        let window_title = title.filter(|value| !value.trim().is_empty()).unwrap_or_else(|| "酷安".to_string());

        let builder = WebviewWindowBuilder::new(&app, &label.clone(), WebviewUrl::App(url.into()))
            .title(&window_title)
            .inner_size(1280.0, 860.0)
            .min_inner_size(640.0, 480.0)
            .center()
            .resizable(true);
        let builder = crate::portable::apply_window_data_dir(builder);
        builder.build().map_err(|error| error.to_string())?;
        let _ = app.emit("tab-window-opened", &label);
        Ok(label)
    }
    #[cfg(not(desktop))]
    {
        let _ = (app, route, title);
        Err("当前平台不支持多窗口".to_string())
    }
}

#[tauri::command]
pub fn focus_tab_window(app: tauri::AppHandle, label: String) -> Result<bool, String> {
    #[cfg(desktop)]
    {
        use tauri::Manager;
        if let Some(window) = app.get_webview_window(&label) {
            let _ = window.show();
            let _ = window.unminimize();
            let _ = window.set_focus();
            return Ok(true);
        }
    }
    #[cfg(not(desktop))]
    let _ = &app;
    let _ = label;
    Ok(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tab_labels_are_unique_and_prefixed() {
        let first = next_tab_label();
        let second = next_tab_label();
        assert!(first.starts_with("tab-"));
        assert_ne!(first, second);
    }
}
