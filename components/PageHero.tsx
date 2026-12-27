import type { CSSProperties, ReactNode } from "react";

type Q = "r" | "g" | "b" | "w";

/**
 * Three quarks on tilted orbits around a white core: the baryon drawn in CSS only,
 * so inner pages get the same light as the front page without a second WebGL context.
 */
export function Orbit({ className = "" }: { className?: string }) {
  const paths: [string, number, number, number][] = [
    // quark, tilt, seconds per turn, start
    ["q-r", -24, 11, 0],
    ["q-g", 36, 14, -5],
    ["q-b", 96, 17, -9],
  ];
  return (
    <div className={`orbit ${className}`} aria-hidden="true">
      <span className="orbit-core" />
      {paths.map(([q, tilt, t, d]) => (
        <span key={q} className={`orbit-path ${q}`} style={{ "--tilt": `${tilt}deg` } as CSSProperties}>
          <i className="orbit-ring" />
          {/* x swings on one element, y (with depth) on the one inside, a quarter turn apart: an ellipse on the compositor */}
          <i className="orbit-x" style={{ animationDuration: `${t / 2}s`, animationDelay: `${d}s` }}>
            <i className="orbit-quark" style={{ animationDuration: `${t / 2}s`, animationDelay: `${d - t / 4}s` }} />
          </i>
        </span>
      ))}
    </div>
  );
}

/**
 * The dark band every inner page opens with: an eyebrow in one quark colour, a two-tone title,
 * a lede and optional actions. The page continues on paper that slides over its lower edge.
 */
export function PageHero({
  eyebrow,
  q = "w",
  title,
  muted,
  lede,
  children,
  aside,
  orbit = true,
  compact = false,
}: {
  eyebrow: string;
  q?: Q;
  title: ReactNode;
  muted?: ReactNode;
  lede?: ReactNode;
  children?: ReactNode;
  aside?: ReactNode;
  orbit?: boolean;
  compact?: boolean;
}) {
  const qc = q === "w" ? "" : `q-${q}`;
  return (
    <section className={`on-dark relative overflow-hidden bg-void text-white ${compact ? "pb-20 pt-32 sm:pt-36" : "pb-24 pt-32 sm:pb-28 sm:pt-40"}`}>
      <span className="bloom -left-40 -top-40 h-[28rem] w-[28rem] bg-l-r opacity-[0.2]" aria-hidden="true" />
      <span className="bloom -bottom-56 left-1/3 h-[26rem] w-[34rem] bg-l-b opacity-[0.26]" aria-hidden="true" />
      <div className="grain" aria-hidden="true" />
      <div className={`relative mx-auto grid w-full max-w-[1320px] items-center gap-10 px-5 sm:px-8 ${aside || orbit ? "lg:grid-cols-[minmax(0,1fr)_400px]" : ""}`}>
        <div className="min-w-0">
          <div className="hero-line">
            <p className={`${qc} flex items-center gap-2.5 text-[14px] font-semibold ${q === "w" ? "text-white/80" : "text-[var(--ql)]"}`}>
              <i className="dot" style={q === "w" ? { background: "#fff", boxShadow: "0 0 14px #fff" } : undefined} />
              {eyebrow}
            </p>
          </div>
          <h1 className={`display mt-5 max-w-4xl ${compact ? "text-[clamp(40px,5.4vw,76px)]" : "text-[clamp(44px,6.4vw,96px)]"}`}>
            <span className="hero-line" style={{ animationDelay: "100ms" }}>
              {title}
            </span>
            {muted ? (
              <>
                {" "}
                <span className="hero-line text-white/45" style={{ animationDelay: "220ms" }}>
                  {muted}
                </span>
              </>
            ) : null}
          </h1>
          {lede ? (
            <p className="lede load-in mt-6 max-w-[36rem] text-mist" style={{ animationDelay: "360ms" }}>
              {lede}
            </p>
          ) : null}
          {children ? (
            <div className="load-in mt-9" style={{ animationDelay: "480ms" }}>
              {children}
            </div>
          ) : null}
        </div>
        {aside ?? (orbit ? <Orbit className="load-in hidden lg:block" /> : null)}
      </div>
    </section>
  );
}

/** Paper that slides over the bottom of the dark band. */
export function Paper({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`relative z-10 -mt-10 flex flex-1 flex-col rounded-t-[40px] bg-table ${className}`}>{children}</div>;
}
