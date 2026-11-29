import fs from "node:fs";
import path from "node:path";
import serverModule from "../dist/server.cjs";

// Explicit static file references so Vercel's Node File Tracer (@vercel/nft) always bundles the Strong's & KJV corpora
try {
  fs.statSync(path.join(process.cwd(), "src/data/strongs.json.gz"));
  fs.statSync(path.join(process.cwd(), "src/data/kjv_full.json.gz"));
  fs.statSync(path.join(process.cwd(), "data/sabbath-school-sync/current_week.json"));
} catch {}

const app = serverModule?.default || serverModule?.app || serverModule;

export default function handler(req, res) {
  return app(req, res);
}
