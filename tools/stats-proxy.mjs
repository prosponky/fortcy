import http from "node:http";
import { pathToFileURL } from "node:url";
const allowedOrigins = new Set(["http://localhost:1420", "http://localhost:1421", "http://tauri.localhost", "tauri://localhost"]);
export function createStatsServer({ apiKey = process.env.FORTNITE_API_KEY, fetchProvider = fetch } = {}) {
  const cache = new Map();
  const pending = new Map();
  let requests = 0, windowStarted = Date.now();
  return http.createServer(async (req, res) => {
    const requestOrigin = req.headers.origin;
    const send = (status, body) => {
      const headers = { "content-type": "application/json", "cache-control": "no-store", vary: "Origin" };
      if (allowedOrigins.has(requestOrigin)) headers["access-control-allow-origin"] = requestOrigin;
      res.writeHead(status, headers); res.end(JSON.stringify(body));
    };
    // Loopback binding alone does not protect an API key from web pages or DNS rebinding.
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? "") || (requestOrigin && !allowedOrigins.has(requestOrigin))) return send(403, { error: "Origin not permitted" });
    if (req.method === "OPTIONS") {
      res.writeHead(204, { "access-control-allow-origin": requestOrigin ?? "http://localhost:1420", "access-control-allow-methods": "GET", "access-control-allow-headers": "content-type", vary: "Origin" }); return res.end();
    }
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (req.method !== "GET" || url.pathname !== "/stats/player") return send(404, { error: "Not found" });
    if (!apiKey) return send(503, { error: "FORTNITE_API_KEY is not configured" });
    const name = url.searchParams.get("displayName")?.trim();
    if (!name || name.length > 64 || /[\x00-\x1f]/.test(name)) return send(400, { error: "A valid displayName is required" });
    const key = name.toLowerCase();
    const cached = cache.get(key);
    if (cached && cached.expires > Date.now()) return send(200, cached.body);
    if (Date.now() - windowStarted >= 60000) { windowStarted = Date.now(); requests = 0; }
    if (!pending.has(key) && ++requests > 30) return send(429, { error: "Too many requests; try again later" });
    try {
      if (!pending.has(key)) pending.set(key, (async () => {
        const response = await fetchProvider(`https://fortnite-api.com/v2/stats/br/v2?name=${encodeURIComponent(name)}&accountType=epic&timeWindow=season&image=none`, { headers: { Authorization: apiKey }, signal: AbortSignal.timeout(10000) });
        if (!response.ok) return { status: response.status, body: { error: "Stats provider rejected the request" } };
        const raw = await response.json();
        const stats = raw.data?.stats?.all?.overall;
        if (!stats) return { status: 502, body: { error: "Stats provider returned an unexpected response" } };
        const metric = value => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
        return { status: 200, body: { displayName: raw.data?.account?.name ?? name, wins: metric(stats.wins), kills: metric(stats.kills), matches: metric(stats.matches), winRate: metric(stats.winRate), updatedAt: new Date().toISOString() } };
      })());
      const result = await pending.get(key);
      if (result.status === 200) {
        if (cache.size >= 200) cache.delete(cache.keys().next().value);
        cache.set(key, { expires: Date.now() + 60000, body: result.body });
      }
      send(result.status, result.body);
    } catch { send(502, { error: "Stats provider unavailable" }); }
    finally { pending.delete(key); }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.FORTCY_STATS_PROXY_PORT ?? 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid stats proxy port");
  if (!process.env.FORTNITE_API_KEY) throw new Error("Set FORTNITE_API_KEY before starting the optional stats proxy");
  createStatsServer().listen(port, "127.0.0.1", () => console.log(`Fortcy stats proxy listening on http://127.0.0.1:${port}`));
}
