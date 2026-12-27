import "server-only";
import { alertHit, channelVault, describeAlert } from "./alert-rules";
import { tellVault } from "./notify";
import { getQuotes } from "./prices";
import { addCouncil, listAlerts, saveAlert } from "./store";
import { esc, hasTelegram, SITE, tgSend } from "./telegram";

/** Runs with the desk cron: every alert whose price condition holds fires once, tells its chat or its vault, and switches off. */
export async function checkAlerts(): Promise<{ active: number; fired: number }> {
  // a Telegram chat's alerts wait while the bot has no token; a vault's own always reach its desk log
  const active = (await listAlerts()).filter((a) => channelVault(a.chat_id) || hasTelegram());
  if (!active.length) return { active: 0, fired: 0 };
  const quotes = await getQuotes();
  let fired = 0;
  for (const a of active) {
    const q = quotes.find((x) => x.symbol === a.symbol);
    if (!q || !alertHit(a, q)) continue;
    // switched off first, so a slow message never makes it fire twice
    await saveAlert({ ...a, active: false, fired_at: new Date().toISOString() });
    fired++;
    const vs = q.vsDayAvg === null ? "" : `${q.vsDayAvg >= 0 ? "+" : ""}${(q.vsDayAvg * 100).toFixed(1)}% vs its 24h average`;
    const vault = channelVault(a.chat_id);
    if (vault) {
      const text = `Price alert, ${describeAlert(a)}: now $${q.price.toFixed(2)}${vs ? `, ${vs}` : ""}. Nothing was traded.`;
      const entry = await addCouncil({ vault, agent: "trader", kind: "note", text, tx: null });
      await tellVault(entry, describeAlert(a));
      continue;
    }
    await tgSend(a.chat_id, `<b>Price alert</b>: ${esc(describeAlert(a))}\n<code>${a.symbol} ${q.price.toFixed(2)} USDG</code>${vs ? ` · ${vs}` : ""}\n\nThis alert is now off. Nothing was traded.`, [{ text: "See the prices", url: SITE }]);
  }
  return { active: active.length, fired };
}
