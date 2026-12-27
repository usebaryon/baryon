import { ogImage, OG_SIZE } from "@/lib/og";

export const alt = "How BARYON works: one vault, three agents, limits on-chain.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return ogImage("One vault, three agents.", "Limits on-chain. Only you can withdraw.");
}
