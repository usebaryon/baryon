/**
 * An error as it may be shown in public (the desk log, the status page): its first line only, with every
 * address taken out. RPC and store errors carry the URL they called, and that URL can hold a key.
 */
export function safeError(e: unknown, max = 200): string {
  const first = (e instanceof Error ? e.message : String(e)).split("\n")[0];
  const text = first.replace(/\b(?:https?|wss?):\/\/\S+/gi, "(address hidden)").replace(/\b(?:sk|key|eyJ)[-_A-Za-z0-9.]{16,}/g, "(hidden)").trim().slice(0, max);
  return !text ? "Unknown error." : /[.!?]$/.test(text) ? text : `${text}.`;
}

/** A link from outside (a source the Researcher read) is kept only when it is a plain web address. */
export const webLink = (url: string) => /^https?:\/\//i.test(url);

/** One spreadsheet cell. Text that a spreadsheet would run as a formula is kept as text. */
export function csvCell(x: string | number): string {
  const s = String(x).replace(/"/g, '""');
  return `"${typeof x === "string" && /^[=+\-@\t\r]/.test(s) ? "'" : ""}${s}"`;
}
