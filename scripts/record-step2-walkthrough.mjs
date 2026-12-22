import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

const BASE_URL = process.env.STBA_URL || "http://localhost:3000";
const OUT_DIR = path.resolve("recordings");
const timeline = JSON.parse(fs.readFileSync(path.join(OUT_DIR, "step-2-timeline.json"), "utf8"));
const beatById = Object.fromEntries(timeline.beats.map((b) => [b.id, b]));

async function installVisibleCursorAndDarkMode(page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("stba_theme", "dark");
      localStorage.setItem("stba_theme_guest", "dark");
      localStorage.setItem("theme", "dark");
      localStorage.setItem("stba_onboarding_v3_completed", "true");
      localStorage.removeItem("stba_onboarding_stage");
      localStorage.removeItem("stba_onboarding_pending");
      localStorage.setItem("stba_first_search_celebrated", "true");
      localStorage.setItem("stba_first_notebook_celebrated", "true");
      localStorage.setItem("stba_first_track_celebrated", "true");
      localStorage.setItem("stba_first_recall_celebrated", "true");
      localStorage.setItem("stba_first_teach_celebrated", "true");
    } catch {}

    const mountCursor = () => {
      if (document.getElementById("stba-demo-cursor")) return;
      const style = document.createElement("style");
      style.textContent = `
        #milestone-celebration-container,
        #milestone-modal-card,
        #onboarding-celebratory-modal {
          display: none !important;
          visibility: hidden !important;
          pointer-events: none !important;
        }
        @keyframes stbaClickRipple {
          0% { transform: translate(-50%, -50%) scale(0.35); opacity: 0.95; }
          100% { transform: translate(-50%, -50%) scale(2.4); opacity: 0; }
        }
        .stba-click-ripple {
          position: fixed;
          width: 24px;
          height: 24px;
          border-radius: 9999px;
          border: 2.5px solid #F3CF65;
          box-shadow: 0 0 12px rgba(243, 207, 101, 0.75);
          pointer-events: none;
          z-index: 999998;
          animation: stbaClickRipple 0.5s ease-out forwards;
        }
      `;
      document.head.appendChild(style);

      const cursor = document.createElement("div");
      cursor.id = "stba-demo-cursor";
      Object.assign(cursor.style, {
        position: "fixed",
        width: "28px",
        height: "28px",
        pointerEvents: "none",
        zIndex: "999999",
        transform: "translate(-2px, -2px)",
        transformOrigin: "2px 2px",
        transition: "transform 0.08s ease",
        filter: "drop-shadow(0 2px 5px rgba(0,0,0,0.65)) drop-shadow(0 0 6px rgba(243,207,101,0.45))",
        left: "50%",
        top: "50%"
      });
      cursor.innerHTML = `
        <svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M3 2.5L3 22.5L8.2 17.6L11.8 25L15.1 23.4L11.5 16L18.5 16L3 2.5Z" fill="#0B1220" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"/>
          <path d="M4.2 5L4.2 19.6L8.2 15.8L12.1 23.4L13.5 22.7L9.6 15.1L15.6 15.1L4.2 5Z" fill="#111827"/>
        </svg>
      `;
      document.body.appendChild(cursor);

      window.addEventListener("mousemove", (e) => {
        cursor.style.left = e.clientX + "px";
        cursor.style.top = e.clientY + "px";
      });
      window.addEventListener("mousedown", (e) => {
        cursor.style.transform = "translate(-2px, -2px) scale(0.86)";
        const ripple = document.createElement("div");
        ripple.className = "stba-click-ripple";
        ripple.style.left = e.clientX + "px";
        ripple.style.top = e.clientY + "px";
        document.body.appendChild(ripple);
        setTimeout(() => ripple.remove(), 550);
      });
      window.addEventListener("mouseup", () => {
        cursor.style.transform = "translate(-2px, -2px) scale(1)";
      });
    };

    if (document.readyState === "loading") {
      window.addEventListener("DOMContentLoaded", mountCursor);
    } else {
      mountCursor();
    }
  });
}

let curX = 640;
let curY = 360;

async function smoothMove(page, x, y, steps = 22) {
  await page.mouse.move(x, y, { steps });
  curX = x;
  curY = y;
}

async function smoothHover(page, locator, pauseMs = 180, steps = 20) {
  const target = locator.first();
  if (!(await target.isVisible().catch(() => false))) return null;
  await target.scrollIntoViewIfNeeded().catch(() => null);
  const box = await target.boundingBox().catch(() => null);
  if (!box) return null;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await smoothMove(page, cx, cy, steps);
  if (pauseMs > 0) await page.waitForTimeout(pauseMs);
  return { x: cx, y: cy, box };
}

async function smoothClick(page, locator, pauseMs = 250, steps = 18) {
  const pos = await smoothHover(page, locator, 120, steps);
  if (!pos) return false;
  await page.mouse.click(pos.x, pos.y);
  if (pauseMs > 0) await page.waitForTimeout(pauseMs);
  return true;
}

async function gentleScroll(page, x, y, deltaY) {
  await smoothMove(page, x, y, 16);
  await page.evaluate(({ x, y, deltaY }) => {
    let el = document.elementFromPoint(x, y);
    while (el && el !== document.body) {
      const style = window.getComputedStyle(el);
      const canScroll = /(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 4;
      if (canScroll) {
        el.scrollBy({ top: deltaY, behavior: "smooth" });
        return;
      }
      el = el.parentElement;
    }
    window.scrollBy({ top: deltaY, behavior: "smooth" });
  }, { x, y, deltaY });
  await page.waitForTimeout(700);
}

async function syncTo(startMs, targetSec) {
  const elapsed = (Date.now() - startMs) / 1000;
  const remainMs = Math.round((targetSec - elapsed) * 1000);
  if (remainMs > 0) await new Promise((r) => setTimeout(r, remainMs));
}

async function showClosingTeaserBanner(page) {
  await page.evaluate(() => {
    if (document.getElementById("stba-teaser-banner")) return;
    const banner = document.createElement("div");
    banner.id = "stba-teaser-banner";
    Object.assign(banner.style, {
      position: "fixed",
      bottom: "28px",
      left: "50%",
      transform: "translateX(-50%) translateY(16px)",
      opacity: "0",
      transition: "opacity 0.6s ease, transform 0.6s ease",
      background: "linear-gradient(135deg, rgba(10, 22, 48, 0.96) 0%, rgba(16, 33, 68, 0.96) 100%)",
      border: "1.5px solid rgba(243, 207, 101, 0.7)",
      boxShadow: "0 16px 42px rgba(0, 0, 0, 0.55), 0 0 24px rgba(201, 151, 58, 0.25)",
      borderRadius: "16px",
      padding: "14px 26px",
      display: "flex",
      alignItems: "center",
      gap: "14px",
      zIndex: "999990",
      fontFamily: "Inter, system-ui, sans-serif",
      color: "#F8FAFC",
      backdropFilter: "blur(10px)"
    });
    banner.innerHTML = `
      <span style="background: rgba(243, 207, 101, 0.18); color: #F3CF65; border: 1px solid rgba(243, 207, 101, 0.45); font-size: 11px; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; padding: 4px 10px; border-radius: 999px;">Up Next</span>
      <span style="font-size: 15px; font-weight: 600; letter-spacing: 0.01em;">Step 03 · Timed Spaced Recall Walkthrough</span>
    `;
    document.body.appendChild(banner);
    requestAnimationFrame(() => {
      banner.style.opacity = "1";
      banner.style.transform = "translateX(-50%) translateY(0)";
    });
  });
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    colorScheme: "dark",
    recordVideo: { dir: OUT_DIR, size: { width: 1280, height: 720 } }
  });
  const page = await context.newPage();
  await installVisibleCursorAndDarkMode(page);

  // Navigate to STBA Study workspace first so Scene 1 starts cleanly on John 1:1
  await page.goto(`${BASE_URL}/#/stba`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-verse="1"]', { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);

  // Lock recording clock!
  const videoStartOffsetSec = 0; // we trim the pre-load lead-in with ffmpeg using exact elapsed marker!
  const recordBootMs = Date.now();
  // Measure how long page took before our Scene 1 starts so ffmpeg trims exact pre-roll
  const pageReadySec = await page.evaluate(() => performance.now() / 1000);
  const startMs = Date.now();
  const log = (msg) => console.log(`[+${((Date.now() - startMs) / 1000).toFixed(2)}s] ${msg}`);

  log(`Recording locked to timeline (total ${timeline.totalSec}s, pageReady=${pageReadySec.toFixed(2)}s)`);

  // ================================================================
  // BEAT 1 (0.60s - 11.70s): Welcome to Step 2 + Open Quick Notes
  // ================================================================
  await syncTo(startMs, 1.0);
  await smoothMove(page, 380, 310, 26);
  await syncTo(startMs, 4.5);
  await smoothMove(page, 480, 360, 22);

  // Glide to Quick Note button right as narrator says "simply open Quick Notes right beside the text" (~8.2s)
  await syncTo(startMs, 7.6);
  const quickNoteBtn = page.locator('button[aria-label="Open Discipleship Vault side panel"], button:has-text("Quick Note")').first();
  if (await smoothClick(page, quickNoteBtn, 250, 20)) {
    log("Opened Quick Notes panel");
  }

  // ================================================================
  // BEAT 2 (12.15s - 20.70s): Title, Category, Markdown takeaways
  // ================================================================
  await syncTo(startMs, beatById.b02_quicknote_write.startSec - 0.15);
  const titleInput = page.locator('input[placeholder*="Insight on" i], input[placeholder*="Note Title" i]').first();
  if (await smoothClick(page, titleInput, 120, 16)) {
    await titleInput.fill("");
    await titleInput.type("John 1:1 — The Eternal Logos", { delay: 42 });
    log("Typed note title");
  }

  await syncTo(startMs, beatById.b02_quicknote_write.startSec + 2.6);
  const catBtn = page.locator('button:has-text("Doctrine"), button:has-text("Theology"), button:has-text("Exegesis")').first();
  if (await smoothClick(page, catBtn, 150, 16)) {
    log("Selected category pill");
  }

  await syncTo(startMs, beatById.b02_quicknote_write.startSec + 4.0);
  const bodyTextarea = page.locator('textarea[placeholder*="Discipleship Vault" i], textarea[placeholder*="Record your biblical" i]').first();
  if (await smoothClick(page, bodyTextarea, 100, 16)) {
    await bodyTextarea.type("## The Pre-Existent Word\n- **Logos (G3056):** Christ is eternally with God and is God.\n- **Cross-Ref:** Genesis 1:1 & Hebrews 1:2.", { delay: 18 });
    log("Typed Markdown body");
  }

  // ================================================================
  // BEAT 3 (21.15s - 27.50s): Add Scripture Tag + Save to Vault
  // ================================================================
  await syncTo(startMs, beatById.b03_quicknote_save.startSec - 0.15);
  const tagInput = page.locator('input[placeholder*="Add tag" i]').first();
  if (await smoothClick(page, tagInput, 100, 16)) {
    await tagInput.type("John 1:1", { delay: 40 });
    await smoothClick(page, page.locator('button:has-text("+ Add Tag")').first(), 200, 14);
    log("Added Scripture tag");
  }

  await syncTo(startMs, beatById.b03_quicknote_save.startSec + 3.0);
  const saveVaultBtn = page.locator('button:has-text("Save to Discipleship Vault")').first();
  if (await smoothClick(page, saveVaultBtn, 300, 18)) {
    log("Saved to Discipleship Vault");
  }

  // ================================================================
  // BEAT 4 (27.95s - 32.00s): Click Open Full Vault -> /notebook
  // ================================================================
  await syncTo(startMs, beatById.b04_open_vault.startSec + 0.3);
  const openVaultBtn = page.locator('button:has-text("Open Full Vault")').first();
  const clickedVault = await smoothClick(page, openVaultBtn, 400, 18);
  if (!clickedVault) {
    await page.goto(`${BASE_URL}/#/notebook`, { waitUntil: "domcontentloaded" });
  }
  await page.waitForSelector('#btn-drawer-mastery, input[placeholder*="Search scripture notes" i]', { timeout: 10000 }).catch(() => {});
  log("Inside Notebook Studio (/notebook)");

  // ================================================================
  // BEAT 5 (32.45s - 43.58s): Category tabs, Search, Star
  // ================================================================
  await syncTo(startMs, beatById.b05_vault_organize.startSec + 0.5);
  // Sweep smoothly over the left sidebar notes & color-coded category tabs
  await smoothMove(page, 210, 260, 22);
  await page.waitForTimeout(700);
  await smoothMove(page, 210, 380, 20);
  await page.waitForTimeout(700);

  // Search box right as narrator says "search across your entire library in seconds" (~37.5s)
  await syncTo(startMs, beatById.b05_vault_organize.startSec + 5.0);
  const searchInput = page.locator('input[placeholder*="Search scripture notes" i], input[placeholder*="Search titles" i]').first();
  if (await smoothClick(page, searchInput, 120, 18)) {
    await searchInput.type("John", { delay: 75 });
    log("Typed search query: John");
    await page.waitForTimeout(1200);
    await searchInput.fill("");
  }

  // Star button right as narrator says "star your most important studies" (~41.0s)
  await syncTo(startMs, beatById.b05_vault_organize.startSec + 8.3);
  const starBtn = page.locator('button[title*="Star" i], button[aria-label*="Star" i]').first();
  if (await smoothClick(page, starBtn, 250, 16)) {
    log("Toggled Star on note");
  }

  // ================================================================
  // BEAT 6 (44.03s - 52.42s): Formatted Reading Mode <-> Live Editing
  // ================================================================
  await syncTo(startMs, beatById.b06_vault_read_edit.startSec + 0.2);
  // Click the top note card in the sidebar to ensure an active note is open
  const firstNoteCard = page.locator('h3:has-text("John 1:1"), h4:has-text("John 1:1")').first();
  await smoothClick(page, firstNoteCard, 250, 16);

  const editToggle = page.locator('button:has-text("Draft"), button:has-text("Edit")').first();
  if (await smoothClick(page, editToggle, 500, 18)) {
    log("Switched to Edit/Draft mode");
  }
  await syncTo(startMs, beatById.b06_vault_read_edit.startSec + 3.6);
  const readToggle = page.locator('button:has-text("Read"), button:has-text("Preview")').first();
  if (await smoothClick(page, readToggle, 400, 18)) {
    log("Switched back to Read mode");
  }
  await gentleScroll(page, 680, 380, 180);

  // ================================================================
  // BEAT 7 (52.87s - 60.58s): Click CSMS -> AI-Powered Mastery Review
  // ================================================================
  await syncTo(startMs, beatById.b07_open_csms.startSec + 2.4);
  const csmsBtn = page.locator('#btn-drawer-mastery').first();
  if (await smoothClick(page, csmsBtn, 350, 20)) {
    log("Opened CSMS Mastery Review drawer");
  }

  // ================================================================
  // BEAT 8 (61.03s - 71.40s): Generate AI Review from Your Own Notes
  // ================================================================
  await syncTo(startMs, beatById.b08_generate_review.startSec + 0.2);
  const genReviewBtn = page.locator('button:has-text("Consolidate & Generate Review")').first();
  if (await smoothClick(page, genReviewBtn, 350, 18)) {
    log("Clicked Consolidate & Generate Review");
  }

  // Wait for generated review content and gently scroll through it
  await syncTo(startMs, beatById.b08_generate_review.startSec + 5.5);
  await gentleScroll(page, 1080, 420, 260);
  await syncTo(startMs, beatById.b08_generate_review.startSec + 8.0);
  await gentleScroll(page, 1080, 420, 260);

  // ================================================================
  // BEAT 9 (71.85s - 79.21s): Interactive Mastery Quiz + Add to Recall
  // ================================================================
  await syncTo(startMs, beatById.b09_mastery_quiz.startSec + 0.3);
  await gentleScroll(page, 1080, 440, 240);
  const quizOption = page.locator('button:has-text("A."), button:has-text("B."), button:has-text("Add to Recall")').first();
  if (await smoothClick(page, quizOption, 350, 18)) {
    log("Interacted with Mastery Review quiz/recall");
  }
  await syncTo(startMs, beatById.b09_mastery_quiz.startSec + 4.2);
  const addRecallBtn = page.locator('button:has-text("Add to Recall"), button:has-text("Recall")').first();
  await smoothHover(page, addRecallBtn, 500, 18);

  // ================================================================
  // BEAT 10 (79.66s - 85.19s): Click ELDER -> Elder Stephen AI
  // ================================================================
  await syncTo(startMs, beatById.b10_open_elder.startSec + 1.0);
  const elderBtn = page.locator('#btn-drawer-elder').first();
  if (await smoothClick(page, elderBtn, 350, 20)) {
    log("Opened Elder Stephen drawer");
  }

  // ================================================================
  // BEAT 11 (85.64s - 96.80s): Ask Elder Stephen about your note
  // ================================================================
  await syncTo(startMs, beatById.b11_elder_ask.startSec + 0.2);
  const elderInput = page.locator('textarea[placeholder*="Elder" i], input[placeholder*="Elder" i], textarea[placeholder*="Ask" i], input[placeholder*="Ask" i]').first();
  if (await smoothClick(page, elderInput, 120, 18)) {
    await elderInput.type("How does my note on John 1:1 connect to Genesis 1:1?", { delay: 38 });
    await page.keyboard.press("Enter");
    log("Asked Elder Stephen about saved note");
  }
  await syncTo(startMs, beatById.b11_elder_ask.startSec + 7.5);
  await gentleScroll(page, 1080, 420, 260);

  // ================================================================
  // BEAT 12 (97.25s - 107.27s): Closing Teaser Banner
  // ================================================================
  await syncTo(startMs, beatById.b12_closing.startSec + 1.8);
  await showClosingTeaserBanner(page);
  log("Showing Step 03 teaser banner");
  await syncTo(startMs, timeline.totalSec + 0.4);

  const videoPath = await page.video().path();
  await context.close();
  await browser.close();

  const rawWebm = path.join(OUT_DIR, "step-2-walkthrough.webm");
  fs.copyFileSync(videoPath, rawWebm);
  if (videoPath !== rawWebm) fs.unlinkSync(videoPath);

  // Mux video + voiceover with ffmpeg-static, trimming the exact pre-roll before Scene 1
  const ffmpegBin = path.resolve("node_modules/ffmpeg-static/ffmpeg");
  const outMp4 = path.resolve("public/videos/step-2-notebook-studio.mp4");
  const voiceWav = path.join(OUT_DIR, "step-2-voiceover.wav");

  // Compute exact pre-roll trim: total raw duration minus our recorded active span
  const trimStart = Math.max(0, Number(pageReadySec.toFixed(2)));
  console.log(`\nMuxing ${rawWebm} (trim ${trimStart}s) + ${voiceWav} -> ${outMp4}`);
  execFileSync(
    ffmpegBin,
    [
      "-y",
      "-ss", String(trimStart),
      "-i", rawWebm,
      "-i", voiceWav,
      "-map", "0:v:0",
      "-map", "1:a:0",
      "-c:v", "libx264",
      "-preset", "medium",
      "-crf", "22",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac",
      "-b:a", "192k",
      "-movflags", "+faststart",
      "-shortest",
      outMp4
    ],
    { stdio: "inherit" }
  );

  const sizeMb = (fs.statSync(outMp4).size / (1024 * 1024)).toFixed(2);
  console.log(`\nSUCCESS! Created ${outMp4} (${sizeMb} MB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
