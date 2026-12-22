import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

const BASE_URL = process.env.STBA_URL || "http://localhost:3000";
const OUT_DIR = path.resolve("recordings");
const timeline = JSON.parse(fs.readFileSync(path.join(OUT_DIR, "step-3-timeline.json"), "utf8"));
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

async function smoothHover(page, locator, pauseMs = 150, steps = 18) {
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

async function smoothClick(page, locator, pauseMs = 200, steps = 16) {
  const pos = await smoothHover(page, locator, 90, steps);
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
      <span style="font-size: 15px; font-weight: 600; letter-spacing: 0.01em;">Step 04 · Teach It Studio Walkthrough</span>
    `;
    document.body.appendChild(banner);
    requestAnimationFrame(() => {
      banner.style.opacity = "1";
      banner.style.transform = "translateX(-50%) translateY(0)";
    });
  });
}

function normWord(w) {
  return String(w || "").toLowerCase().replace(/[^a-z0-9]/g, "");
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

  await page.goto(`${BASE_URL}/#/recall`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('button:has-text("Scripture Game Pack")', { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(700);

  const pageReadySec = await page.evaluate(() => performance.now() / 1000);
  const startMs = Date.now();
  const log = (msg) => console.log(`[+${((Date.now() - startMs) / 1000).toFixed(2)}s] ${msg}`);
  log(`Recording locked to timeline (total ${timeline.totalSec}s, pageReady=${pageReadySec.toFixed(2)}s)`);

  // ================================================================
  // BEAT 1 (0.60s - 21.17s): Active Recall Learning Studio toolbar tour
  // ================================================================
  await syncTo(startMs, 1.5);
  const toolLabels = [
    "Spaced Repetition",
    "Verbatim Recall",
    "Scripture Game Pack",
    "30-Day Discipleship Track",
    "Visual Memory Grid",
    "App Blueprint"
  ];
  // Start hovering across tools as narrator introduces the suite (~6.5s)
  await syncTo(startMs, 6.8);
  for (const label of toolLabels) {
    const btn = page.locator(`button:has-text("${label}")`).first();
    await smoothHover(page, btn, 700, 18);
  }
  log("Completed toolbar hover tour");

  // ================================================================
  // BEAT 2 (21.62s - 35.99s): Spaced Repetition Consolidation Queue
  // ================================================================
  await syncTo(startMs, beatById.b02_spaced_queue.startSec + 0.3);
  const queueHeader = page.locator('h3:has-text("Consolidation Queue")').first();
  await smoothHover(page, queueHeader, 600, 18);

  // Scroll down slightly to display the stacked Urgent Due Now & upcoming verses clearly
  await gentleScroll(page, 460, 420, 220);
  await syncTo(startMs, beatById.b02_spaced_queue.startSec + 5.5);
  await smoothMove(page, 420, 360, 20);
  await page.waitForTimeout(900);
  await smoothMove(page, 420, 480, 20);
  log("Showcased Spaced Repetition Consolidation Queue");

  // ================================================================
  // BEAT 3 (36.44s - 46.75s): 7-Day Retention Chart
  // ================================================================
  await syncTo(startMs, beatById.b03_retention_chart.startSec + 0.2);
  const retentionHeading = page.locator('text=7-Day Retention Chart').first();
  const rPos = await smoothHover(page, retentionHeading, 500, 20);
  if (rPos) {
    // Sweep smoothly across the chart bars to draw viewer attention to daily memory activity
    await smoothMove(page, rPos.x - 60, rPos.y + 85, 22);
    await page.waitForTimeout(700);
    await smoothMove(page, rPos.x + 80, rPos.y + 65, 26);
    log("Highlighted 7-Day Retention Chart");
  }

  // ================================================================
  // BEAT 4 (47.20s - 58.32s): Click urgent queued verse -> Verbatim Recall
  // ================================================================
  await syncTo(startMs, beatById.b04_urgent_review.startSec + 0.4);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
  await page.waitForTimeout(350);
  const firstReviewBtn = page.locator('button:has-text("Review now")').first();
  if (await smoothClick(page, firstReviewBtn, 400, 18)) {
    log("Clicked urgent verse Review -> Verbatim Recall");
  }
  await syncTo(startMs, beatById.b04_urgent_review.startSec + 5.2);
  await gentleScroll(page, 640, 380, 180);

  // ================================================================
  // BEAT 5 (58.77s - 66.01s): Switch to Scripture Game Pack
  // ================================================================
  await syncTo(startMs, beatById.b05_open_gamepack.startSec + 1.8);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
  await page.waitForTimeout(350);
  const gamePackTab = page.locator('button:has-text("Scripture Game Pack")').first();
  if (await smoothClick(page, gamePackTab, 350, 18)) {
    log("Opened Scripture Game Pack");
  }

  // Grab the exact active verse text by peeking at Speed Recall Sprint pre-challenge preview, or fallback
  // Actually let's check if the verse text is in the DOM or peek cleanly via React/DOM before starting Word Jumble
  // Wait: let's read the reference shown in ScriptureGamePack and also peek via clicking Speed Recall Sprint? No, better not jump visually!
  // Instead, let's check what verse text is stored in the page or read the reference and match from our local scripture DB!
  const activeRef = await page.evaluate(() => {
    const el = document.body.innerText;
    const m = el.match(/((?:1|2|3)?\s?[A-Z][a-z]+\s+\d+:\d+(?:-\d+)?)/);
    return m ? m[1] : "";
  });
  // Read exact text from Speed Recall Sprint? No, let's query our local API /api/study/quick-verse or match the exact scrambled words!
  // Better yet: in Word Jumble Blitz, if you click a wrong word, nothing breaks, OR we can fetch the exact KJV text from localhost /api/study/quick-verse!
  const KNOWN_VERSES = {
    "revelation 14:12": "Here is the patience of the saints: here are they that keep the commandments of God, and the faith of Jesus.",
    "john 3:16": "For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.",
    "2 timothy 2:15": "Study to shew thyself approved unto God, a workman that needeth not to be ashamed, rightly dividing the word of truth."
  };
  let verseWords = (KNOWN_VERSES[(activeRef || "").trim().toLowerCase()] || "").split(/\s+/).filter(Boolean);
  if (activeRef) {
    try {
      const resp = await fetch(`${BASE_URL}/api/study/quick-verse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: activeRef })
      });
      const json = await resp.json();
      const txt = json?.text || json?.kjv || json?.verse?.text || "";
      if (txt) verseWords = txt.split(/\s+/).filter(Boolean);
    } catch {}
  }

  // Also grab all scrambled button texts currently on screen to verify alignment
  const jumbleBtnLocator = page.locator('button:not([disabled])').filter({ hasNotText: /Word Jumble|Speed Recall|Scripture Game|Spaced|Verbatim|30-Day|Visual|Blueprint|Gemini|Interleaved|Walk|Voice|Ask|Back|Next|Shuffle|Reset|Hint|Play|Start/i });

  // ================================================================
  // BEAT 6 & 7 (66.46s - 83.40s): Word Jumble Blitz — reconstruct verse!
  // ================================================================
  await syncTo(startMs, beatById.b06_word_jumble.startSec + 0.5);
  await gentleScroll(page, 640, 420, 220);

  // Get exact scrambled word buttons inside the "TAP WORDS IN ORDER:" container
  const tapWordsSection = page.locator('div:has(> span:has-text("TAP WORDS IN ORDER"))').first();
  const wordButtons = tapWordsSection.locator("button");
  const btnCount = await wordButtons.count().catch(() => 0);
  log(`Word Jumble Blitz: ${btnCount} scrambled word buttons visible (ref="${activeRef}", fetchedWords=${verseWords.length})`);

  // Helper to click the next correct word in Word Jumble Blitz
  const maxJumbleEndSec = beatById.b07_jumble_complete.endSec - 0.8;
  if (btnCount > 0) {
    if (verseWords.length >= btnCount - 2 && verseWords.length <= btnCount + 2) {
      // Exact word-by-word assembly!
      const perWordDelay = Math.max(120, Math.min(340, Math.floor(((maxJumbleEndSec - ((Date.now() - startMs) / 1000)) * 1000) / Math.max(1, verseWords.length)) - 140));
      for (const targetWord of verseWords) {
        if ((Date.now() - startMs) / 1000 > maxJumbleEndSec) break;
        const doneBanner = await page.locator('text=Verse Assembled Perfectly!').isVisible().catch(() => false);
        if (doneBanner) break;
        const count = await wordButtons.count().catch(() => 0);
        const targetNorm = normWord(targetWord);
        for (let i = 0; i < count; i++) {
          const btn = wordButtons.nth(i);
          if (await btn.isDisabled().catch(() => true)) continue;
          const t = (await btn.innerText().catch(() => "")).trim();
          if (normWord(t) === targetNorm) {
            await smoothClick(page, btn, perWordDelay, 8);
            break;
          }
        }
      }
    } else {
      // Fallback: probe enabled buttons cleanly until each next word locks in
      let guard = 0;
      while (guard < 120 && (Date.now() - startMs) / 1000 < maxJumbleEndSec) {
        guard++;
        const doneBanner = await page.locator('text=Verse Assembled Perfectly!').isVisible().catch(() => false);
        if (doneBanner) break;
        const count = await wordButtons.count().catch(() => 0);
        let progressed = false;
        for (let i = 0; i < count; i++) {
          if ((Date.now() - startMs) / 1000 >= maxJumbleEndSec) break;
          const btn = wordButtons.nth(i);
          if (await btn.isDisabled().catch(() => true)) continue;
          await smoothClick(page, btn, 70, 5);
          if (await btn.isDisabled().catch(() => false)) {
            progressed = true;
            break;
          }
        }
        if (!progressed) break;
      }
    }
    const assembled = await page.locator('text=Verse Assembled Perfectly!').isVisible().catch(() => false);
    log(`Word Jumble Blitz finished (assembled=${assembled})`);
  }

  // ================================================================
  // BEAT 8 (83.85s - 90.70s): Switch to Speed Recall Sprint & Start!
  // ================================================================
  await syncTo(startMs, beatById.b08_speed_sprint_start.startSec + 0.3);
  const sprintTabBtn = page.locator('button:has-text("Speed Recall Sprint")').first();
  if (await smoothClick(page, sprintTabBtn, 350, 16)) {
    log("Switched to Speed Recall Sprint");
  }

  // Read the exact full verse from #sprint-pre-challenge-preview before clicking Start!
  const sprintFullVerse = await page.locator('#sprint-pre-challenge-preview p').first().innerText().catch(() => "");
  const cleanSprintVerse = sprintFullVerse.replace(/^["“”]+|["“”]+$/g, "").trim();
  log(`Captured Sprint full verse (${cleanSprintVerse.slice(0, 48)}...)`);

  await syncTo(startMs, beatById.b08_speed_sprint_start.startSec + 3.0);
  const startSprintBtn = page.locator('button:has-text("Start 25s Sprint")').first();
  if (await smoothClick(page, startSprintBtn, 300, 16)) {
    log("Started 25s Speed Recall Sprint!");
  }

  // ================================================================
  // BEAT 9 (91.15s - 98.50s): Rapidly complete Speed Recall Sprint!
  // ================================================================
  await syncTo(startMs, beatById.b09_speed_sprint_play.startSec - 0.1);
  const sprintEndSec = beatById.b09_speed_sprint_play.endSec + 0.3;
  let stepsAnswered = 0;
  while (stepsAnswered < 12 && (Date.now() - startMs) / 1000 < sprintEndSec) {
    const completed = await page.locator('text=Sprint Completed!').isVisible().catch(() => false);
    if (completed) break;

    const promptText = await page.locator('#sprint-verse-prompt p').first().innerText().catch(() => "");
    const optButtons = page.locator('#sprint-verse-prompt + div button');
    const optCount = await optButtons.count().catch(() => 0);
    if (optCount === 0) break;

    // Pick the option that matches the missing blank in cleanSprintVerse
    let chosenIdx = 0;
    const cleanPrompt = promptText.replace(/^["“”]+|["“”]+$/g, "").trim();
    const blankMatch = cleanPrompt.match(/^(.*?)_{2,}(.*)$/);
    for (let i = 0; i < optCount; i++) {
      const optText = (await optButtons.nth(i).innerText().catch(() => "")).trim();
      if (blankMatch && cleanSprintVerse) {
        const candidate = (blankMatch[1] + optText + blankMatch[2]).replace(/\s+/g, " ");
        if (normWord(candidate) === normWord(cleanSprintVerse) || cleanSprintVerse.toLowerCase().includes(optText.toLowerCase())) {
          chosenIdx = i;
          if (normWord(candidate) === normWord(cleanSprintVerse)) break;
        }
      }
    }
    await smoothClick(page, optButtons.nth(chosenIdx), 450, 12);
    stepsAnswered++;
  }
  const sprintDone = await page.locator('text=Sprint Completed!').isVisible().catch(() => false);
  log(`Speed Recall Sprint answered=${stepsAnswered}, completed=${sprintDone}`);

  // ================================================================
  // BEAT 10 (98.95s - 108.16s): Closing Teaser Banner -> Step 04
  // ================================================================
  await syncTo(startMs, beatById.b10_closing.startSec + 1.5);
  await showClosingTeaserBanner(page);
  log("Showing Step 04 teaser banner");
  await syncTo(startMs, timeline.totalSec + 0.4);

  const videoPath = await page.video().path();
  await context.close();
  await browser.close();

  const rawWebm = path.join(OUT_DIR, "step-3-walkthrough.webm");
  fs.copyFileSync(videoPath, rawWebm);
  if (videoPath !== rawWebm) fs.unlinkSync(videoPath);

  const ffmpegBin = path.resolve("node_modules/ffmpeg-static/ffmpeg");
  const outMp4 = path.resolve("public/videos/step-3-spaced-recall.mp4");
  const voiceWav = path.join(OUT_DIR, "step-3-voiceover.wav");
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
