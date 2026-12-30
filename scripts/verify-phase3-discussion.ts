/**
 * Phase 3 Verification Script:
 * Verifies public.discussion_cards and public.discussion_responses tables & RLS anon lockdown.
 */
import dotenv from "dotenv";

dotenv.config();

const SUPABASE_URL = (
  process.env.VITE_SUPABASE_URL ||
  process.env.SUPABASE_URL ||
  "https://ygsatsfcvodstgjhmths.supabase.co"
)
  .replace(/\/rest\/v1\/?$/, "")
  .replace(/\/+$/, "");

const ANON_KEY = (
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  ""
).trim();

async function main() {
  console.log("=== Phase 3 Discussion Deck Supabase Verification ===");
  let ready = true;

  for (const tbl of ["discussion_cards", "discussion_responses"]) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${tbl}?select=id&limit=1`, {
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` }
    });
    const body = await res.text();
    let parsed: any = {};
    try { parsed = JSON.parse(body); } catch {}
    const code = parsed?.code || "";

    if (res.status === 404 || code === "PGRST205" || code === "42P01") {
      console.log(`  [MISSING] public.${tbl} -> HTTP ${res.status} (${code || body.slice(0, 120)})`);
      ready = false;
    } else if (res.status === 401 || res.status === 403 || code === "42501") {
      console.log(`  [OK - RLS/GRANT LOCKED FOR ANON] public.${tbl} -> HTTP ${res.status} (${code || "protected"})`);
    } else if (res.status === 200) {
      const count = Array.isArray(parsed) ? parsed.length : -1;
      console.log(`  [${count === 0 ? "OK - 0 ANON ROWS" : "WARN - ANON ROWS VISIBLE"}] public.${tbl} -> HTTP 200 (rows: ${count})`);
      if (count > 0) ready = false;
    } else {
      console.log(`  [CHECK] public.${tbl} -> HTTP ${res.status} ${body.slice(0, 150)}`);
    }
  }

  console.log(`\nSUMMARY: Phase 3 Discussion Deck Tables Ready = ${ready ? "PASS" : "PENDING SQL EXECUTION"}`);
  process.exit(ready ? 0 : 2);
}

main();
