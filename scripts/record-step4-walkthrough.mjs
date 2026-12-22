import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

const BASE_URL = process.env.STBA_URL || "http://localhost:3000";
const OUT_DIR = path.resolve("recordings");
const timeline = JSON.parse(fs.readFileSync(path.join(OUT_DIR, "step-4-timeline.json"), "utf8"));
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

async function smoothMove(page, x, y, steps = 20) {
  await page.mouse.move(x, y, { steps });
}

async function smoothHover(page, locator, pauseMs = 180, steps = 18) {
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

async function smoothClick(page, locator, pauseMs = 240, steps = 16) {
  const pos = await smoothHover(page, locator, 100, steps);
  if (!pos) return false;
  await page.mouse.click(pos.x, pos.y);
  if (pauseMs > 0) await page.waitForTimeout(pauseMs);
  return true;
}

async function gentleScroll(page, x, y, deltaY) {
  await smoothMove(page, x, y, 14);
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
  await page.waitForTimeout(650);
}

async function syncTo(startMs, targetSec) {
  const elapsed = (Date.now() - startMs) / 1000;
  const remainMs = Math.round((targetSec - elapsed) * 1000);
  if (remainMs > 0) await new Promise((r) => setTimeout(r, remainMs));
}

async function showClosingSignUpBanner(page) {
  await page.evaluate(() => {
    if (document.getElementById("stba-signup-banner")) return;
    const banner = document.createElement("div");
    banner.id = "stba-signup-banner";
    Object.assign(banner.style, {
      position: "fixed",
      bottom: "28px",
      left: "50%",
      transform: "translateX(-50%) translateY(16px)",
      opacity: "0",
      transition: "opacity 0.6s ease, transform 0.6s ease",
      background: "linear-gradient(135deg, rgba(10, 22, 48, 0.97) 0%, rgba(16, 33, 68, 0.97) 100%)",
      border: "1.5px solid rgba(243, 207, 101, 0.85)",
      boxShadow: "0 18px 46px rgba(0, 0, 0, 0.6), 0 0 28px rgba(201, 151, 58, 0.35)",
      borderRadius: "16px",
      padding: "16px 30px",
      display: "flex",
      alignItems: "center",
      gap: "16px",
      zIndex: "999990",
      fontFamily: "Inter, system-ui, sans-serif",
      color: "#F8FAFC",
      backdropFilter: "blur(10px)"
    });
    banner.innerHTML = `
      <span style="background: #C9973A; color: #041336; font-size: 11px; font-weight: 900; letter-spacing: 0.12em; text-transform: uppercase; padding: 5px 12px; border-radius: 999px;">STBA AI Bible Study</span>
      <span style="font-size: 16px; font-weight: 700; letter-spacing: 0.01em;">Study To Be Approved™ — Sign Up Today</span>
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

  // Start inside Bible Workspace (/#/stba)
  await page.goto(`${BASE_URL}/#/stba`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-verse="1"]', { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(700);

  const pageReadySec = await page.evaluate(() => performance.now() / 1000);
  const startMs = Date.now();
  const log = (msg) => console.log(`[+${((Date.now() - startMs) / 1000).toFixed(2)}s] ${msg}`);
  log(`Recording locked to timeline (total ${timeline.totalSec}s, pageReady=${pageReadySec.toFixed(2)}s)`);

  // ================================================================
  // BEAT 1 (0.60s - 11.44s): Bible Workspace overview + select Verse 1
  // ================================================================
  await syncTo(startMs, 1.8);
  const verse1 = page.locator('[data-verse="1"]').first();
  await smoothHover(page, verse1, 700, 22);
  await syncTo(startMs, 7.5);
  await smoothClick(page, verse1, 350, 18);
  log("Selected Verse 1 in Bible Workspace");

  // ================================================================
  // BEAT 2 (11.89s - 25.69s): Open Elder Stephen written outline
  // ================================================================
  await syncTo(startMs, beatById.b02_elder_outline.startSec + 1.0);
  const elderTabBtn = page.locator('button:has-text("Elder Stephen")').first();
  if (await smoothClick(page, elderTabBtn, 450, 18)) {
    log("Opened Elder Stephen tab");
  }
  await syncTo(startMs, beatById.b02_elder_outline.startSec + 5.5);
  await gentleScroll(page, 950, 420, 280);
  await syncTo(startMs, beatById.b02_elder_outline.startSec + 9.0);
  await gentleScroll(page, 950, 420, 340);
  await syncTo(startMs, beatById.b02_elder_outline.startSec + 12.0);
  await gentleScroll(page, 950, 420, 420);

  // ================================================================
  // BEAT 3 (26.14s - 37.54s): Scroll to bottom & Click Launch Teach It Session
  // ================================================================
  await syncTo(startMs, beatById.b03_launch_teach_it.startSec + 2.0);
  const launchBtn = page.locator('button:has-text("Launch Teach It Session")').first();
  let launched = await smoothClick(page, launchBtn, 600, 18);
  if (launched) {
    log("Clicked Launch Teach It Session from Elder Stephen outline!");
  } else {
    // Fallback if commentary didn't render Launch button yet: navigate directly to /#/teach
    await page.goto(`${BASE_URL}/#/teach`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(700);
    log("Navigated directly to Teach It Studio (/#/teach)");
  }

  // If Teach It Studio landed on its intro screen, click Start Session / Salvation / John 1:1
  await page.waitForTimeout(800);
  const startSessionBtn = page.locator('button:has-text("Start Session"), button:has-text("Begin Session"), button:has-text("Continue Session")').first();
  if (await startSessionBtn.isVisible().catch(() => false)) {
    await smoothClick(page, startSessionBtn, 400, 16);
    log("Started active Teach It session");
  }

  // ================================================================
  // BEAT 4 (37.99s - 53.33s): Split-Screen Tour (Left Dialogue vs Right Teaching Board)
  // ================================================================
  await syncTo(startMs, beatById.b04_split_screen.startSec + 3.0);
  // Highlight Left Pane (Elder Stephen coaching dialogue)
  await smoothMove(page, 340, 320, 22);
  await page.waitForTimeout(700);
  await smoothMove(page, 340, 470, 20);
  log("Highlighted Left Pane (Coaching Dialogue)");

  // Highlight Right Pane (Structured Teaching Board)
  await syncTo(startMs, beatById.b04_split_screen.startSec + 9.2);
  await smoothMove(page, 940, 300, 22);
  await page.waitForTimeout(700);
  await smoothMove(page, 940, 460, 20);
  log("Highlighted Right Pane (Structured Teaching Board)");

  // ================================================================
  // BEAT 5 (53.78s - 76.21s): Walk across all 5 Stages!
  // ================================================================
  const stageSelectors = [
    { name: "Stage 1", offset: 3.5 },
    { name: "Stage 2", offset: 7.5 },
    { name: "Stage 3", offset: 11.5 },
    { name: "Stage 4", offset: 14.8 },
    { name: "Stage 5", offset: 18.2 }
  ];
  for (const st of stageSelectors) {
    await syncTo(startMs, beatById.b05_five_stages.startSec + st.offset);
    const stageEl = page.locator(`button:has-text("${st.name}"), [role="button"]:has-text("${st.name}"), span:has-text("${st.name}")`).first();
    const pos = await smoothHover(page, stageEl, 550, 16);
    if (!pos) {
      // Fallback sweep across top stage bar coordinates
      const idx = stageSelectors.indexOf(st);
      await smoothMove(page, 240 + idx * 200, 130, 16);
    }
  }
  log("Walked through all 5 Teach It stages");

  // ================================================================
  // BEAT 6 (76.66s - 90.07s): Structured Outline, Exegetical Thesis, Cross-References
  // ================================================================
  await syncTo(startMs, beatById.b06_outline_thesis.startSec + 1.0);
  const thesisEl = page.locator('text=/Exegetical Thesis|Stage 1|Focus/i').first();
  await smoothHover(page, thesisEl, 500, 18);
  await gentleScroll(page, 940, 420, 240);
  await syncTo(startMs, beatById.b06_outline_thesis.startSec + 7.5);
  await gentleScroll(page, 940, 420, 260);
  log("Showcased Exegetical Thesis & Cross-References");

  // ================================================================
  // BEAT 7 (90.52s - 103.29s): Supporting Verses & Audience Context
  // ================================================================
  await syncTo(startMs, beatById.b07_interactive_areas.startSec + 1.2);
  await gentleScroll(page, 940, 420, -240);
  const audienceEl = page.locator('select, button:has-text("Small Group"), button:has-text("Sabbath School"), button:has-text("New Believer"), button:has-text("Audience")').first();
  await smoothHover(page, audienceEl, 600, 18);
  await syncTo(startMs, beatById.b07_interactive_areas.startSec + 6.5);
  await smoothMove(page, 920, 380, 18);
  log("Showcased interactive teaching areas");

  // ================================================================
  // BEAT 8 (103.74s - 117.74s): Type Live Explanation to Elder Stephen!
  // ================================================================
  await syncTo(startMs, beatById.b08_type_response.startSec + 3.0);
  const chatInput = page.locator('textarea[placeholder*="response" i], textarea[placeholder*="Teach" i], textarea[placeholder*="Type" i], textarea[placeholder*="Elder" i], input[placeholder*="Type" i], textarea').first();
  if (await smoothClick(page, chatInput, 180, 18)) {
    await chatInput.type(
      "John 1:1 uses the Greek word Logos to show Christ existed eternally with God before creation, echoing Genesis 1:1.",
      { delay: 42 }
    );
    await page.keyboard.press("Enter");
    log("Typed and sent live explanation to Elder Stephen");
  }

  // ================================================================
  // BEAT 9 (118.19s - 129.57s): Elder Stephen's Live Evaluation & Mastery Score
  // ================================================================
  await syncTo(startMs, beatById.b09_ai_evaluation.startSec + 3.5);
  await gentleScroll(page, 340, 440, 280);
  await syncTo(startMs, beatById.b09_ai_evaluation.startSec + 7.5);
  await gentleScroll(page, 340, 440, 280);
  log("Displayed Elder Stephen's live evaluation");

  // ================================================================
  // BEAT 10 (130.02s - 140.18s): Export Outline & Ready to Teach
  // ================================================================
  await syncTo(startMs, beatById.b10_ready_to_teach.startSec + 2.0);
  const exportBtn = page.locator('button:has-text("Export"), button:has-text("PDF"), button:has-text("Outline"), button:has-text("Save")').first();
  await smoothHover(page, exportBtn, 700, 18);
  await smoothMove(page, 640, 360, 22);
  log("Highlighted Export / Outline controls");

  // ================================================================
  // BEAT 11 (140.63s - 146.54s): Closing Sign-Up Banner
  // ================================================================
  await syncTo(startMs, beatById.b11_closing.startSec + 0.1);
  await showClosingSignUpBanner(page);
  log("Showing STBA Sign Up closing banner");
  await syncTo(startMs, timeline.totalSec + 0.5);

  const videoPath = await page.video().path();
  await context.close();
  await browser.close();

  const rawWebm = path.join(OUT_DIR, "step-4-walkthrough.webm");
  fs.copyFileSync(videoPath, rawWebm);
  if (videoPath !== rawWebm) fs.unlinkSync(videoPath);

  const ffmpegBin = path.resolve("node_modules/ffmpeg-static/ffmpeg");
  const outMp4 = path.resolve("public/videos/step-4-teach-it-studio.mp4");
  const voiceWav = path.join(OUT_DIR, "step-4-voiceover.wav");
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
