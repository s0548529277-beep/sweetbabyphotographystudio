import { useEffect, useState } from "react";
import { Smile } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * Small emoji picker for message composers (used by /admin/whatsapp). Tabs by category, a "recent" tab kept in this
 * browser (localStorage), 16px-safe touch targets. Picking keeps the popover open so several emojis can be added in a row.
 */
const CATEGORIES: { id: string; icon: string; label: string; emojis: string[] }[] = [
  {
    id: "smileys",
    icon: "😊",
    label: "פרצופים",
    emojis:
      "😀 😃 😄 😁 😆 😅 😂 🤣 🥲 ☺️ 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😛 😜 🤪 😝 🤗 🤭 🤫 🤔 🤐 😐 😑 😶 😏 😒 🙄 😬 😮‍💨 😌 😔 😪 😴 😷 🤒 🤕 🥵 🥶 😵 🤯 🥳 😎 🤓 😕 😟 🙁 ☹️ 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠".split(
        " ",
      ),
  },
  {
    id: "hearts",
    icon: "💗",
    label: "לבבות וידיים",
    emojis:
      "💗 💖 💕 💞 💓 💝 💘 ❤️ 🧡 💛 💚 💙 💜 🤎 🖤 🤍 💔 ❣️ 💟 🙏 👍 👎 👌 ✌️ 🤞 🤟 🤘 👏 🙌 👐 🤝 💪 👋 🤚 ✋ 🖐️ 👈 👉 👆 👇 ☝️ ✍️ 🤲".split(
        " ",
      ),
  },
  {
    id: "baby",
    icon: "👶",
    label: "תינוקות ומשפחה",
    emojis:
      "👶 👧 🧒 👦 👩 🧑 👨 👩‍👧 👩‍👦 👨‍👩‍👧 👨‍👩‍👦 👨‍👩‍👧‍👦 🤰 🤱 🍼 🧸 🎀 🧷 🛁 🧼 🛏️ 🪆 🎈 🎂 🍰 🧁 🎁 🎉 🎊 🥳 🕯️ ✨ 🌟 ⭐ 🌙 ☀️ 🌈 ☁️ 🦋 🐣 🐥 🐑 🐰 🐻 🦁".split(
        " ",
      ),
  },
  {
    id: "photo",
    icon: "📸",
    label: "צילום ויצירה",
    emojis:
      "📸 📷 📹 🎥 🎞️ 🖼️ 🎨 🖌️ ✂️ 📎 📌 📍 🗓️ 📅 ⏰ ⌛ 🕐 📞 📱 💻 📧 ✉️ 📝 📄 📁 📂 💾 🔗 🔒 🔑 ✅ ☑️ ✔️ ❌ ❗ ❓ ⚠️ 💡 🔔 🏠 🏡 📦 🚗 🚶 🅿️".split(
        " ",
      ),
  },
  {
    id: "nature",
    icon: "🌸",
    label: "טבע ואוכל",
    emojis:
      "🌸 🌷 🌹 🌺 🌻 🌼 💐 🌿 🍃 🍀 🌳 🌴 🌾 🍎 🍊 🍋 🍉 🍇 🍓 🍒 🥝 🍯 🍞 🥐 🧀 🍫 🍪 🍩 ☕ 🍵 🥛 🍷 🥂".split(
        " ",
      ),
  },
];

const RECENT_KEY = "wa-recent-emojis";

function loadRecent(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string").slice(0, 24) : [];
  } catch {
    return [];
  }
}

export function EmojiPicker({
  onPick,
  disabled,
  className,
}: {
  onPick: (emoji: string) => void;
  disabled?: boolean;
  /** Replaces the classes of the round button that opens the picker (the WhatsApp screen uses its own look). */
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("smileys");
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    if (open) setRecent(loadRecent());
  }, [open]);

  const pick = (e: string) => {
    onPick(e);
    const next = [e, ...recent.filter((x) => x !== e)].slice(0, 24);
    setRecent(next);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // storage can be unavailable (private mode) — recent is just a convenience
    }
  };

  const shown = tab === "recent" ? recent : (CATEGORIES.find((c) => c.id === tab)?.emojis ?? []);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className={
            className ??
            "h-11 w-11 md:h-10 md:w-10 rounded-full hover:bg-cream/60 flex items-center justify-center text-muted-foreground disabled:opacity-50 shrink-0"
          }
          title="אימוג'ים"
          aria-label="בחירת אימוג'י"
        >
          <Smile className="h-5 w-5" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        dir="rtl"
        className="w-[min(20rem,calc(100vw-1.5rem))] p-2"
      >
        <div className="flex gap-1 pb-2 mb-2 border-b border-primary/10 overflow-x-auto">
          {[{ id: "recent", icon: "🕘", label: "אחרונים" }, ...CATEGORIES].map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setTab(c.id)}
              title={c.label}
              aria-label={c.label}
              className={`h-9 w-9 shrink-0 rounded-lg text-lg leading-none flex items-center justify-center ${
                tab === c.id ? "bg-cream" : "hover:bg-cream/60"
              }`}
            >
              {c.icon}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-8 gap-0.5 max-h-52 overflow-y-auto" dir="ltr">
          {shown.map((e, i) => (
            <button
              key={`${e}-${i}`}
              type="button"
              onClick={() => pick(e)}
              className="h-9 w-9 rounded-lg text-xl leading-none flex items-center justify-center hover:bg-cream/70"
            >
              {e}
            </button>
          ))}
          {shown.length === 0 && (
            <p className="col-span-8 text-center text-xs text-muted-foreground py-6" dir="rtl">
              עדיין אין אימוג'ים אחרונים
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
