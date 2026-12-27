// Points the bot at the deployed webhook and sets its command menu.
// Run once after deploy:  TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... SITE_URL=https://usebaryon.com node scripts/telegram-setup.mjs
const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_WEBHOOK_SECRET: secret, SITE_URL: site = "https://usebaryon.com" } = process.env;
if (!token || !secret) {
  console.error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET.");
  process.exit(1);
}
const call = async (method, body) => {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json();
  console.log(method, d.ok ? "ok" : d.description);
};
await call("setWebhook", { url: `${site}/api/telegram`, secret_token: secret, allowed_updates: ["message", "edited_message"], drop_pending_updates: true });
await call("setMyCommands", {
  commands: [
    { command: "prices", description: "Prices of all 14 stocks" },
    { command: "price", description: "One stock, like /price NVDA" },
    { command: "brief", description: "Today's Researcher brief" },
    { command: "daily", description: "Get the brief every weekday" },
    { command: "alert", description: "Price alert, like /alert NVDA below 120" },
    { command: "alerts", description: "Your price alerts" },
    { command: "unalert", description: "Clear an alert, or /unalert all" },
    { command: "link", description: "Follow a vault you own" },
    { command: "vaults", description: "Vaults this chat follows" },
    { command: "log", description: "Latest desk log" },
    { command: "unlink", description: "Stop following vaults" },
    { command: "help", description: "What the bot does" },
  ],
});
await call("setMyDescription", { description: "BARYON: three agents run a vault of tokenized US stocks on Robinhood Chain. Prices, the daily brief, and every trade from your vault." });
