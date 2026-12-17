//! 将本地图片设为桌面壁纸（酷图批量下载/设为壁纸）。
//!
//! 图片先经 save_file 落到本地（原图、带格式后缀），本模块只负责把已存在的
//! 本地文件应用到系统桌面。Windows 用 SystemParametersInfoW；macOS 用 osascript；
//! Linux 尽力适配 GNOME，其他桌面环境返回明确错误，前端可降级为「打开图片」。

#[tauri::command]
pub fn set_wallpaper(path: String) -> Result<(), String> {
    let path = std::path::Path::new(&path);
    if !path.is_file() {
        return Err("壁纸文件不存在或已被移动".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        use windows::Win32::UI::WindowsAndMessaging::{
            SystemParametersInfoW, SPIF_SENDCHANGE, SPIF_UPDATEINIFILE, SPI_SETDESKWALLPAPER,
        };
        let mut wide = path
            .to_string_lossy()
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect::<Vec<u16>>();
        // SPI_SETDESKWALLPAPER 的 pvParam 是指向以 null 结尾的宽字符串的指针。
        let ok = unsafe {
            SystemParametersInfoW(
                SPI_SETDESKWALLPAPER,
                0,
                Some(wide.as_mut_ptr() as *mut core::ffi::c_void),
                SPIF_UPDATEINIFILE | SPIF_SENDCHANGE,
            )
        };
        return if ok.is_ok() {
            Ok(())
        } else {
            Err("设置壁纸失败，系统拒绝了更改".to_string())
        };
    }

    #[cfg(target_os = "macos")]
    {
        use std::process::Command;
        let script = format!(
            "tell application \"System Events\" to set picture of every desktop to \"{}\"",
            path.to_string_lossy().replace('\\', "\\\\").replace('"', "\\\"")
        );
        let output = Command::new("osascript").arg("-e").arg(script).output();
        return match output {
            Ok(result) if result.status.success() => Ok(()),
            Ok(result) => Err(format!("设置壁纸失败：{}", String::from_utf8_lossy(&result.stderr).trim())),
            Err(error) => Err(format!("无法调用系统命令设置壁纸：{error}")),
        };
    }

    #[cfg(target_os = "linux")]
    {
        use std::process::Command;
        let uri = format!("file://{}", path.to_string_lossy());
        let variants = [
            ("org.gnome.desktop.background", "picture-uri", uri.as_str()),
            ("org.gnome.desktop.background", "picture-uri-dark", uri.as_str()),
        ];
        let mut applied = false;
        for (schema, key, value) in variants {
            if let Ok(result) = Command::new("gsettings").args(["set", schema, key, value]).output() {
                if result.status.success() { applied = true; }
            }
        }
        return if applied {
            Ok(())
        } else {
            Err("当前桌面环境不支持自动设置壁纸，已为你下载到本地".to_string())
        };
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    {
        Err("当前平台不支持设置壁纸".to_string())
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn missing_file_is_rejected() {
        assert!(super::set_wallpaper("/definitely/not/a/real/wallpaper-file.png".into()).is_err());
    }
}
