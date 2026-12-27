import type { ReactNode } from "react";

/**
 * Button label that rolls: on hover the words slide up and the same words come in from below.
 * Put it inside any `.btn`. Pure CSS (see `.lbl` in globals.css).
 */
export function Lbl({ children }: { children: ReactNode }) {
  return (
    <span className="lbl">
      <span>{children}</span>
    </span>
  );
}

/** The round arrow at the end of a primary button. On hover it flies out and a second one comes in. */
export function Go() {
  return (
    <span className="go" aria-hidden="true">
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3.5 12.5 12.5 3.5M5.5 3.5h7v7" />
      </svg>
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3.5 12.5 12.5 3.5M5.5 3.5h7v7" />
      </svg>
    </span>
  );
}

/** A small arrow after a secondary button's label: it slides out and a second one slides in on hover. */
export function Nudge() {
  const arrow = (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.5 8h11M9 3.5 13.5 8 9 12.5" />
    </svg>
  );
  return (
    <span className="nudge" aria-hidden="true">
      {arrow}
      {arrow}
    </span>
  );
}
