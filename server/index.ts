/**
 * Serveur de production : sert le build (dist/) et l'API.
 * Lancement : npm run build && npm start (PORT=4173 par défaut).
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { createApi } from "./api.ts";

const root = resolve(import.meta.dirname, "..");
for (const f of [".env.local", ".env"]) {
  // .env.local d'abord : loadEnvFile n'écrase pas une variable déjà définie
  if (existsSync(join(root, f))) process.loadEnvFile(join(root, f));
}

const dist = join(root, "dist");
const api = createApi({
  clientId: process.env.GOOGLE_CLIENT_ID,
  clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  dataDir: join(root, ".data"),
  publicUrl: process.env.PUBLIC_URL,
});

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

/** Fichiers du build gardés en mémoire, compressés une fois (brotli, gzip) : rien à relire ni à recompresser ensuite. */
interface Asset {
  raw: Buffer;
  br?: Buffer;
  gz?: Buffer;
  etag: string;
  mtime: number;
}
const assets = new Map<string, Asset>();
const TEXT = /\.(html|js|css|json|webmanifest|svg|txt)$/;

function asset(file: string): Asset {
  const st = statSync(file);
  let a = assets.get(file);
  if (!a || a.mtime !== st.mtimeMs) {
    const raw = readFileSync(file);
    a = { raw, mtime: st.mtimeMs, etag: `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"` };
    if (TEXT.test(file) && raw.length > 1024) {
      a.br = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 10 } });
      a.gz = gzipSync(raw, { level: 9 });
    }
    assets.set(file, a);
  }
  return a;
}

const port = Number(process.env.PORT || 4173);
createServer(async (req, res) => {
  if (await api(req, res)) return;
  const path = decodeURIComponent(new URL(req.url || "/", "http://x").pathname);
  let file = normalize(join(dist, path));
  if (!file.startsWith(dist)) {
    res.statusCode = 403;
    return res.end();
  }
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(dist, "index.html");
  const name = file.slice(dist.length);
  res.setHeader("Content-Type", TYPES[extname(file)] || "application/octet-stream");
  res.setHeader(
    "Cache-Control",
    name.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
  );
  const a = asset(file);
  res.setHeader("ETag", a.etag);
  res.setHeader("Vary", "Accept-Encoding");
  if (req.headers["if-none-match"] === a.etag) {
    res.statusCode = 304; // inchangé : le navigateur garde sa copie
    return res.end();
  }
  const accept = String(req.headers["accept-encoding"] || "");
  const [body, encoding] = a.br && /\bbr\b/.test(accept) ? [a.br, "br"] : a.gz && /\bgzip\b/.test(accept) ? [a.gz, "gzip"] : [a.raw, ""];
  if (encoding) res.setHeader("Content-Encoding", encoding);
  res.setHeader("Content-Length", body.length);
  res.end(body);
}).listen(port, () => console.log(`Sobre sur http://localhost:${port}`));
