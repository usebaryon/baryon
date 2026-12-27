import { ogImage, OG_SIZE } from "@/lib/og";

export const alt = "Open a BARYON vault on Robinhood Chain.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return ogImage("Open a vault.", "Three agents trade it. Only you can empty it.");
}
