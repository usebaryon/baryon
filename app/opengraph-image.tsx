import { ogImage, OG_SIZE } from "@/lib/og";

export const alt = "BARYON: three agents run your stock vault. Only you can empty it.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return ogImage("Three agents run your stock vault.", "Only you can empty it.");
}
