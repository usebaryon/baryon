import { ogImage, OG_SIZE } from "@/lib/og";

export const alt = "The BARYON brand: the mark, the colours and the files.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return ogImage("The BARYON brand.", "The mark, the colours, the files.");
}
