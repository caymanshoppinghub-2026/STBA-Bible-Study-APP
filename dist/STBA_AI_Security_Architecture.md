# Study To Be Approved (STBA) — AI Security & Data Protection Architecture

**Platform:** Study To Be Approved™ (STBA)  
**Document Purpose:** Comprehensive overview of the AI security, doctrinal integrity, privacy, and infrastructure protections built into the STBA Bible study ecosystem.

---

## 1. Server-Side Secret & API Key Isolation
- **Zero Client-Side Secret Exposure:** Sensitive credentials—including `GEMINI_API_KEY`, `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`, and SMTP relay credentials—are stored strictly in server-side environment variables and excluded from version control via `.gitignore`.
- **Proxied AI & Voice Execution:** The browser client never communicates directly with Gemini or Azure AI Speech using raw API keys. All AI text generation, stage evaluation, and neural TTS requests route through authenticated Express backend endpoints (`/api/*`) or the Supabase Edge Function live relay.

---

## 2. Server-Side Abuse Prevention & Rate Limiting
- **Sliding-Window Rate Limiting:** All AI generation endpoints (`/api/teach/*`, `/api/study/*`, `/api/recall/*`, `/api/ai/*`, `/api/support/*`) enforce per-client sliding-window rate limits (`60` AI requests/min and `120` TTS narration requests/min per IP/user) with `429 Too Many Requests` and `Retry-After` headers to stop automated bots and quota-drain attacks.
- **Prompt-Injection & Input-Length Screening:** Incoming AI payloads are validated on the server before reaching Gemini:
  - Oversized single-message inputs are rejected or bounded to prevent token-stuffing and denial-of-service abuse.
  - Explicit prompt-override and secret-extraction attempts (e.g., instructions attempting to override Elder Stephen's system prompt or extract API keys/environment variables) are intercepted on the server and safely refused before invoking the LLM.
- **Supabase JWT Verification:** Incoming `Authorization: Bearer <token>` headers on AI routes are verified against Supabase Auth (with short-lived verified-token caching for low latency), attaching verified user identity to requests and supporting strict auth enforcement via `STBA_REQUIRE_AI_AUTH=true`.

---

## 3. Doctrinal, Pastoral & Behavioral AI Guardrails
- **Server-Enforced System Instructions:** Elder Stephen's persona and theological boundaries are injected exclusively on the server:
  - Anchored strictly to *Sola Scriptura* (the Bible as primary authority) and historic Seventh-day Adventist hermeneutics.
  - Prohibits inventing doctrines or presenting speculative claims as biblical fact.
  - Prohibits providing medical, legal, or financial advice.
  - Directs users expressing emotional distress to seek human pastoral and professional support.
- **Output & Context Boundaries:** Conversation memory uses a strictly bounded `O(1)` rolling summary (`<= 1,500` characters) and capped turn windows (last 12 turns), paired with `maxOutputTokens` and strict request timeouts so sessions stay fast, predictable, and agile even over years of study.

---

## 4. Cost & Resource Protection
- **Azure AI Speech Monthly Character Cap:** Server-side persistent monthly usage tracking caps Azure AI Speech at `495,000` characters/month (just under the `500,000`-character free tier ceiling) and immediately trips on any HTTP `403`/`429` quota response, seamlessly falling back to the free Microsoft Edge Neural engine (Emma & Andrew) with zero unexpected billing.
- **Tier & Voice Quotas:** Free-tier limits restrict trial sessions on Teach It Studio and Gemini Recall AI to 3 sessions and enforce tier-based voice time quotas.
- **SSML & HTML Sanitization:** All narration text is stripped of control characters and XML-escaped prior to SSML synthesis; rendered rich HTML is sanitized with DOMPurify.

---

## 5. Data Privacy & Transport Security
- **Encryption in Transit & Row-Level Security (RLS):** All client-server and database traffic runs over TLS 1.3 HTTPS/WSS. Study notes, mastery progress, and personal reflections stored in Supabase are isolated per user via Postgres Row-Level Security (RLS).
- **Berean Stewardship Principle:** Personal study journals, active recall histories, and devotional reflections remain private to the user's account and are never sold or shared with third-party advertisers.
