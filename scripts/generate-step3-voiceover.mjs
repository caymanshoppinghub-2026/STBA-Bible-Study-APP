import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

dotenv.config();

const OUT_DIR = path.resolve("recordings/step3-audio");
fs.mkdirSync(OUT_DIR, { recursive: true });

const BEATS = [
  {
    id: "b01_studio_intro",
    text: "Welcome to Step Three: Timed Spaced Recall inside the Active Recall Learning Studio. Right across the top bar, you have a complete suite of memory tools at your disposal—from Spaced Repetition and Verbatim Recall to the Scripture Game Pack, 30-Day Discipleship Track, Visual Memory Grid, and App Blueprint."
  },
  {
    id: "b02_spaced_queue",
    text: "At the heart of the studio is our smart Spaced Repetition scheduler. It automatically stacks your Scripture verses by urgency, showing you exactly which verses are due today so you review them right before memory fades and lock them in permanently."
  },
  {
    id: "b03_retention_chart",
    text: "On the right, your live 7-Day Retention Chart captures your daily memory activity, helping you track your study consistency and watch your retention climb day by day."
  },
  {
    id: "b04_urgent_review",
    text: "To review a verse that is urgent for today, simply click right on the queued Scripture. It launches straight into Verbatim Recall so you can actively test your memory instead of passively re-reading."
  },
  {
    id: "b05_open_gamepack",
    text: "And when you want an engaging, high-energy way to reinforce your verses, open the Scripture Game Pack right from the studio toolbar."
  },
  {
    id: "b06_word_jumble",
    text: "Start with Word Jumble Blitz. Tap each scrambled word in its exact biblical order to reconstruct the Scripture from memory, building sharp word-for-word accuracy."
  },
  {
    id: "b07_jumble_complete",
    text: "Every completed verse strengthens your recall pathway and earns XP toward your daily mastery goal."
  },
  {
    id: "b08_speed_sprint_start",
    text: "Next, switch to Speed Recall Sprint and hit Start Sprint to test your reflexes against the 25-second clock."
  },
  {
    id: "b09_speed_sprint_play",
    text: "Fill in each missing word rapidly as the verses flash by—locking key phrases into instant, effortless recall."
  },
  {
    id: "b10_closing",
    text: "These are just some of the ways you can memorize Scripture using our Active Recall Learning Studio. Next up: Step Four, Teach It Studio."
  }
];

function pcmToWav(pcmBuf, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmBuf.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcmBuf.length, 40);
  return Buffer.concat([header, pcmBuf]);
}

function trimSilence(pcmBuf, sampleRate = 24000, threshold = 320, padMs = 60) {
  const samples = pcmBuf.length / 2;
  let start = 0;
  while (start < samples && Math.abs(pcmBuf.readInt16LE(start * 2)) < threshold) start++;
  let end = samples - 1;
  while (end > start && Math.abs(pcmBuf.readInt16LE(end * 2)) < threshold) end--;
  const padSamples = Math.floor((sampleRate * padMs) / 1000);
  start = Math.max(0, start - padSamples);
  end = Math.min(samples - 1, end + padSamples);
  return pcmBuf.subarray(start * 2, (end + 1) * 2);
}

async function synthAzureEmma(text) {
  const key = (process.env.AZURE_SPEECH_KEY || "").trim();
  const region = (process.env.AZURE_SPEECH_REGION || "eastus").trim();
  if (!key) throw new Error("No AZURE_SPEECH_KEY available");
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const ssml = `<speak version='1.0' xml:lang='en-US'><voice xml:lang='en-US' name='en-US-Emma:DragonHDLatestNeural'><prosody rate='-3%'>${escaped}</prosody></voice></speak>`;
  const resp = await fetch(`https://${encodeURIComponent(region)}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": key,
      "Content-Type": "application/ssml+xml",
      "X-Microsoft-OutputFormat": "raw-24khz-16bit-mono-pcm",
      "User-Agent": "STBA-Walkthrough-Generator"
    },
    body: ssml
  });
  if (!resp.ok) throw new Error(`Azure TTS HTTP ${resp.status}`);
  return Buffer.from(await resp.arrayBuffer());
}

async function main() {
  const sampleRate = 24000;
  const pauseBuf = Buffer.alloc(Math.floor(sampleRate * 0.45) * 2);
  const leadInBuf = Buffer.alloc(Math.floor(sampleRate * 0.6) * 2);
  const tailBuf = Buffer.alloc(Math.floor(sampleRate * 1.0) * 2);

  const chunks = [leadInBuf];
  const timeline = [];
  let cursorSec = leadInBuf.length / 2 / sampleRate;

  for (const beat of BEATS) {
    const pcm = await synthAzureEmma(beat.text);
    const trimmed = trimSilence(pcm, sampleRate);
    const durSec = trimmed.length / 2 / sampleRate;
    timeline.push({
      id: beat.id,
      engine: "Azure Speech (Emma DragonHD)",
      startSec: Number(cursorSec.toFixed(3)),
      endSec: Number((cursorSec + durSec).toFixed(3)),
      durationSec: Number(durSec.toFixed(3)),
      text: beat.text
    });
    fs.writeFileSync(path.join(OUT_DIR, `${beat.id}.wav`), pcmToWav(trimmed, sampleRate));
    chunks.push(trimmed, pauseBuf);
    cursorSec += durSec + pauseBuf.length / 2 / sampleRate;
    console.log(`[OK] ${beat.id} (${durSec.toFixed(2)}s)`);
  }

  chunks.push(tailBuf);
  const fullPcm = Buffer.concat(chunks);
  const totalSec = fullPcm.length / 2 / sampleRate;

  fs.writeFileSync(path.resolve("recordings/step-3-voiceover.wav"), pcmToWav(fullPcm, sampleRate));
  fs.writeFileSync(
    path.resolve("recordings/step-3-timeline.json"),
    JSON.stringify({ totalSec: Number(totalSec.toFixed(3)), sampleRate, beats: timeline }, null, 2)
  );
  console.log(`\nDone! Total Step 3 voiceover duration: ${totalSec.toFixed(2)}s -> recordings/step-3-voiceover.wav`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
