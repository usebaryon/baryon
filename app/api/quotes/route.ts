import { connection } from "next/server";
import { getQuotes } from "@/lib/prices";

export async function GET() {
  await connection();
  try {
    return Response.json({ quotes: await getQuotes() }, { headers: { "cache-control": "s-maxage=1, stale-while-revalidate=4" } });
  } catch {
    return Response.json({ error: "Robinhood Chain did not answer. Try again in a minute." }, { status: 502 });
  }
}
