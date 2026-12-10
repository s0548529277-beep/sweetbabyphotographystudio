// Shared look of the two chat-style admin screens (`/admin/mail-chat` and `/admin/whatsapp`): WhatsApp colours, the faint doodle
// wallpaper, avatar colours and the small helpers that pick them. Pure values only, so both screens look the same and a colour
// is changed in one place.

export const WA = {
  green: "#00a884",
  greenDark: "#008069",
  bubbleOut: "#d9fdd3",
  bubbleIn: "#ffffff",
  wallpaper: "#efeae2",
  panel: "#f0f2f5",
  line: "#e9edef",
  muted: "#667781",
  ink: "#111b21",
  unread: "#25d366",
  draft: "#fff6d6",
  draftInk: "#8a6d00",
  /** Ticks: single / double grey = sent / delivered, blue = read. */
  tickRead: "#53bdeb",
  /** A bubble of the bot's automatic answers (slightly cooler than the green of Michal's own messages). */
  bubbleBot: "#e3f2fd",
};

export const NAME_COLORS = ["#d62976", "#00a884", "#7c4dff", "#e67e22", "#1e88e5", "#c0392b", "#16a085", "#8e44ad", "#b7791f", "#2c7a7b"];
export const AVATAR_BG = ["#f8d7da", "#d1f2eb", "#e3dcff", "#fde2c8", "#d6eaff", "#f9d5d3", "#cdeee6", "#ead7f3", "#f6e7c1", "#cfe9e9"];

export function hashIdx(s: string, n: number) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % n;
}

/** Up to two initials of a name (a phone number gives its first digit). */
export function initials(name: string) {
  const parts = name.replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}

/** WhatsApp-like doodle wallpaper (very faint line drawings: hearts, stars, camera, envelope, chat bubbles). */
export const WALLPAPER_IMAGE = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160' viewBox='0 0 160 160'><g fill='none' stroke='#000' stroke-opacity='0.055' stroke-width='1.4' stroke-linecap='round' stroke-linejoin='round'><path d='M22 30c-4-6-14-3-12 5 1 5 12 12 12 12s11-7 12-12c2-8-8-11-12-5z'/><path d='M120 20l3 7 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z'/><rect x='92' y='92' width='30' height='22' rx='4'/><circle cx='107' cy='103' r='6'/><path d='M99 92l3-5h10l3 5'/><rect x='18' y='96' width='34' height='22' rx='3'/><path d='M18 98l17 12 17-12'/><path d='M64 46h26a6 6 0 0 1 6 6v12a6 6 0 0 1-6 6H76l-8 7v-7h-4a6 6 0 0 1-6-6V52a6 6 0 0 1 6-6z'/><circle cx='140' cy='140' r='4'/><circle cx='60' cy='140' r='2.5'/><path d='M140 64c-3 0-5 2-5 5s5 9 5 9 5-6 5-9-2-5-5-5z'/></g></svg>`,
)}")`;

/**
 * Michal's own palette (brown / cream, the photographer-site look) for the WhatsApp screen `/admin/whatsapp`: the screen keeps the
 * WhatsApp feel (doodle wallpaper, bubbles with tails, ticks) but is tinted in her colours. `/admin/mail-chat` keeps the WhatsApp
 * green above, so nothing here may be used there.
 */
export const WA_MICHAL = {
  /** Buttons, send, selected chip: her mid brown. */
  accent: "#7a5a44",
  /** Header band, app bar: her dark brown (the ink of her cream buttons). */
  accentDark: "#4a2f26",
  /** Light brown tint: selected filter chip, small tags (was the light green). */
  tint: "#efe4d3",
  tintSoft: "#f3ebdd",
  hover: "#f6f0e6",
  bubbleOut: "#ece0cd",
  bubbleIn: "#ffffff",
  /** The bot's automatic answers: a blush bubble, so who answered is visible at a glance. */
  bubbleBot: "#f6dfd8",
  wallpaper: "#f4eee5",
  panel: "#f1ebe2",
  line: "#e6dccd",
  muted: "#7a6b60",
  ink: "#3e3029",
  /** Unread dot / waiting time: the pink accent of her headings. */
  unread: "#c23b6d",
  draft: "#fff6d6",
  draftInk: "#8a6d00",
  tickRead: "#53bdeb",
  link: "#8a4b36",
  /** The soft sand behind the floating box on a computer. */
  pageBg: "#e9e1d4",
};

export const NAME_COLORS_MICHAL = ["#8a5a44", "#a18266", "#7a5a44", "#9c6b4e", "#6b5d55", "#b0553f", "#8b7840", "#7d5a50", "#a0705a", "#6e5a46"];
export const AVATAR_BG_MICHAL = ["#efe1d3", "#e8dccb", "#f3d9d0", "#e4dac8", "#ead9c6", "#f0dfd2", "#e2d6c6", "#ecd8cc", "#e9dfd0", "#e6d9cb"];

/** The same doodle wallpaper drawn in her dark brown. */
export const WALLPAPER_IMAGE_MICHAL = WALLPAPER_IMAGE.replace("%23000", "%234a2f26").replace("0.055", "0.07");
