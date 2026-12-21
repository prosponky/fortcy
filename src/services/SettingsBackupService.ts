import { invoke } from "@tauri-apps/api/core";
import type { SettingsBackupInfo } from "../types/services";
export interface SettingsBackupService {
  getBackupInfo(): Promise<SettingsBackupInfo>;
  createBackup(): Promise<SettingsBackupInfo>;
  restoreBackup(): Promise<void>;
  importSettings(): Promise<boolean>;
  applyPerformanceSettings(): Promise<SettingsBackupInfo>;
  openBackupFolder(): Promise<void>;
}
export class TauriSettingsBackupService implements SettingsBackupService {
  getBackupInfo(): Promise<SettingsBackupInfo> { return invoke("get_settings_backup_info"); }
  createBackup(): Promise<SettingsBackupInfo> { return invoke("export_fortnite_settings"); }
  restoreBackup(): Promise<void> { return invoke("restore_fortnite_settings"); }
  importSettings(): Promise<boolean> { return invoke("import_fortnite_settings"); }
  applyPerformanceSettings(): Promise<SettingsBackupInfo> { return invoke("apply_fortcy_performance_settings"); }
  openBackupFolder(): Promise<void> { return invoke("open_fortnite_backup_folder"); }
}
