# BARYON

Three agents, one vault of tokenized US stocks on Robinhood Chain.

- **Researcher** writes a daily brief from the news, with a stance per stock. Every brief keeps its own page.
- **Trader** runs the owner's plain-language rules every 15 minutes, stop-loss and take-profit included.
- **Saver** runs repeating buys and keeps a target mix.
- **Live prices** come straight from the Uniswap v3 pools the vaults trade in, over one server-sent stream (`/api/live`).
- **Practice vault** at `/demo`: the same desk, limits and fee with pretend USDG at real prices, no wallet needed.
- **Price alerts** in the app and in Telegram, and trade notes pushed to a phone.
- **Telegram bot**: prices, the brief, questions to the desk, and live trade notes for vaults a chat follows (the owner signs a `/link` code in the app).
- **$BARYON tiers** (off-chain, once `NEXT_PUBLIC_TOKEN_CA` is set): the owner wallet's balance sets how many orders a vault runs and how many Telegram questions an hour.

Each owner has a personal `BaryonVault` (an EIP-1167 clone opened by `BaryonFactory`). The agents' key can only call
`trade()`: USDG ↔ an allowed stock through Uniswap v3 `SwapRouter02`, output always to the vault, inside the owner's
size per trade, daily budget and price band around the pool's 30-minute average. Only the owner can withdraw.

## Layout

| Path | What |
|---|---|
| `contracts/` | Foundry project: `BaryonVault`, `BaryonFactory`, unit tests, a fork test against Robinhood mainnet, deploy script |
| `lib/agents/` | Researcher, Trader (order parsing), desk runner (rules, repeating buys, target mix), chat |
| `app/api/` | Prices, brief, orders and alerts (owner-signed), desk log, chat, cron endpoints |
| `app/` | Landing, `/app` vault desk, `/demo`, `/brief`, `/vaults` board, `/v/<vault>` public page, `/status`, `/docs`, `/token` |
| `supabase/schema.sql` | Tables for briefs, orders, the desk log, alerts, run history and Telegram links |
| `lib/agents/quickparse.ts` | Reads common order shapes without a model call; anything else goes to the Trader model |
| `scripts/telegram-setup.mjs` | Sets the bot's webhook and command menu after deploy |

## Run

```bash
npm install
npm run dev
```

Contracts:

```bash
cd contracts
forge install foundry-rs/forge-std@v1.18.0 --no-git                 # once, the test library
forge test                                                          # unit tests
ROBINHOOD_RPC_URL=https://robinhood.drpc.org forge test --match-contract Fork -vv   # mainnet fork
```

Deploy the factory (settings in `.env.local`, listed at the top of `scripts/deploy-contracts.ts`):

```bash
npm run deploy:contracts            # checks the settings and the chain, simulates, sends nothing
npm run deploy:contracts -- --yes   # deploys, then reads the factory back
```

Environment variables are listed in `.env.example`. None are needed to look around: without them the site reads live
prices and keeps its data in a local JSON file.

## Deploy

Every push to `main` goes live through Vercel. `vercel.json` schedules the desk every 15 minutes and the Researcher on
weekdays at 12:30 UTC; both routes answer only to `CRON_SECRET`, so nothing runs until it is set.

## Tests

```bash
npm test             # unit tests
npm run test:fork    # the whole desk on a fork of Robinhood Chain
```

The fork test starts anvil, deploys with the same script mainnet uses, opens and funds a vault, and runs the
whole desk through the app's own API. `KEEP=1` leaves the app running at the end for a look.
