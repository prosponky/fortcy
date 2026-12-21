import { BenchmarkSession, type BenchmarkEngine } from "./BenchmarkEngine";
import { TauriFortniteDetectionService, type FortniteDetectionService } from "./FortniteDetectionService";
import { TauriHardwareMonitoringService, type HardwareMonitoringService } from "./HardwareMonitoringService";
import { TauriInputLatencyService, type InputLatencyService } from "./InputLatencyService";
import { TauriPingService, type PingService } from "./PingService";
import { TauriSettingsBackupService, type SettingsBackupService } from "./SettingsBackupService";
import { TauriStorageManager, type StorageManager } from "./StorageManager";
import { TauriFortnitePreferenceService, type FortnitePreferenceService } from "./FortnitePreferenceService";
interface FortcyServices {
  benchmark: BenchmarkEngine; ping: PingService;
  fortnite: FortniteDetectionService; hardwareMonitoring: HardwareMonitoringService;
  inputLatency: InputLatencyService; settingsBackup: SettingsBackupService;
  storage: StorageManager; fortnitePreference: FortnitePreferenceService;
}
export const services: FortcyServices = {
  benchmark: new BenchmarkSession(),
  ping: new TauriPingService(), fortnite: new TauriFortniteDetectionService(),
  hardwareMonitoring: new TauriHardwareMonitoringService(), inputLatency: new TauriInputLatencyService(),
  settingsBackup: new TauriSettingsBackupService(), storage: new TauriStorageManager(),
  fortnitePreference: new TauriFortnitePreferenceService(),
};
export * from "./BenchmarkEngine";
export * from "./FortniteDetectionService";
export * from "./HardwareMonitoringService";
export * from "./InputLatencyService";
export * from "./PingService";
export * from "./SettingsBackupService";
export * from "./StorageManager";
