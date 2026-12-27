import { getAddress } from "viem";
import { askDesk } from "@/lib/agents/chat";
import { readVault } from "@/lib/agents/desk";
import { chatBudgetSpent, rateLimited, sameSecret } from "@/lib/auth";
import { vaultTier } from "@/lib/holder";
import { TIERS } from "@/lib/tiers";
import { hasClaude } from "@/lib/claude";
import { getQuotes } from "@/lib/prices";
import { deleteAlerts, isTgSub, latestBrief, listAlerts, newId, saveAlert, saveTgCode, setTgSub, spendSignature, tgVaults, unlinkTg } from "@/lib/store";
import { describeAlert, MAX_ALERTS, parseAlert } from "@/lib/alert-rules";
import { MARKETS } from "@/lib/markets";
import { briefText, esc, logText, priceText, pricesText, SITE, tgSend, tgTyping, vaultLine } from "@/lib/telegram";

export const maxDuration = 60;

const HELP = `<b>BARYON desk</b>
Three agents run a vault of tokenized US stocks on Robinhood Chain. Here you can read prices and the brief, follow your vault and ask the desk.

/prices: all 14 stocks
/price NVDA: one stock
/brief: today's Researcher brief
/daily: get the brief every weekday (send again to stop)
/alert NVDA below 120: a message when a price crosses a level
/alerts: your alerts · /unalert 2 or /unalert all
/link: follow a vault you own
/vaults: the vaults this chat follows
/log: the latest desk log for them
/unlink: stop following every vault

Or just write a question.`;

function code() {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const b = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(b, (x) => a[x % a.length]).join("");
}

async function reply(chatId: string, text: string): Promise<void> {
  const [cmdRaw, ...args] = text.trim().split(/\s+/);
  const cmd = cmdRaw.toLowerCase().replace(/@.*$/, "");

  switch (cmd) {
    case "/start":
    case "/help":
      await tgSend(chatId, HELP, [{ text: "Open your vault", url: `${SITE}/app` }]);
      return;
    case "/prices":
      await tgSend(chatId, pricesText(await getQuotes()));
      return;
    case "/price":
      await tgSend(chatId, args[0] ? await priceText(args[0]) : "Add a ticker, like /price NVDA.");
      return;
    case "/brief": {
      const b = await latestBrief();
      await tgSend(chatId, b ? briefText(b) : "No brief yet. The Researcher writes one before each US open.");
      return;
    }
    case "/daily": {
      const on = !(await isTgSub(chatId));
      await setTgSub(chatId, on);
      await tgSend(chatId, on ? "You will get the brief every weekday before the US open. Send /daily again to stop." : "Stopped. Send /daily to get the brief again.");
      return;
    }
    case "/link": {
      const c = code();
      await saveTgCode({ code: c, chat_id: chatId, created_at: new Date().toISOString() });
      await tgSend(
        chatId,
        `Open the app with the wallet that owns the vault and sign code <code>${c}</code>. It works for 15 minutes.\n\nSigning only proves you own the vault. It moves nothing.`,
        [{ text: "Sign in the app", url: `${SITE}/app?tg=${c}` }],
      );
      return;
    }
    case "/vaults": {
      const vs = await tgVaults(chatId);
      if (!vs.length) {
        await tgSend(chatId, "This chat follows no vault yet. Send /link to follow one you own.");
        return;
      }
      const lines = await Promise.all(
        vs.map(async (v) => {
          const s = await readVault(getAddress(v)).catch(() => null);
          return s ? vaultLine(v, s.usd, !/^0x0+$/.test(s.executor)) : `<code>${esc(v)}</code> · could not read it right now`;
        }),
      );
      await tgSend(chatId, `<b>Vaults this chat follows</b>\n${lines.join("\n")}`, [{ text: "Open the app", url: `${SITE}/app` }]);
      return;
    }
    case "/log": {
      const vs = await tgVaults(chatId);
      await tgSend(chatId, vs.length ? await logText(vs) : "This chat follows no vault yet. Send /link to follow one you own.");
      return;
    }
    case "/alert": {
      const spec = parseAlert(args, MARKETS.map((m) => m.symbol));
      if (typeof spec === "string") {
        await tgSend(chatId, esc(spec));
        return;
      }
      const mine = (await listAlerts(chatId)).filter((x) => x.active);
      if (mine.length >= MAX_ALERTS) {
        await tgSend(chatId, `This chat has ${MAX_ALERTS} alerts running, the most it can hold. Send /unalert to clear some.`);
        return;
      }
      await saveAlert({ id: newId(), chat_id: chatId, ...spec, created_at: new Date().toISOString(), fired_at: null, active: true });
      await tgSend(chatId, `Alert set: <b>${esc(describeAlert(spec))}</b>.\nPrices are checked every 15 minutes. It fires once, then switches off. It never trades.`);
      return;
    }
    case "/alerts": {
      const all = await listAlerts(chatId);
      const on = all.filter((x) => x.active);
      if (!on.length) {
        await tgSend(chatId, "No alerts running. Set one with /alert NVDA below 120.");
        return;
      }
      await tgSend(chatId, `<b>Your alerts</b>\n${on.map((x, i) => `${i + 1}. ${esc(describeAlert(x))}`).join("\n")}\n\nSend /unalert 1 to clear one, or /unalert all.`);
      return;
    }
    case "/unalert": {
      const on = (await listAlerts(chatId)).filter((x) => x.active);
      if ((args[0] ?? "").toLowerCase() === "all") {
        await deleteAlerts(chatId);
        await tgSend(chatId, on.length ? `Cleared ${on.length} alert${on.length > 1 ? "s" : ""}.` : "There were no alerts to clear.");
        return;
      }
      const n = Number(args[0]);
      const hit = Number.isInteger(n) ? on[n - 1] : undefined;
      if (!hit) {
        await tgSend(chatId, on.length ? `Pick a number from /alerts (1 to ${on.length}), or send /unalert all.` : "There are no alerts to clear.");
        return;
      }
      await deleteAlerts(chatId, [hit.id]);
      await tgSend(chatId, `Cleared: ${esc(describeAlert(hit))}.`);
      return;
    }
    case "/unlink":
      await unlinkTg(chatId);
      await tgSend(chatId, "This chat no longer follows any vault. Nothing changed in the vaults themselves.");
      return;
  }

  if (cmd.startsWith("/")) {
    await tgSend(chatId, "I don't know that command. Send /help for the list.");
    return;
  }
  if (!hasClaude()) {
    await tgSend(chatId, "The desk can't take questions right now. /prices and /brief still work.");
    return;
  }
  const vs = await tgVaults(chatId);
  const tiers = await Promise.all(vs.map((v) => vaultTier(v).then((t) => t.tier)));
  const tier = tiers.reduce((best, t) => (t.questions > best.questions ? t : best), TIERS[0]);
  if (await rateLimited(`tg:${chatId}`, tier.questions, 3_600_000)) {
    await tgSend(chatId, `That's ${tier.questions} questions this hour, the ${tier.name} tier's limit. Try again later.`);
    return;
  }
  if (await chatBudgetSpent()) {
    await tgSend(chatId, "The desk has answered all it can today. Try again tomorrow. /prices and /brief still work.");
    return;
  }
  await tgTyping(chatId);
  const answer = await askDesk(vs[0] ? getAddress(vs[0]) : null, text).catch(() => "The desk lost the connection. Ask again.");
  await tgSend(chatId, esc(answer));
}

/** Telegram webhook. Telegram sends the secret set at setWebhook in a header. */
export async function POST(req: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!sameSecret(req.headers.get("x-telegram-bot-api-secret-token"), secret)) return new Response("Unauthorized", { status: 401 });
  const update = await req.json().catch(() => null);
  const msg = update?.message ?? update?.edited_message;
  const text: unknown = msg?.text;
  const chatId = msg?.chat?.id;
  if (typeof text !== "string" || (typeof chatId !== "number" && typeof chatId !== "string")) return Response.json({ ok: true });
  // Telegram sends an update again when the answer is slow: each one is handled once
  if (typeof update.update_id === "number" && !(await spendSignature(`tg:${update.update_id}`).catch(() => true))) return Response.json({ ok: true });
  // a chat that floods the bot is dropped without an answer
  if (await rateLimited(`tg-in:${chatId}`, 60, 600_000)) return Response.json({ ok: true });
  try {
    await reply(String(chatId), text);
  } catch {
    await tgSend(String(chatId), "Something went wrong on the desk. Try again in a minute.");
  }
  return Response.json({ ok: true });
}
