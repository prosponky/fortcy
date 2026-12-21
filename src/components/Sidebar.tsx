import { BarChart3, ExternalLink, Gamepad2, Settings, Signal } from "lucide-react";
import { useState } from "react";
import { NavLink } from "react-router-dom";
import { openUrl } from "@tauri-apps/plugin-opener";
import fortcyLogo from "../assets/fortcy-logo.png";

const navItems = [
  { to: "/benchmark", label: "Benchmark", icon: Gamepad2 },
  { to: "/ping", label: "Ping", icon: Signal },
  { to: "/settings", label: "Fortnite Settings", icon: Settings },
  { to: "/results", label: "Results", icon: BarChart3 },
];

export default function Sidebar({ onCheckUpdates, isCheckingUpdates }: { onCheckUpdates: () => void; isCheckingUpdates: boolean }) {
  const [discordError, setDiscordError] = useState(false);
  const openDiscord = async () => {
    setDiscordError(false);
    try { await openUrl("https://discord.gg/jfxCQwzbQu"); }
    catch { setDiscordError(true); }
  };

  return <aside className="sidebar">
    <div className="brand"><img src={fortcyLogo} alt="Fortcy" draggable={false} /></div>
    <nav aria-label="Main">
      {navItems.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to}>
        <Icon size={18} strokeWidth={1.8} aria-hidden />{label}
      </NavLink>)}
    </nav>
    <footer>
      <button className="secondary" onClick={() => void openDiscord()}><ExternalLink size={15} aria-hidden />Discord</button>
      {discordError && <p className="error" role="alert">Couldn't open Discord. Visit discord.gg/jfxCQwzbQu.</p>}
      <button onClick={onCheckUpdates} disabled={isCheckingUpdates}>
        {isCheckingUpdates ? "Checking for updates…" : "Check for updates"}
      </button>
      <strong>OPTIMIZE PRIME</strong>
      <span>Fortcy v{__APP_VERSION__}</span>
    </footer>
  </aside>;
}
