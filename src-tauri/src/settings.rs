use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::Manager;
use time::{format_description::well_known::Rfc3339, macros::format_description, OffsetDateTime};
static SETTINGS_LOCK: Mutex<()> = Mutex::new(());
const FILES: [&str; 4] = [
    "GameUserSettings.ini",
    "Game.ini",
    "Input.ini",
    "Scalability.ini",
];
const MAX_SIZE: u64 = 2 * 1024 * 1024;
#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    exists: bool,
    backup_path: String,
    created_at: Option<String>,
}

pub(super) fn config_path() -> Result<PathBuf, String> {
    Ok(
        PathBuf::from(
            std::env::var("LOCALAPPDATA").map_err(|_| "Windows app data is unavailable")?,
        )
        .join("FortniteGame/Saved/Config/WindowsClient"),
    )
}
fn backup_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let root = app
        .path()
        .download_dir()
        .map_err(|e| e.to_string())?
        .join("Fortcy-Fortnite-Settings");
    fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    Ok(root)
}
pub(super) fn game_closed() -> Result<(), String> {
    if super::is_fortnite_running()? {
        Err("Close Fortnite before changing or saving settings.".into())
    } else {
        Ok(())
    }
}
#[derive(Clone, Copy)]
enum Encoding {
    Utf8,
    Utf8Bom,
    Utf16Le,
    Utf16Be,
}
fn decode(bytes: &[u8]) -> Result<(String, Encoding), String> {
    if bytes.len() as u64 > MAX_SIZE {
        return Err("Settings file is too large.".into());
    }
    let (text, encoding) = if bytes.starts_with(&[0xff, 0xfe]) || bytes.starts_with(&[0xfe, 0xff]) {
        if !bytes.len().is_multiple_of(2) {
            return Err("Invalid UTF-16 settings file.".into());
        }
        let le = bytes[0] == 0xff;
        let words: Vec<u16> = bytes[2..]
            .as_chunks::<2>()
            .0
            .iter()
            .map(|b| {
                if le {
                    u16::from_le_bytes(*b)
                } else {
                    u16::from_be_bytes(*b)
                }
            })
            .collect();
        (
            String::from_utf16(&words).map_err(|_| "Invalid UTF-16 settings file")?,
            if le {
                Encoding::Utf16Le
            } else {
                Encoding::Utf16Be
            },
        )
    } else {
        let bom = bytes.starts_with(&[0xef, 0xbb, 0xbf]);
        (
            String::from_utf8(bytes[if bom { 3 } else { 0 }..].to_vec())
                .map_err(|_| "Settings must be UTF-8 or UTF-16 INI files")?,
            if bom {
                Encoding::Utf8Bom
            } else {
                Encoding::Utf8
            },
        )
    };
    if text.contains('\0')
        || !text
            .lines()
            .any(|l| l.trim().starts_with('[') && l.trim().ends_with(']'))
    {
        return Err("This is not a valid INI settings file.".into());
    }
    Ok((text, encoding))
}
fn encode(text: &str, encoding: Encoding) -> Vec<u8> {
    match encoding {
        Encoding::Utf8 => text.as_bytes().to_vec(),
        Encoding::Utf8Bom => [vec![0xef, 0xbb, 0xbf], text.as_bytes().to_vec()].concat(),
        Encoding::Utf16Le | Encoding::Utf16Be => {
            let le = matches!(encoding, Encoding::Utf16Le);
            let mut bytes = if le {
                vec![0xff, 0xfe]
            } else {
                vec![0xfe, 0xff]
            };
            for word in text.encode_utf16() {
                bytes.extend(if le {
                    word.to_le_bytes()
                } else {
                    word.to_be_bytes()
                });
            }
            bytes
        }
    }
}
fn read_ini(path: &Path) -> Result<Vec<u8>, String> {
    let metadata = fs::symlink_metadata(path).map_err(|e| e.to_string())?;
    if !metadata.is_file() || metadata.file_type().is_symlink() || metadata.len() > MAX_SIZE {
        return Err(format!("Invalid settings file: {}", path.display()));
    }
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    let (text, _) = decode(&bytes)?;
    if path.file_name().and_then(|n| n.to_str()) == Some(FILES[0])
        && !text.lines().any(|l| {
            l.trim()
                .eq_ignore_ascii_case("[/Script/FortniteGame.FortGameUserSettings]")
        })
    {
        return Err("GameUserSettings.ini is missing its Fortnite settings section.".into());
    }
    Ok(bytes)
}
fn snapshot(source: &Path, root: &Path) -> Result<BackupInfo, String> {
    let mut data = Vec::new();
    for name in FILES {
        let path = source.join(name);
        if path.exists() {
            data.push((name, read_ini(&path)?));
        }
    }
    if !data.iter().any(|(name, _)| *name == FILES[0]) {
        return Err(
            "GameUserSettings.ini was not found. Launch Fortnite once and save settings first."
                .into(),
        );
    }
    fs::create_dir_all(root).map_err(|e| e.to_string())?;
    let now = OffsetDateTime::now_local().map_err(|_| "Windows local time is unavailable.")?;
    let base = now
        .format(format_description!(
            "FORTNITE SETTINGS [month]-[day]-[year] [hour repr:12]-[minute][period]"
        ))
        .map_err(|e| e.to_string())?;
    let mut suffix = 0;
    let directory = loop {
        let path = root.join(if suffix == 0 {
            base.clone()
        } else {
            format!("{base} ({suffix})")
        });
        match fs::create_dir(&path) {
            Ok(()) => break path,
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => suffix += 1,
            Err(e) => return Err(e.to_string()),
        }
    };
    let info = BackupInfo {
        exists: true,
        backup_path: directory.to_string_lossy().into_owned(),
        created_at: Some(now.format(&Rfc3339).map_err(|e| e.to_string())?),
    };
    let incomplete = directory.join(".incomplete");
    fs::write(&incomplete, b"Backup in progress").map_err(|e| e.to_string())?;
    for (name, bytes) in data {
        fs::write(directory.join(name), bytes).map_err(|e| e.to_string())?;
    }
    fs::write(
        directory.join("backup.json"),
        serde_json::to_vec_pretty(&info).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    fs::remove_file(incomplete).map_err(|e| e.to_string())?;
    Ok(info)
}
fn latest_backup(root: &Path) -> Result<BackupInfo, String> {
    let mut backups = Vec::new();
    for entry in fs::read_dir(root).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if !entry.file_type().map_err(|e| e.to_string())?.is_dir()
            || path.join(".incomplete").exists()
            || read_ini(&path.join(FILES[0])).is_err()
        {
            continue;
        }
        let manifest = path.join("backup.json");
        let created = if manifest.exists() {
            // A single incomplete or damaged backup must not hide the other saves.
            if !fs::symlink_metadata(&manifest).is_ok_and(|m| m.is_file() && m.len() <= 65536) {
                continue;
            }
            let Some(info) = fs::read(manifest)
                .ok()
                .and_then(|data| serde_json::from_slice::<BackupInfo>(&data).ok())
            else {
                continue;
            };
            info.created_at
                .and_then(|date| OffsetDateTime::parse(&date, &Rfc3339).ok())
        } else {
            entry
                .metadata()
                .ok()
                .and_then(|m| m.modified().ok())
                .map(OffsetDateTime::from)
        };
        if let Some(created) = created {
            backups.push((created, path));
        }
    }
    Ok(match backups.into_iter().max_by_key(|a| a.0) {
        Some((created, path)) => BackupInfo {
            exists: true,
            backup_path: path.to_string_lossy().into_owned(),
            created_at: Some(created.format(&Rfc3339).map_err(|e| e.to_string())?),
        },
        None => BackupInfo {
            exists: false,
            backup_path: root.to_string_lossy().into_owned(),
            created_at: None,
        },
    })
}
// Stage writes and retain originals for rollback. Never delete recovery files on failure.
fn replace_files(destination: &Path, files: &[(String, Vec<u8>)]) -> Result<(), String> {
    fs::create_dir_all(destination).map_err(|e| e.to_string())?;
    for (name, _) in files {
        if !FILES.contains(&name.as_str()) {
            return Err("Unsupported settings filename.".into());
        }
        let target = destination.join(name);
        if let Ok(metadata) = fs::symlink_metadata(&target) {
            if metadata.file_type().is_symlink()
                || !metadata.is_file()
                || metadata.permissions().readonly()
            {
                return Err(format!(
                    "{} is read-only or not a regular file. No settings were changed.",
                    target.display()
                ));
            }
        }
    }
    let stage = destination.join(format!(
        ".fortcy-stage-{}",
        OffsetDateTime::now_utc().unix_timestamp_nanos()
    ));
    fs::create_dir(&stage).map_err(|e| e.to_string())?;
    let result = (|| {
        for (name, bytes) in files {
            fs::write(stage.join(name), bytes).map_err(|e| e.to_string())?;
        }
        let mut changed: Vec<(String, bool)> = Vec::new();
        for (name, _) in files {
            let target = destination.join(name);
            let old = stage.join(format!("{name}.old"));
            let existed = target.exists();
            let apply = (|| {
                if existed {
                    fs::rename(&target, &old)?;
                }
                fs::rename(stage.join(name), &target)
            })();
            changed.push((name.clone(), existed));
            if let Err(error) = apply {
                let mut errors = Vec::new();
                for (name, existed) in changed.iter().rev() {
                    let target = destination.join(name);
                    let old = stage.join(format!("{name}.old"));
                    if old.exists() || !existed {
                        if target.exists() {
                            if let Err(e) = fs::remove_file(&target) {
                                errors.push(e.to_string());
                                continue;
                            }
                        }
                        if *existed {
                            if let Err(e) = fs::rename(old, target) {
                                errors.push(e.to_string());
                            }
                        }
                    }
                }
                return Err(format!(
                    "Could not apply settings: {error}. {}",
                    if errors.is_empty() {
                        "Original settings restored.".into()
                    } else {
                        format!(
                            "Recovery files retained in {}: {}",
                            stage.display(),
                            errors.join("; ")
                        )
                    }
                ));
            }
        }
        Ok(())
    })();
    if result.is_ok() {
        let _ = fs::remove_dir_all(&stage);
    }
    result
}
fn set_ini_value(text: &str, section: &str, key: &str, value: &str) -> String {
    let newline = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let mut lines: Vec<String> = text.lines().map(str::to_owned).collect();
    let header = format!("[{section}]");
    let starts: Vec<usize> = lines
        .iter()
        .enumerate()
        .filter_map(|(index, line)| line.trim().eq_ignore_ascii_case(&header).then_some(index))
        .collect();
    if let Some(&last_start) = starts.last() {
        let mut found = false;
        for start in starts.iter().copied() {
            let end = (start + 1..lines.len())
                .find(|&i| lines[i].trim().starts_with('['))
                .unwrap_or(lines.len());
            for line in &mut lines[start + 1..end] {
                if line
                    .split_once('=')
                    .is_some_and(|(name, _)| name.trim().eq_ignore_ascii_case(key))
                {
                    *line = format!("{key}={value}");
                    found = true;
                }
            }
        }
        if !found {
            let end = (last_start + 1..lines.len())
                .find(|&i| lines[i].trim().starts_with('['))
                .unwrap_or(lines.len());
            lines.insert(end, format!("{key}={value}"));
        }
    } else {
        lines.extend([String::new(), header, format!("{key}={value}")]);
    }
    format!("{}{newline}", lines.join(newline))
}
fn performance_preset(bytes: &[u8]) -> Result<Vec<u8>, String> {
    let (mut text, encoding) = decode(bytes)?;
    text = set_ini_value(
        &text,
        "/Script/FortniteGame.FortGameUserSettings",
        "bUseVSync",
        "False",
    );
    for key in [
        "sg.ViewDistanceQuality",
        "sg.AntiAliasingQuality",
        "sg.ShadowQuality",
        "sg.GlobalIlluminationQuality",
        "sg.ReflectionQuality",
        "sg.PostProcessQuality",
        "sg.TextureQuality",
        "sg.EffectsQuality",
        "sg.FoliageQuality",
        "sg.ShadingQuality",
    ] {
        text = set_ini_value(&text, "ScalabilityGroups", key, "0");
    }
    Ok(encode(&text, encoding))
}
pub(super) async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = SETTINGS_LOCK
            .lock()
            .map_err(|_| "Settings operation lock is unavailable")?;
        work()
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn get_settings_backup_info(app: tauri::AppHandle) -> Result<BackupInfo, String> {
    blocking(move || latest_backup(&backup_root(&app)?)).await
}
#[tauri::command]
pub async fn export_fortnite_settings(app: tauri::AppHandle) -> Result<BackupInfo, String> {
    blocking(move || {
        game_closed()?;
        snapshot(&config_path()?, &backup_root(&app)?)
    })
    .await
}
fn restore_files(
    destination: &Path,
    root: &Path,
    files: &[(String, Vec<u8>)],
) -> Result<(), String> {
    if FILES.iter().any(|name| destination.join(name).exists()) {
        // Fail safely if an existing partial profile cannot be backed up.
        snapshot(destination, &root.join("Recovery"))?;
    }
    game_closed()?;
    replace_files(destination, files)
}

#[tauri::command]
pub async fn restore_fortnite_settings(app: tauri::AppHandle) -> Result<(), String> {
    blocking(move || {
        game_closed()?;
        let root = backup_root(&app)?;
        let backup = latest_backup(&root)?;
        if !backup.exists {
            return Err("No saved Fortnite settings backup exists yet.".into());
        }
        let source = PathBuf::from(backup.backup_path);
        let mut files = Vec::new();
        for name in FILES {
            if source.join(name).exists() {
                files.push((name.to_string(), read_ini(&source.join(name))?));
            }
        }
        restore_files(&config_path()?, &root, &files)
    })
    .await
}
#[tauri::command]
pub async fn import_fortnite_settings(app: tauri::AppHandle) -> Result<bool, String> {
    blocking(move || {
        let root = backup_root(&app)?;
        let Some(paths) = rfd::FileDialog::new()
            .set_title("Choose Fortnite INI files")
            .set_directory(&root)
            .add_filter("Fortnite settings (.ini)", &["ini"])
            .pick_files()
        else { return Ok(false) };
        if paths.is_empty() { return Ok(false); }
        game_closed()?;
        let mut files = Vec::new();
        for path in paths {
            let name = path.file_name().and_then(|n| n.to_str()).ok_or("Invalid filename")?;
            if !FILES.contains(&name) || files.iter().any(|(existing, _)| existing == name) {
                return Err("Choose GameUserSettings.ini, Game.ini, Input.ini, or Scalability.ini, without duplicates.".into());
            }
            files.push((name.to_string(), read_ini(&path)?));
        }
        restore_files(&config_path()?, &root, &files)?;
        Ok(true)
    }).await
}
#[tauri::command]
pub async fn apply_fortcy_performance_settings(
    app: tauri::AppHandle,
) -> Result<BackupInfo, String> {
    blocking(move || {
        game_closed()?;
        let destination = config_path()?;
        let bytes = performance_preset(&read_ini(&destination.join(FILES[0]))?)?;
        let backup = snapshot(&destination, &backup_root(&app)?)?;
        game_closed()?;
        replace_files(&destination, &[(FILES[0].into(), bytes)])?;
        Ok(backup)
    })
    .await
}
#[tauri::command]
pub async fn open_fortnite_backup_folder(app: tauri::AppHandle) -> Result<(), String> {
    blocking(move || {
        let root = backup_root(&app)?;
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            std::process::Command::new("explorer.exe")
                .arg(root)
                .creation_flags(0x08000000)
                .spawn()
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    })
    .await
}
#[cfg(test)]
mod tests {
    use super::*;
    const INI: &str = "[/Script/FortniteGame.FortGameUserSettings]\r\nFrameRateLimit=144.000000\r\nResolutionSizeX=1920\r\n[Other]\r\nbUseVSync=True\r\n";
    #[test]
    fn preset_preserves_cap_resolution_encoding_and_sections() {
        for encoding in [
            Encoding::Utf8,
            Encoding::Utf8Bom,
            Encoding::Utf16Le,
            Encoding::Utf16Be,
        ] {
            let output = performance_preset(&encode(INI, encoding)).unwrap();
            let (text, _) = decode(&output).unwrap();
            assert!(text.contains("FrameRateLimit=144.000000\r\nResolutionSizeX=1920"));
            assert!(text.contains("bUseVSync=False\r\n[Other]\r\nbUseVSync=True"));
            assert!(text.contains("[ScalabilityGroups]\r\nsg.ViewDistanceQuality=0"));
            assert_eq!(encode(&text, encoding), output);
        }
    }
    #[test]
    fn refuses_json_and_broken_encoding() {
        assert!(decode(b"{\"fortcy.test\":\"x\"}").is_err());
        assert!(decode(&[0xff, 0xfe, 1]).is_err());
    }
    #[test]
    fn repeated_ini_sections_do_not_override_the_preset() {
        let text = "[ScalabilityGroups]\nsg.TextureQuality=3\n[Other]\nsg.TextureQuality=2\n[ScalabilityGroups]\nsg.TextureQuality=4\n";
        let patched = set_ini_value(text, "ScalabilityGroups", "sg.TextureQuality", "0");
        assert_eq!(patched.matches("sg.TextureQuality=0").count(), 2);
        assert!(patched.contains("[Other]\nsg.TextureQuality=2"));
    }
    #[test]
    fn unique_backups_and_real_file_restore() {
        let root = std::env::temp_dir().join(format!(
            "fortcy-settings-test-{}",
            OffsetDateTime::now_utc().unix_timestamp_nanos()
        ));
        let source = root.join("source");
        let backups = root.join("backups");
        fs::create_dir_all(&source).unwrap();
        fs::write(source.join(FILES[0]), INI).unwrap();
        let first = snapshot(&source, &backups).unwrap();
        let second = snapshot(&source, &backups).unwrap();
        assert_ne!(first.backup_path, second.backup_path);
        assert_eq!(
            latest_backup(&backups).unwrap().backup_path,
            second.backup_path
        );
        let destination = root.join("destination");
        replace_files(
            &destination,
            &[(FILES[0].into(), read_ini(&source.join(FILES[0])).unwrap())],
        )
        .unwrap();
        assert_eq!(
            fs::read(destination.join(FILES[0])).unwrap(),
            INI.as_bytes()
        );
        assert!(replace_files(&destination, &[("../bad.ini".into(), vec![])]).is_err());
        assert!(snapshot(&root.join("missing"), &backups).is_err());
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn read_only_target_prevents_all_replacements() {
        let root = std::env::temp_dir().join(format!(
            "fortcy-readonly-test-{}",
            OffsetDateTime::now_utc().unix_timestamp_nanos()
        ));
        fs::create_dir(&root).unwrap();
        let target = root.join(FILES[0]);
        fs::write(&target, INI).unwrap();
        fs::write(root.join(FILES[2]), b"[Input]\nExisting=True\n").unwrap();
        let original = fs::metadata(&target).unwrap().permissions();
        let mut readonly = original.clone();
        readonly.set_readonly(true);
        fs::set_permissions(&target, readonly).unwrap();
        let result = replace_files(
            &root,
            &[
                (FILES[2].into(), b"[Input]\nExisting=False\n".to_vec()),
                (FILES[0].into(), INI.as_bytes().to_vec()),
            ],
        );
        fs::set_permissions(&target, original).unwrap();
        assert!(result.is_err());
        assert_eq!(
            fs::read(root.join(FILES[2])).unwrap(),
            b"[Input]\nExisting=True\n"
        );
        assert_eq!(fs::read(target).unwrap(), INI.as_bytes());
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn incomplete_backup_is_never_selected_for_restore() {
        let root = std::env::temp_dir().join(format!(
            "fortcy-incomplete-test-{}",
            OffsetDateTime::now_utc().unix_timestamp_nanos()
        ));
        let source = root.join("source");
        let backups = root.join("backups");
        fs::create_dir_all(&source).unwrap();
        fs::write(source.join(FILES[0]), INI).unwrap();
        let first = snapshot(&source, &backups).unwrap();
        let damaged = snapshot(&source, &backups).unwrap();
        fs::write(
            Path::new(&damaged.backup_path).join("backup.json"),
            b"invalid",
        )
        .unwrap();
        let second = snapshot(&source, &backups).unwrap();
        fs::write(
            Path::new(&second.backup_path).join(".incomplete"),
            b"Interrupted",
        )
        .unwrap();
        assert_eq!(
            latest_backup(&backups).unwrap().backup_path,
            first.backup_path
        );
        fs::remove_dir_all(root).unwrap();
    }
}
