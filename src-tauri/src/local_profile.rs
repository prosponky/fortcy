//! Local-only preference editing. This does not update Epic's cloud profile.
use serde::Serialize;
use std::{
    fs,
    io::{Read, Write},
    path::Path,
};

const MAX_SIZE: usize = 2 * 1024 * 1024;
const UNSUPPORTED: &str = "Unsupported Fortnite profile format. Nothing was changed.";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalPreference {
    region_code: String,
    subregion_code: String,
    profile_path: String,
}

fn codes(id: &str) -> Result<(&'static str, &'static str), String> {
    Ok(match id {
        "virginia" => ("NA", "VA"),
        "ohio" => ("NA", "OH"),
        "iowa" => ("NA", "IA"),
        "texas" => ("NA", "TX"),
        "mexico" => ("NA", "MX"),
        "northern-california" => ("NA", "NCAL"),
        "oregon" => ("NA", "OR"),
        "united-kingdom" => ("EU", "GB"),
        "france" => ("EU", "FR"),
        "germany" => ("EU", "DE"),
        "sydney" => ("OCE", "SYD"),
        "sao-paulo" => ("BR", "SAO"),
        "tokyo" => ("ASIA", "TOK"),
        "bahrain" => ("ME", "BAH"),
        "mumbai" => ("ME", "MUM"),
        "israel" => ("ME", "IL"),
        _ => return Err("Unknown Fortnite subregion. Nothing was changed.".into()),
    })
}

fn u32_at(bytes: &[u8], offset: usize) -> Result<u32, String> {
    let data = bytes.get(offset..offset + 4).ok_or(UNSUPPORTED)?;
    Ok(u32::from_le_bytes(
        data.try_into().map_err(|_| UNSUPPORTED)?,
    ))
}
fn string_at(bytes: &[u8], offset: usize) -> Result<(String, usize), String> {
    let size = u32_at(bytes, offset)? as usize;
    if size == 0 {
        return Ok((String::new(), offset + 4));
    }
    if size > 1024 {
        return Err(UNSUPPORTED.into());
    }
    let data = bytes
        .get(offset + 4..offset + 4 + size)
        .ok_or(UNSUPPORTED)?;
    if data.last() != Some(&0) || data[..size - 1].contains(&0) {
        return Err(UNSUPPORTED.into());
    }
    let value = std::str::from_utf8(&data[..size - 1]).map_err(|_| UNSUPPORTED)?;
    Ok((value.to_string(), offset + 4 + size))
}
fn type_at(bytes: &[u8], offset: usize, depth: usize) -> Result<(String, usize), String> {
    if depth > 6 {
        return Err(UNSUPPORTED.into());
    }
    let (name, end) = string_at(bytes, offset)?;
    let count = u32_at(bytes, end)? as usize;
    if count > 8 || name.is_empty() {
        return Err(UNSUPPORTED.into());
    }
    let mut next = end + 4;
    for _ in 0..count {
        next = type_at(bytes, next, depth + 1)?.1;
    }
    Ok((name, next))
}
fn put_string(bytes: &mut Vec<u8>, value: &str) {
    bytes.extend_from_slice(&((value.len() + 1) as u32).to_le_bytes());
    bytes.extend_from_slice(value.as_bytes());
    bytes.push(0);
}
fn string_property(name: &str, value: &str) -> Vec<u8> {
    let mut bytes = Vec::new();
    put_string(&mut bytes, name);
    put_string(&mut bytes, "StrProperty");
    bytes.extend_from_slice(&0u32.to_le_bytes()); // type parameter count
    bytes.extend_from_slice(&((value.len() + 5) as u32).to_le_bytes());
    bytes.push(0);
    put_string(&mut bytes, value);
    bytes
}

struct Field {
    name: String,
    kind: String,
    start: usize,
    value: usize,
    end: usize,
    flags: u8,
}
fn fields(bytes: &[u8]) -> Result<Vec<Field>, String> {
    // Fail closed on future save versions. Never scan arbitrary matching bytes to patch a nested object.
    if bytes.len() > MAX_SIZE || bytes.get(..4) != Some(&[0xe9, 0x9d, 0x18, 0xa2]) {
        return Err(UNSUPPORTED.into());
    }
    if string_at(bytes, 22)?.0 != "++Fortnite+Release-42.30" {
        return Err(UNSUPPORTED.into());
    }
    let mut trailer = Vec::new();
    put_string(&mut trailer, "ObjectEnd");
    if !bytes.ends_with(&trailer) {
        return Err(UNSUPPORTED.into());
    }
    let mut marker = Vec::new();
    put_string(&mut marker, "SettingRecordPartitionSchemas");
    let starts: Vec<_> = bytes
        .windows(marker.len())
        .enumerate()
        .filter_map(|(i, window)| (window == marker.as_slice()).then_some(i))
        .collect();
    if starts.len() != 1 || starts[0] > 65536 {
        return Err(UNSUPPORTED.into());
    }
    let mut offset = starts[0];
    let mut result = Vec::new();
    loop {
        if result.len() >= 2048 {
            return Err(UNSUPPORTED.into());
        }
        let (name, next) = string_at(bytes, offset)?;
        if name == "None" {
            break;
        }
        if name.is_empty() {
            return Err(UNSUPPORTED.into());
        }
        let (kind, next) = type_at(bytes, next, 0)?;
        let size = u32_at(bytes, next)? as usize;
        let flags = *bytes.get(next + 4).ok_or(UNSUPPORTED)?;
        if flags != 0
            && !(kind == "BoolProperty" && flags == 16 && size == 0)
            && !(kind == "StructProperty" && flags == 8)
        {
            return Err(UNSUPPORTED.into());
        }
        let value = next + 5;
        let end = value
            .checked_add(size)
            .filter(|end| *end <= bytes.len())
            .ok_or(UNSUPPORTED)?;
        result.push(Field {
            name,
            kind,
            start: offset,
            value,
            end,
            flags,
        });
        offset = end;
    }
    if result.first().map(|field| field.kind.as_str()) != Some("ArrayProperty") {
        return Err(UNSUPPORTED.into());
    }
    Ok(result)
}
fn property_value(bytes: &[u8], field: &Field) -> Result<String, String> {
    if field.kind != "StrProperty" || field.flags != 0 {
        return Err(UNSUPPORTED.into());
    }
    let (value, end) = string_at(bytes, field.value)?;
    if end != field.end
        || value.len() > 16
        || !value.bytes().all(|b| b.is_ascii_uppercase() || b == b'-')
    {
        return Err(UNSUPPORTED.into());
    }
    Ok(value)
}
fn read_preference(bytes: &[u8]) -> Result<(String, String), String> {
    let parsed = fields(bytes)?;
    let mut region = None;
    let mut subregion = None;
    for field in &parsed {
        match field.name.as_str() {
            "SelectedRegionId" => {
                if region.is_some() {
                    return Err(UNSUPPORTED.into());
                }
                region = Some(property_value(bytes, field)?);
            }
            "SelectedSubregionId" => {
                if subregion.is_some() {
                    return Err(UNSUPPORTED.into());
                }
                subregion = Some(property_value(bytes, field)?);
            }
            _ => {}
        }
    }
    Ok((region.ok_or(UNSUPPORTED)?, subregion.unwrap_or_default()))
}
fn patch(bytes: &[u8], id: &str) -> Result<Vec<u8>, String> {
    let (region, subregion) = codes(id)?;
    read_preference(bytes)?;
    let parsed = fields(bytes)?;
    let index = parsed
        .iter()
        .position(|f| f.name == "SelectedRegionId")
        .ok_or(UNSUPPORTED)?;
    let has_subregion = parsed
        .get(index + 1)
        .is_some_and(|f| f.name == "SelectedSubregionId");
    let after = index + if has_subregion { 2 } else { 1 };
    if parsed.get(after).map(|f| f.name.as_str()) != Some("SelectedCompetitiveRegionId")
        || parsed.get(after + 1).map(|f| f.name.as_str()) != Some("LastKnownBestRegionId")
    {
        return Err(UNSUPPORTED.into());
    }
    let mut output = bytes[..parsed[index].start].to_vec();
    output.extend(string_property("SelectedRegionId", region));
    output.extend(string_property("SelectedSubregionId", subregion));
    output.extend_from_slice(&bytes[parsed[after].start..]);
    let actual = read_preference(&output)?;
    if actual != (region.into(), subregion.into()) {
        return Err(UNSUPPORTED.into());
    }
    Ok(output)
}

fn read_profile(path: &Path) -> Result<Vec<u8>, String> {
    let metadata = fs::symlink_metadata(path)
        .map_err(|_| "Fortnite profile not found. Open Fortnite once, then close it.")?;
    if !metadata.is_file() || metadata.file_type().is_symlink() || metadata.len() > MAX_SIZE as u64
    {
        return Err("Invalid Fortnite profile file. Nothing was changed.".into());
    }
    let mut bytes = Vec::new();
    fs::File::open(path)
        .map_err(|e| e.to_string())?
        .take((MAX_SIZE + 1) as u64)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() > MAX_SIZE {
        return Err(UNSUPPORTED.into());
    }
    Ok(bytes)
}
fn update_profile(
    path: &Path,
    id: &str,
    ensure_closed: impl Fn() -> Result<(), String>,
) -> Result<LocalPreference, String> {
    codes(id)?;
    ensure_closed()?;
    let original = read_profile(path)?;
    let output = patch(&original, id)?;
    if fs::metadata(path)
        .map_err(|e| e.to_string())?
        .permissions()
        .readonly()
    {
        return Err("Fortnite profile is read-only. Nothing was changed.".into());
    }
    if output != original {
        // A staged new version, not a backup: no original copy is written to disk.
        let stage = path.with_file_name(format!(
            ".fortcy-profile-{}-{}.tmp",
            std::process::id(),
            time::OffsetDateTime::now_utc().unix_timestamp_nanos()
        ));
        let mut file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&stage)
            .map_err(|e| e.to_string())?;
        let commit: Result<(), String> = (|| {
            file.write_all(&output).map_err(|e| e.to_string())?;
            file.sync_all().map_err(|e| e.to_string())?;
            drop(file);
            ensure_closed()?;
            if read_profile(path)? != original {
                return Err(
                    "Fortnite profile changed during saving. Try again with Fortnite closed."
                        .into(),
                );
            }
            fs::rename(&stage, path)
                .map_err(|e| format!("Couldn't save the local profile: {e}"))?;
            Ok(())
        })();
        if commit.is_err() {
            let _ = fs::remove_file(&stage);
        }
        commit?;
    }
    let saved = read_profile(path)?;
    if saved != output {
        return Err(
            "The profile changed after saving. Local preference could not be verified.".into(),
        );
    }
    let (region_code, subregion_code) = read_preference(&saved)?;
    Ok(LocalPreference {
        region_code,
        subregion_code,
        profile_path: path.to_string_lossy().into(),
    })
}
fn profile_path() -> Result<std::path::PathBuf, String> {
    Ok(super::settings::config_path()?
        .parent()
        .ok_or("Config path unavailable")?
        .join("ClientSettings.Sav"))
}
#[tauri::command]
pub async fn get_local_fortnite_preference() -> Result<LocalPreference, String> {
    super::settings::blocking(move || {
        let path = profile_path()?;
        let (region_code, subregion_code) = read_preference(&read_profile(&path)?)?;
        Ok(LocalPreference {
            region_code,
            subregion_code,
            profile_path: path.to_string_lossy().into(),
        })
    })
    .await
}
#[tauri::command]
pub async fn set_local_fortnite_preference(
    subregion_id: String,
) -> Result<LocalPreference, String> {
    super::settings::blocking(move || {
        update_profile(
            &profile_path()?,
            &subregion_id,
            super::settings::game_closed,
        )
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    fn fixture(subregion: Option<&str>) -> Vec<u8> {
        let mut bytes = vec![0; 22];
        bytes[..4].copy_from_slice(&[0xe9, 0x9d, 0x18, 0xa2]);
        put_string(&mut bytes, "++Fortnite+Release-42.30");
        put_string(&mut bytes, "SettingRecordPartitionSchemas");
        put_string(&mut bytes, "ArrayProperty");
        bytes.extend_from_slice(&0u32.to_le_bytes());
        bytes.extend_from_slice(&4u32.to_le_bytes());
        bytes.push(0);
        bytes.extend_from_slice(&0u32.to_le_bytes());
        bytes.extend(string_property("SelectedRegionId", "NA"));
        if let Some(value) = subregion {
            bytes.extend(string_property("SelectedSubregionId", value));
        }
        bytes.extend(string_property("SelectedCompetitiveRegionId", "NAC"));
        bytes.extend(string_property("LastKnownBestRegionId", "NA"));
        put_string(&mut bytes, "None");
        bytes.extend_from_slice(b"untouched input binding objects");
        put_string(&mut bytes, "ObjectEnd");
        bytes
    }
    #[test]
    fn changes_only_root_preference_fields_and_supports_different_lengths() {
        let original = fixture(Some("VA"));
        for id in ["ohio", "northern-california", "sydney", "tokyo", "israel"] {
            let output = patch(&original, id).unwrap();
            let expected = codes(id).unwrap();
            assert_eq!(
                read_preference(&output).unwrap(),
                (expected.0.into(), expected.1.into())
            );
            let before = fields(&original).unwrap();
            let after = fields(&output).unwrap();
            assert_eq!(&original[..before[1].start], &output[..after[1].start]);
            assert_eq!(&original[before[3].start..], &output[after[3].start..]);
            assert_eq!(patch(&output, id).unwrap(), output);
        }
    }
    #[test]
    fn inserts_missing_subregion_and_rejects_unknown_or_corrupt_profiles() {
        assert_eq!(
            read_preference(&patch(&fixture(None), "virginia").unwrap()).unwrap(),
            ("NA".into(), "VA".into())
        );
        assert!(patch(&fixture(None), "../other").is_err());
        let mut future = fixture(None);
        future[44] = b'9';
        assert!(patch(&future, "ohio").is_err());
        let mut corrupt = fixture(None);
        let region = fields(&corrupt).unwrap()[1].value;
        corrupt[region..region + 4].copy_from_slice(&u32::MAX.to_le_bytes());
        assert!(patch(&corrupt, "ohio").is_err());
        let original = fixture(Some("VA"));
        for length in 0..original.len() {
            assert!(patch(&original[..length], "ohio").is_err());
        }
    }
    #[test]
    fn real_file_write_has_no_backup_and_refuses_running_game() {
        let root = std::env::temp_dir().join(format!(
            "fortcy-profile-test-{}",
            time::OffsetDateTime::now_utc().unix_timestamp_nanos()
        ));
        fs::create_dir(&root).unwrap();
        let path = root.join("ClientSettings.Sav");
        let original = fixture(Some("VA"));
        fs::write(&path, &original).unwrap();
        assert!(update_profile(&path, "ohio", || Err("Close Fortnite".into())).is_err());
        assert_eq!(fs::read(&path).unwrap(), original);
        update_profile(&path, "ohio", || Ok(())).unwrap();
        assert_eq!(read_preference(&fs::read(&path).unwrap()).unwrap().1, "OH");
        assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn refuses_readonly_file_and_game_start_during_staging() {
        let root = std::env::temp_dir().join(format!(
            "fortcy-profile-guard-test-{}",
            time::OffsetDateTime::now_utc().unix_timestamp_nanos()
        ));
        fs::create_dir(&root).unwrap();
        let path = root.join("ClientSettings.Sav");
        let original = fixture(Some("VA"));
        fs::write(&path, &original).unwrap();
        let mut permissions = fs::metadata(&path).unwrap().permissions();
        permissions.set_readonly(true);
        fs::set_permissions(&path, permissions.clone()).unwrap();
        assert!(update_profile(&path, "ohio", || Ok(())).is_err());
        assert_eq!(fs::read(&path).unwrap(), original);
        #[allow(clippy::permissions_set_readonly_false)]
        {
            permissions.set_readonly(false);
        }
        fs::set_permissions(&path, permissions).unwrap();
        let calls = std::cell::Cell::new(0);
        assert!(update_profile(&path, "ohio", || {
            calls.set(calls.get() + 1);
            if calls.get() == 2 {
                Err("Fortnite started".into())
            } else {
                Ok(())
            }
        })
        .is_err());
        assert_eq!(fs::read(&path).unwrap(), original);
        assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn optional_live_profile_dry_run_never_writes() {
        let Ok(path) = std::env::var("FORTCY_PROFILE_TEST_PATH") else {
            return;
        };
        let original = read_profile(Path::new(&path)).unwrap();
        for id in [
            "virginia",
            "northern-california",
            "tokyo",
            "sydney",
            "ohio",
            "germany",
            "sao-paulo",
            "bahrain",
        ] {
            let output = patch(&original, id).unwrap();
            let expected = codes(id).unwrap();
            assert_eq!(
                read_preference(&output).unwrap(),
                (expected.0.into(), expected.1.into())
            );
            let before = fields(&original).unwrap();
            let after = fields(&output).unwrap();
            let old_comp = before
                .iter()
                .find(|f| f.name == "SelectedCompetitiveRegionId")
                .unwrap();
            let new_comp = after
                .iter()
                .find(|f| f.name == "SelectedCompetitiveRegionId")
                .unwrap();
            assert_eq!(&original[old_comp.start..], &output[new_comp.start..]);
        }
        assert_eq!(fs::read(path).unwrap(), original);
    }
}
