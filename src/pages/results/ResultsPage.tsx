import { useEffect } from "react";
import { BarChart3, MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import PageHeader from "../../components/PageHeader";
import { compareReadings, formatReading, metrics } from "../../components/metrics";
import { useResultsStore } from "../../stores/resultsStore";
import type { BenchmarkResult } from "../../types/services";

function matchTime(result: BenchmarkResult | null) {
  return result && new Date(result.startedAt).toLocaleString(undefined, {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  });
}

export default function ResultsPage() {
  const { latestResult: latest, previousResult: previous, isLoading, error, loadLatestResult } = useResultsStore();
  useEffect(() => { void loadLatestResult(); }, [loadLatestResult]);
  const oldLocation = previous?.serverLocation;
  const location = latest?.serverLocation;

  return <>
    <PageHeader title="Results" subtitle="Compare your last two matches" />
    <div className="page-stack">
      {error && <div className="panel row" role="alert">
        <p className="error">{error}</p>
        <button className="secondary" disabled={isLoading} onClick={() => void loadLatestResult()}>Retry</button>
      </div>}
      {!latest && !error && (isLoading ? <p role="status">Loading matches…</p> :
        <section className="panel empty-results">
          <BarChart3 size={32} aria-hidden />
          <h2>No matches recorded yet</h2>
          <p>Keep Fortcy open during a match. Finish two to see what changed.</p>
          <Link className="primary" to="/benchmark">Open Benchmark</Link>
        </section>)}
      {latest && <>
        <div className="panel results">
          <table aria-label="Match results">
            <thead><tr>
              <th scope="col">Metric</th>
              <th scope="col">Previous<small>{matchTime(previous)}</small></th>
              <th scope="col">Latest<small>{matchTime(latest)}</small></th>
              <th scope="col">Change</th>
            </tr></thead>
            <tbody>
              <tr>
                <th scope="row"><span className="caption"><MapPin size={14} aria-hidden />Location (est.)</span></th>
                <td>{oldLocation ?? "—"}</td><td>{location ?? "—"}</td>
                <td>{!oldLocation || !location ? "—" : oldLocation === location ? "Same" : "Changed"}</td>
              </tr>
              {metrics.map(metric => {
                const before = previous?.metrics[metric.key];
                const after = latest.metrics[metric.key];
                const change = compareReadings(metric, before, after);
                return <tr key={metric.key}>
                  <th scope="row"><span className="caption"><metric.icon size={14} aria-hidden />{metric.label}</span></th>
                  <td>{formatReading(metric, before)}</td>
                  <td>{formatReading(metric, after)}</td>
                  <td className={change.tone}>{change.label}</td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
        <p className="hint">{previous ? "A dash means the reading was unavailable. Ping can differ from the value shown in Fortnite." : "Finish one more match to compare results."}</p>
      </>}
    </div>
  </>;
}
