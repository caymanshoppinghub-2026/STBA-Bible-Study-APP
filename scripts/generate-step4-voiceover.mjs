import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

dotenv.config();

const OUT_DIR = path.resolve("recordings/step4-audio");
fs.mkdirSync(OUT_DIR, { recursive: true });

const BEATS = [
  {
    id: "b01_bible_workspace",
    text: "Welcome to Step Four: the Teach It Studio. True Bible mastery isn't complete until you can share Scripture clearly with others. Everything begins right here inside your Bible workspace."
  },
  {
    id: "b02_elder_outline",
    text: "After choosing a passage to study, open Elder Stephen on the right. Elder Stephen prepares a complete written study outline—complete with historical context, supporting Scriptures, and a clear exegetical thesis."
  },
  {
    id: "b03_launch_teach_it",
    text: "Once you have read and absorbed the outline, scroll to the bottom and click Launch Teach It Session. With one click, your active passage and full study context carry straight into the Teach It Studio."
  },
  {
    id: "b04_split_screen",
    text: "Inside the Teach It Studio, notice the clean split-screen workspace. On the left is your live coaching dialogue—everything Elder Stephen is talking about and guiding you through. On the right is your structured teaching board—everything he is teaching you to present."
  },
  {
    id: "b05_five_stages",
    text: "Across the top, you follow a proven five-stage discipleship path: Stage One, Exegesis and Original Context; Stage Two, the Cosmic Lens and the Great Controversy; Stage Three, Doctrinal Connections; Stage Four, Practical Life-Reforming Application; and Stage Five, a Graceful Evangelistic Appeal."
  },
  {
    id: "b06_outline_thesis",
    text: "For every single stage, Elder Stephen builds a structured outline on the right—starting with your stage focus, a clear exegetical thesis, and supporting cross-reference Scriptures so your teaching stays anchored in the Bible."
  },
  {
    id: "b07_interactive_areas",
    text: "You can inspect every supporting verse, explore how each stage connects, and tailor your delivery to your audience—whether you are preparing a small-group Bible study, a Sabbath School class, or a one-on-one conversation."
  },
  {
    id: "b08_type_response",
    text: "To practice teaching, simply speak or type your explanation directly to Elder Stephen on the left. Let's type a concise summary of how John 1:1 establishes Christ's eternal deity in harmony with Genesis 1:1."
  },
  {
    id: "b09_ai_evaluation",
    text: "Elder Stephen evaluates your explanation in real time—giving you warm pastoral feedback, a comprehension mastery score, and sharpening your clarity before advancing you to the next stage."
  },
  {
    id: "b10_ready_to_teach",
    text: "By the time you finish all five stages, you haven't just read a verse—you can explain it faithfully, export your complete teaching outline, and disciple others with confidence."
  },
  {
    id: "b11_closing",
    text: "This is our STBA AI Bible Study app, and we hope you will sign up."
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
  const tailBuf = Buffer.alloc(Math.floor(sampleRate * 1.2) * 2);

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

  fs.writeFileSync(path.resolve("recordings/step-4-voiceover.wav"), pcmToWav(fullPcm, sampleRate));
  fs.writeFileSync(
    path.resolve("recordings/step-4-timeline.json"),
    JSON.stringify({ totalSec: Number(totalSec.toFixed(3)), sampleRate, beats: timeline }, null, 2)
  );
  console.log(`\nDone! Total Step 4 voiceover duration: ${totalSec.toFixed(2)}s -> recordings/step-4-voiceover.wav`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
