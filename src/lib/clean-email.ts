import { z } from "zod";

/**
 * Forgiving e-mail handling for every form where the owner (or a client) types or pastes an address.
 *
 * Why this exists (2026-12-16): zod's built-in `.email()` is strict, and `.trim()` does not remove the invisible
 * direction marks (RLM/LRM, bidi embeddings, zero-width spaces) that get attached when an address is copied out of
 * Hebrew text or WhatsApp. An address that looks perfect on screen was rejected with "כתובת המייל אינה תקינה".
 * `cleanEmail` strips those characters (plus NBSP, a leading "mailto:", surrounding <> quotes, and trailing
 * punctuation such as "," "." ";") BEFORE validation, and the check itself is a simple, lenient shape test.
 */

// zero-width / bidi-control characters, soft hyphen, BOM, NBSP
const INVISIBLE = /[​-‏‪-‮⁠-⁩﻿ ­]/g;

// local@domain.tld — ASCII only (a Hebrew letter inside an address is always a typing slip), at least one dot in the
// domain and a 2+ character ending. Underscores in the domain are tolerated.
const EMAIL_SHAPE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*\.[A-Za-z0-9-]{2,}$/;

/** Returns the address cleaned of invisible characters and wrappers ("" when the input is not text). */
export function cleanEmail(raw: unknown): string {
  if (typeof raw !== "string") return "";
  let s = raw.replace(INVISIBLE, "").trim();
  s = s.replace(/^mailto:/i, "");
  s = s.replace(/^[<"'(\s]+/, "").replace(/[>"')\s,;:.]+$/, "");
  return s.trim();
}

export function isValidEmail(raw: unknown): boolean {
  return EMAIL_SHAPE.test(cleanEmail(raw));
}

const BAD_EMAIL = "כתובת המייל אינה תקינה";

/** Required address: cleaned, then validated. Output is the cleaned string. */
export const requiredEmailField = z.preprocess(
  (v) => cleanEmail(v),
  z.string().refine((s) => EMAIL_SHAPE.test(s), { message: BAD_EMAIL }),
);

/** Optional address (undefined / null / "" allowed): cleaned, then validated when something is left. */
export const optionalEmailField = z.preprocess(
  (v) => (v == null ? v : cleanEmail(v)),
  z
    .string()
    .max(160)
    .refine((s) => s === "" || EMAIL_SHAPE.test(s), { message: BAD_EMAIL })
    .nullable()
    .optional(),
);
