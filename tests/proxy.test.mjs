import { afterEach, expect, it, vi } from "vitest";
import { createStatsServer } from "../tools/stats-proxy.mjs";
let server;
afterEach(async () => { if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); server = null; } });
async function start(options) {
  server = createStatsServer(options);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${server.address().port}`;
}
it("reads actual provider statistics and sends the correct authorization header", async () => {
  const provider = vi.fn(async () => ({ ok: true, json: async () => ({ data: { account: { name: "Player" }, stats: { all: { overall: { wins: 2, kills: 9, matches: 5, winRate: 40 } } } } }) }));
  const url = await start({ apiKey: "test-only-not-a-real-key", fetchProvider: provider });
  const response = await fetch(url + "/stats/player?displayName=Player", { headers: { Origin: "http://localhost:1420" } });
  expect(await response.json()).toMatchObject({ wins: 2, kills: 9, matches: 5, winRate: 40 });
  expect(provider.mock.calls[0][1].headers.Authorization).toBe("test-only-not-a-real-key");
  await fetch(url + "/stats/player?displayName=Player"); expect(provider).toHaveBeenCalledTimes(1);
});
it("rejects foreign browser origins and wrong route suffixes", async () => {
  const provider = vi.fn(); const url = await start({ apiKey: "test", fetchProvider: provider });
  expect((await fetch(url + "/stats/player?displayName=Player", { headers: { Origin: "https://evil.example" } })).status).toBe(403);
  expect((await fetch(url + "/stats/player-extra?displayName=Player")).status).toBe(404); expect(provider).not.toHaveBeenCalled();
});
it("does not claim to work without a configured API key", async () => { const url = await start({ apiKey: "" }); expect((await fetch(url + "/stats/player?displayName=Player")).status).toBe(503); });
