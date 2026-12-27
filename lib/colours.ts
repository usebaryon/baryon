import { MARKETS } from "./markets";

const SHADES = ["#4d78ff", "#22c47f", "#ff3d6c", "#8aa4ff", "#6fdcae", "#ff8aa5", "#2f5bd8", "#1e9e6a", "#d6345a"];

/** A holding keeps its colour whatever else the vault holds: it follows the stock's place in the market list. */
export function holdingColour(name: string) {
  if (name === "USDG") return "#a9b4bd";
  const i = MARKETS.findIndex((m) => m.symbol === name);
  return SHADES[(i < 0 ? 0 : i) % SHADES.length];
}
