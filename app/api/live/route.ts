import { connection } from "next/server";
import { tooManyReads } from "@/lib/auth";
import { watchQuotes } from "@/lib/live";

export const maxDuration = 300;

/** The live price line: server-sent events with every price first, then each change as the pools move. */
export async function GET(req: Request) {
  await connection();
  if (tooManyReads(req, "live", 40)) return new Response("Too many connections. Wait a minute.", { status: 429 });
  const text = new TextEncoder();
  let stop = () => {};
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      const send = (s: string) => {
        try {
          c.enqueue(text.encode(s));
        } catch {
          stop(); // the reader is gone
        }
      };
      send("retry: 1000\n\n");
      let off = () => {};
      // closed just before the platform would cut it; the browser opens the next one by itself
      const end = setTimeout(() => stop(), 285_000);
      stop = () => {
        stop = () => {};
        clearTimeout(end);
        off();
        try {
          c.close();
        } catch {
          /* already closed */
        }
      };
      off = watchQuotes((b) => send(`data: ${JSON.stringify(b)}\n\n`));
      if (req.signal.aborted) stop();
      else req.signal.addEventListener("abort", () => stop(), { once: true });
    },
    cancel() {
      stop();
    },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" } });
}
