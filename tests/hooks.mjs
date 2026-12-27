// Lets `node --test` run the app's TypeScript as is: extensionless relative imports and the
// "@/..." alias resolve to the .ts/.tsx file, and "server-only" resolves to nothing.
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function tryFile(base) {
  for (const ext of ["", ".ts", ".tsx", "/index.ts"]) {
    if (existsSync(base + ext) && (ext || path.extname(base))) return base + ext;
  }
  return null;
}

registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
    let base = null;
    if (spec.startsWith("@/")) base = path.join(root, spec.slice(2));
    else if ((spec.startsWith("./") || spec.startsWith("../")) && ctx.parentURL?.startsWith("file:")) base = path.resolve(path.dirname(fileURLToPath(ctx.parentURL)), spec);
    if (base) {
      const f = tryFile(base);
      if (f) return { url: pathToFileURL(f).href, shortCircuit: true };
    }
    return next(spec, ctx);
  },
});
