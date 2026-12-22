#!/usr/bin/env python3
"""
Apple Silicon (MLX Whisper) Verse-Level Timestamp Aligner for STBA R2 Dramatized KJV MP3s.
Usage:
  PATH="$PWD/node_modules/ffmpeg-static:$PATH" .venv-whisper/bin/python scripts/align-r2-audio.py --book revelation
  PATH="$PWD/node_modules/ffmpeg-static:$PATH" .venv-whisper/bin/python scripts/align-r2-audio.py --all
"""
import argparse
import gzip
import json
import os
import re
import sys
import time
from pathlib import Path

import mlx_whisper

AUDIO_DIR = Path("/Users/jagos-m5/Downloads/audio-bible-dramatized-kjv")
KJV_GZ = Path("src/data/kjv_full.json.gz")
OUT_DIR = Path("public/audio-index")
OUT_DIR.mkdir(parents=True, exist_ok=True)

BOOK_SLUG_TO_INDEX_AND_FILE = {
    "genesis": (0, "001- Genesis - KJV Dramatized Audio.mp3"),
    "exodus": (1, "002- Exodus - KJV Dramatized Audio.mp3"),
    "leviticus": (2, "003- Leviticus - KJV Dramatized Audio.mp3"),
    "numbers": (3, "004- Numbers - KJV Dramatized Audio.mp3"),
    "deuteronomy": (4, "005- Deuteronomy - KJV Dramatized Audio.mp3"),
    "joshua": (5, "006- Joshua - KJV Dramatized Audio.mp3"),
    "judges": (6, "007- Judges - KJV Dramatized Audio.mp3"),
    "ruth": (7, "008- Ruth - KJV Dramatized Audio.mp3"),
    "1-samuel": (8, "009- 1 Samuel - KJV Dramatized Audio.mp3"),
    "2-samuel": (9, "010- 2 Samuel - KJV Dramatized Audio.mp3"),
    "1-kings": (10, "011- 1 Kings - KJV Dramatized Audio.mp3"),
    "2-kings": (11, "012- 2 Kings - KJV Dramatized Audio.mp3"),
    "1-chronicles": (12, "013- 1 Chronicles - KJV Dramatized Audio.mp3"),
    "2-chronicles": (13, "014- 2 Chronicles - KJV Dramatized Audio.mp3"),
    "ezra": (14, "015- Ezra- KjvDramatizedAudio.mp3"),
    "nehemiah": (15, "016- Nehemiah-KjvDramatizedAudio.mp3"),
    "esther": (16, "017- Esther-KjvDramatizedAudio.mp3"),
    "job": (17, "018- Job-KjvDramatizedAudio.mp3"),
    "psalms": (18, "019- Psalms-KjvDramatizedAudio.mp3"),
    "proverbs": (19, "020- Proverbs-KjvDramatizedAudio.mp3"),
    "ecclesiastes": (20, "021- Ecclesiastes-KjvDramatizedAudio.mp3"),
    "song-of-solomon": (21, "022- SongOfSongs-KjvDramatizedAudio.mp3"),
    "isaiah": (22, "023- Isaiah-KjvDramatizedAudio.mp3"),
    "jeremiah": (23, "024- Jeremiah-KjvDramatizedAudio.mp3"),
    "lamentations": (24, "025- Lamentations-KjvDramatizedAudio.mp3"),
    "ezekiel": (25, "026- Ezekiel-KjvDramatizedAudio.mp3"),
    "daniel": (26, "027- Daniel-KjvDramatizedAudio.mp3"),
    "hosea": (27, "028- Hosea-KjvDramatizedAudio.mp3"),
    "joel": (28, "029- Joel-KjvDramatizedAudio.mp3"),
    "amos": (29, "030- Amos-KjvDramatizedAudio.mp3"),
    "obadiah": (30, "031- Obadiah-KjvDramatizedAudio.mp3"),
    "jonah": (31, "032- Jonah-KjvDramatizedAudio.mp3"),
    "micah": (32, "033- Micah-KjvDramatizedAudio.mp3"),
    "nahum": (33, "034- Nahum-KjvDramatizedAudio.mp3"),
    "habakkuk": (34, "035- Habakkuk-KjvDramatizedAudio.mp3"),
    "zephaniah": (35, "036- Zephaniah-KjvDramatizedAudio.mp3"),
    "haggai": (36, "037- Haggai-KjvDramatizedAudio.mp3"),
    "zechariah": (37, "038- Zechariah-KjvDramatizedAudio.mp3"),
    "malachi": (38, "039- Malachi-KjvDramatizedAudio.mp3"),
    "matthew": (39, "040- Matthew-KjvDramatizedAudio.mp3"),
    "mark": (40, "041- Mark-KjvDramatizedAudio.mp3"),
    "luke": (41, "042- Luke-KjvDramatizedAudio.mp3"),
    "john": (42, "043- John-KjvDramatizedAudio.mp3"),
    "acts": (43, "044- Acts-KjvDramatizedAudio.mp3"),
    "romans": (44, "045- Romans-KjvDramatizedAudio.mp3"),
    "1-corinthians": (45, "046- 1Corinthians-KjvDramatizedAudio.mp3"),
    "2-corinthians": (46, "047- 2Corinthians-KjvDramatizedAudio.mp3"),
    "galatians": (47, "048- Galatians-KjvDramatizedAudio.mp3"),
    "ephesians": (48, "049- Ephesians-KjvDramatizedAudio.mp3"),
    "philippians": (49, "050- Philippians-KjvDramatizedAudio.mp3"),
    "colossians": (50, "051- Colossians-KjvDramatizedAudio.mp3"),
    "1-thessalonians": (51, "052- 1Thessalonians-KjvDramatizedAudio.mp3"),
    "2-thessalonians": (52, "053- 2Thessalonians-KjvDramatizedAudio.mp3"),
    "1-timothy": (53, "054- 1Timothy-KjvDramatizedAudio.mp3"),
    "2-timothy": (54, "055- 2Timothy-KjvDramatizedAudio.mp3"),
    "titus": (55, "056- Titus-KjvDramatizedAudio.mp3"),
    "philemon": (56, "057- Philemon-KjvDramatizedAudio.mp3"),
    "hebrews": (57, "058- Hebrews-KjvDramatizedAudio.mp3"),
    "james": (58, "059- James-KjvDramatizedAudio.mp3"),
    "1-peter": (59, "060- 1Peter-KjvDramatizedAudio.mp3"),
    "2-peter": (60, "061- 2Peter-KjvDramatizedAudio.mp3"),
    "1-john": (61, "062- 1John-KjvDramatizedAudio.mp3"),
    "2-john": (62, "063- 2John-KjvDramatizedAudio.mp3"),
    "3-john": (63, "064- 3John-KjvDramatizedAudio.mp3"),
    "jude": (64, "065- Jude-KjvDramatizedAudio.mp3"),
    "revelation": (65, "066- Revelation-KjvDramatizedAudio.mp3"),
}

def norm_words(text: str):
    cleaned = re.sub(r"[^a-z0-9'\s]", " ", text.lower())
    return [w.strip("'") for w in cleaned.split() if w.strip("'")]

def word_sim(a: str, b: str) -> float:
    if a == b:
        return 1.0
    if len(a) >= 4 and len(b) >= 4 and (a.startswith(b[:4]) or b.startswith(a[:4])):
        return 0.7
    return 0.0

def align_verses_to_whisper(kjv_chapters, whisper_words):
    """
    Monotonic windowed alignment matching each KJV verse's opening words against the
    Whisper word-timestamp stream. Handles chapter announcements & music pauses cleanly.
    """
    n_w = len(whisper_words)
    w_tokens = [norm_words(w["word"])[0] if norm_words(w["word"]) else "" for w in whisper_words]

    # Flatten verses with (chapter_num, verse_num, words)
    flat = []
    for c_idx, ch in enumerate(kjv_chapters, start=1):
        for v_idx, v_text in enumerate(ch, start=1):
            flat.append((c_idx, v_idx, norm_words(v_text)))

    cursor = 0
    matched_starts = []
    for idx, (c_num, v_num, v_words) in enumerate(flat):
        anchor_len = min(7, len(v_words))
        anchor = v_words[:anchor_len]
        if not anchor or cursor >= n_w:
            matched_starts.append((c_num, v_num, None, len(v_words)))
            continue

        # Wider window at start of a chapter (for "Chapter X" + music intro)
        window = 160 if v_num == 1 else 90
        search_end = min(n_w, cursor + window)

        best_score = -1.0
        best_pos = None
        for pos in range(cursor, search_end):
            # Require pos itself to match the first word of the verse (never start on "Chapter 14" intro!)
            first_sim = word_sim(anchor[0], w_tokens[pos])
            if first_sim < 0.7:
                continue
            score = first_sim
            w_p = pos + 1
            for a_w in anchor[1:]:
                if w_p >= n_w:
                    break
                # look up to 2 tokens ahead for alignment resilience
                best_local = 0.0
                best_advance = 1
                for off in range(0, min(3, n_w - w_p)):
                    sim = word_sim(a_w, w_tokens[w_p + off])
                    if sim > best_local:
                        best_local = sim
                        best_advance = off + 1
                        if sim == 1.0:
                            break
                score += best_local
                w_p += best_advance
            ratio = score / anchor_len
            # Mild proximity preference so earlier exact matches win over distant echoes
            dist_penalty = (pos - cursor) * 0.0012
            adj = ratio - dist_penalty
            if adj > best_score:
                best_score = adj
                best_pos = pos
                if ratio >= 0.95 and (pos - cursor) <= 20:
                    break

        if best_pos is not None and best_score >= 0.48:
            matched_starts.append((c_num, v_num, best_pos, len(v_words)))
            cursor = min(n_w - 1, best_pos + max(1, int(len(v_words) * 0.72)))
        else:
            matched_starts.append((c_num, v_num, None, len(v_words)))
            cursor = min(n_w - 1, cursor + max(1, int(len(v_words) * 0.85)))

    # Convert matched word indices to seconds and interpolate any unmatched verses
    total_dur = float(whisper_words[-1]["end"]) if whisper_words else 0.0
    times = [float(whisper_words[pos]["start"]) if pos is not None else None for (_, _, pos, _) in matched_starts]

    # Forward/backward interpolation for any None gaps
    for i in range(len(times)):
        if times[i] is None:
            prev_i = next((j for j in range(i - 1, -1, -1) if times[j] is not None), None)
            next_i = next((j for j in range(i + 1, len(times)) if times[j] is not None), None)
            if prev_i is not None and next_i is not None:
                frac = (i - prev_i) / (next_i - prev_i)
                times[i] = times[prev_i] + frac * (times[next_i] - times[prev_i])
            elif prev_i is not None:
                times[i] = min(total_dur, times[prev_i] + (i - prev_i) * 5.0)
            elif next_i is not None:
                times[i] = max(0.0, times[next_i] - (next_i - i) * 5.0)
            else:
                times[i] = 0.0

    # Build final schema with exact per-word relative offsets (w) and trimmed spoken end times
    chapters_out = {}
    matched_count = sum(1 for (_, _, pos, _) in matched_starts if pos is not None)
    for i, (c_num, v_num, pos, v_wlen) in enumerate(matched_starts):
        st = round(float(times[i]), 2)
        next_st = float(times[i + 1]) if i + 1 < len(times) else total_dur
        v_words = flat[i][2]

        # Find upper bound in whisper_words for this verse
        next_pos = None
        for j in range(i + 1, len(matched_starts)):
            if matched_starts[j][2] is not None:
                next_pos = matched_starts[j][2]
                break
        if next_pos is None:
            next_pos = n_w

        word_offsets = []
        spoken_end = next_st
        if pos is not None and v_words:
            # Align each KJV word monotonically within [pos, next_pos)
            wp = pos
            last_matched_wp = pos
            raw_starts = [None] * len(v_words)
            for wi, kw in enumerate(v_words):
                best_off = None
                best_sim = 0.0
                # Look ahead up to 4 whisper tokens within this verse
                limit = min(next_pos, wp + 5)
                for cand in range(wp, limit):
                    sim = word_sim(kw, w_tokens[cand])
                    if sim > best_sim:
                        best_sim = sim
                        best_off = cand
                        if sim == 1.0:
                            break
                if best_off is not None and best_sim >= 0.7:
                    raw_starts[wi] = float(whisper_words[best_off]["start"])
                    last_matched_wp = best_off
                    wp = best_off + 1

            # Spoken end is the actual end of the last matched word (strips chapter intros & music pauses!)
            if last_matched_wp < n_w:
                cand_end = float(whisper_words[last_matched_wp]["end"])
                if cand_end > st and cand_end <= next_st + 0.5:
                    spoken_end = min(next_st, cand_end)

            # Interpolate any unmatched words inside the verse
            if raw_starts[0] is None:
                raw_starts[0] = st
            for wi in range(len(raw_starts)):
                if raw_starts[wi] is None:
                    prev_wi = next((k for k in range(wi - 1, -1, -1) if raw_starts[k] is not None), 0)
                    next_wi = next((k for k in range(wi + 1, len(raw_starts)) if raw_starts[k] is not None), None)
                    if next_wi is not None:
                        frac = (wi - prev_wi) / (next_wi - prev_wi)
                        raw_starts[wi] = raw_starts[prev_wi] + frac * (raw_starts[next_wi] - raw_starts[prev_wi])
                    else:
                        rem = max(1, len(raw_starts) - prev_wi)
                        raw_starts[wi] = raw_starts[prev_wi] + ((wi - prev_wi) / rem) * max(0.1, spoken_end - raw_starts[prev_wi])

            # Ensure monotonic non-decreasing relative offsets
            prev_rel = 0.0
            for t_val in raw_starts:
                rel = round(max(prev_rel, t_val - st), 2)
                word_offsets.append(rel)
                prev_rel = rel

            if c_num == 14 and v_num == 1:
                before = [whisper_words[k]["word"].strip() for k in range(max(0, pos - 6), pos)]
                at_v1 = [whisper_words[k]["word"].strip() for k in range(pos, min(n_w, pos + 7))]
                print(f"  [check Rev 14:1] before={before} | starts_at={at_v1} @ {st}s..{round(spoken_end,2)}s", flush=True)

        en = round(float(spoken_end), 2)
        if en <= st:
            en = round(st + 1.5, 2)
        c_key = str(c_num)
        if c_key not in chapters_out:
            chapters_out[c_key] = {"start": st, "end": en, "verses": {}}
        span_obj = {"start": st, "end": en}
        if word_offsets:
            span_obj["w"] = word_offsets
        chapters_out[c_key]["verses"][str(v_num)] = span_obj
        chapters_out[c_key]["end"] = en

    return chapters_out, round(total_dur, 2), matched_count, len(flat)

def process_book(slug: str, kjv_books, model_repo: str):
    if slug not in BOOK_SLUG_TO_INDEX_AND_FILE:
        raise ValueError(f"Unknown book slug: {slug}")
    idx, filename = BOOK_SLUG_TO_INDEX_AND_FILE[slug]
    mp3_path = AUDIO_DIR / filename
    if not mp3_path.exists():
        raise FileNotFoundError(f"Missing MP3: {mp3_path}")

    t0 = time.time()
    print(f"[{slug}] Transcribing {filename} with {model_repo} on Apple Silicon GPU...", flush=True)
    result = mlx_whisper.transcribe(
        str(mp3_path),
        path_or_hf_repo=model_repo,
        word_timestamps=True,
        verbose=False,
    )
    whisper_words = []
    for seg in result.get("segments", []):
        for w in seg.get("words", []):
            if "word" in w and "start" in w and "end" in w:
                whisper_words.append(w)

    print(f"[{slug}] Extracted {len(whisper_words)} word timestamps in {time.time() - t0:.1f}s. Aligning verses...", flush=True)
    chapters_out, duration, matched, total = align_verses_to_whisper(kjv_books[idx]["chapters"], whisper_words)

    out_payload = {
        "book": slug.replace("-", " "),
        "audioFile": filename,
        "duration": duration,
        "chapters": chapters_out,
    }
    out_file = OUT_DIR / f"{slug}.json"
    out_file.write_text(json.dumps(out_payload, separators=(",", ":")))
    print(f"[{slug}] DONE! Matched {matched}/{total} verses ({100*matched/max(1,total):.1f}%) -> {out_file} ({out_file.stat().st_size/1024:.1f} KB)", flush=True)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--book", help="Book slug, e.g. revelation, genesis, 1-john")
    ap.add_argument("--all", action="store_true", help="Align all 66 books")
    ap.add_argument("--model", default="mlx-community/whisper-base.en-mlx", help="MLX Whisper model repo")
    args = ap.parse_args()

    kjv_books = json.load(gzip.open(KJV_GZ, "rt"))
    if args.all:
        for slug in BOOK_SLUG_TO_INDEX_AND_FILE:
            out_file = OUT_DIR / f"{slug}.json"
            if out_file.exists():
                print(f"[{slug}] Skipping (already exists)")
                continue
            process_book(slug, kjv_books, args.model)
    elif args.book:
        process_book(args.book.strip().lower().replace(" ", "-"), kjv_books, args.model)
    else:
        ap.error("Pass --book <slug> or --all")

if __name__ == "__main__":
    main()
