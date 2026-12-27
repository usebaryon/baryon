import { vaultCard } from "@/lib/agents/share";
import { ogImage, OG_SIZE, vaultOgImage } from "@/lib/og";

export const alt = "A BARYON vault on Robinhood Chain: its value, what it holds and what the agents traded.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ vault: string }> }) {
  const { vault } = await params;
  const card = await vaultCard(vault).catch(() => null);
  return card ? vaultOgImage(card) : ogImage("Three agents run your stock vault.", "Only you can empty it.");
}
