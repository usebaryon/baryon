import "server-only";
import { pushVault } from "./push";
import type { CouncilEntry } from "./store";
import { notifyVault } from "./telegram";

const NAME = { researcher: "Researcher", trader: "Trader", saver: "Saver" } as const;

/**
 * Tells everyone who follows the entry's vault: Telegram chats get every entry, phones only trades,
 * errors and price alerts, so a waiting order does not buzz every 15 minutes.
 */
export async function tellVault(e: CouncilEntry, alertTitle?: string) {
  if (!e.vault) return;
  const loud = Boolean(alertTitle) || e.kind === "trade" || e.kind === "error";
  await Promise.all([
    notifyVault(e.vault, e),
    loud ? pushVault(e.vault, { title: alertTitle ?? `${NAME[e.agent]} ${e.kind === "trade" ? "traded" : "hit an error"}`, body: e.text, url: "/app", tag: e.id }) : null,
  ]).catch(() => {});
}
