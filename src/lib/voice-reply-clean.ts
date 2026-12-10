// Pure text cleanup of the phone bot's spoken reply (no imports, safe to unit test).

// Prompt instructions alone didn't reliably stop the model from opening
// with an echo of what the caller just said ("אז את אומרת ש...", "הבנתי,
// את..."), reported repeatedly on live calls even after strengthening
// VOICE_STYLE — so this is a deterministic backstop: strip a small, narrow
// set of known echo-opener patterns from the start of the reply. Narrow on
// purpose (exact phrase shapes, not a broad "starts with את/אתה" regex)
// so it can't eat real content by accident; if it doesn't match, the text
// passes through unchanged.
const ECHO_OPENER_PATTERNS = [
  /^אָ?ז\s+(את|אתה)\s+(אומרת|אומר|רוצה|מבקשת|מבקש|צריכה|צריך|שואלת|שואל)\s+ש[^.!?]*[.!?]\s*/,
  /^(הבנתי|אוקיי|אוקי|בסדר|יופי|מעולה)[,.]?\s+אז\s+(את|אתה)?\s*(אומרת|אומר|רוצה|מבקשת|מבקש)[^.!?]*[.!?]\s*/,
];

// Stand-alone acknowledgement / wait sentences the model must not open with (owner, 2026-12-10:
// "הבנתי" then "רק רגע" interrupts the conversation). A sentence is removed ONLY when it is nothing
// but one of these short phrases (optionally with "אני בודק/ת"), ending in . ! … or a comma/dash,
// so a real answer that merely starts with the same word ("בסדר גמור, יש מקום ביום שלישי") stays.
const WAIT_OPENER_SENTENCE =
  /^\s*(?:הבנתי|הבנתי אותך|אוקיי|אוקי|בסדר|יופי|רק רגע|רגע אחד|רגע|שנייה|שניה|שנייה אחת|רגע קטן|אני בודקת|אני בודק|בודקת|בודק|אני בודקת את זה|אני בודק את זה)(?:\s+(?:רק\s+)?(?:רגע|שנייה|שניה|רגע אחד|שנייה אחת))?\s*(?:[.!…]+|[,،־–—-]\s*(?=\S))\s*/;

function stripWaitOpeners(text: string): string {
  let out = text;
  // At most 3 leading filler sentences ("הבנתי. רק רגע. ..."), never the whole reply.
  for (let i = 0; i < 3; i++) {
    const next = out.replace(WAIT_OPENER_SENTENCE, "");
    if (next === out || next.trim().length === 0) break;
    out = next;
  }
  return out.trimStart();
}

export function stripEchoOpener(text: string): string {
  let current = text;
  for (const re of ECHO_OPENER_PATTERNS) {
    const stripped = current.replace(re, "");
    if (stripped !== current && stripped.trim().length > 0) {
      current = stripped.trim();
      break;
    }
  }
  const noWait = stripWaitOpeners(current);
  return noWait.trim().length > 0 ? noWait.trim() : current;
}

