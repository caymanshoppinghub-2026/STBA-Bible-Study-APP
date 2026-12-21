/**
 * STBA Automated Walkthrough Video Recorder (Playwright)
 *
 * Records smooth, cursor-guided HD walkthrough videos (.webm) of the live app
 * on http://localhost:3000 for Section 04 ("From Discovery to Fluency").
 *
 * Usage:
 *   node scripts/record-walkthroughs.mjs --step=1   # Step 1: Study & Exegete (3:05 synced to voiceover)
 *   node scripts/record-walkthroughs.mjs --step=2   # Step 2: Sabbath School + Notebook
 *   node scripts/record-walkthroughs.mjs --step=3   # Step 3: Active Recall + Scripture Pack
 *   node scripts/record-walkthroughs.mjs --step=4   # Step 4: Teach It Studio
 *   node scripts/record-walkthroughs.mjs --step=all # Record all 4
 *
 * Output: ./recordings/step-<n>-walkthrough.webm
 */

import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const BASE_URL = process.env.STBA_URL || "http://localhost:3000";
const OUT_DIR = path.resolve("recordings");
fs.mkdirSync(OUT_DIR, { recursive: true });

const stepArg = (process.argv.find((a) => a.startsWith("--step=")) || "--step=1").split("=")[1];

async function installVisibleCursorAndDarkMode(page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("stba_theme", "dark");
      localStorage.setItem("stba_theme_guest", "dark");
      localStorage.setItem("theme", "dark");
      // Pre-mark all first-time milestones and onboarding tours as completed so no pop-up modals ever block the screen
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

      // Crisp macOS-style arrow mouse pointer with hotspot at exact top-left tip (0,0)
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

async function syncTo(startMs, targetSec) {
  const elapsedMs = Date.now() - startMs;
  const remaining = targetSec * 1000 - elapsedMs;
  if (remaining > 20) {
    await new Promise((r) => setTimeout(r, remaining));
  }
}

async function smoothMove(page, x, y, steps = 28) {
  await page.mouse.move(x, y, { steps });
}

async function smoothHover(page, locator, pauseMs = 600, steps = 28) {
  const target = locator.first();
  const visible = await target.waitFor({ state: "visible", timeout: 6000 }).then(() => true).catch(() => false);
  if (!visible) return null;
  await target.scrollIntoViewIfNeeded().catch(() => null);
  const box = await target.boundingBox().catch(() => null);
  if (!box) return null;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await smoothMove(page, cx, cy, steps);
  if (pauseMs > 0) await page.waitForTimeout(pauseMs);
  return { x: cx, y: cy, box };
}

async function smoothClick(page, locator, pauseMs = 900, steps = 26) {
  const pos = await smoothHover(page, locator, 240, steps);
  if (!pos) return false;
  await page.mouse.click(pos.x, pos.y);
  if (pauseMs > 0) await page.waitForTimeout(pauseMs);
  return true;
}

async function gentleScroll(page, x, y, deltaY, _ticks = 1, _intervalMs = 0) {
  await smoothMove(page, x, y, 24);
  // Use native compositor smooth scrolling on the nearest scrollable container under (x, y)
  // to eliminate choppy discrete mouse-wheel vertical jitter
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
  await page.waitForTimeout(950);
}

async function findWordCoordsInVerse(page, verseNum, targetWord) {
  return await page.evaluate(({ verseNum, targetWord }) => {
    const verseEl = document.querySelector(`[data-verse="${verseNum}"] [data-biblical-text="true"]`);
    if (!verseEl) return null;
    const walker = document.createTreeWalker(verseEl, NodeFilter.SHOW_TEXT);
    const re = new RegExp(`\\b${targetWord}\\b`, "i");
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const text = node.textContent || "";
      const m = re.exec(text);
      if (m) {
        const range = document.createRange();
        range.setStart(node, m.index);
        range.setEnd(node, m.index + m[0].length);
        const rect = range.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        }
      }
    }
    const fallback = verseEl.getBoundingClientRect();
    return { x: fallback.left + Math.min(180, fallback.width * 0.4), y: fallback.top + fallback.height / 2 };
  }, { verseNum, targetWord });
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
      <span style="font-size: 15px; font-weight: 600; letter-spacing: 0.01em;">In-Depth Notes &amp; Discipleship Vault Walkthrough</span>
    `;
    document.body.appendChild(banner);
    requestAnimationFrame(() => {
      banner.style.opacity = "1";
      banner.style.transform = "translateX(-50%) translateY(0)";
    });
  });
}

async function recordStep(name, slug, startUrl, fn) {
  console.log(`\nRecording ${name}...`);
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    colorScheme: "dark",
    recordVideo: { dir: OUT_DIR, size: { width: 1280, height: 720 } }
  });
  const page = await context.newPage();
  const startMs = Date.now();
  await installVisibleCursorAndDarkMode(page);
  await page.goto(startUrl, { waitUntil: "domcontentloaded" });

  await fn(page, startMs);

  const video = page.video();
  await context.close();
  await browser.close();

  if (video) {
    const rawPath = await video.path();
    const finalPath = path.join(OUT_DIR, `${slug}.webm`);
    fs.renameSync(rawPath, finalPath);
    const totalSec = ((Date.now() - startMs) / 1000).toFixed(1);
    console.log(`Saved: ${finalPath} (${totalSec}s wall-clock)`);
  }
}

const STEPS = {
  "1": {
    url: `${BASE_URL}/#/stba`,
    run: async (page, startMs) => {
      const log = (msg) => console.log(`  [${((Date.now() - startMs) / 1000).toFixed(1)}s] ${msg}`);

      // ================================================================
      // SCENE 1 (0:00–0:15): Opening & Passage Search ("John 1:1")
      // ================================================================
      log("Scene 1: Opening & Passage Search");
      await page.waitForSelector('input[placeholder*="John 3:16" i], input[placeholder*="Search" i]', { timeout: 15000 }).catch(() => null);
      await syncTo(startMs, 3.2);

      const searchInput = page.locator('input[placeholder*="John 3:16" i], input[placeholder*="Gen 1:1" i], input[placeholder*="Search" i]').first();
      await smoothClick(page, searchInput, 350, 30);
      await searchInput.fill("");
      await syncTo(startMs, 5.5);
      await searchInput.type("John 1:1", { delay: 130 });
      await syncTo(startMs, 8.2);
      await page.keyboard.press("Enter");
      log("Loaded John 1:1");
      await syncTo(startMs, 11.5);
      await smoothMove(page, 360, 290, 26);
      await syncTo(startMs, 15.0);

      // ================================================================
      // SCENE 2 (0:15–0:30): Reading View & Verse Selection
      // ================================================================
      log("Scene 2: Reading View & Verse Selection");
      await gentleScroll(page, 360, 340, 380, 10, 240);
      await page.waitForTimeout(700);
      await gentleScroll(page, 360, 340, -420, 10, 220);
      await syncTo(startMs, 22.0);

      const verse1 = page.locator('[data-verse="1"]').first();
      const v1Pos = await smoothHover(page, verse1, 1000, 30);
      if (v1Pos) {
        await smoothMove(page, v1Pos.x - 80, v1Pos.y, 24);
        await page.waitForTimeout(900);
        await smoothMove(page, v1Pos.x + 80, v1Pos.y, 26);
      }
      await syncTo(startMs, 30.0);

      // ================================================================
      // SCENE 3A (0:30–0:42): Word Study — Single-Click the Verse
      // ================================================================
      log("Scene 3A: Word Study — Single-Click Verse 1");
      await smoothClick(page, verse1, 700, 30);
      // Ensure Word Study panel is visible on the right pane
      await smoothClick(page, page.getByRole("button", { name: /Word Study/i }), 900, 24);
      await syncTo(startMs, 35.5);
      // Slowly glide over the verse keyword cards in the Word Study panel
      await gentleScroll(page, 960, 380, 260, 8, 280);
      await gentleScroll(page, 960, 380, -260, 6, 220);
      await syncTo(startMs, 42.0);

      // ================================================================
      // SCENE 3B (0:42–0:58): Word Study — Double-Click a Single Word
      // ================================================================
      log("Scene 3B: Word Study — Double-Click 'Word' in John 1:1");
      const wordCoords = await findWordCoordsInVerse(page, 1, "Word");
      if (wordCoords) {
        await smoothMove(page, wordCoords.x, wordCoords.y, 34);
        await page.waitForTimeout(550);
        await page.mouse.dblclick(wordCoords.x, wordCoords.y, { delay: 90 });
        log("Double-clicked 'Word' (Logos)");
      }
      await syncTo(startMs, 47.0);
      // Slowly scan the single-word Greek lemma, transliteration, parsing & semantic range
      await smoothMove(page, 960, 280, 26);
      await page.waitForTimeout(900);
      await gentleScroll(page, 960, 380, 320, 10, 300);
      await page.waitForTimeout(1000);
      await gentleScroll(page, 960, 380, -200, 6, 220);
      await syncTo(startMs, 58.0);

      // ================================================================
      // SCENE 4 (0:58–1:18): Chain Reference Workflow
      // ================================================================
      log("Scene 4: Chain Reference Workflow");
      await smoothClick(page, page.getByRole("button", { name: /Cross-References/i }), 1100, 24);
      await syncTo(startMs, 61.5);

      // Hover directly over the "Genesis 1:1" chain-reference link to trigger the floating preview popup
      const refLink = page.getByText("Genesis 1:1", { exact: true }).first();
      const hoveredRef = await smoothHover(page, refLink, 5500, 30);
      if (hoveredRef) {
        log("Hovering chain-reference popup (Genesis 1:1)");
        await syncTo(startMs, 71.0);
        await page.mouse.click(hoveredRef.x, hoveredRef.y);
        log("Clicked Genesis 1:1 to jump to passage");
      }
      await syncTo(startMs, 78.0);

      // ================================================================
      // SCENE 5 (1:18–1:50): Reading Pane / SDA Commentary Walkthrough
      // ================================================================
      log("Scene 5: SDA Commentary 5-Tab Walkthrough");
      // Ensure we open SDA Commentary right at 1:18
      await smoothClick(page, page.getByRole("button", { name: /SDA Commentary/i }), 900, 24);
      await syncTo(startMs, 80.5);

      // 5.1 Verse-by-Verse Exegesis (Commentary)
      await smoothClick(page, page.getByRole("button", { name: /Verse-by-Verse Exegesis/i }), 600, 20);
      await gentleScroll(page, 950, 420, 240, 7, 250);
      await syncTo(startMs, 86.5);

      // 5.2 Historical & Context
      await smoothClick(page, page.getByRole("button", { name: /Historical & Context/i }), 700, 22);
      await gentleScroll(page, 950, 420, 220, 6, 240);
      await syncTo(startMs, 92.5);

      // 5.3 Ellen White Quotes
      await smoothClick(page, page.getByRole("button", { name: /Ellen White Quotes/i }), 700, 22);
      await gentleScroll(page, 950, 420, 220, 6, 240);
      await syncTo(startMs, 98.5);

      // 5.4 Doctrinal Pillars & Cross-Refs
      await smoothClick(page, page.getByRole("button", { name: /Doctrinal Pillars/i }), 700, 22);
      await gentleScroll(page, 950, 420, 220, 6, 240);
      await syncTo(startMs, 104.0);

      // 5.5 Discipleship Outline
      await smoothClick(page, page.getByRole("button", { name: /Discipleship Outline/i }), 700, 22);
      await gentleScroll(page, 950, 420, 220, 6, 240);
      await syncTo(startMs, 110.0);

      // ================================================================
      // SCENE 6 (1:50–2:28): Elder Stephen — AI Commentary, Narration & 1-on-1 Chat
      // ================================================================
      log("Scene 6: Elder Stephen — Commentary, Listen/Pause/Stop, Save, Interact");
      await smoothClick(page, page.getByRole("button", { name: /Elder Stephen/i }), 1100, 26);
      await syncTo(startMs, 113.5);

      // Hover down Elder Stephen's structured outline as viewer reads
      await smoothMove(page, 940, 280, 24);
      await gentleScroll(page, 940, 380, 260, 8, 300);
      await gentleScroll(page, 940, 380, -260, 6, 220);
      await syncTo(startMs, 121.0);

      // Click LISTEN
      const listenBtn = page.locator('button:has-text("LISTEN")').first();
      if (await smoothClick(page, listenBtn, 800, 24)) {
        log("Clicked LISTEN");
      }
      await syncTo(startMs, 128.0);

      // Click PAUSE
      const pauseBtn = page.locator('button:has-text("PAUSE")').first();
      if (await smoothClick(page, pauseBtn, 800, 22)) {
        log("Clicked PAUSE");
      }
      await syncTo(startMs, 133.0);

      // Click STOP
      const stopBtn = page.locator('button:has-text("STOP")').first();
      if (await smoothClick(page, stopBtn, 800, 22)) {
        log("Clicked STOP");
      }
      await syncTo(startMs, 137.0);

      // Click SAVE NOTE
      const saveNoteBtn = page.locator('button:has-text("SAVE NOTE")').first();
      if (await smoothClick(page, saveNoteBtn, 900, 24)) {
        log("Clicked SAVE NOTE");
      }
      await syncTo(startMs, 141.5);

      // Click Interactive button (or focus Elder Stephen follow-up chat input)
      const interactiveBtn = page.locator('button:has-text("Interactive")').first();
      if (await smoothHover(page, interactiveBtn, 600, 24)) {
        await smoothClick(page, interactiveBtn, 900, 18);
        log("Clicked Interactive");
      }
      // Also hover over the 1-on-1 chat input at the bottom of Elder Stephen pane
      const chatInput = page.locator('textarea[placeholder*="Elder Stephen" i], input[placeholder*="Elder Stephen" i], textarea[placeholder*="Ask" i]').first();
      if (await chatInput.isVisible().catch(() => false)) {
        await smoothClick(page, chatInput, 400, 22);
        await chatInput.type("How does Logos in John 1:1 reveal Christ's eternal deity?", { delay: 55 });
      }
      await syncTo(startMs, 148.0);

      // ================================================================
      // SCENE 7 (2:28–3:00): Quick Notes & Discipleship Vault
      // ================================================================
      log("Scene 7: Quick Notes & Discipleship Vault");
      const quickNoteBtn = page.locator('button[aria-label="Open Discipleship Vault side panel"], button:has-text("Quick Note")').first();
      await smoothClick(page, quickNoteBtn, 900, 26);
      await syncTo(startMs, 151.0);

      // Fill Title
      const titleInput = page.locator('input[placeholder*="Insight on" i], input[placeholder*="Note Title" i]').first();
      if (await smoothClick(page, titleInput, 300, 22)) {
        await titleInput.fill("");
        await titleInput.type("John 1:1 — The Eternal Word (Logos)", { delay: 65 });
      }
      await syncTo(startMs, 155.0);

      // Select Category pill
      const catBtn = page.locator('button:has-text("Theology"), button:has-text("Doctrine"), button:has-text("Exegesis"), button:has-text("Prophecy")').first();
      await smoothClick(page, catBtn, 600, 22);
      await syncTo(startMs, 157.5);

      // Type & format note body with Scripture excerpt + headings/bold/bullets
      const bodyTextarea = page.locator('textarea[placeholder*="Discipleship Vault" i], textarea[placeholder*="Record your biblical" i]').first();
      if (await smoothClick(page, bodyTextarea, 300, 22)) {
        await bodyTextarea.type("## The Pre-Existent Logos\n", { delay: 30 });
        await smoothClick(page, page.locator('button[title="Add quotation block"]'), 300, 18);
        await bodyTextarea.type('"In the beginning was the Word, and the Word was with God, and the Word was God." — John 1:1 (KJV)\n', { delay: 22 });
        await smoothClick(page, page.locator('button[title="Add bullet item"]'), 300, 18);
        await bodyTextarea.type("**Logos (G3056):** Christ is eternally co-existent with the Father and active in Creation (Gen 1:1).", { delay: 22 });
      }
      await syncTo(startMs, 164.0);

      // Toggle Preview briefly to show clean formatted rendering
      const previewBtn = page.locator('button[title="Preview formatted layout"]').first();
      if (await smoothClick(page, previewBtn, 1600, 20)) {
        await smoothClick(page, page.locator('button[title="Return to editing text"]').first(), 400, 18);
      }
      await syncTo(startMs, 167.5);

      // Add Tag
      const tagInput = page.locator('input[placeholder*="Add tag" i]').first();
      if (await smoothClick(page, tagInput, 250, 22)) {
        await tagInput.type("John 1:1", { delay: 55 });
        await smoothClick(page, page.locator('button:has-text("+ Add Tag")').first(), 450, 18);
      }
      await syncTo(startMs, 171.0);

      // Click Save to Discipleship Vault
      const saveVaultBtn = page.locator('button:has-text("Save to Discipleship Vault")').first();
      if (await smoothClick(page, saveVaultBtn, 1200, 24)) {
        log("Saved to Discipleship Vault!");
      }
      await syncTo(startMs, 174.5);

      // Click Open Full Vault
      const openVaultBtn = page.locator('button:has-text("Open Full Vault")').first();
      if (await smoothClick(page, openVaultBtn, 1400, 24)) {
        log("Opened Full Discipleship Vault (/notebook)");
      }
      await syncTo(startMs, 178.0);

      // Show subtle closing teaser banner for next video
      await showClosingTeaserBanner(page);
      log("Showing closing teaser banner");
      await syncTo(startMs, 180.0);
    }
  },
  "2": {
    url: `${BASE_URL}/#/sabbath-school`,
    run: async (page) => {
      await page.waitForTimeout(2400);
      await smoothClick(page, page.getByRole("button", { name: /Quick Note|Notes/i }), 2000);
      await page.goto(`${BASE_URL}/#/notebook`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(2600);
    }
  },
  "3": {
    url: `${BASE_URL}/#/recall`,
    run: async (page) => {
      await page.waitForTimeout(2400);
      await smoothClick(page, page.getByRole("button", { name: /Review|Start Review/i }), 2400);
      await smoothClick(page, page.getByRole("button", { name: /Scripture Pack|Game/i }), 2600);
    }
  },
  "4": {
    url: `${BASE_URL}/#/teach-it`,
    run: async (page) => {
      await page.waitForTimeout(2200);
      await smoothClick(page, page.getByRole("button", { name: /Salvation/i }), 2800);
    }
  }
};

async function ensureServerRunning() {
  const isUp = async () => {
    try {
      const r = await fetch(BASE_URL, { signal: AbortSignal.timeout(2000) });
      return r.ok;
    } catch {
      return false;
    }
  };
  let spawned = null;
  if (!(await isUp())) {
    console.log("Starting local dev server for uninterrupted recording...");
    spawned = spawn("npx", ["tsx", "server.ts"], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: "development", PORT: "3000" },
      stdio: "ignore"
    });
    for (let i = 0; i < 40; i++) {
      if (await isUp()) break;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  // Pre-warm /api/study/word-study for John 1:1 & John 1:1-20 keywords so Scene 3A & 3B load instantaneously
  for (const ref of ["John 1:1", "John 1:1-20"]) {
    for (const w of ["beginning", "Word", "God"]) {
      try {
        const r = await fetch(`${BASE_URL}/api/study/word-study`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ word: w, reference: ref, verseNumber: 1 }),
          signal: AbortSignal.timeout(8000)
        });
        const j = await r.json().catch(() => null);
        console.log(`Word Study pre-warm (${w} @ ${ref}): HTTP ${r.status} | strongs=${j?.strongs || "n/a"} | lemma=${j?.lemma || "n/a"}`);
      } catch (e) {
        console.warn(`Word Study pre-warm (${w}) warning:`, e?.message || e);
      }
    }
  }
  return spawned;
}

const spawnedServer = await ensureServerRunning();
try {
  const toRun = stepArg === "all" ? ["1", "2", "3", "4"] : [stepArg];
  for (const id of toRun) {
    const step = STEPS[id];
    if (!step) {
      console.error(`Unknown step: ${id}`);
      process.exit(1);
    }
    await recordStep(`Step ${id}`, `step-${id}-walkthrough`, step.url, step.run);
  }
  console.log("\nDone! Videos saved in ./recordings/");
} finally {
  if (spawnedServer) {
    spawnedServer.kill("SIGTERM");
  }
}
