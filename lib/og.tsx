import { ImageResponse } from "next/og";
import { holdingColour } from "./colours";

export const OG_SIZE = { width: 1200, height: 630 };

async function font(weight: number, text: string) {
  const css = await fetch(`https://fonts.googleapis.com/css2?family=Funnel+Display:wght@${weight}&text=${encodeURIComponent(text)}`).then((r) => r.text());
  const url = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/)?.[1];
  if (!url) throw new Error("font");
  return fetch(url).then((r) => r.arrayBuffer());
}

/** Three tracks spiralling into one point, as on the landing page. */
function spiral(cx: number, cy: number, R: number, a0: number, turns: number) {
  const pts: string[] = [];
  for (let i = 0; i <= 260; i++) {
    const t = i / 260;
    const r = R * Math.pow(1 - t, 1.6) + 2;
    const a = a0 + t * turns * Math.PI * 2;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(" ");
}

export async function ogImage(title: string, sub: string) {
  const cx = 905;
  const cy = 330;
  const tracks = [
    { c: "#ff3d6c", a: -1.9, t: 1.7 },
    { c: "#22c47f", a: 0.2, t: 1.55 },
    { c: "#3d6cff", a: 2.3, t: 1.85 },
  ];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <defs><radialGradient id="g"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".35" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
    ${tracks.map((k) => `<polyline points="${spiral(cx, cy, 330, k.a, k.t)}" fill="none" stroke="${k.c}" stroke-width="3" stroke-linecap="round" stroke-dasharray="1.2 4.2" opacity=".95"/>`).join("")}
    <circle cx="${cx}" cy="${cy}" r="58" fill="url(#g)"/>
    <g stroke="#3a434b" stroke-width="1.4">
      <path d="M40 52h24M52 40v24"/><path d="M1136 52h24M1148 40v24"/><path d="M40 578h24M52 566v24"/><path d="M1136 578h24M1148 566v24"/>
    </g></svg>`;
  const foot = "ROBINHOOD CHAIN · 14 STOCKS";
  const text = `BARYON ${title} ${sub} ${foot}`;
  const [bold, heavy] = await Promise.all([font(560, text), font(720, text)]).catch(() => [null, null]);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#07090C", position: "relative" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`} width={1200} height={630} style={{ position: "absolute", inset: 0 }} alt="" />
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "70px 80px", width: 700, height: "100%" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, color: "#e6ebee", fontSize: 30, fontFamily: "Funnel Display", fontWeight: 720, letterSpacing: 6 }}>
            BARYON
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontFamily: "Funnel Display", fontWeight: 560, fontSize: 68, lineHeight: 1.0, color: "#ffffff", letterSpacing: -2 }}>{title}</div>
            <div style={{ fontFamily: "Funnel Display", fontWeight: 560, fontSize: 68, lineHeight: 1.0, color: "#6f7a82", letterSpacing: -2, marginTop: 6 }}>{sub}</div>
          </div>
          <div style={{ display: "flex", color: "#8a949c", fontSize: 20, letterSpacing: 3, fontFamily: "Funnel Display", fontWeight: 560 }}>{foot}</div>
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: bold && heavy ? [{ name: "Funnel Display", data: bold, weight: 500, style: "normal" }, { name: "Funnel Display", data: heavy, weight: 700, style: "normal" }] : undefined,
    },
  );
}

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const shortAddr = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).toUpperCase();

/** One vault's share card: its value, what it holds and how much the agents have traded. Real reads only. */
export async function vaultOgImage(card: { address: string; usd: number; holdings: { name: string; usd: number }[]; trades: number; since: string | null }) {
  const cx = 1010;
  const cy = 315;
  const tracks = [
    { c: "#ff3d6c", a: -1.9, t: 1.7 },
    { c: "#22c47f", a: 0.2, t: 1.55 },
    { c: "#3d6cff", a: 2.3, t: 1.85 },
  ];
  const art = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <defs><radialGradient id="g"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".35" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
    ${tracks.map((k) => `<polyline points="${spiral(cx, cy, 250, k.a, k.t)}" fill="none" stroke="${k.c}" stroke-width="3" stroke-linecap="round" stroke-dasharray="1.2 4.2" opacity=".9"/>`).join("")}
    <circle cx="${cx}" cy="${cy}" r="48" fill="url(#g)"/>
    <g stroke="#3a434b" stroke-width="1.4">
      <path d="M40 52h24M52 40v24"/><path d="M1136 52h24M1148 40v24"/><path d="M40 578h24M52 566v24"/><path d="M1136 578h24M1148 566v24"/>
    </g></svg>`;

  const total = card.holdings.reduce((s, h) => s + h.usd, 0);
  const top = card.holdings.slice(0, 4);
  const rest = card.holdings.slice(4).reduce((s, h) => s + h.usd, 0);
  const parts = rest > 0 ? [...top, { name: "Other", usd: rest }] : top;
  const pct = (v: number) => (total ? `${((v / total) * 100).toFixed(v / total < 0.1 ? 1 : 0)}%` : "0%");
  const head = `VAULT ${shortAddr(card.address).toLowerCase()}`;
  const value = money(card.usd);
  const foot = card.trades
    ? `${card.trades} ${card.trades === 1 ? "TRADE" : "TRADES"} BY THE AGENTS${card.since ? ` SINCE ${day(card.since)}` : ""}`
    : "THREE AGENTS · ONLY THE OWNER CAN WITHDRAW";
  const legend = parts.map((p) => `${p.name} ${pct(p.usd)}`).join(" ");
  const text = `BARYON ${head} ${value} On Robinhood Chain, in USDG and tokenized stocks ${legend} ${foot} 0123456789.%$,`;
  const [bold, heavy] = await Promise.all([font(560, text), font(720, text)]).catch(() => [null, null]);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#07090C", position: "relative" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`data:image/svg+xml;base64,${Buffer.from(art).toString("base64")}`} width={1200} height={630} style={{ position: "absolute", inset: 0 }} alt="" />
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "70px 80px", width: 760, height: "100%", fontFamily: "Funnel Display" }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 22 }}>
            <div style={{ color: "#e6ebee", fontSize: 30, fontWeight: 720, letterSpacing: 6 }}>BARYON</div>
            <div style={{ color: "#8a949c", fontSize: 20, fontWeight: 560, letterSpacing: 3 }}>{head}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 124, fontWeight: 560, lineHeight: 1, color: "#ffffff", letterSpacing: -4 }}>{value}</div>
            <div style={{ fontSize: 30, fontWeight: 560, color: "#6f7a82", marginTop: 14, letterSpacing: -0.5 }}>On Robinhood Chain, in USDG and tokenized stocks</div>
            <div style={{ display: "flex", width: 600, height: 14, marginTop: 40, gap: 4 }}>
              {parts.map((p) => (
                <div key={p.name} style={{ display: "flex", flexGrow: total ? p.usd / total : 1, height: 14, borderRadius: 7, background: p.name === "Other" ? "#5b656d" : holdingColour(p.name) }} />
              ))}
            </div>
            <div style={{ display: "flex", gap: 26, marginTop: 18, fontSize: 22, fontWeight: 560 }}>
              {parts.map((p) => (
                <div key={p.name} style={{ display: "flex", alignItems: "center", gap: 9 }}>
                  <div style={{ width: 12, height: 12, borderRadius: 6, background: p.name === "Other" ? "#5b656d" : holdingColour(p.name) }} />
                  <div style={{ color: "#e6ebee" }}>{p.name}</div>
                  <div style={{ color: "#8a949c" }}>{pct(p.usd)}</div>
                </div>
              ))}
            </div>
          </div>
          <div style={{ display: "flex", color: "#8a949c", fontSize: 20, letterSpacing: 3, fontWeight: 560 }}>{foot}</div>
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: bold && heavy ? [{ name: "Funnel Display", data: bold, weight: 500, style: "normal" }, { name: "Funnel Display", data: heavy, weight: 700, style: "normal" }] : undefined,
    },
  );
}
