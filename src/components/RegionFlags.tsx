type Country = "US" | "MX" | "GB" | "FR" | "DE" | "AU" | "BR" | "JP" | "BH" | "IN" | "IL";

// Local SVGs render consistently in Windows WebView, without emoji fonts or network requests.
const regionCountries: Record<string, Country[]> = {
  "north-america": ["US", "MX"], europe: ["GB", "FR", "DE"], oceania: ["AU"],
  brazil: ["BR"], asia: ["JP"], "middle-east": ["BH", "IN", "IL"],
};
const names: Record<Country, string> = {
  US: "United States", MX: "Mexico", GB: "United Kingdom", FR: "France", DE: "Germany",
  AU: "Australia", BR: "Brazil", JP: "Japan", BH: "Bahrain", IN: "India", IL: "Israel",
};
function star(cx: number, cy: number, radius: number, points = 5) {
  return Array.from({ length: points * 2 }, (_, i) => {
    const angle = i * Math.PI / points - Math.PI / 2;
    const r = i % 2 ? radius * .4 : radius;
    return `${cx + Math.cos(angle) * r},${cy + Math.sin(angle) * r}`;
  }).join(" ");
}
function UnionJack() {
  return <>
    <path d="M0 0h24v16H0z" fill="#012169" />
    <path d="M0 0l24 16M24 0L0 16" stroke="#fff" strokeWidth="3.5" />
    <path d="M0 0l24 16M24 0L0 16" stroke="#c8102e" strokeWidth="1.2" />
    <path d="M12 0v16M0 8h24" stroke="#fff" strokeWidth="5" />
    <path d="M12 0v16M0 8h24" stroke="#c8102e" strokeWidth="2.8" />
  </>;
}
function CountryFlag({ country }: { country: Country }) {
  let artwork;
  switch (country) {
    case "US": artwork = <>
      <path d="M0 0h24v16H0z" fill="#fff" />
      {Array.from({ length: 7 }, (_, i) => <rect key={i} y={i * 32 / 13} width="24" height={16 / 13} fill="#b22234" />)}
      <path d="M0 0h10v8.62H0z" fill="#3c3b6e" />
      {Array.from({ length: 9 }, (_, row) => Array.from({ length: row % 2 ? 5 : 6 }, (_, col) =>
        <polygon key={`${row}-${col}`} points={star(.85 + col * 1.65 + (row % 2 ? .825 : 0), .6 + row * .92, .36)} fill="#fff" />))}
    </>; break;
    case "GB": artwork = <UnionJack />; break;
    case "FR": artwork = <><path d="M0 0h8v16H0z" fill="#002654" /><path d="M8 0h8v16H8z" fill="#fff" /><path d="M16 0h8v16h-8z" fill="#ed2939" /></>; break;
    case "DE": artwork = <><path d="M0 0h24v16H0z" fill="#ffce00" /><path d="M0 0h24v10.67H0z" fill="#d00" /><path d="M0 0h24v5.33H0z" fill="#111" /></>; break;
    case "AU": artwork = <>
      <path d="M0 0h24v16H0z" fill="#012169" />
      <g transform="scale(.5)"><UnionJack /></g>
      {[[6, 12, 2], [18, 3, 1.1], [15, 8, 1.1], [21, 7, 1.1], [18, 13, 1.1]].map(([x, y, r], i) => <polygon key={i} points={star(x, y, r, 7)} fill="#fff" />)}
      <polygon points={star(20, 10, .7)} fill="#fff" />
    </>; break;
    case "BR": artwork = <>
      <path d="M0 0h24v16H0z" fill="#009c3b" /><path d="M12 2L22 8 12 14 2 8z" fill="#ffdf00" />
      <circle cx="12" cy="8" r="4" fill="#002776" /><path d="M8.2 6.8q4-1 7.5 3" fill="none" stroke="#fff" strokeWidth=".7" />
      <circle cx="11" cy="10" r=".25" fill="#fff" /><circle cx="14" cy="10.5" r=".25" fill="#fff" />
    </>; break;
    case "JP": artwork = <><path d="M0 0h24v16H0z" fill="#fff" /><circle cx="12" cy="8" r="4.5" fill="#bc002d" /></>; break;
    case "BH": artwork = <><path d="M0 0h24v16H0z" fill="#ce1126" /><path d="M0 0h6l4 1.6-4 1.6 4 1.6-4 1.6 4 1.6-4 1.6 4 1.6-4 1.6 4 1.6-4 1.6H0z" fill="#fff" /></>; break;
    case "IN": artwork = <>
      <path d="M0 0h24v16H0z" fill="#138808" /><path d="M0 0h24v10.67H0z" fill="#fff" /><path d="M0 0h24v5.33H0z" fill="#ff9933" />
      <circle cx="12" cy="8" r="2.1" fill="none" stroke="#000080" strokeWidth=".45" />
      {Array.from({ length: 24 }, (_, i) => <path key={i} d="M12 8v-2" transform={`rotate(${i * 15} 12 8)`} stroke="#000080" strokeWidth=".12" />)}
    </>; break;
    case "IL": artwork = <>
      <path d="M0 0h24v16H0z" fill="#fff" /><path d="M0 2h24v2H0zM0 12h24v2H0z" fill="#0038b8" />
      <path d="M12 4.6l3 5.2H9zM12 11.4l-3-5.2h6z" fill="none" stroke="#0038b8" strokeWidth=".65" />
    </>; break;
    case "MX": artwork = <>
      <path d="M0 0h8v16H0z" fill="#006847" /><path d="M8 0h8v16H8z" fill="#fff" /><path d="M16 0h8v16h-8z" fill="#ce1126" />
      <path d="M10 10q2 2 4 0" fill="none" stroke="#006847" strokeWidth=".6" /><path d="M11 9l-.5-3 2 1 1-1-.5 3z" fill="#88652b" />
    </>; break;
  }
  return <svg viewBox="0 0 24 16" className="ping-country-flag" focusable="false">{artwork}</svg>;
}
export default function RegionFlags({ regionId }: { regionId: string }) {
  const countries = regionCountries[regionId] ?? [];
  return <span className="ping-region-flags" aria-hidden="true" title={countries.map(country => names[country]).join(" · ")}>
    {countries.map((country, index) => <span key={country} className="ping-flag-layer" style={countries.length === 1
      ? { left: 3, top: 3, width: 24, height: 16 }
      : { left: index === 2 ? 8 : index * 16, top: index === 2 ? 12 : countries.length === 2 ? 6 : 1, width: 14, height: 9 }}><CountryFlag country={country} /></span>)}
  </span>;
}
