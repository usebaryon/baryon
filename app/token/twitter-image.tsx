import { ogImage, OG_SIZE } from "@/lib/og";

export const alt = "$BARYON: what holding it in a vault owner's wallet unlocks.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return ogImage("$BARYON", "More running orders, more desk questions.");
}
