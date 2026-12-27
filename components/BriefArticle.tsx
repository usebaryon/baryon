import type { Brief, Stance } from "@/lib/store";

const STANCE: Record<Stance, string> = {
  accumulate: "q-g",
  hold: "",
  trim: "q-r",
  watch: "q-b",
};

/** One brief: the headline, a stance for every stock and the sources behind it. */
export function BriefArticle({ brief }: { brief: Brief }) {
  return (
    <article
      className="sheet relative overflow-hidden rounded-[var(--radius-panel)] px-6 py-10 sm:px-12 sm:py-14"
      data-reveal
    >
      <span
        className="absolute inset-x-0 top-0 h-1 bg-[linear-gradient(90deg,var(--color-l-r),var(--color-l-g),var(--color-l-b))]"
        aria-hidden="true"
      />
      <span className="eyebrow">Brief for {brief.id}</span>
      <h2 className="display mt-4 max-w-4xl text-[clamp(28px,3.6vw,48px)]">
        {brief.headline}
      </h2>
      <p className="lede mt-5 max-w-3xl text-graphite/75">
        {brief.summary}
      </p>
      <ul className="mt-10 grid gap-3 md:grid-cols-2">
        {brief.notes.map((n) => (
          <li
            key={n.symbol}
            className={`${STANCE[n.stance]} rounded-2xl bg-table p-5 transition-colors hover:bg-[#e6eaee]`}
          >
            <div className="flex items-center justify-between gap-3">
              <span className="data text-[15px] font-semibold">
                {n.symbol}
              </span>
              <span
                className={`data flex items-center gap-2 rounded-full px-2.5 py-1 text-[12px] ${STANCE[n.stance] ? "bg-[color-mix(in_srgb,var(--q)_12%,transparent)] text-[var(--q)]" : "bg-graphite/[0.06] text-graphite/70"}`}
              >
                {STANCE[n.stance] ? (
                  <i className="dot !h-1.5 !w-1.5" />
                ) : null}
                {n.stance}
              </span>
            </div>
            <p className="mt-3 text-[15px] text-graphite/75">
              {n.reason}
            </p>
          </li>
        ))}
      </ul>
      {brief.sources.length ? (
        <div className="mt-10 border-t border-rule pt-8">
          <span className="eyebrow">Sources it read</span>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {brief.sources.map((s) => (
              <li key={s.url}>
                <a
                  href={s.url}
                  target="_blank"
                  rel="noreferrer"
                  className="link text-[14.5px]"
                >
                  {s.title}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </article>
  );
}
