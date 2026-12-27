import Link from "next/link";
import { Mark } from "./Mark";
import { Nav } from "./Nav";
import { InstallApp } from "./Pwa";
import { SocialGlyph, SocialIcons } from "./Social";
import { SOCIALS } from "@/lib/social";

/** The floating navigation (see Nav). It adapts to whatever surface is under it. */
export function Header() {
  return <Nav />;
}

/**
 * The page ends back in the chamber: the links, then the name set large,
 * lit from below by the three quark colours.
 */
export function Footer() {
  const link = "group flex w-fit items-center gap-2 text-white/70 transition-colors hover:text-white";
  const arrow = (
    <span className="-translate-x-1 opacity-0 transition-all duration-300 group-hover:translate-x-0 group-hover:opacity-100" aria-hidden="true">
      →
    </span>
  );
  return (
    <footer className="on-dark relative mt-auto overflow-hidden rounded-t-[40px] bg-void text-white">
      <span className="bloom -bottom-40 left-[8%] h-80 w-80 bg-l-r opacity-30" aria-hidden="true" />
      <span className="bloom -bottom-48 left-[38%] h-80 w-96 bg-l-g opacity-25" aria-hidden="true" />
      <span className="bloom -bottom-40 right-[6%] h-80 w-80 bg-l-b opacity-35" aria-hidden="true" />
      <div className="grain" aria-hidden="true" />
      <div className="relative mx-auto w-full max-w-[1320px] px-5 pt-16 sm:px-8 sm:pt-20">
        <div className={`grid gap-12 ${SOCIALS.length ? "md:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]" : "md:grid-cols-[1.6fr_1fr_1fr]"}`}>
          <div>
            <Link href="/" className="flex w-fit items-center gap-2.5" aria-label="BARYON home">
              <Mark size={26} core="#ffffff" />
              <span className="wordmark text-[14.5px]">BARYON</span>
            </Link>
            <p className="display mt-6 max-w-sm text-[26px] leading-tight text-white/90">
              Bound by a contract <span className="text-white/45">you own.</span>
            </p>
            <SocialIcons tone="dark" size="lg" className="mt-7" />
            <InstallApp className="mt-6" />
          </div>
          <nav aria-label="Desk" className="flex flex-col gap-3 text-[15.5px]">
            <span className="eyebrow mb-1 !text-mist">Desk</span>
            <Link className={link} href="/app">
              Your vault {arrow}
            </Link>
            <Link className={link} href="/demo">
              Practice vault {arrow}
            </Link>
            <Link className={link} href="/brief">
              Daily brief {arrow}
            </Link>
            <Link className={link} href="/brief/record">
              Track record {arrow}
            </Link>
            <Link className={link} href="/docs">
              How it works {arrow}
            </Link>
            <Link className={link} href="/vaults">
              Vault board {arrow}
            </Link>
            <Link className={link} href="/token">
              $BARYON {arrow}
            </Link>
          </nav>
          {SOCIALS.length ? (
            <nav aria-label="Community" className="flex flex-col gap-3 text-[15.5px]">
              <span className="eyebrow mb-1 !text-mist">Community</span>
              {SOCIALS.map((x) => (
                <a key={x.kind} className={link} href={x.href} target="_blank" rel="noreferrer">
                  <SocialGlyph kind={x.kind} size={15} />
                  {x.name} {arrow}
                </a>
              ))}
            </nav>
          ) : null}
          <div className="flex flex-col gap-3 text-[15.5px]">
            <span className="eyebrow mb-1 !text-mist">More</span>
            <Link className={link} href="/article">
              The article {arrow}
            </Link>
            <Link className={link} href="/brand">
              Brand {arrow}
            </Link>
            <Link className={link} href="/status">
              Desk status {arrow}
            </Link>
            <a className={link} href="https://robinhoodchain.blockscout.com" target="_blank" rel="noreferrer">
              Robinhood Chain explorer {arrow}
            </a>
            <span className="data text-[12.5px] text-mist">Chain ID 4663 · prices from Uniswap v3 pools</span>
          </div>
        </div>
      </div>
      <p className="footer-word relative mx-auto mt-14 w-full max-w-[1320px] select-none px-3 sm:mt-16" aria-hidden="true">
        BARYON
      </p>
    </footer>
  );
}
