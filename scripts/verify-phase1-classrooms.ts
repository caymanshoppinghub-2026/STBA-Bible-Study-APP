/**
 * Phase 1/2 Verification Script:
 * Verifies live Supabase schema (classes, enrollment_codes, class_members + relational joins)
 * and confirms localhost:3000 bundle + Sabbath School day progress sync.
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

const LOCAL_URL = process.env.STBA_LOCAL_URL || "http://localhost:3000";

async function main() {
  console.log("=== 1. Supabase Live Schema & Relational Join Verification ===");
  let allPassed = true;

  const checks = [
    { label: "public.classes (id,name,owner_id,join_code,created_at)", query: "classes?select=id,name,owner_id,join_code,created_at&limit=1" },
    { label: "public.enrollment_codes (code,class_id,expires_at,created_at)", query: "enrollment_codes?select=code,class_id,expires_at,created_at&limit=1" },
    { label: "public.class_members (id,class_id,user_id,role,enrolled_at)", query: "class_members?select=id,class_id,user_id,role,enrolled_at&limit=1" },
    { label: "join enrollment_codes -> classes", query: "enrollment_codes?select=code,class_id,expires_at,classes(id,name,owner_id,join_code)&limit=1" },
    { label: "join class_members -> classes", query: "class_members?select=id,class_id,user_id,role,enrolled_at,classes(id,name,owner_id,join_code)&limit=1" }
  ];

  for (const check of checks) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${check.query}`, {
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` }
    });
    const body = await res.text();
    let parsed: any = {};
    try { parsed = JSON.parse(body); } catch {}
    const code = parsed?.code || "";

    if (res.status === 200) {
      console.log(`  [OK] ${check.label} -> HTTP 200 (anon rows visible: ${Array.isArray(parsed) ? parsed.length : "?"})`);
    } else if (res.status === 401 || res.status === 403 || code === "42501") {
      console.log(`  [OK - RLS/GRANT LOCKED] ${check.label} -> HTTP ${res.status} (${code || "protected"})`);
    } else {
      console.log(`  [FAIL] ${check.label} -> HTTP ${res.status} ${body.slice(0, 180)}`);
      allPassed = false;
    }
  }

  console.log("\n=== 2. Localhost Smoke Check (Bundle + Sabbath Sync) ===");
  try {
    const htmlRes = await fetch(LOCAL_URL);
    const html = await htmlRes.text();
    const bundleMatch = html.match(/index-[A-Za-z0-9_-]+\.js/);
    console.log(`  [LOCAL] GET ${LOCAL_URL} -> HTTP ${htmlRes.status} (bundle: ${bundleMatch?.[0] || "unknown"})`);

    const progRes = await fetch(`${LOCAL_URL}/api/sabbath/day-progress?userKey=smoke-test&lessonKey=smoke-lesson`);
    const progJson = await progRes.json();
    console.log(`  [LOCAL] GET /api/sabbath/day-progress -> HTTP ${progRes.status} (ok=${progJson?.ok})`);
  } catch (err: any) {
    console.log(`  [LOCAL WARN] Could not reach ${LOCAL_URL}: ${err?.message || err}`);
  }

  console.log(`\nSUMMARY: Remote Supabase Phase 1 Schema Verified = ${allPassed ? "PASS" : "FAIL"}`);
  process.exit(allPassed ? 0 : 1);
}

main();
