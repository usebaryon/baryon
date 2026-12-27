/** The BARYON mark: three quark tracks spiralling into one core. */
const COLORS = ["#d6345a", "#1e9e6a", "#2f5bd8"];

function spiral(k: number) {
  const pts: string[] = [];
  const a0 = (-90 + k * 120) * (Math.PI / 180);
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const r = 44 * Math.pow(1 - t, 1.15) + 9;
    const a = a0 + t * Math.PI * 1.25;
    pts.push(`${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`);
  }
  return `M${pts.join("L")}`;
}

const PATHS = [0, 1, 2].map(spiral);

export function Mark({ size = 28, core = "#1d2228", className }: { size?: number; core?: string; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} aria-hidden="true">
      {PATHS.map((d, k) => (
        <path key={k} d={d} fill="none" stroke={COLORS[k]} strokeWidth={8.5} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      <circle cx="50" cy="50" r="7.5" fill={core} />
    </svg>
  );
}
