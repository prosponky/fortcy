import { create } from "zustand";
import { services } from "../services";
import type { SettingsBackupInfo } from "../types/services";
interface SettingsStore {
  lastBackup: string; backupPath: string; hasBackup: boolean;
  status: string; error: string | null; isBusy: boolean;
  loadBackupInfo: () => Promise<void>;
  createBackup: () => Promise<void>; restoreBackup: () => Promise<void>;
  importSettings: () => Promise<void>; applyPerformanceSettings: () => Promise<void>;
  openBackupFolder: () => Promise<void>; resetSettingsState: () => void;
}
const initialState = { lastBackup: "No backup yet", backupPath: "", hasBackup: false, status: "Ready", error: null, isBusy: false };
const backupState = (info: SettingsBackupInfo) => ({
  hasBackup: info.exists, backupPath: info.backupPath ?? "",
  lastBackup: info.exists && info.createdAt ? new Date(info.createdAt).toLocaleString() : "No backup yet",
});
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
export const useSettingsStore = create<SettingsStore>((set, get) => {
  let revision = 0;
  const run = async (busy: string, action: () => Promise<string>) => {
    if (get().isBusy) return;
    ++revision;
    set({ isBusy: true, status: busy, error: null });
    try { set({ status: await action() }); }
    catch (error) { set({ status: "Action failed", error: message(error) }); }
    finally { set({ isBusy: false }); }
  };
  return {
    ...initialState,
    loadBackupInfo: async () => {
      if (get().isBusy) return;
      const current = ++revision;
      try {
        const info = await services.settingsBackup.getBackupInfo();
        if (revision === current) set({ ...backupState(info), error: null });
      } catch (error) {
        if (revision === current) set({ error: message(error) });
      }
    },
    createBackup: () => run("Saving settings...", async () => {
      set(backupState(await services.settingsBackup.createBackup())); return "Backup complete";
    }),
    restoreBackup: () => run("Restoring settings...", async () => {
      await services.settingsBackup.restoreBackup(); return "Restore complete";
    }),
    importSettings: () => run("Choosing settings...", async () => {
      return await services.settingsBackup.importSettings() ? "Import complete" : "Nothing imported";
    }),
    applyPerformanceSettings: () => run("Applying performance settings...", async () => {
      set(backupState(await services.settingsBackup.applyPerformanceSettings())); return "Performance settings applied";
    }),
    openBackupFolder: () => run("Opening backup folder...", async () => {
      await services.settingsBackup.openBackupFolder(); return "Backup folder opened";
    }),
    resetSettingsState: () => { if (!get().isBusy) { ++revision; set(initialState); } },
  };
});
