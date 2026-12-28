/** Opens a page inside Trust Wallet's own browser, where the wallet is already there to connect. */
export const trustLink = (url: string) => `https://link.trustwallet.com/open_url?coin_id=60&url=${encodeURIComponent(url)}`;

/** What to tell someone when a wallet did not connect. A closed request is not an error worth showing. */
export function connectProblem(e: unknown): string | null {
  const err = e as { code?: number; name?: string; message?: string } | null;
  if (!err) return null;
  const text = `${err.name ?? ""} ${err.message ?? ""}`;
  if (err.code === 4001 || /user rejected|rejected the request|user denied/i.test(text)) return null;
  if (/provider not found/i.test(text)) return "No wallet answered in this browser. Install one below, then reload this page.";
  if (/already pending|resource unavailable/i.test(text) || err.code === -32002) return "Your wallet already has a request open. Finish it there.";
  if (/expired|timed? ?out/i.test(text)) return "The request ran out of time. Try again.";
  return "The wallet did not connect. Try again.";
}
