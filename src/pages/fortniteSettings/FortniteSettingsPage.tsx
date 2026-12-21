import { Clock3, Download, FileUp, FolderOpen, ShieldCheck, Upload, Zap } from "lucide-react";
import { useEffect } from "react";
import PageHeader from "../../components/PageHeader";
import { useSettingsStore } from "../../stores/settingsStore";

export default function FortniteSettingsPage() {
  const {
    loadBackupInfo, createBackup, restoreBackup, importSettings, applyPerformanceSettings, openBackupFolder,
    isBusy, hasBackup, status, lastBackup, backupPath, error,
  } = useSettingsStore();
  useEffect(() => { void loadBackupInfo(); }, [loadBackupInfo]);
  const complete = status.endsWith("complete") || status === "Performance settings applied";

  return <>
    <PageHeader title="Fortnite Settings" subtitle="Close Fortnite before saving or changing settings." />
    <div className="page-stack settings">
      <div className="settings-actions">
        <button className="panel" disabled={isBusy} onClick={() => void createBackup()}>
          <Download size={18} aria-hidden />
          <strong>Save My Graphics Settings</strong>
          <span>Save a dated copy of your Fortnite settings.</span>
        </button>
        <button className="panel" disabled={isBusy || !hasBackup} onClick={() => void restoreBackup()}>
          <Upload size={18} aria-hidden />
          <strong>Restore My Saved Settings</strong>
          <span>{hasBackup ? "Restore your most recent backup." : "Save your settings to enable restore."}</span>
        </button>
      </div>
      <section className="panel row">
        <div><h2>Upload My Settings</h2><p>Import Fortnite INI files from this PC.</p></div>
        <button disabled={isBusy} className="secondary" onClick={() => void openBackupFolder()}>
          <FolderOpen size={15} aria-hidden />Open backup folder
        </button>
        <button disabled={isBusy} className="secondary" onClick={() => void importSettings()}>
          <FileUp size={15} aria-hidden />Choose INI files
        </button>
      </section>
      <section className="panel row preset">
        <span className="bolt"><Zap size={20} fill="currentColor" aria-hidden /></span>
        <div><h2>Fortcy Performance Settings</h2>
          <p>Backs up your settings, lowers graphics quality and turns off VSync. Your resolution, FPS cap and controls stay the same.</p>
        </div>
        <button disabled={isBusy} className="primary" onClick={() => void applyPerformanceSettings()}>Apply</button>
      </section>
      <section className="panel row">
        <div><h2 className="caption"><Clock3 size={14} aria-hidden />Last backup</h2>
          <strong className="backup-date">{lastBackup}</strong>
          {backupPath && <p className="backup-path" title={backupPath}>{backupPath}</p>}
        </div>
        <span role="status" className={`settings-status ${error ? "bad" : complete ? "good" : ""}`}>
          <ShieldCheck size={15} aria-hidden />{error ? "Action failed" : status}
        </span>
      </section>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  </>;
}
