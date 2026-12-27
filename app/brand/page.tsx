import type { Metadata } from "next";
import Image from "next/image";
import { Lbl } from "@/components/Btn";
import { Footer, Header } from "@/components/Chrome";
import { CopyText } from "@/components/CopyText";
import { PageHero, Paper } from "@/components/PageHero";
import { PageTransition } from "@/components/PageTransition";
import { SocialCards } from "@/components/Social";
import banner from "@/public/brand/baryon-banner.jpg";
import logo3d from "@/public/brand/baryon-logo-3d.jpg";

export const metadata: Metadata = {
  title: "Brand",
  description: "The BARYON mark, its colours and its type, with files to download.",
  alternates: { canonical: "/brand" },
};

// [name, hex, what it stands for, text colour on the swatch, the deeper shade for light backgrounds]
const COLOURS: [string, string, string, string, string?][] = [
  ["Researcher red", "#FF3D6C", "The Researcher", "#14181E", "#D6345A"],
  ["Trader green", "#22C47F", "The Trader", "#14181E", "#1E9E6A"],
  ["Saver blue", "#4D78FF", "The Saver", "#07090C", "#2F5BD8"],
  ["White", "#FFFFFF", "The vault, where the three meet", "#14181E"],
  ["Chamber", "#07090C", "Dark backgrounds", "#FFFFFF"],
  ["Paper", "#EEF1F4", "Light backgrounds", "#14181E"],
];

function Download({ href, children, dark = false }: { href: string; children: string; dark?: boolean }) {
  return (
    <a href={href} download className={`btn ${dark ? "btn-ghost" : "btn-line"} !h-10 !px-4 !text-[14px]`}>
      <Lbl>{children}</Lbl>
    </a>
  );
}

export default function BrandPage() {
  const h2 = "display text-[clamp(30px,3.6vw,48px)]";
  return (
    <>
      <Header />
      <PageTransition>
        <main className="page flex flex-1 flex-col bg-void">
          <PageHero eyebrow="Brand" title="Three arms," muted="one core." lede="Each arm is an agent. The core is your vault. The files, the colours and the type are all here to download." />
          <Paper>
            <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-24 px-5 pb-28 pt-16 sm:px-8 sm:pt-20">
              <section aria-labelledby="mark">
                <h2 id="mark" className={h2} data-reveal>
                  The mark
                </h2>
                <div className="mt-8 grid gap-4 lg:grid-cols-[1.25fr_1fr]">
                  <figure className="film flex flex-col overflow-hidden" data-reveal>
                    <Image src={logo3d} alt="The BARYON mark in 3D: red, green and blue metal arms curling into a white core." sizes="(min-width: 1024px) 700px, 100vw" className="aspect-square w-full flex-1 object-cover sm:aspect-[4/3] lg:aspect-auto" />
                    <figcaption className="flex flex-wrap items-center justify-between gap-3 px-6 py-5">
                      <span>In 3D, for avatars and covers</span>
                      <Download href="/brand/baryon-logo-3d.jpg" dark>
                        Download JPG
                      </Download>
                    </figcaption>
                  </figure>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
                    <figure className="film flex flex-col" data-reveal>
                      <div className="grid flex-1 place-items-center py-10">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src="/brand/baryon-mark-on-dark.svg" alt="The BARYON mark on a dark background." width={190} height={190} />
                      </div>
                      <figcaption className="flex flex-wrap items-center justify-between gap-3 px-6 py-5">
                        <span>On dark</span>
                        <Download href="/brand/baryon-mark-on-dark.svg" dark>
                          Download SVG
                        </Download>
                      </figcaption>
                    </figure>
                    <figure className="sheet flex flex-col" data-reveal>
                      <div className="grid flex-1 place-items-center py-10">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src="/brand/baryon-mark-on-light.svg" alt="The BARYON mark on a light background." width={190} height={190} />
                      </div>
                      <figcaption className="flex flex-wrap items-center justify-between gap-3 px-6 py-5">
                        <span>On light</span>
                        <Download href="/brand/baryon-mark-on-light.svg">Download SVG</Download>
                      </figcaption>
                    </figure>
                  </div>
                </div>
              </section>

              <section aria-labelledby="colours">
                <h2 id="colours" className={h2} data-reveal>
                  Colours that mean something
                </h2>
                <p className="lede mt-4 max-w-2xl text-graphite/70" data-reveal>
                  Red, green and blue always stand for the same three agents.
                </p>
                <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {COLOURS.map(([name, hex, use, ink, onLight]) => (
                    <li key={hex} className="sheet flex min-h-[190px] flex-col justify-between p-6" style={{ background: hex, color: ink }} data-reveal>
                      <span>
                        <span className="block text-[19px] font-semibold">{name}</span>
                        <span className="block text-[15.5px]">{use}</span>
                      </span>
                      <span className="flex items-center justify-between gap-3">
                        <span className="data text-[14px]">
                          {hex}
                          {onLight ? <span className="block text-[12.5px]">{onLight} on light</span> : null}
                        </span>
                        <CopyText text={hex} className="h-10 rounded-full px-4 text-[14px] font-semibold shadow-[inset_0_0_0_1px_currentColor]" />
                      </span>
                    </li>
                  ))}
                </ul>
              </section>

              <section aria-labelledby="name" className="grid gap-10 lg:grid-cols-2" data-reveal>
                <div>
                  <h2 id="name" className={h2}>
                    The name
                  </h2>
                  <p className="lede mt-4 max-w-xl text-graphite/70">BARYON, in capitals. The token is $BARYON. A baryon is a particle made of three quarks bound into one.</p>
                </div>
                <dl className="flex flex-col divide-y divide-rule border-y border-rule">
                  <div className="flex flex-wrap items-baseline justify-between gap-3 py-5">
                    <dt className="display text-[30px]">Funnel Display</dt>
                    <dd className="text-pencil">Headlines</dd>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-3 py-5">
                    <dt className="text-[24px]">Funnel Sans</dt>
                    <dd className="text-pencil">Text</dd>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-3 py-5">
                    <dt className="data text-[20px]">Martian Mono</dt>
                    <dd className="text-pencil">Prices and addresses</dd>
                  </div>
                </dl>
              </section>

              <section aria-labelledby="banner">
                <h2 id="banner" className={h2} data-reveal>
                  The banner
                </h2>
                <figure className="film mt-8 overflow-hidden" data-reveal>
                  <Image src={banner} alt="BARYON banner: Three agents. One vault. Tokenized US stocks, traded by agents." sizes="(min-width: 1320px) 1256px, 100vw" className="h-auto w-full" />
                  <figcaption className="flex flex-wrap items-center justify-between gap-3 px-6 py-5">
                    <span>3000 × 1200, for headers</span>
                    <Download href="/brand/baryon-banner.jpg" dark>
                      Download JPG
                    </Download>
                  </figcaption>
                </figure>
              </section>

              <section aria-labelledby="accounts">
                <h2 id="accounts" className={h2} data-reveal>
                  Official accounts
                </h2>
                <div className="mt-8" data-reveal>
                  <SocialCards />
                </div>
              </section>
            </div>
            <Footer />
          </Paper>
        </main>
      </PageTransition>
    </>
  );
}
