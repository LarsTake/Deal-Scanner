use std::process::Command;
use tauri::WebviewWindow;

fn validate(address: &str) -> Result<url::Url, String> {
    let url = url::Url::parse(address).map_err(|_| "Ungültiger Angebotslink")?;
    if !matches!(url.scheme(), "https" | "http")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err(
            "Nur HTTP(S)-Angebotslinks ohne eingebettete Zugangsdaten sind erlaubt.".into(),
        );
    }
    Ok(url)
}

#[tauri::command]
pub async fn open_external_link(window: WebviewWindow, address: String) -> Result<(), String> {
    crate::local_worker::local_only(&window)?;
    let url = validate(&address)?;
    #[cfg(target_os = "macos")]
    let mut command = Command::new("/usr/bin/open");
    #[cfg(windows)]
    let mut command = {
        let mut command = Command::new("rundll32.exe");
        command.arg("url.dll,FileProtocolHandler");
        command
    };
    #[cfg(not(any(target_os = "macos", windows)))]
    let mut command = Command::new("xdg-open");
    let result = command
        .arg(url.as_str())
        .status()
        .map_err(|_| "Browser konnte nicht geöffnet werden")?;
    if result.success() {
        Ok(())
    } else {
        Err("Browser konnte nicht geöffnet werden".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn external_links_do_not_allow_code_or_local_files() {
        for value in [
            "javascript:alert(1)",
            "file:///etc/passwd",
            "data:text/html,test",
            "https://name:pass@example.com",
        ] {
            assert!(validate(value).is_err());
        }
        assert!(validate("https://www.kleinanzeigen.de/s-anzeige/example/123?ref=test").is_ok());
    }
}
