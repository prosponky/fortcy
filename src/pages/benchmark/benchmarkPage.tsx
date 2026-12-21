import { CircleCheck, CircleDot, MapPin, Server, Wifi } from "lucide-react";
import PageHeader from "../../components/PageHeader";
import { metrics, formatReading } from "../../components/metrics";
import { useBenchmarkStore } from "../../stores/benchmarkStore";

export default function BenchmarkPage() {
  const state = useBenchmarkStore();
  const { matchState, logFound, matchRegion, gameServerIp, gameServerPort, serverLocation, monitoringError } = state;
  const idle = matchState === "waiting";
  const Icon = idle ? CircleDot : CircleCheck;
  const [title, detail] = {
    waiting: ["Waiting for a match", logFound ? "Join a Fortnite match to start recording." : "Launch Fortnite to create your game log."],
    in_match: ["Match in progress", "Fortcy is recording this match."],
    match_ended: ["Match ended", "Open Results to review your saved matches."],
  }[matchState];
  const server = gameServerIp && gameServerIp + (gameServerPort ? `:${gameServerPort}` : "");
  const connection = [
    { label: "Game server", icon: Server, value: server },
    { label: "Match region", icon: Wifi, value: matchRegion },
    { label: "Estimated location", icon: MapPin, value: serverLocation },
  ];

  return <>
    <PageHeader title="Benchmark" subtitle="Live match performance" />
    <div className="page-stack">
      <p className="hint"><strong>Keep Fortcy open while you play.</strong> Tracking starts automatically. FPS comes from Fortnite’s log.
        Ping measures network round trips. Input delay measures time in the Windows queue.</p>
      {monitoringError && <p className="error" role="alert">{monitoringError} Keep Fortcy open to retry saving.</p>}
      <section className={`panel row match-status ${matchState}`} role="status">
        <div><h2 className="caption">{title}</h2><p>{detail}</p></div>
        <Icon size={21} aria-hidden />
      </section>
      <dl className="panel connection">
        {connection.map(({ label, icon: Symbol, value }) => <div key={label}>
          <dt className="caption"><Symbol size={14} aria-hidden />{label}</dt>
          <dd>{value ?? "—"}</dd>
        </div>)}
      </dl>
      <dl className="readings">
        {metrics.map(metric => <div key={metric.key} className="panel">
          <dt className="caption"><metric.icon size={16} aria-hidden />{metric.label}</dt>
          <dd>{formatReading(metric, state[metric.key], idle)}</dd>
        </div>)}
      </dl>
    </div>
  </>;
}
