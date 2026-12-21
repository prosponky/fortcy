use ipnet::Ipv4Net;
use serde::{Deserialize, Serialize};
use std::env;
use std::fs;
use std::net::{IpAddr, Ipv4Addr, ToSocketAddrs};
use std::path::PathBuf;
use std::sync::OnceLock;
use std::time::Duration;
use tauri::AppHandle;
use tauri_plugin_shell::ShellExt;
mod local_profile;
mod settings;
use local_profile::{get_local_fortnite_preference, set_local_fortnite_preference};
use settings::{
    apply_fortcy_performance_settings, export_fortnite_settings, get_settings_backup_info,
    import_fortnite_settings, open_fortnite_backup_folder, restore_fortnite_settings,
};

#[cfg(windows)]
use windows::Win32::NetworkManagement::IpHelper::{
    IcmpCloseHandle, IcmpCreateFile, IcmpSendEcho, ICMP_ECHO_REPLY32,
};

#[cfg(windows)]
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};

const AWS_IP_RANGES_URL: &str = "https://ip-ranges.amazonaws.com/ip-ranges.json";

static AWS_IP_RANGES: OnceLock<Vec<AwsIpv4Prefix>> = OnceLock::new();
static AWS_RETRY_AT: std::sync::Mutex<Option<std::time::Instant>> = std::sync::Mutex::new(None);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LatencyResult {
    latency_ms: Option<u32>,
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
struct MatchStateResult {
    match_id: Option<String>,
    state: String,
    log_found: bool,
    region: Option<String>,

    game_server_ip: Option<String>,
    game_server_port: Option<u16>,

    server_location: Option<String>,

    average_fps: Option<f64>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct HardwareTemperatureResult {
    cpu_temperature_c: Option<f64>,
    gpu_temperature_c: Option<f64>,
    cpu_available: bool,
    gpu_available: bool,
    cpu_source: String,
    gpu_source: String,
    pawn_io_installed: bool,
    pawn_io_version: Option<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct InputLatencyResult {
    average_latency_ms: Option<f64>,
    sample_count: u64,
    available: bool,
}

#[derive(Deserialize)]
struct AwsIpRangesResponse {
    prefixes: Vec<AwsIpv4Prefix>,
}

#[derive(Clone, Deserialize)]
struct AwsIpv4Prefix {
    ip_prefix: String,
    region: String,
    network_border_group: String,
}

#[cfg(windows)]
fn is_fortnite_running() -> Result<bool, String> {
    use windows::Win32::Foundation::{CloseHandle, ERROR_NO_MORE_FILES};
    let error = "Couldn't check if Fortnite is running.";
    let snapshot = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) }.map_err(|_| error)?;
    let mut entry = PROCESSENTRY32W {
        dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };
    let mut next = unsafe { Process32FirstW(snapshot, &mut entry) };
    let result = loop {
        if let Err(e) = next {
            break if e.code() == ERROR_NO_MORE_FILES.to_hresult() {
                Ok(false)
            } else {
                Err(error.to_string())
            };
        }
        let length = entry
            .szExeFile
            .iter()
            .position(|&c| c == 0)
            .unwrap_or(entry.szExeFile.len());
        if String::from_utf16_lossy(&entry.szExeFile[..length])
            .to_ascii_lowercase()
            .starts_with("fortniteclient-win64-shipping")
        {
            break Ok(true);
        }
        next = unsafe { Process32NextW(snapshot, &mut entry) };
    };
    let _ = unsafe { CloseHandle(snapshot) };
    result
}

#[cfg(not(windows))]
fn is_fortnite_running() -> Result<bool, String> {
    Ok(false)
}

fn resolve_ipv4(host: &str) -> Option<Ipv4Addr> {
    let address = format!("{host}:0");

    address
        .to_socket_addrs()
        .ok()?
        .find_map(|socket_address| match socket_address.ip() {
            IpAddr::V4(ipv4) => Some(ipv4),

            IpAddr::V6(_) => None,
        })
}

#[cfg(windows)]
fn ping_once(host: &str) -> Option<u32> {
    let ipv4 = resolve_ipv4(host)?;

    let destination_address = u32::from_ne_bytes(ipv4.octets());

    let icmp_handle = unsafe { IcmpCreateFile() }.ok()?;

    let request_data = b"FORTCY";

    let reply_size = std::mem::size_of::<ICMP_ECHO_REPLY32>() + request_data.len() + 32;

    let mut reply_buffer = vec![0u8; reply_size];

    let reply_count = unsafe {
        IcmpSendEcho(
            icmp_handle,
            destination_address,
            request_data.as_ptr().cast(),
            request_data.len() as u16,
            None,
            reply_buffer.as_mut_ptr().cast(),
            reply_buffer.len() as u32,
            1000,
        )
    };

    let _ = unsafe { IcmpCloseHandle(icmp_handle) };

    if reply_count == 0 {
        return None;
    }

    let reply = unsafe {
        // A byte buffer does not promise ICMP_ECHO_REPLY32 alignment.
        std::ptr::read_unaligned(reply_buffer.as_ptr() as *const ICMP_ECHO_REPLY32)
    };

    // ICMP error replies (unreachable/TTL exceeded) are not 0 ms successes.
    (reply.Status == 0).then_some(reply.RoundTripTime)
}

#[cfg(not(windows))]
fn ping_once(_host: &str) -> Option<u32> {
    None
}

fn measure_icmp_latency(host: &str) -> Option<u32> {
    let mut samples = Vec::new();

    for _ in 0..3 {
        if let Some(latency) = ping_once(host) {
            samples.push(latency);
        }
    }

    if samples.is_empty() {
        return None;
    }

    samples.sort_unstable();

    Some(samples[samples.len() / 2])
}

fn get_fortnite_log_path() -> Option<PathBuf> {
    let local_app_data = env::var("LOCALAPPDATA").ok()?;

    Some(
        PathBuf::from(local_app_data)
            .join("FortniteGame")
            .join("Saved")
            .join("Logs")
            .join("FortniteGame.log"),
    )
}

fn detect_matchmaking_region(log_contents: &str) -> Option<String> {
    let marker = "/Fortnite.com/Matchmaking:Region [";

    let marker_position = log_contents.rfind(marker)?;

    let region_start = marker_position + marker.len();

    let remaining = &log_contents[region_start..];

    let region_end = remaining.find(']')?;

    let region = remaining[..region_end].trim().to_ascii_uppercase();

    if region.is_empty() {
        None
    } else {
        Some(region)
    }
}

fn parse_ipv4_and_port(address: &str) -> Option<(String, u16)> {
    let trimmed = address.trim();

    let (ip, port_text) = trimmed.rsplit_once(':')?;

    let parsed_ip = ip.parse::<Ipv4Addr>().ok()?;

    let parsed_port = port_text.parse::<u16>().ok()?;

    Some((parsed_ip.to_string(), parsed_port))
}

fn detect_game_server(log: &str) -> (Option<String>, Option<u16>) {
    for line in log.lines().rev() {
        let address = if line.contains("GameNetDriver") {
            line.split_once("RemoteAddr: ")
                .and_then(|(_, rest)| rest.split(',').next())
        } else {
            line.split_once("LogNet: Browse: ")
                .and_then(|(_, rest)| rest.split('/').next())
        };
        if let Some((ip, port)) = address.and_then(parse_ipv4_and_port) {
            return (Some(ip), Some(port));
        }
    }
    (None, None)
}

fn download_aws_ip_ranges() -> Option<Vec<AwsIpv4Prefix>> {
    let client = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(4))
        .build()
        .ok()?;

    let response = client
        .get(AWS_IP_RANGES_URL)
        .header(
            reqwest::header::USER_AGENT,
            concat!("Fortcy/", env!("CARGO_PKG_VERSION")),
        )
        .send()
        .ok()?
        .error_for_status()
        .ok()?;

    let ranges = response.json::<AwsIpRangesResponse>().ok()?;

    Some(ranges.prefixes)
}

fn get_aws_ip_ranges() -> Option<&'static Vec<AwsIpv4Prefix>> {
    if let Some(ranges) = AWS_IP_RANGES.get() {
        return Some(ranges);
    }
    let mut retry_at = AWS_RETRY_AT.lock().ok()?;
    if retry_at.is_some_and(|time| time.elapsed() < Duration::from_secs(60)) {
        return None;
    }
    *retry_at = Some(std::time::Instant::now());
    if let Some(ranges) = download_aws_ip_ranges() {
        let _ = AWS_IP_RANGES.set(ranges);
    }
    AWS_IP_RANGES.get()
}

fn aws_region_display_name(region: &str) -> String {
    match region {
        "us-east-1" => "N. VIRGINIA".to_string(),

        "us-east-2" => "OHIO".to_string(),

        "us-west-1" => "N. CALIFORNIA".to_string(),

        "us-west-2" => "OREGON".to_string(),

        "ca-central-1" => "CANADA CENTRAL".to_string(),

        "ca-west-1" => "CANADA WEST".to_string(),

        "sa-east-1" => "SAO PAULO".to_string(),

        "eu-west-1" => "IRELAND".to_string(),

        "eu-west-2" => "LONDON".to_string(),

        "eu-west-3" => "PARIS".to_string(),

        "eu-central-1" => "FRANKFURT".to_string(),

        "eu-central-2" => "ZURICH".to_string(),

        "eu-north-1" => "STOCKHOLM".to_string(),

        "eu-south-1" => "MILAN".to_string(),

        "eu-south-2" => "SPAIN".to_string(),

        "ap-northeast-1" => "TOKYO".to_string(),

        "ap-northeast-2" => "SEOUL".to_string(),

        "ap-northeast-3" => "OSAKA".to_string(),

        "ap-southeast-1" => "SINGAPORE".to_string(),

        "ap-southeast-2" => "SYDNEY".to_string(),

        "ap-southeast-3" => "JAKARTA".to_string(),

        "ap-south-1" => "MUMBAI".to_string(),

        "ap-south-2" => "HYDERABAD".to_string(),

        "me-south-1" => "BAHRAIN".to_string(),

        "me-central-1" => "UAE".to_string(),

        "af-south-1" => "CAPE TOWN".to_string(),

        _ => region.to_ascii_uppercase(),
    }
}

fn aws_border_group_display_name(border_group: &str, region: &str) -> String {
    if border_group == region {
        return aws_region_display_name(region);
    }

    match border_group {
        "us-east-1-atl-1" => "ATLANTA".to_string(),

        "us-east-1-bos-1" => "BOSTON".to_string(),

        "us-east-1-chi-1" => "CHICAGO".to_string(),

        "us-east-1-dfw-2" => "DALLAS".to_string(),

        "us-east-1-iah-2" => "HOUSTON".to_string(),

        "us-east-1-mci-1" => "KANSAS CITY".to_string(),

        "us-east-1-mia-1" => "MIAMI".to_string(),

        "us-east-1-msp-1" => "MINNEAPOLIS".to_string(),

        "us-east-1-nyc-1" => "NEW YORK".to_string(),

        "us-east-1-phl-1" => "PHILADELPHIA".to_string(),

        "us-west-2-den-1" => "DENVER".to_string(),

        "us-west-2-las-1" => "LAS VEGAS".to_string(),

        "us-west-2-lax-1" => "LOS ANGELES".to_string(),

        "us-west-2-phx-2" => "PHOENIX".to_string(),

        "us-west-2-pdx-1" => "PORTLAND".to_string(),

        _ => {
            // An unfamiliar Local Zone is not its parent region's datacenter.
            border_group.to_ascii_uppercase()
        }
    }
}

fn detect_server_location(game_server_ip: Option<&str>) -> Option<String> {
    let ip_text = game_server_ip?;

    let ip = ip_text.parse::<Ipv4Addr>().ok()?;

    let ranges = get_aws_ip_ranges()?;

    let mut best_match: Option<(u8, &AwsIpv4Prefix)> = None;

    for range in ranges {
        let Ok(network) = range.ip_prefix.parse::<Ipv4Net>() else {
            continue;
        };

        if !network.contains(&ip) {
            continue;
        }

        let prefix_length = network.prefix_len();

        let should_replace = best_match
            .as_ref()
            .map(|(current_prefix_length, _)| prefix_length > *current_prefix_length)
            .unwrap_or(true);

        if should_replace {
            best_match = Some((prefix_length, range));
        }
    }

    let (_, matched_range) = best_match?;

    Some(aws_border_group_display_name(
        &matched_range.network_border_group,
        &matched_range.region,
    ))
}

fn parse_average_fps_from_line(line: &str) -> Option<f64> {
    let fps_position = line.find("AvgFPS:")?;

    let fps_start = fps_position + "AvgFPS:".len();

    let fps_remaining = &line[fps_start..];

    let fps_text = fps_remaining
        .split(|character: char| character == ',' || character.is_whitespace())
        .find(|value| !value.is_empty())?;

    fps_text
        .parse::<f64>()
        .ok()
        .filter(|value| value.is_finite() && *value >= 0.0)
}

fn waiting(log_found: bool) -> MatchStateResult {
    MatchStateResult {
        state: "waiting".into(),
        log_found,
        ..Default::default()
    }
}

fn detect_match_state() -> Result<MatchStateResult, String> {
    let Some(log_path) = get_fortnite_log_path().filter(|path| path.exists()) else {
        return Ok(waiting(false));
    };
    if !is_fortnite_running()? {
        return Ok(waiting(true));
    }
    let size = fs::metadata(&log_path)
        .map_err(|e| format!("Cannot read Fortnite log: {e}"))?
        .len();
    if size > 64 * 1024 * 1024 {
        return Err("Fortnite log exceeds 64 MB; restart Fortnite to rotate the log.".into());
    }
    let log_contents =
        fs::read_to_string(&log_path).map_err(|e| format!("Cannot read Fortnite log: {e}"))?;
    Ok(parse_match_log(&log_contents))
}
fn parse_match_log(log: &str) -> MatchStateResult {
    const START: &str = "Snapshot: Start of Match (Athena_GameState_C";
    const STOPS: [&str; 3] = [
        "Snapshot: End of Match (Athena_GameState_C",
        "Old Location: {InGame} / New Location: {ReturningToFrontEnd}",
        "leaving session",
    ];
    let Some(start) = log.rfind(START) else {
        return waiting(true);
    };
    let before = &log[..start];
    let current = &log[start..];
    let ended = STOPS.iter().any(|marker| current.contains(marker));
    // Connection events can precede the start snapshot. Never borrow a previous game's server.
    let boundary = STOPS
        .iter()
        .chain([&START])
        .filter_map(|marker| before.rfind(marker))
        .max()
        .unwrap_or(0);
    let connection = &log[boundary..];
    let (game_server_ip, game_server_port) = detect_game_server(connection);
    let line_start = before.rfind('\n').map_or(0, |i| i + 1);
    MatchStateResult {
        match_id: log[line_start..].lines().next().map(str::to_owned),
        state: if ended { "match_ended" } else { "in_match" }.into(),
        log_found: true,
        region: detect_matchmaking_region(connection),
        server_location: detect_server_location(game_server_ip.as_deref()),
        game_server_ip,
        game_server_port,
        average_fps: current.lines().rev().find_map(parse_average_fps_from_line),
    }
}

#[tauri::command]
async fn measure_latency(host: String) -> Result<LatencyResult, String> {
    if host.len() > 253
        || host.is_empty()
        || !host
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
    {
        return Err("Invalid ping host".into());
    }
    tauri::async_runtime::spawn_blocking(move || LatencyResult {
        latency_ms: measure_icmp_latency(&host),
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_match_state() -> Result<MatchStateResult, String> {
    tauri::async_runtime::spawn_blocking(detect_match_state)
        .await
        .map_err(|e| e.to_string())?
}

// Limit both concurrency and runtime. A hung monitor must not permanently lock sampling.
static HARDWARE_MONITOR: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(1);
static INPUT_MONITOR: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(1);
async fn monitor_output(
    app: &AppHandle,
    name: &str,
    timeout_seconds: u64,
) -> Result<String, String> {
    use tauri_plugin_shell::process::CommandEvent;
    let command = app
        .shell()
        .sidecar("FortcyMonitor")
        .map_err(|e| format!("Cannot prepare {name}: {e}"))?
        .arg(name);
    let (mut events, child) = command
        .spawn()
        .map_err(|e| format!("Cannot run {name}: {e}"))?;
    let outcome = tokio::time::timeout(Duration::from_secs(timeout_seconds), async {
        let mut stdout = Vec::new();
        while let Some(event) = events.recv().await {
            match event {
                CommandEvent::Stdout(bytes) => {
                    stdout.extend(bytes);
                    stdout.push(b'\n');
                    if stdout.len() > 65536 {
                        return Err("Monitor returned excessive output.".into());
                    }
                }
                CommandEvent::Error(error) => return Err(error),
                CommandEvent::Terminated(status) => {
                    if status.code != Some(0) {
                        return Err(format!("{name} exited unsuccessfully."));
                    }
                    return String::from_utf8(stdout).map_err(|e| e.to_string());
                }
                _ => {}
            }
        }
        Err(format!("{name} closed without a result."))
    })
    .await;
    match outcome {
        Ok(Ok(stdout)) => Ok(stdout),
        Ok(Err(error)) => {
            let _ = child.kill();
            Err(error)
        }
        Err(_) => {
            let _ = child.kill();
            Err(format!("{name} timed out and was stopped."))
        }
    }
}
#[tauri::command]
async fn get_hardware_temperatures(app: AppHandle) -> Result<HardwareTemperatureResult, String> {
    let _permit = HARDWARE_MONITOR
        .try_acquire()
        .map_err(|_| "Temperature sampling is already running")?;
    let output = monitor_output(&app, "temperatures", 15).await?;
    serde_json::from_str(output.trim()).map_err(|e| format!("Invalid hardware monitor result: {e}"))
}
#[tauri::command]
async fn measure_input_latency(app: AppHandle) -> Result<InputLatencyResult, String> {
    let _permit = INPUT_MONITOR
        .try_acquire()
        .map_err(|_| "Input sampling is already running")?;
    let output = monitor_output(&app, "input", 20).await?;
    serde_json::from_str(output.trim()).map_err(|e| format!("Invalid input monitor result: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            use tauri::Manager;
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![
            measure_latency,
            get_match_state,
            get_hardware_temperatures,
            measure_input_latency,
            export_fortnite_settings,
            restore_fortnite_settings,
            apply_fortcy_performance_settings,
            open_fortnite_backup_folder,
            get_settings_backup_info,
            import_fortnite_settings,
            get_local_fortnite_preference,
            set_local_fortnite_preference
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod audit_tests {
    use super::*;
    #[test]
    fn unfamiliar_local_zone_is_not_mislabeled_as_its_parent_region() {
        assert_eq!(
            aws_border_group_display_name("us-east-1-unfamiliar-1", "us-east-1"),
            "US-EAST-1-UNFAMILIAR-1"
        );
        assert_eq!(
            aws_border_group_display_name("us-east-1-dfw-2", "us-east-1"),
            "DALLAS"
        );
        assert_eq!(
            aws_border_group_display_name("us-east-1", "us-east-1"),
            "N. VIRGINIA"
        );
    }
    #[test]
    fn validates_addresses() {
        assert_eq!(
            parse_ipv4_and_port(" 1.2.3.4:9000 "),
            Some(("1.2.3.4".into(), 9000))
        );
        assert_eq!(parse_ipv4_and_port("1.2.3.4:99999"), None);
        assert_eq!(parse_ipv4_and_port("invalid:9000"), None);
    }
    #[test]
    fn refuses_invalid_fps() {
        assert_eq!(
            parse_average_fps_from_line("AvgFPS: 144.25, other"),
            Some(144.25)
        );
        assert_eq!(parse_average_fps_from_line("AvgFPS: NaN"), None);
        assert_eq!(parse_average_fps_from_line("AvgFPS: -10"), None);
    }
    #[test]
    fn matches_have_distinct_ids_and_end_without_fps() {
        let start = "[2026.10.04-12.00.00] Snapshot: Start of Match (Athena_GameState_C)";
        let first = parse_match_log(start);
        assert_eq!(first.state, "in_match");
        assert_eq!(first.average_fps, None);
        let end = parse_match_log(&format!(
            "{start}\nSnapshot: End of Match (Athena_GameState_C)"
        ));
        assert_eq!(end.state, "match_ended");
        let next = parse_match_log(&format!("{start}\nSnapshot: End of Match (Athena_GameState_C)\n[2026.10.04-12.30.00] Snapshot: Start of Match (Athena_GameState_C)"));
        assert_eq!(next.state, "in_match");
        assert_ne!(first.match_id, next.match_id);
    }
    #[test]
    fn drops_prior_server_and_region_when_a_new_match_starts() {
        let log = "GameNetDriver RemoteAddr: 192.0.2.1:9200,\n/Fortnite.com/Matchmaking:Region [NA]\nSnapshot: End of Match (Athena_GameState_C)\nSnapshot: Start of Match (Athena_GameState_C)";
        let next = parse_match_log(log);
        assert_eq!(next.game_server_ip, None);
        assert_eq!(next.region, None);
        let connections =
            "GameNetDriver RemoteAddr: 192.0.2.1:9200,\nLogNet: Browse: 192.0.2.2:9300/Game";
        assert_eq!(
            detect_game_server(connections),
            (Some("192.0.2.2".into()), Some(9300))
        );
    }
    #[test]
    fn old_fps_does_not_leak_into_new_matches() {
        let content = "AvgFPS: 999\nSnapshot: Start of Match (Athena_GameState_C)\nno fps";
        assert_eq!(parse_match_log(content).average_fps, None);
    }
}
