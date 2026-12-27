import { verifyOwner } from "@/lib/auth";
import { addCouncil, linkTg, takeTgCode } from "@/lib/store";
import { tgSend } from "@/lib/telegram";

/** The vault owner signs a /link code in the app; the chat then follows the vault. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const code = typeof body?.code === "string" ? body.code.trim().toUpperCase() : "";
  if (!/^[A-Z0-9]{8}$/.test(code)) return Response.json({ error: "That code does not look right. Send /link to the bot for a new one." }, { status: 400 });

  const auth = await verifyOwner({ req, action: "Link Telegram", vault: body?.vault, detail: `Code ${code}`, issuedAt: body?.issuedAt, signature: body?.signature });
  if (!auth.ok) return Response.json({ error: auth.error }, { status: 403 });

  const chat = await takeTgCode(code);
  if (!chat) return Response.json({ error: "That code expired or was used. Send /link to the bot for a new one." }, { status: 410 });

  await linkTg(chat, auth.vault);
  await addCouncil({ vault: auth.vault.toLowerCase(), agent: "trader", kind: "note", text: "A Telegram chat now follows this vault.", tx: null });
  await tgSend(chat, `Linked. This chat now follows vault <code>${auth.vault}</code>: every trade, skip and error lands here. /log shows the latest.`);
  return Response.json({ ok: true });
}
