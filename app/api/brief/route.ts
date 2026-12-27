import { connection } from "next/server";
import { listBriefs } from "@/lib/store";

export async function GET() {
  await connection();
  return Response.json({ briefs: await listBriefs(14) });
}
