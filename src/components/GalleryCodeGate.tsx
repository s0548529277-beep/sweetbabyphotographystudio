import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import michalLogoWordmark from "@/assets/michal-logo-wordmark.png";
import { heError } from "@/lib/he-errors";
import {
  GALLERY_CODE_MINUTES,
  clearPendingCode,
  codeFromSearch,
  readPendingCode,
  rememberCodeSent,
  withoutCodeParam,
} from "@/lib/gallery-gate-state";

type RequestCode = (a: { data: { token: string } }) => Promise<{ sent: boolean; maskedEmail: string | null }>;
type VerifyCode = (a: { data: { token: string; code: string } }) => Promise<{ deviceKey: string | null }>;

/**
 * The sign-in step of a private client gallery (newborn + outdoor share it).
 * Made simple like ChikTime's (owner 2026-12-13): the code step survives leaving the page to read the mail, the gallery
 * opens by itself on the 6th digit, and the code mail has a button that signs in with one tap (`?code=`).
 */
export function GalleryCodeGate({
  token,
  requestCode,
  verifyCode,
  onDeviceKey,
  onVerified,
}: {
  token: string;
  requestCode: RequestCode;
  verifyCode: VerifyCode;
  onDeviceKey: (key: string) => void;
  onVerified: () => void;
}) {
  // "ask" = first screen (send me a code), "code" = type the code. Starts on "ask" for the server render, then the
  // effect below restores "code" when a code was already mailed from this browser.
  const [step, setStep] = useState<"ask" | "code">("ask");
  const [maskedEmail, setMaskedEmail] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const lastTried = useRef("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  const verify = async (value: string, fromLink = false) => {
    if (busy) return;
    lastTried.current = value;
    setBusy(true);
    try {
      const res = await verifyCode({ data: { token, code: value.trim() } });
      if (res.deviceKey) onDeviceKey(res.deviceKey);
      clearPendingCode(window.localStorage, token);
      onVerified();
    } catch (e: any) {
      toast.error(heError(e, "האימות נכשל"));
      setCode("");
      if (fromLink) setStep("code");
    } finally {
      setBusy(false);
    }
  };

  // Restore the code step (she left to read the mail) and take the code from the mail's button, once.
  useEffect(() => {
    let storage: Storage | null = null;
    try {
      storage = window.localStorage;
    } catch {
      storage = null;
    }
    const pending = readPendingCode(storage, token);
    if (pending) {
      setMaskedEmail(pending.maskedEmail);
      setStep("code");
    }
    const fromMail = codeFromSearch(window.location.search);
    if (fromMail) {
      try {
        window.history.replaceState(null, "", window.location.pathname + withoutCodeParam(window.location.search) + window.location.hash);
      } catch {
        /* address bar only */
      }
      setStep("code");
      void verify(fromMail, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // The gallery opens by itself on the sixth digit — no button to press.
  useEffect(() => {
    if (step === "code" && code.length === 6 && !busy && lastTried.current !== code) void verify(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, step, busy]);

  useEffect(() => {
    if (step === "code") inputRef.current?.focus();
  }, [step]);

  const send = async () => {
    setBusy(true);
    try {
      const res = await requestCode({ data: { token } });
      if (!res.sent) {
        onVerified();
        return;
      }
      let storage: Storage | null = null;
      try {
        storage = window.localStorage;
      } catch {
        storage = null;
      }
      rememberCodeSent(storage, token, res.maskedEmail);
      setMaskedEmail(res.maskedEmail);
      lastTried.current = "";
      setCode("");
      setStep("code");
      toast.success("הקוד נשלח למייל");
    } catch (e: any) {
      toast.error(heError(e, "שליחת הקוד נכשלה"));
    } finally {
      setBusy(false);
    }
  };

  const btn = "w-full rounded-full bg-[#3e3029] text-white py-3 text-base font-semibold disabled:opacity-60";

  return (
    <div dir="rtl" className="min-h-screen bg-[#f5efe8] flex items-center justify-center px-6" style={{ fontFamily: "'TelAviv', 'Heebo', sans-serif" }}>
      <div className="w-full max-w-sm text-center">
        <img src={michalLogoWordmark} alt="MICHAL SIBONI" className="h-10 mx-auto mb-6" />
        <div className="bg-[#fffcf9] border border-[#e8d8ce] rounded-2xl p-6 shadow-sm">
          <h1 className="text-lg font-semibold text-[#3e3029] mb-2">הגלריה שלך מוכנה 🔒</h1>
          {step === "ask" ? (
            <>
              <p className="text-sm text-[#6e5e52] mb-5">
                כדי שרק את והמשפחה שלך תראו את התמונות, נשלח קוד קצר למייל שלך. במכשיר הזה זה רק פעם אחת.
              </p>
              <button onClick={send} disabled={busy} className={btn}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin mx-auto" /> : "שלחי לי קוד למייל"}
              </button>
              <button onClick={() => setStep("code")} disabled={busy} className="mt-3 text-sm text-[#9c6f5e] underline">
                יש לי כבר קוד
              </button>
            </>
          ) : (
            <>
              <p className="text-sm text-[#6e5e52] mb-1">
                {maskedEmail ? (
                  <>
                    הקוד נשלח אל <span dir="ltr" className="font-medium">{maskedEmail}</span>
                  </>
                ) : (
                  "הקלידי את הקוד שהגיע למייל"
                )}
              </p>
              <p className="text-xs text-[#9c6f5e] mb-4">
                אפשר לצאת לקרוא את המייל ולחזור — הקוד נשאר כאן {GALLERY_CODE_MINUTES} דקות. אם יש במייל כפתור «כניסה לגלריה», מספיק ללחוץ עליו.
              </p>
              <input
                ref={inputRef}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                onKeyDown={(e) => e.key === "Enter" && code.length === 6 && void verify(code)}
                className="w-full text-center text-2xl tracking-[0.5em] rounded-xl border border-[#e8d8ce] py-3 mb-4 bg-white"
                dir="ltr"
                placeholder="------"
                aria-label="קוד כניסה בן 6 ספרות"
              />
              <button onClick={() => void verify(code)} disabled={busy || code.length !== 6} className={btn}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin mx-auto" /> : "כניסה לגלריה"}
              </button>
              <button onClick={send} disabled={busy} className="mt-3 text-sm text-[#9c6f5e] underline">
                לא קיבלתי — שלחי שוב
              </button>
            </>
          )}
        </div>
        <p className="text-xs text-[#9c6f5e] mt-4">המייל לא נכון? אפשר לפנות אליי ואעדכן.</p>
      </div>
    </div>
  );
}
