import { useEffect, useState } from "react";
import { Check, Radio, Trophy } from "lucide-react";
import PageHeader from "../../components/PageHeader";
import RegionFlags from "../../components/RegionFlags";
import { fortnitePingRegions, fortniteSubregions, subregionsFor } from "../../services/PingService";
import { usePingStore } from "../../stores/pingStore";
import { services } from "../../services";
import { useResultsStore } from "../../stores/resultsStore";
import { usePreferenceStore } from "../../stores/preferenceStore";
import { recommendServer, type ServerRecommendation } from "../../services/ServerRecommendation";
import "./PingPage.css";

function PingPage() {
  const { isTesting, hasTested, values, subregionValues, testedAt, error, testAllRegions } = usePingStore();
  const [selected, setSelected] = useState("north-america");
  const [selectedSubregion, setSelectedSubregion] = useState<string | null>(null);
  const { preference, isSaving, savedLocally, error: preferenceError, loadPreference, savePreference } = usePreferenceStore();
  useEffect(() => { void loadPreference(); }, [loadPreference]);
  const [recommendation, setRecommendation] = useState<ServerRecommendation | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const latestResult = useResultsStore(state => state.latestResult);
  useEffect(() => {
    let cancelled = false;
    void services.storage.getBenchmarks().then(records => {
      if (!cancelled) { setRecommendation(recommendServer(records)); setHistoryError(null); }
    }).catch(() => { if (!cancelled) { setRecommendation(null); setHistoryError("Couldn't read match history."); } });
    return () => { cancelled = true; };
  }, [latestResult]);
  const responding = values.map((ping, index) => ({ ping, index })).filter(item => item.ping !== null);
  const best = hasTested ? responding.sort((a, b) => a.ping! - b.ping!)[0] : undefined;
  const selectedRegion = fortnitePingRegions.find(region => region.id === selected)!;
  const subregions = subregionsFor(selected);
  const candidates = subregions.filter(subregion => subregionValues[subregion.id] !== null && subregionValues[subregion.id] !== undefined);
  const preferred = hasTested ? candidates.sort((a, b) => subregionValues[a.id]! - subregionValues[b.id]!)[0] : undefined;
  const chosen = subregions.find(subregion => subregion.id === selectedSubregion) ?? preferred;
  const latency = (value: number | null | undefined) => isTesting ? "..." : value === null || value === undefined ? "--" : `${value} ms`;
  const localName = preference?.subregionCode ? fortniteSubregions.find(s => s.host === `ping-${preference.subregionCode.toLowerCase()}.ds.on.epicgames.com`)?.name ?? preference.subregionCode : "Auto";

  return <div className="ping-page">
    <header className="ping-page-header">
      <PageHeader title="Ping" subtitle="Find the fastest location in each region" />
      <div className="ping-test-controls">
        <button type="button" className="ping-test-button" disabled={isTesting} onClick={() => void testAllRegions()}>
          <Radio size={15} aria-hidden="true" /> {isTesting ? "TESTING..." : "TEST SERVERS"}
        </button>
        <span className="ping-catalog-date">{fortniteSubregions.length} locations · {fortnitePingRegions.length} regions</span>
      </div>
    </header>

    <div className="ping-comparison">
      <section className="ping-regions" aria-label="Region selection">
        <div className="ping-section-caption"><span>REGIONS</span><span>BEST PING</span></div>
        <div className="ping-region-list">
          {fortnitePingRegions.map((region, index) => <button key={region.id} type="button"
            className={`ping-region-button${selected === region.id ? " is-selected" : ""}`}
            aria-pressed={selected === region.id} onClick={() => { if (region.id !== selected) { setSelected(region.id); setSelectedSubregion(null); } }}>
            <RegionFlags regionId={region.id} />
            <span className="ping-region-label"><strong>{region.name}</strong><small>{region.location}</small></span>
            <strong className="ping-region-latency">{latency(values[index])}</strong>
          </button>)}
        </div>
        <div className="ping-lowest-region" aria-live="polite">
          <Trophy size={17} aria-hidden="true" />
          <div><span>LOWEST PING</span><strong>{isTesting ? "Comparing..." : best ? `${fortnitePingRegions[best.index].name} · ${best.ping} ms` : hasTested ? "No replies" : "Run a server test"}</strong></div>
        </div>
      </section>

      <section className="ping-subregions" aria-label="Subregion results" aria-busy={isTesting}>
        <header className="ping-subregion-header">
          <div><h2>{selectedRegion.name}</h2><span>{isTesting ? "Testing your connection..." : testedAt ? `Tested ${new Date(testedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "Choose a location or test all servers"}</span></div>
          <span className="ping-count">{subregions.length} {subregions.length === 1 ? "location" : "locations"}</span>
        </header>
        <div className="ping-subregion-list">
          {subregions.map(subregion => <button key={subregion.id} type="button"
            className={`ping-subregion-row${preferred?.id === subregion.id ? " is-lowest" : ""}${chosen?.id === subregion.id ? " is-chosen" : ""}`}
            aria-pressed={chosen?.id === subregion.id} disabled={isSaving}
            onClick={() => setSelectedSubregion(subregion.id)}>
            <span className="ping-subregion-name"><span className="ping-choice-indicator" aria-hidden="true">{chosen?.id === subregion.id && <Check size={10} />}</span>{subregion.name}</span>
            <span className="ping-subregion-reading">
              {preferred?.id === subregion.id && <span className="ping-lowest-label">RECOMMENDED</span>}
              <strong>{latency(subregionValues[subregion.id])}</strong>
            </span>
          </button>)}
        </div>
        <footer className="ping-subregion-footer">
          <div className={`ping-test-note${error ? " is-error" : ""}`} role={error ? "alert" : undefined}>
            {error ?? "Each region shows its lowest test ping. In-game ping may differ. -- means no reply."}
          </div>
          <div className="ping-preference-action">
            <div className="ping-preference-copy">
              <strong>{chosen ? `Selected: ${chosen.name}` : "Select a location to set as default"} · {isTesting ? "Comparing..." : preferred ? `Recommended: ${preferred.name}` : hasTested ? "No replies here" : "Test to get a recommendation"}</strong>
              <span className={`ping-preference-message${preferenceError ? " is-error" : savedLocally ? " is-saved" : ""}`}
                role={preferenceError ? "alert" : "status"} title={preferenceError ?? preference?.profilePath}>
                {isSaving ? "Saving local profile..." : preferenceError ?? (savedLocally ? `Saved locally: ${localName}` : preference ? `Local profile: ${localName} · Close Fortnite to change` : "Reading local profile...")}
              </span>
              <small>Cloud may replace this preference. Match location can vary.</small>
            </div>
            <button type="button" className="ping-default-button" disabled={isSaving || isTesting || !chosen}
              aria-label={chosen ? `Set ${chosen.name} as default` : "Set as default"}
              onClick={() => { if (chosen) void savePreference(chosen.id); }}>
              {isSaving ? "Saving..." : "Set as default"}
            </button>
          </div>
        </footer>
      </section>
    </div>

    <section className="ping-match-summary" aria-label="Match server comparison">
      <div className="ping-match-copy">
        <h2>{recommendation && recommendation.comparedServers < 2 ? "RECENT MATCH SERVER" : "YOUR MATCH SERVER COMPARISON"}</h2>
        <p>{recommendation ? `${recommendation.games} matches here · ${recommendation.comparedServers === 1 ? "One location recorded" : recommendation.comparedServers + " locations compared"}` :
          historyError ?? "Play two matches per location to compare ping."}</p>
        <small>Last 30 days · Locations are estimates based on the match server’s IP.</small>
      </div>
      <div className={`ping-match-result${recommendation ? " is-ready" : ""}`}>
        <strong>{recommendation?.region ?? "Waiting for games"}</strong>
        <span>{recommendation ? `${recommendation.ping} ms average` : "Updates after your matches"}</span>
      </div>
    </section>
  </div>;
}
export default PingPage;
