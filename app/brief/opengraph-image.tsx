import { cacheLife } from "next/cache";
import { briefOgImage } from "@/lib/brief-og";
import { OG_SIZE } from "@/lib/og";
import { latestBrief } from "@/lib/store";

export const alt = "The BARYON Researcher's daily brief on tokenized US stocks, written before the US open.";
export const size = OG_SIZE;
export const contentType = "image/png";

async function latest() {
  "use cache";
  cacheLife("minutes");
  return latestBrief().catch(() => null);
}

/** The latest brief's headline and its stance count, or the page's own line before the first brief. */
export default async function Image() {
  return briefOgImage(await latest());
}
