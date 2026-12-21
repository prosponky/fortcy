import { beforeEach, describe, expect, it, vi } from "vitest";
const service = vi.hoisted(() => ({
  getBackupInfo: vi.fn(), createBackup: vi.fn(), restoreBackup: vi.fn(),
  importSettings: vi.fn(), applyPerformanceSettings: vi.fn(), openBackupFolder: vi.fn(),
}));
vi.mock("../src/services", () => ({ services: { settingsBackup: service } }));
import { useSettingsStore } from "../src/stores/settingsStore";
const backup = { exists: true, backupPath: "D:\\Downloads\\Fortcy-Fortnite-Settings\\Backup", createdAt: "2026-10-04T12:00:00Z" };
beforeEach(() => { vi.resetAllMocks(); useSettingsStore.setState({ lastBackup: "No backup yet", hasBackup: false, backupPath: "", isBusy: false, error: null, status: "Ready" }); });
describe("Fortnite settings state", () => {
  it("cancel means Nothing imported and unlocks every action", async () => {
    service.importSettings.mockResolvedValue(false);
    await useSettingsStore.getState().importSettings();
    expect(useSettingsStore.getState()).toMatchObject({ status: "Nothing imported", isBusy: false, hasBackup: false });
  });
  it("unlocks on failures and displays the real reason", async () => {
    service.restoreBackup.mockRejectedValue("Close Fortnite first");
    await useSettingsStore.getState().restoreBackup();
    expect(useSettingsStore.getState()).toMatchObject({ isBusy: false, error: "Close Fortnite first" });
  });
  it("loads real backup metadata on launch and after saving", async () => {
    service.getBackupInfo.mockResolvedValue(backup); service.createBackup.mockResolvedValue(backup);
    await useSettingsStore.getState().loadBackupInfo();
    expect(useSettingsStore.getState()).toMatchObject({ hasBackup: true, backupPath: backup.backupPath });
    await useSettingsStore.getState().createBackup();
    expect(useSettingsStore.getState()).toMatchObject({ status: "Backup complete", isBusy: false });
  });
  it("does not run two mutations simultaneously", async () => {
    let finish!: (value: boolean) => void;
    service.importSettings.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const operation = useSettingsStore.getState().importSettings();
    await useSettingsStore.getState().createBackup();
    expect(service.createBackup).not.toHaveBeenCalled();
    finish(false); await operation;
  });
  it("handles folder-opening failures without an unhandled rejection", async () => {
    service.openBackupFolder.mockRejectedValue(new Error("Explorer unavailable"));
    await useSettingsStore.getState().openBackupFolder();
    expect(useSettingsStore.getState().error).toBe("Explorer unavailable");
  });
});
it("keeps a new backup when an earlier folder lookup finishes late", async () => {
  let done!: (value: unknown) => void;
  service.getBackupInfo.mockImplementation(() => new Promise(resolve => { done = resolve; }));
  const pending = useSettingsStore.getState().loadBackupInfo();
  service.createBackup.mockResolvedValue(backup);
  await useSettingsStore.getState().createBackup();
  done({ exists: false, backupPath: null, createdAt: null });
  await pending;
  expect(useSettingsStore.getState()).toMatchObject({ hasBackup: true, backupPath: backup.backupPath });
});
