/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Smart clipboard sanitizer & HTML-to-Markdown formatter for Quick Note (Discipleship Vault)
 * and the Notebook Draft Editor.
 *
 * Fixes:
 * 1. Eliminates spurious mid-sentence line breaks caused by inline <button>/<span> chips
 *    (Scripture links, Strong's numbers, Greek/Hebrew words, difficult Biblical names).
 * 2. Preserves headings, subheadings, bold lead-ins, italics, underlines, blockquotes,
 *    bullet lists (including STBA custom flex-dot rows), numbered lists, and Bible verse rows.
 * 3. Strips accidental UI control buttons (Listen, Pause, Stop, Save, Launch Teach It Session, etc.)
 *    caught inside drag selections.
 * 4. Joins orphan punctuation, parentheses, list markers, and verse numbers so users never
 *    have to manually backspace broken lines.
 */

const UI_ACTION_BUTTON_REGEX =
  /^(?:Listen|Pause|Resume|Stop|Save(?:\s+to\s+.*|\s+Note)?|Saved!?|Copy|Copied!?|Share|Interactive|Edit|Delete|Close|Open\s+Full.*|Launch\s+Teach\s+It\s+Session.*|Scroll\s+or\s+click\s+to\s+load\s+more.*|\+\s*Insert\s+Quote|\+\s*Add\s+Tag|Record\s+Study\s+Note|Vault\s+Session\s+Notes.*)$/i;

const INLINE_TAGS = new Set([
  "SPAN",
  "A",
  "STRONG",
  "B",
  "EM",
  "I",
  "U",
  "CODE",
  "SUP",
  "SUB",
  "MARK",
  "SMALL",
  "ABBR",
  "CITE",
  "Q",
  "TIME",
  "LABEL",
  "FONT"
]);

const SKIP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "SVG",
  "PATH",
  "NOSCRIPT",
  "TEMPLATE",
  "IFRAME",
  "AUDIO",
  "VIDEO",
  "CANVAS"
]);

function wrapInlineMarker(inner: string, marker: string): string {
  if (!inner) return "";
  const leadSpace = /^\s/.test(inner) ? " " : "";
  const trailSpace = /\s$/.test(inner) ? " " : "";
  const core = inner.trim();
  if (!core) return inner;
  return `${leadSpace}${marker}${core}${marker}${trailSpace}`;
}

function isInsideContentBlock(el: Element): boolean {
  return Boolean(el.closest("p, h1, h2, h3, h4, h5, h6, li, blockquote, [data-biblical-text='true']"));
}

function shouldSkipElement(el: Element): boolean {
  if (SKIP_TAGS.has(el.tagName)) return true;
  if (el.getAttribute("data-no-copy") === "true") return true;
  if (el.getAttribute("role") === "dialog") return true;
  if (el.id === "bible-floating-selection-toolbar") return true;

  const cls = typeof el.className === "string" ? el.className : "";

  if (el.tagName === "BUTTON") {
    const label = (el.textContent || "").replace(/\s+/g, " ").trim();
    if (!label) return true; // icon-only UI button (e.g. speaker/close button)
    if (UI_ACTION_BUTTON_REGEX.test(label)) return true;
    // If a button is NOT inline-aligned and NOT inside a text block, treat toolbar controls cautiously
    const looksInline =
      cls.includes("align-baseline") ||
      cls.includes("select-text") ||
      isInsideContentBlock(el) ||
      /^(?:[GH]\d{3,5}|(?:[1-3]\s+)?[A-Z][a-z]+\.?\s+\d+:\d+.*)$/.test(label);
    if (!looksInline && label.length > 40) return true;
  }

  // Skip decorative footer counters in Bible Reader
  const txt = (el.textContent || "").trim();
  if (/^—\s*(?:Displaying\s+\d+\s+Scripture\s+Verses|End\s+of\s+Scripture\s+Passage)\s*—$/i.test(txt)) {
    return true;
  }

  return false;
}

function detectStbaFlexBulletOrNumber(el: Element): { kind: "bullet" | "number"; marker: string; contentNode: Element } | null {
  if (el.tagName !== "DIV") return null;
  const children = Array.from(el.children).filter((c) => !SKIP_TAGS.has(c.tagName));
  if (children.length !== 2) return null;

  const first = children[0];
  const second = children[1];
  const firstCls = typeof first.className === "string" ? first.className : "";
  const firstText = (first.textContent || "").trim();

  // Empty circular bullet dot used in Elder Stephen Commentary & ElderDocumentRenderer
  if (first.tagName === "SPAN" && !firstText && firstCls.includes("rounded-full")) {
    return { kind: "bullet", marker: "- ", contentNode: second };
  }

  // Symbol bullet span used in NoteRender Read Mode & study cards
  if ((first.tagName === "SPAN" || first.tagName === "DIV") && /^[•▪◦‣\-*]$/.test(firstText)) {
    return { kind: "bullet", marker: "- ", contentNode: second };
  }

  // Numbered flex row used in ElderDocumentRenderer & NoteRender Read Mode
  const numMatch = firstText.match(/^(\d{1,3})[.)]$/);
  if ((first.tagName === "SPAN" || first.tagName === "DIV") && numMatch) {
    return { kind: "number", marker: `${numMatch[1]}. `, contentNode: second };
  }

  return null;
}

function detectStbaBibleVerseCell(el: Element): string | null {
  if (el.tagName !== "DIV") return null;
  const biblicalSpan = el.querySelector(":scope > .font-bible [data-biblical-text='true'], :scope > [data-biblical-text='true']");
  if (!biblicalSpan) return null;

  const verseText = serializeInlineChildren(biblicalSpan).replace(/\s+/g, " ").trim();
  if (!verseText) return null;

  // Extract verse number once (avoiding duplicate desktop + mobile sup numbers)
  let verseNum = "";
  const supEl = el.querySelector(":scope > .font-bible > sup");
  if (supEl && /^\d{1,3}$/.test((supEl.textContent || "").trim())) {
    verseNum = (supEl.textContent || "").trim();
  } else {
    const firstChild = el.firstElementChild;
    if (firstChild && firstChild !== biblicalSpan && !firstChild.contains(biblicalSpan)) {
      const candidate = (firstChild.textContent || "").trim();
      if (/^\d{1,3}$/.test(candidate)) {
        verseNum = candidate;
      }
    }
  }

  return verseNum ? `**${verseNum}** ${verseText}\n\n` : `${verseText}\n\n`;
}

function serializeInlineChildren(parent: Node): string {
  let out = "";
  parent.childNodes.forEach((child) => {
    out += serializeNode(child, true);
  });
  return out;
}

function serializeNode(node: Node, forceInline = false): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const raw = (node.nodeValue || "").replace(/\u00A0/g, " ").replace(/[\u200B-\u200D\uFEFF]/g, "");
    // Collapse HTML source formatting newlines/tabs inside text nodes into single spaces
    return raw.replace(/[\r\n\t ]+/g, " ");
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return "";
  }

  const el = node as Element;
  if (shouldSkipElement(el)) return "";

  const tag = el.tagName.toUpperCase();

  if (tag === "BR") {
    return forceInline ? " " : "\n";
  }

  if (tag === "HR") {
    return forceInline ? " " : "\n\n---\n\n";
  }

  // Inline formatting tags
  if (tag === "STRONG" || tag === "B") {
    const inner = serializeInlineChildren(el);
    // Avoid double-wrapping if inner already starts/ends with **
    if (/^\s*\*\*.*\*\*\s*$/.test(inner)) return inner;
    return wrapInlineMarker(inner, "**");
  }

  if (tag === "EM" || tag === "I") {
    const inner = serializeInlineChildren(el);
    if (/^\s*\*.*\*\s*$/.test(inner)) return inner;
    return wrapInlineMarker(inner, "*");
  }

  if (tag === "U") {
    const inner = serializeInlineChildren(el);
    const core = inner.trim();
    if (!core) return inner;
    const lead = /^\s/.test(inner) ? " " : "";
    const trail = /\s$/.test(inner) ? " " : "";
    return `${lead}<u>${core}</u>${trail}`;
  }

  if (tag === "CODE") {
    const inner = (el.textContent || "").replace(/\s+/g, " ").trim();
    return inner ? `\`${inner}\`` : "";
  }

  // Inline interactive buttons (Scripture links, Strong's triggers, Biblical names)
  if (tag === "BUTTON") {
    const text = serializeInlineChildren(el).replace(/\s+/g, " ").trim();
    return text;
  }

  if (INLINE_TAGS.has(tag)) {
    return serializeInlineChildren(el);
  }

  if (forceInline) {
    return serializeInlineChildren(el);
  }

  // Custom STBA Parallel Bible Reader verse cell
  const bibleVerseLine = detectStbaBibleVerseCell(el);
  if (bibleVerseLine !== null) {
    return bibleVerseLine;
  }

  // Custom STBA flex bullet / numbered item
  const flexItem = detectStbaFlexBulletOrNumber(el);
  if (flexItem) {
    const body = serializeInlineChildren(flexItem.contentNode).replace(/[ \t]{2,}/g, " ").trim();
    return body ? `${flexItem.marker}${body}\n` : "";
  }

  // Headings
  if (/^H[1-6]$/.test(tag)) {
    const level = parseInt(tag.charAt(1), 10);
    const rawHeading = serializeInlineChildren(el)
      .replace(/\*\*/g, "")
      .replace(/[ \t]{2,}/g, " ")
      .trim();
    if (!rawHeading) return "";
    const hashes = level <= 2 ? "##" : level <= 4 ? "###" : "####";
    return `\n\n${hashes} ${rawHeading}\n\n`;
  }

  // Blockquote
  if (tag === "BLOCKQUOTE") {
    let inner = "";
    el.childNodes.forEach((c) => {
      inner += serializeNode(c, false);
    });
    const quoteLines = inner
      .trim()
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (quoteLines.length === 0) return "";
    return `\n\n${quoteLines.map((l) => (l.startsWith(">") ? l : `> ${l}`)).join("\n")}\n\n`;
  }

  // Lists
  if (tag === "UL" || tag === "OL") {
    const isOrdered = tag === "OL";
    let idx = 1;
    const items: string[] = [];
    Array.from(el.children).forEach((child) => {
      if (child.tagName.toUpperCase() === "LI") {
        const liText = serializeListItem(child);
        if (liText) {
          const prefix = isOrdered ? `${idx++}. ` : "- ";
          const lines = liText.split("\n");
          const formatted = [
            `${prefix}${lines[0]}`,
            ...lines.slice(1).map((sub) => (sub.trim() ? `    ${sub}` : ""))
          ]
            .filter(Boolean)
            .join("\n");
          items.push(formatted);
        }
      }
    });
    return items.length > 0 ? `\n${items.join("\n")}\n\n` : "";
  }

  if (tag === "LI") {
    const liText = serializeListItem(el);
    return liText ? `- ${liText}\n` : "";
  }

  if (tag === "TR") {
    const cells = Array.from(el.children)
      .map((cell) => serializeInlineChildren(cell).replace(/\s+/g, " ").trim())
      .filter(Boolean);
    return cells.length > 0 ? `${cells.join(" — ")}\n` : "";
  }

  if (tag === "P") {
    const body = serializeInlineChildren(el).replace(/[ \t]{2,}/g, " ").trim();
    return body ? `\n\n${body}\n\n` : "";
  }

  // Generic block container (DIV, SECTION, ARTICLE, MAIN, HEADER, etc.)
  const hasBlockChildren = Array.from(el.children).some((c) => !INLINE_TAGS.has(c.tagName.toUpperCase()) && c.tagName.toUpperCase() !== "BUTTON" && c.tagName.toUpperCase() !== "BR");
  if (!hasBlockChildren) {
    const inlineText = serializeInlineChildren(el).replace(/[ \t]{2,}/g, " ").trim();
    return inlineText ? `${inlineText}\n\n` : "";
  }

  let acc = "";
  el.childNodes.forEach((child) => {
    acc += serializeNode(child, false);
  });
  return acc;
}

function serializeListItem(li: Element): string {
  const inlineParts: string[] = [];
  const nestedLists: string[] = [];

  li.childNodes.forEach((child) => {
    if (child.nodeType === Node.ELEMENT_NODE) {
      const childEl = child as Element;
      const t = childEl.tagName.toUpperCase();
      if (t === "UL" || t === "OL") {
        const sub = serializeNode(childEl, false).trim();
        if (sub) nestedLists.push(sub);
        return;
      }
    }
    inlineParts.push(serializeNode(child, true));
  });

  const mainLine = inlineParts.join("").replace(/[ \t]{2,}/g, " ").trim();
  if (nestedLists.length === 0) return mainLine;
  return [mainLine, ...nestedLists].filter(Boolean).join("\n");
}

function isStructuralLine(line: string): boolean {
  const t = line.trim();
  if (!t) return true;
  if (/^#{1,6}\s/.test(t)) return true;
  if (/^>\s?/.test(t)) return true;
  if (/^(?:[-*•])\s+/.test(t)) return true;
  if (/^\d{1,3}[.)]\s+/.test(t)) return true;
  if (/^(?:---|\*\*\*|___)$/.test(t)) return true;
  if (/^\*\*[^*]{1,65}\*\*:?(?:\s|$)/.test(t)) return true;
  return false;
}

/**
 * Cleans & reflows plain or converted Markdown text so broken mid-sentence newlines,
 * orphan punctuation, orphan list markers, and uneven paragraph breaks are fixed automatically.
 */
export function cleanAndReflowPastedText(raw: string): string {
  if (!raw) return "";

  let text = raw
    .replace(/\r\n?/g, "\n")
    .replace(/\u00A0/g, " ")
    .replace(/[\u200B-\u200D\uFEFF]/g, "");

  // Trim trailing spaces per line and collapse internal excessive spaces (preserving up to 4 leading indent spaces)
  text = text
    .split("\n")
    .map((line) => {
      const indent = line.match(/^[ \t]{0,8}/)?.[0] || "";
      const rest = line.slice(indent.length).replace(/[ \t]{2,}/g, " ").trimEnd();
      return rest ? indent + rest : "";
    })
    .join("\n");

  // Remove standalone UI button lines that sometimes sneak into plain-text selections
  text = text
    .split("\n")
    .filter((line) => !UI_ACTION_BUTTON_REGEX.test(line.trim()))
    .join("\n");

  // 1. Join orphan closing punctuation / commas pushed onto a new line (e.g. "Galatians 5:13\n, Paul")
  text = text.replace(/\n+[ \t]*([,.;:!?)”’\]}])/g, "$1");

  // 2. Join dangling opening brackets/parens/quotes at the end of a line (e.g. "(\nG1657)")
  text = text.replace(/([(“‘\[{])[ \t]*\n+[ \t]*/g, "$1");

  // 3. Join orphan bullet symbols on their own line with the text on the following line
  text = text.replace(/^([ \t]*)(?:[•▪◦‣]|\*|-)[ \t]*\n+[ \t]*(?=\S)/gm, "$1- ");

  // 4. Join orphan numbered list markers on their own line (e.g. "1.\nHistorical Context...")
  text = text.replace(/^([ \t]*\d{1,3}[.)])[ \t]*\n+[ \t]*(?=\S)/gm, "$1 ");

  // 5. Join orphan Bible verse numbers on their own line (e.g. "13\nFor, brethren...")
  text = text.replace(/^(\d{1,3})[ \t]*\n[ \t]*(?=[A-Z"“‘'])/gm, "**$1** ");

  // 6. Normalize leading unicode bullets "• Text" -> "- Text"
  text = text.replace(/^([ \t]*)[•▪◦‣][ \t]+/gm, "$1- ");

  // 7. Reflow mid-sentence soft breaks (single-\n breaks that are not intentional paragraphs or structural lines)
  const rawLines = text.split("\n");
  const reflowed: string[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    const curr = rawLines[i];
    const currTrim = curr.trim();

    if (reflowed.length === 0 || !currTrim) {
      reflowed.push(curr);
      continue;
    }

    const prev = reflowed[reflowed.length - 1];
    const prevTrim = prev.trim();

    if (!prevTrim) {
      reflowed.push(curr);
      continue;
    }

    // Never merge into or across headings, blockquotes, horizontal rules, or new list items
    const prevIsHeadingOrHr = /^#{1,6}\s/.test(prevTrim) || /^(?:---|\*\*\*|___)$/.test(prevTrim);
    const currStartsNewStructure = isStructuralLine(currTrim);

    if (prevIsHeadingOrHr || currStartsNewStructure) {
      reflowed.push(curr);
      continue;
    }

    const prevEndsSentence = /[.!?:;”"')\]]$/.test(prevTrim);
    const prevLooksLikeShortHeading =
      prevTrim.length <= 64 &&
      !/[,;]/.test(prevTrim) &&
      /^[A-Z0-9"“]/.test(prevTrim) &&
      !prevEndsSentence &&
      !/\b(?:and|or|the|of|in|to|for|with|by|from|that|which|as|is|are|was|were)\s*$/i.test(prevTrim);

    const currContinuesSentence =
      /^[a-z]/.test(currTrim) ||
      /^[,.;:!?)”’\]—–-]/.test(currTrim) ||
      /^[\u0370-\u03FF\u1F00-\u1FFF\u0590-\u05FF]/.test(currTrim) ||
      /^[GH]\d{3,5}\b/.test(currTrim) ||
      /\b(?:in|see|cf\.?|from|of|on|at|to|with|by|for|and|or|as|read|compare|verse|passage|according\s+to)\s*$/i.test(prevTrim) ||
      (!prevEndsSentence && !prevLooksLikeShortHeading);

    if (currContinuesSentence) {
      const joiner = /[-–—/]$/.test(prevTrim) ? "" : " ";
      reflowed[reflowed.length - 1] = `${prev.trimEnd()}${joiner}${currTrim}`;
    } else {
      reflowed.push(curr);
    }
  }

  let polished = reflowed.join("\n");

  // Ensure headings have a clean blank line before them (when not at start)
  polished = polished.replace(/([^\n])\n(#{1,6}\s)/g, "$1\n\n$2");

  // Collapse 3+ consecutive newlines down to clean even paragraph spacing (\n\n)
  polished = polished.replace(/\n{3,}/g, "\n\n").trim();

  return polished;
}

/**
 * Main entry point for `onPaste` handlers in Quick Note and the Notebook editor.
 */
export function formatClipboardForStudyNote(clipboardData: DataTransfer | null): string {
  if (!clipboardData) return "";

  const html = clipboardData.getData("text/html") || "";
  const plain = clipboardData.getData("text/plain") || "";

  if (html && typeof DOMParser !== "undefined") {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, "text/html");
      if (doc?.body) {
        const converted = serializeNode(doc.body, false);
        const cleanedHtmlMd = cleanAndReflowPastedText(converted);
        if (cleanedHtmlMd) {
          return cleanedHtmlMd;
        }
      }
    } catch {
      // Fall back cleanly to plain-text formatter
    }
  }

  return cleanAndReflowPastedText(plain);
}
