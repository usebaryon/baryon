import { SOCIALS, type Social, type SocialKind } from "@/lib/social";

/** Small glyphs for the places BARYON lives. Drawn on a 24 grid, filled with the text colour. */
export function SocialGlyph({ kind, size = 16 }: { kind: SocialKind; size?: number }) {
  if (kind === "x")
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.2L2 3h6.33l4.37 5.78L17.75 3Zm-1.08 16.17h1.7L7.4 4.74H5.58l11.09 14.43Z" />
      </svg>
    );
  if (kind === "telegram")
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M21.2 3.3 2.9 10.4c-1.25.5-1.24 1.2-.22 1.5l4.7 1.47 1.8 5.53c.22.6.12.84.76.84.5 0 .71-.23.99-.5l2.38-2.3 4.94 3.65c.91.5 1.57.24 1.8-.85l3.25-15.3c.33-1.33-.51-1.94-1.4-1.53ZM8.9 13.1l9.06-5.72c.45-.28.87-.13.53.18l-7.75 7-.3 3.2-1.54-4.66Z" />
      </svg>
    );
  if (kind === "github")
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 .3a12 12 0 0 0-3.8 23.38c.6.12.83-.26.83-.57L9 21.07c-3.34.72-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.08-.74.09-.73.09-.73 1.2.09 1.83 1.24 1.83 1.24 1.08 1.83 2.81 1.3 3.5 1 .1-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.14-.3-.54-1.52.1-3.18 0 0 1-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.28-1.55 3.29-1.23 3.29-1.23.64 1.66.24 2.88.12 3.18a4.65 4.65 0 0 1 1.23 3.22c0 4.61-2.8 5.63-5.48 5.92.42.36.81 1.1.81 2.22l-.01 3.29c0 .31.2.69.82.57A12 12 0 0 0 12 .3" />
      </svg>
    );
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4v-4h0A2.5 2.5 0 0 1 4 13.5v-7Z" />
      <circle cx="9" cy="10" r=".9" fill="currentColor" stroke="none" />
      <circle cx="15" cy="10" r=".9" fill="currentColor" stroke="none" />
    </svg>
  );
}

const Q: Record<SocialKind, string> = { x: "q-r", telegram: "q-b", bot: "q-g", github: "q-b" };

/** Round glass buttons, one per account, with the handle in a tooltip. Renders nothing before any account is set. */
export function SocialIcons({ tone = "dark", className = "", size = "md" }: { tone?: "dark" | "light"; className?: string; size?: "md" | "lg" }) {
  if (!SOCIALS.length) return null;
  return (
    <ul className={`flex items-center gap-1.5 ${className}`} aria-label="BARYON elsewhere">
      {SOCIALS.map((s) => (
        <li key={s.kind}>
          <a href={s.href} target="_blank" rel="noreferrer" className={`soc ${Q[s.kind]} ${tone === "dark" ? "soc-dark" : "soc-light"} ${size === "lg" ? "soc-lg" : ""}`} aria-label={`${s.name}: ${s.handle}`} data-magnetic>
            <SocialGlyph kind={s.kind} size={size === "lg" ? 19 : 15} />
            <span className="soc-tip" aria-hidden="true">
              {s.handle}
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** A card per account: what it is for, the handle, and one action. */
export function SocialCards({ list = SOCIALS, dark = false }: { list?: Social[]; dark?: boolean }) {
  if (!list.length) return null;
  return (
    <ul className={`grid gap-3 ${list.length === 3 ? "lg:grid-cols-3" : list.length > 1 ? "sm:grid-cols-2" : ""}`}>
      {list.map((s) => (
        <li key={s.kind}>
          <a href={s.href} target="_blank" rel="noreferrer" className={`soc-card spot ${Q[s.kind]} ${dark ? "soc-card-dark" : ""}`}>
            <span className="soc-card-icon">
              <SocialGlyph kind={s.kind} size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold">{s.name}</span>
              <span className="data block truncate text-[12.5px] opacity-60">{s.handle}</span>
              <span className="mt-2 block text-[13.5px] opacity-75">{s.about}</span>
            </span>
            <span className="soc-card-go" aria-hidden="true">
              {s.verb}
              <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 11 11 5M6 5h5v5" />
              </svg>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
