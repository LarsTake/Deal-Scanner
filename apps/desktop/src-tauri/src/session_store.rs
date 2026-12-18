use sha2::{Digest, Sha256};
use tauri::WebviewWindow;

fn entry(project: &str) -> Result<keyring::Entry, String> {
    let url = url::Url::parse(project).map_err(|_| "Ungültiges Anmeldeprojekt")?;
    if !matches!(url.scheme(), "http" | "https")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("Ungültiges Anmeldeprojekt".into());
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    return Err("Dauerhafte Desktop-Anmeldung wird auf diesem System nicht unterstützt".into());
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    keyring::Entry::new(
        "de.dealscanner.desktop.session",
        &format!("{:x}", Sha256::digest(project.as_bytes())),
    )
    .map_err(|_| "Sicherer Sitzungsspeicher nicht verfügbar".into())
}

#[tauri::command]
pub async fn load_desktop_session(
    window: WebviewWindow,
    project: String,
) -> Result<Option<String>, String> {
    crate::local_worker::local_only(&window)?;
    match entry(&project)?.get_password() {
        Ok(value) => Ok(Some(value)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(_) => Err("Gespeicherte Anmeldung konnte nicht entsperrt werden".into()),
    }
}

#[tauri::command]
pub async fn save_desktop_session(
    window: WebviewWindow,
    project: String,
    session: Option<String>,
) -> Result<(), String> {
    crate::local_worker::local_only(&window)?;
    let entry = entry(&project)?;
    if let Some(value) = session {
        if value.len() > 16384 || serde_json::from_str::<serde_json::Value>(&value).is_err() {
            return Err("Ungültige Sitzung".into());
        }
        entry
            .set_password(&value)
            .map_err(|_| "Anmeldung konnte nicht sicher gespeichert werden".into())
    } else {
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(_) => Err("Gespeicherte Anmeldung konnte nicht entfernt werden".into()),
        }
    }
}
