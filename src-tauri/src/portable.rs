//! 便携版（绿色版）支持。
//!
//! 触发条件（满足任一即可）：
//! 1. 可执行文件同目录存在 `portable.marker` 文件；
//! 2. 环境变量 `COOLAPK_PORTABLE_DIR` 指向任意目录。
//!
//! 便携模式下，应用全部状态都写在程序目录内，整个文件夹可以整体拷贝到
//! U 盘或另一台电脑继续使用（登录态、设置、缓存都会跟着走）：
//!
//! ```text
//! <程序目录>\
//!   coolapk-desktop.exe
//!   WebView2Loader.dll
//!   portable.marker        标记文件，存在即视为便携版
//!   data\                  settings.json / accounts.json / startup_state.json
//!   cache\                 图片缓存、通知图标
//!   logs\                  诊断日志
//!   webview2\              WebView2 用户数据（localStorage / Cookie / 缓存）
//! ```
//!
//! 非便携模式下所有函数都返回 `None`，调用点继续使用 Tauri 默认目录。

use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use tauri::Manager;

/// 标记文件：与可执行文件同目录时为便携模式。
const MARKER_FILE: &str = "portable.marker";
/// 便携根目录的环境变量覆盖（调试或特殊部署时使用）。
const ROOT_ENV: &str = "COOLAPK_PORTABLE_DIR";
/// 导出的数据目录环境变量，供无法拿到 AppHandle 的组件（如被 patch 的 store 插件）使用。
pub const DATA_DIR_ENV: &str = "COOLAPK_PORTABLE_DATA_DIR";

static ROOT: OnceLock<Option<PathBuf>> = OnceLock::new();

fn detect_root() -> Option<PathBuf> {
    if let Some(dir) = std::env::var_os(ROOT_ENV) {
        let path = PathBuf::from(dir);
        if !path.as_os_str().is_empty() {
            return Some(path);
        }
    }
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?.to_path_buf();
    dir.join(MARKER_FILE).is_file().then_some(dir)
}

/// 便携根目录（即可执行文件所在目录）；非便携模式为 `None`。
pub fn root() -> Option<&'static Path> {
    ROOT.get_or_init(detect_root).as_deref()
}

pub fn enabled() -> bool {
    root().is_some()
}

fn sub(name: &str) -> Option<PathBuf> {
    root().map(|root| root.join(name))
}

pub fn data_dir() -> Option<PathBuf> {
    sub("data")
}

pub fn cache_dir() -> Option<PathBuf> {
    sub("cache")
}

pub fn log_dir() -> Option<PathBuf> {
    sub("logs")
}

/// WebView2 用户数据目录（localStorage、Cookie、浏览器缓存）。
pub fn webview_dir() -> Option<PathBuf> {
    sub("webview2")
}

/// 启动最早阶段调用：建目录、导出环境变量。
///
/// 必须在创建任何 WebView 之前调用，`WEBVIEW2_USER_DATA_FOLDER` 才会生效；
/// 主窗口本身由 [`crate::run`] 显式传入数据目录，此变量只是兜底。
pub fn prepare() {
    let Some(root) = root() else { return };
    for dir in [
        Some(root.to_path_buf()),
        data_dir(),
        cache_dir(),
        log_dir(),
        webview_dir(),
    ]
    .into_iter()
    .flatten()
    {
        if let Err(error) = std::fs::create_dir_all(&dir) {
            eprintln!("便携版目录创建失败 {}: {error}", dir.display());
        }
    }

    // edition 2024 起 set_var 为 unsafe：此处发生在启动早期、单线程阶段，
    // 不存在其他线程并发读环境变量的风险。
    unsafe {
        if let Some(data) = data_dir() {
            std::env::set_var(DATA_DIR_ENV, data);
        }
        if let Some(webview) = webview_dir() {
            std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", webview);
        }
    }
}

fn portable_or<T>(portable: Option<PathBuf>, fallback: impl FnOnce() -> Result<PathBuf, T>) -> Result<PathBuf, T> {
    match portable {
        Some(dir) => Ok(dir),
        None => fallback(),
    }
}

/// 应用数据目录：便携模式为 `<程序目录>\data`。
pub fn data_dir_for<R: tauri::Runtime>(app: &tauri::AppHandle<R>) -> Result<PathBuf, String> {
    portable_or(data_dir(), || app.path().app_data_dir().map_err(|error| error.to_string()))
}

/// 缓存目录：便携模式为 `<程序目录>\cache`。
pub fn cache_dir_for<R: tauri::Runtime>(app: &tauri::AppHandle<R>) -> Result<PathBuf, String> {
    portable_or(cache_dir(), || app.path().app_cache_dir().map_err(|error| error.to_string()))
}

/// 日志目录：便携模式为 `<程序目录>\logs`。
pub fn log_dir_for<R: tauri::Runtime>(app: &tauri::AppHandle<R>) -> Result<PathBuf, String> {
    portable_or(log_dir(), || app.path().app_log_dir().map_err(|error| error.to_string()))
}

/// 为窗口构建器挂上便携版 WebView2 数据目录；非便携模式原样返回。
///
/// 登录窗口、内置浏览器窗口都要与主窗口共用同一份 profile，否则 Cookie
/// 与登录态无法互通。
pub fn apply_window_data_dir<R: tauri::Runtime, M: Manager<R>>(
    builder: tauri::WebviewWindowBuilder<'_, R, M>,
) -> tauri::WebviewWindowBuilder<'_, R, M> {
    match webview_dir() {
        Some(dir) => builder.data_directory(dir),
        None => builder,
    }
}
