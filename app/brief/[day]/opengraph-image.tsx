import { briefOgImage } from "@/lib/brief-og";
import { OG_SIZE } from "@/lib/og";
import { briefByDay } from "@/lib/store";

export const alt = "A day's brief from the BARYON Researcher on tokenized US stocks.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  return briefOgImage((await briefByDay(day).catch(() => null))?.brief ?? null);
}
