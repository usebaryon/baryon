import type { Metadata, Viewport } from "next";
import { Funnel_Display, Funnel_Sans, Martian_Mono } from "next/font/google";
import { ButtonFx } from "@/components/ButtonFx";
import { RegisterSw } from "@/components/Pwa";
import "./globals.css";

const display = Funnel_Display({ variable: "--font-funnel-display", subsets: ["latin"] });
const sans = Funnel_Sans({ variable: "--font-funnel-sans", subsets: ["latin"] });
const martian = Martian_Mono({ variable: "--font-martian", subsets: ["latin"], axes: ["wdth"] });

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://usebaryon.com";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "BARYON: three agents, one stock vault", template: "%s · BARYON" },
  description:
    "A Researcher, a Trader and a Saver work your vault of tokenized US stocks on Robinhood Chain, inside limits you set on-chain. They can trade. Only you can withdraw.",
  alternates: { canonical: "/" },
  applicationName: "BARYON",
  appleWebApp: { capable: true, title: "BARYON", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  openGraph: { siteName: "BARYON", type: "website" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#07090c" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${martian.variable}`}>
      <body className="min-h-dvh flex flex-col">
        <div className="scroll-progress" aria-hidden="true" />
        {children}
        <ButtonFx />
        <RegisterSw />
      </body>
    </html>
  );
}
