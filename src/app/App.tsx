import { useEffect, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import SplashScreen from "../components/SplashScreen";
import MainLayout from "../layouts/MainLayout";
import { useBenchmarkStore } from "../stores/benchmarkStore";

import { useSettingsStore } from "../stores/settingsStore";
import { usePreferenceStore } from "../stores/preferenceStore";

function installBlocker() {
  const benchmark = useBenchmarkStore.getState();
  if (benchmark.isRunning) return "Finish your match before installing.";
  if (benchmark.hasUnsavedResults) return "Wait for your results to save before installing.";
  if (useSettingsStore.getState().isBusy || usePreferenceStore.getState().isSaving)
    return "Finish changing your settings before installing.";
  return null;
}

function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [update, setUpdate] = useState<Update | null>(null);
  const [isInstalling, setIsInstalling] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);
  const alive = useRef(true);
  const currentUpdate = useRef<Update | null>(null);
  const checking = useRef(false);
  const installing = useRef(false);
  const checkMatchState = useBenchmarkStore(state => state.checkMatchState);

  const checkUpdates = async (manual = true) => {
    if (!isTauri() || checking.current || installing.current) return;
    checking.current = true; setIsChecking(true);
    try {
      const result = await check({ timeout: 15000 });
      if (!alive.current) { await result?.close(); return; }
      await currentUpdate.current?.close().catch(() => undefined);
      currentUpdate.current = result;
      setUpdate(result);
      setUpdateMessage(result ? null : manual ? "You're using the latest Fortcy version." : null);
    } catch {
      if (manual && alive.current) setUpdateMessage("Couldn't check for updates. Check your connection or try again later.");
    } finally {
      checking.current = false;
      if (alive.current) setIsChecking(false);
    }
  };

  useEffect(() => {
    alive.current = true;
    const timer = window.setTimeout(() => { void checkUpdates(false); }, 3500);
    return () => { alive.current = false; window.clearTimeout(timer); void currentUpdate.current?.close().catch(() => undefined); currentUpdate.current = null; };
  }, []);

  const installUpdate = async () => {
    if (!update || checking.current || installing.current || currentUpdate.current !== update) return;
    const reason = installBlocker();
    if (reason) { setUpdateMessage(reason); return; }
    installing.current = true; setIsInstalling(true); setUpdateMessage(null);
    let installed = false;
    try {
      await update.download(undefined, { timeout: 120000 });
      if (!alive.current) return;
      const blocked = installBlocker();
      if (blocked) { setUpdateMessage(blocked); return; }
      await update.install();
      installed = true;
      await relaunch();
    } catch {
      setUpdateMessage(installed ? "Update installed. Restart Fortcy to finish." : "Couldn't install the update. Please try again later.");
    } finally {
      installing.current = false;
      if (alive.current) setIsInstalling(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => setShowSplash(false), 2500);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (showSplash) return;
    void checkMatchState();
    const timer = window.setInterval(() => { void checkMatchState(); }, 2000);
    return () => window.clearInterval(timer);
  }, [checkMatchState, showSplash]);

  return showSplash ? <SplashScreen /> : <>
    <MainLayout onCheckUpdates={() => void checkUpdates()} isCheckingUpdates={isChecking || isInstalling} />
    {(update || updateMessage) && <div role="status" aria-live="polite" style={{ position: "fixed", right: 18, bottom: 18, zIndex: 100, width: 280, padding: 16, color: "#fff", background: "#061021", border: "1px solid #00e5ff", borderRadius: 12 }}>
      <div style={{ color: "#00e5ff", fontWeight: 900, fontSize: 12 }}>{update ? "UPDATE AVAILABLE" : "FORTCY UPDATES"}</div>
      <div style={{ marginTop: 6, color: "#a9bad4", fontSize: 11 }}>{updateMessage ?? `Fortcy ${update?.version} is ready.`}</div>
      {update && <button type="button" onClick={() => void installUpdate()} disabled={isInstalling || isChecking} className="primary" style={{ width: "100%", marginTop: 12 }}>{isInstalling ? "Installing..." : "Install update"}</button>}
      {!isInstalling && !isChecking && <button type="button" onClick={() => { setUpdateMessage(null); if (!update) return; void update.close().catch(() => undefined); currentUpdate.current = null; setUpdate(null); }} style={{ marginTop: 8, color: "#a9bad4", background: "none", border: 0, cursor: "pointer" }}>Dismiss</button>}
    </div>}
  </>;
}
export default App;
