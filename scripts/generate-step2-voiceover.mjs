import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { GoogleGenAI, Modality } from "@google/genai";

dotenv.config();

const OUT_DIR = path.resolve("recordings/step2-audio");
fs.mkdirSync(OUT_DIR, { recursive: true });

const BEATS = [
  {
    id: "b01_capture_intro",
    text: "Welcome to Step Two: capturing your discoveries in the Study To Be Approved Notebook Studio. Whenever an insight stands out during Bible study, simply open Quick Notes right beside the text."
  },
  {
    id: "b02_quicknote_write",
    text: "Give your discovery a clear title, pick a doctrinal category, and record your key Scripture takeaways in clean, distraction-free Markdown."
  },
  {
    id: "b03_quicknote_save",
    text: "Add a Scripture tag so it stays linked to the passage, then save it straight to your cloud-synced Discipleship Vault."
  },
  {
    id: "b04_open_vault",
    text: "Now click Open Full Vault to step inside your personal Notebook Studio."
  },
  {
    id: "b05_vault_organize",
    text: "Every note you capture is neatly organized by color-coded doctrinal tabs and Scripture tags. You can search across your entire library in seconds and star your most important studies."
  },
  {
    id: "b06_vault_read_edit",
    text: "Switch effortlessly between formatted reading mode and live editing, so your personal study library stays clear, structured, and synced everywhere you go."
  },
  {
    id: "b07_open_csms",
    text: "But Notebook Studio does far more than store your writing. Click C S M S in the top bar to open your AI-powered Mastery Review."
  },
  {
    id: "b08_generate_review",
    text: "With one click, our AI reads your own saved notes and transforms them into personalized active-recall questions and doctrinal checks tailored specifically to what you studied."
  },
  {
    id: "b09_mastery_quiz",
    text: "Test yourself right inside your notebook, lock in key truths, and send important verses directly to your spaced recall schedule."
  },
  {
    id: "b10_open_elder",
    text: "Ready to go deeper? Click Elder in the top bar to open Elder Stephen right alongside your note."
  },
  {
    id: "b11_elder_ask",
    text: "Ask a question about what you just wrote. Elder Stephen reads your personal notes and responds with Scripture-interpreting-Scripture guidance, reinforcing your understanding and helping truth stick for life."
  },
  {
    id: "b12_closing",
    text: "That is how Notebook Studio turns everyday study notes into lasting spiritual mastery. Next up: Step Three, Timed Spaced Recall."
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

async function synthGeminiKore(ai, text) {
  const models = ["gemini-2.5-flash-preview-tts", "gemini-3.8-flash-lite-tts"];
  let lastErr = null;
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `Read the following walkthrough narration clearly in a warm, patient teacher tone at a natural steady pace. Say only the exact text:\n\n${text}`
                }
              ]
            }
          ],
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: "Kore" }
              }
            }
          }
        });
        const b64 = res.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (b64) {
          return { pcm: Buffer.from(b64, "base64"), engine: `${model} (Kore)` };
        }
      } catch (e) {
        lastErr = e;
        console.warn(`[TTS] ${model} attempt ${attempt + 1} failed:`, e?.message || e);
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
  }
  throw lastErr || new Error("Gemini TTS failed");
}

async function synthAzureFallback(text) {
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
  const arr = Buffer.from(await resp.arrayBuffer());
  return { pcm: arr, engine: "Azure Speech (Emma DragonHD)" };
}

async function main() {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;

  const sampleRate = 24000;
  const pauseBuf = Buffer.alloc(Math.floor(sampleRate * 0.45) * 2); // 450ms natural breath between beats
  const leadInBuf = Buffer.alloc(Math.floor(sampleRate * 0.6) * 2); // 600ms clean lead-in
  const tailBuf = Buffer.alloc(Math.floor(sampleRate * 1.0) * 2); // 1s clean tail

  const chunks = [leadInBuf];
  const timeline = [];
  let cursorSec = leadInBuf.length / 2 / sampleRate;

  for (const beat of BEATS) {
    let result;
    try {
      if (!ai) throw new Error("No GEMINI_API_KEY");
      result = await synthGeminiKore(ai, beat.text);
    } catch (err) {
      console.warn(`Falling back to Azure Speech for ${beat.id}:`, err?.message || err);
      result = await synthAzureFallback(beat.text);
    }
    const trimmed = trimSilence(result.pcm, sampleRate);
    const durSec = trimmed.length / 2 / sampleRate;
    timeline.push({
      id: beat.id,
      engine: result.engine,
      startSec: Number(cursorSec.toFixed(3)),
      endSec: Number((cursorSec + durSec).toFixed(3)),
      durationSec: Number(durSec.toFixed(3)),
      text: beat.text
    });
    fs.writeFileSync(path.join(OUT_DIR, `${beat.id}.wav`), pcmToWav(trimmed, sampleRate));
    chunks.push(trimmed, pauseBuf);
    cursorSec += durSec + pauseBuf.length / 2 / sampleRate;
    console.log(`[OK] ${beat.id} (${durSec.toFixed(2)}s) via ${result.engine}`);
  }

  chunks.push(tailBuf);
  const fullPcm = Buffer.concat(chunks);
  const fullWav = pcmToWav(fullPcm, sampleRate);
  const totalSec = fullPcm.length / 2 / sampleRate;

  fs.writeFileSync(path.resolve("recordings/step-2-voiceover.wav"), fullWav);
  fs.writeFileSync(
    path.resolve("recordings/step-2-timeline.json"),
    JSON.stringify({ totalSec: Number(totalSec.toFixed(3)), sampleRate, beats: timeline }, null, 2)
  );
  console.log(`\nDone! Total voiceover duration: ${totalSec.toFixed(2)}s -> recordings/step-2-voiceover.wav`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
