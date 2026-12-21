import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
const fixture = vi.hoisted(() => ({ state: {} as Record<string, unknown>, preference: {} as Record<string, unknown> }));
vi.mock("../src/stores/pingStore", () => ({ usePingStore: () => fixture.state }));
vi.mock("../src/stores/resultsStore", () => ({ useResultsStore: () => null }));
vi.mock("../src/stores/preferenceStore", () => ({ usePreferenceStore: () => ({ ...fixture.preference, loadPreference: vi.fn(), savePreference: vi.fn() }) }));
vi.mock("../src/services", () => ({ services: { storage: { getBenchmarks: vi.fn() } } }));
import PingPage from "../src/pages/ping/PingPage";
beforeEach(() => {
  fixture.state = { isTesting: false, hasTested: false, values: [], subregionValues: {}, testedAt: null, error: null, testAllRegions: vi.fn() };
  fixture.preference = { preference: null, isSaving: false, savedLocally: false, error: null };
});
it("keeps all seven North America locations and match comparison in the compact layout", () => {
  const html = renderToStaticMarkup(<PingPage />);
  expect(html.match(/class="ping-region-button/g)).toHaveLength(6);
  expect(html.match(/class="ping-region-flags"/g)).toHaveLength(6);
  expect(html).toContain("United States · Mexico");
  expect(html).toContain("United Kingdom · France · Germany");
  expect(html).toContain("Australia");
  expect(html).toContain("Japan");
  expect(html).toContain("Bahrain · India · Israel");
  expect(html.match(/class="ping-subregion-row/g)).toHaveLength(7);
  for (const name of ["Virginia", "Ohio", "Iowa", "Texas", "Mexico", "Northern California", "Oregon"]) expect(html).toContain(name);
  expect(html).toContain("YOUR MATCH SERVER COMPARISON");
  expect(html).toContain("Set as default");
  expect(html).toContain("Cloud may replace this preference");
  expect(html).toContain("Waiting for games");
  expect(html).not.toContain("RECOMMENDED</span>");
  expect(html.match(/class="ping-subregion-row[^>]*aria-pressed="false"/g)).toHaveLength(7);
  expect(html).toContain("Test to get a recommendation");
  expect(html).not.toContain("No backup");
});
it("shows readings and highlights the lowest subregion without adding another panel", () => {
  fixture.state = { ...fixture.state, hasTested: true, values: [32, 112, null, null, null, null], subregionValues: { virginia: 32, ohio: 43 }, testedAt: "2026-10-04T12:00:00Z" };
  const html = renderToStaticMarkup(<PingPage />);
  expect(html.match(/ping-subregion-row is-lowest/g)).toHaveLength(1);
  expect(html).toContain("North America · 32 ms");
  expect(html).toContain("43 ms");
  expect(html).toContain("RECOMMENDED</span>");
  expect(html).toContain("Selected: Virginia");
  expect(html).toContain("Recommended: Virginia");
  expect(html).toContain('aria-label="Set Virginia as default"');
  expect(html.match(/class="ping-subregion-row[^>]*aria-pressed="true"/g)).toHaveLength(1);
  expect(html.match(/class="ping-subregion-row/g)).toHaveLength(7);
});
it("keeps failure messaging in the reserved footer and re-enables testing", () => {
  fixture.state = { ...fixture.state, error: "No endpoints responded. ICMP may be blocked." };
  const html = renderToStaticMarkup(<PingPage />);
  expect(html).toContain('class="ping-test-note is-error" role="alert"');
  expect(html).toContain("ICMP may be blocked");
  expect(html).toMatch(/class="ping-test-button"[^>]*>/);
  expect(html).not.toMatch(/class="ping-test-button"[^>]*disabled/);
});
it("keeps the same rows while testing and disables the test button", () => {
  fixture.state = { ...fixture.state, isTesting: true };
  const html = renderToStaticMarkup(<PingPage />);
  expect(html).toContain('disabled=""');
  expect(html).toContain('aria-busy="true"');
  expect(html).toContain("TESTING...");
  expect(html.match(/class="ping-subregion-row/g)).toHaveLength(7);
});
it("shows the actual saved location without the no-backup text", () => {
  fixture.preference = { ...fixture.preference, savedLocally: true, preference: { regionCode: "NA", subregionCode: "OH", profilePath: "C:/Profile/ClientSettings.Sav" } };
  const html = renderToStaticMarkup(<PingPage />);
  expect(html).toContain("Saved locally: Ohio");
  expect(html).toContain('class="ping-preference-message is-saved"');
  expect(html).not.toContain("No backup");
});
