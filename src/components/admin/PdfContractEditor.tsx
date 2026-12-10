/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { contractDisplay, contractShow, weekdayFromIso, type PdfContractFields } from "@/lib/pdf-contract";
import {
  getOutdoorPdfTemplate,
  saveOutdoorPdfTemplate,
  resetOutdoorPdfTemplate,
} from "@/lib/pdf-contract.functions";
import { heError } from "@/lib/he-errors";

/**
 * The PDF contract editor of the photographer site (michalsiboni.co.il), copied into the studio admin:
 * quick-fill panel, edit mode (click any text in the document), "שמירה כתבנית קבועה", "ביטול השינויים",
 * "נוסח מקורי" and "הורדת PDF". Keep it equal to `src/components/admin/ContractEditor.tsx` there.
 * The only addition here: `prefill` (client details passed from a client card).
 */
export type PdfContractCfg = {
  bodies: string[]; // default wording, one HTML string per A4 sheet
  defaults: PdfContractFields; // quick-fill defaults
  draftKey: string; // localStorage key of the unsaved draft
  fieldKeys: (keyof PdfContractFields)[]; // which quick-fill inputs this document shows
  pdfName: string; // PDF file name prefix
  /** Client details to start from (a client card opens the contract with these filled in). */
  prefill?: Partial<PdfContractFields>;
};

const FIELD_LABELS: {
  key: keyof PdfContractFields;
  label: string;
  placeholder?: string;
  numeric?: boolean;
  type?: "date" | "time";
}[] = [
  { key: "name", label: "שם הלקוחה", placeholder: "למשל: רחלי" },
  { key: "date", label: "תאריך", type: "date" },
  { key: "day", label: "יום הצילום" },
  { key: "time", label: "שעה", type: "time" },
  { key: "location", label: "מיקום הצילום", placeholder: "למשל: חוף פלמחים" },
  { key: "duration", label: "משך הצילום", placeholder: "למשל: שעה וחצי" },
  { key: "pkg", label: "שם החבילה" },
  { key: "sets", label: "מספר סטים", numeric: true },
  { key: "photos", label: "תמונות מעובדות", placeholder: "למשל: 8 + קולאז׳" },
  { key: "price", label: "מחיר החבילה (ש״ח)", numeric: true },
  { key: "extra", label: "תמונה נוספת (ש״ח)", numeric: true },
  { key: "deposit", label: "מקדמה (ש״ח)", numeric: true },
];

function fillFields(root: HTMLElement, fields: PdfContractFields) {
  const text = contractDisplay(fields);
  const show = contractShow(fields);
  root.querySelectorAll<HTMLElement>("[data-f]").forEach((s) => {
    const k = s.dataset.f as string;
    const v = (text[k] ?? "").trim();
    if (k === "name") s.textContent = v || (s.closest(".hello") ? "יקרה" : "______");
    else s.textContent = v || "______";
  });
  root.querySelectorAll<HTMLElement>("[data-show]").forEach((el) => {
    el.style.display = show[el.dataset.show as string] === false ? "none" : "";
  });
}

export function PdfContractEditor({ cfg }: { cfg: PdfContractCfg }) {
  const { bodies: DEFAULT_BODIES, defaults: DEFAULT_FIELDS, draftKey: DRAFT_KEY } = cfg;
  const docRef = useRef<HTMLDivElement>(null);
  const bodyRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [fields, setFields] = useState<PdfContractFields>(DEFAULT_FIELDS);
  const [editing, setEditing] = useState(true);
  const [pdfMode, setPdfMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [armed, setArmed] = useState(false);
  const [ready, setReady] = useState(false);
  const templateRef = useRef<string[]>(DEFAULT_BODIES);
  const fieldsRef = useRef(fields);
  fieldsRef.current = fields;

  const getTpl = useServerFn(getOutdoorPdfTemplate);
  const saveTpl = useServerFn(saveOutdoorPdfTemplate);
  const resetTpl = useServerFn(resetOutdoorPdfTemplate);

  const readBodies = () => bodyRefs.current.map((b) => b?.innerHTML ?? "");
  const writeBodies = (bodies: string[]) => {
    bodyRefs.current.forEach((b, i) => {
      if (b) b.innerHTML = bodies[i] ?? "";
    });
    if (docRef.current) fillFields(docRef.current, fieldsRef.current);
  };

  const saveDraft = useCallback(() => {
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          b: bodyRefs.current.map((b) => b?.innerHTML ?? ""),
          f: fieldsRef.current,
        }),
      );
    } catch {
      /* storage unavailable */
    }
  }, []);

  // Initial load: permanent template (DB) -> then local draft on top.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let base = DEFAULT_BODIES;
      try {
        const r = await getTpl();
        if (r.bodies && r.bodies.length === DEFAULT_BODIES.length) base = r.bodies;
      } catch {
        /* default wording */
      }
      if (cancelled) return;
      templateRef.current = base;
      let bodies = base;
      let f = DEFAULT_FIELDS;
      try {
        const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
        if (d && Array.isArray(d.b) && d.b.length === DEFAULT_BODIES.length) bodies = d.b;
        if (d && d.f && typeof d.f === "object") f = { ...DEFAULT_FIELDS, ...d.f };
      } catch {
        /* ignore broken draft */
      }
      // A client card opens the contract with her details already in: they win over the old draft's fields.
      if (cfg.prefill && Object.values(cfg.prefill).some((v) => String(v ?? "").trim())) {
        f = { ...DEFAULT_FIELDS, ...cfg.prefill };
        if (f.date && !f.day) f = { ...f, day: weekdayFromIso(f.date) };
      }
      fieldsRef.current = f;
      setFields(f);
      writeBodies(bodies);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (docRef.current) fillFields(docRef.current, fields);
    saveDraft();
  }, [fields, ready, saveDraft]);

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onDocInput = () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(saveDraft, 400);
  };

  // paste as plain text so formatting from other apps doesn't break the design
  const onPaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const txt = e.clipboardData.getData("text/plain");
    document.execCommand("insertText", false, txt);
  };

  // Picking a date also fills in the weekday ("ראשון"); the weekday can still be typed over.
  const setField = (key: keyof PdfContractFields, value: string) =>
    setFields((p) => {
      const next = { ...p, [key]: value };
      if (key === "date") next.day = weekdayFromIso(value);
      return next;
    });

  const resetDraft = () => {
    if (!armed) {
      setArmed(true);
      setTimeout(() => setArmed(false), 3000);
      return;
    }
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
    fieldsRef.current = DEFAULT_FIELDS;
    setFields(DEFAULT_FIELDS);
    writeBodies(templateRef.current);
    setArmed(false);
    toast.success("המסמך חזר לנוסח השמור");
  };

  const saveTemplate = async () => {
    setSaving(true);
    try {
      // Save the wording with the placeholders unfilled, so the template stays reusable.
      const tmp = document.createElement("div");
      const base = contractDisplay(DEFAULT_FIELDS);
      const bodies = readBodies().map((h) => {
        tmp.innerHTML = h;
        tmp.querySelectorAll<HTMLElement>("[data-f]").forEach((s) => {
          const k = s.dataset.f as string;
          s.textContent = base[k] || (k === "name" ? "יקרה" : "");
        });
        // shown/hidden parts are decided again from the quick-fill panel on load
        tmp.querySelectorAll<HTMLElement>("[data-show]").forEach((el) => el.removeAttribute("style"));
        tmp.querySelectorAll<HTMLElement>("[data-opt]").forEach((el) => el.classList.remove("on"));
        return tmp.innerHTML;
      });
      await saveTpl({ data: { bodies } });
      templateRef.current = bodies;
      toast.success("נשמר כתבנית קבועה");
    } catch (e) {
      toast.error(heError(e, "השמירה נכשלה"));
    } finally {
      setSaving(false);
    }
  };

  const restoreOriginal = async () => {
    if (!confirm("לחזור לנוסח המקורי של המסמך? התבנית השמורה והשינויים יימחקו.")) return;
    try {
      await resetTpl();
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
    templateRef.current = DEFAULT_BODIES;
    fieldsRef.current = DEFAULT_FIELDS;
    setFields(DEFAULT_FIELDS);
    writeBodies(DEFAULT_BODIES);
    toast.success("הוחזר הנוסח המקורי");
  };

  const downloadPdf = async () => {
    const el = docRef.current;
    if (!el) return;
    setBusy(true);
    setPdfMode(true);
    try {
      // html2canvas-pro (not plain html2canvas): the site's colors are oklch(), which plain html2canvas cannot parse.
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);
      if (document.fonts?.ready) await document.fonts.ready;
      await new Promise((r) => setTimeout(r, 120)); // let the PDF layout apply
      const name = fields.name.trim() || "לקוחה";
      const sheets = Array.from(el.querySelectorAll<HTMLElement>(".ct-sheet"));
      const pdf = new jsPDF({ unit: "px", format: [794, 1123], orientation: "portrait", hotfixes: ["px_scaling"] });
      for (let i = 0; i < sheets.length; i++) {
        const canvas = await html2canvas(sheets[i], {
          scale: 2,
          useCORS: true,
          backgroundColor: "#f7f3ee",
          scrollX: 0,
          scrollY: 0,
        });
        if (i > 0) pdf.addPage([794, 1123], "portrait");
        pdf.addImage(canvas.toDataURL("image/jpeg", 0.96), "JPEG", 0, 0, 794, 1123);
      }
      pdf.save(`${cfg.pdfName} - ${name}.pdf`);
      toast.success("הקובץ נשמר");
    } catch (e) {
      console.error("contract pdf failed", e);
      toast.error("לא הצלחתי להכין את הקובץ, נסי שוב");
    } finally {
      setPdfMode(false);
      setBusy(false);
    }
  };

  // Publishing-approval choices: one click selects an option (radio behaviour), a second click clears it.
  const onDocClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    const opt = (e.target as HTMLElement).closest<HTMLElement>("[data-opt]");
    if (!opt) return;
    const was = opt.classList.contains("on");
    opt.parentElement?.querySelectorAll("[data-opt]").forEach((o) => o.classList.remove("on"));
    if (!was) opt.classList.add("on");
    saveDraft();
  };

  const ce = editing && !pdfMode;
  const bodyProps = (i: number) => ({
    ref: (el: HTMLDivElement | null) => {
      bodyRefs.current[i] = el;
    },
    className: "ct-body",
    contentEditable: ce,
    suppressContentEditableWarning: true,
    spellCheck: false,
    onPaste,
  });

  return (
    <div dir="rtl" className={`ct-root ${pdfMode ? "ct-pdf" : ""} ${ce ? "ct-editing" : ""}`}>
      <style>{CSS}</style>

      <div className="ct-bar" role="toolbar" aria-label="פעולות על המסמך">
        <label className="ct-toggle">
          <input type="checkbox" checked={editing} onChange={(e) => setEditing(e.target.checked)} />{" "}
          מצב עריכה
        </label>
        <span className="ct-grow">
          {editing
            ? "אפשר ללחוץ על כל טקסט במסמך ולשנות אותו"
            : "תצוגה בלבד – כך המסמך ייראה ללקוחה"}
        </span>
        <button type="button" onClick={saveTemplate} disabled={saving || !ready}>
          {saving ? "שומרת…" : "שמירה כתבנית קבועה"}
        </button>
        <button type="button" onClick={resetDraft}>
          {armed ? "ללחוץ שוב לאישור" : "ביטול השינויים"}
        </button>
        <button type="button" onClick={restoreOriginal} title="מוחק גם את התבנית השמורה">
          נוסח מקורי
        </button>
        <button
          type="button"
          className="ct-primary"
          onClick={downloadPdf}
          disabled={busy || !ready}
        >
          {busy ? "מכינה PDF…" : "הורדת PDF"}
        </button>
      </div>

      <section className="ct-fill" aria-label="מילוי מהיר">
        <h2>מילוי מהיר לפני שליחה ללקוחה</h2>
        {FIELD_LABELS.filter((f) => cfg.fieldKeys.includes(f.key)).map((f) => (
          <label key={f.key}>
            {f.label}
            <input
              type={f.type ?? "text"}
              value={fields[f.key]}
              placeholder={f.placeholder}
              inputMode={f.numeric ? "numeric" : undefined}
              onChange={(e) => setField(f.key, e.target.value)}
            />
          </label>
        ))}
        <div className="ct-opts">
          <div className="ct-opt">
            <label className="ct-check">
              <input
                type="checkbox"
                checked={fields.travel === "1"}
                onChange={(e) => setField("travel", e.target.checked ? "1" : "")}
              />{" "}
              צילום מחוץ לבית שמש (דמי נסיעות)
            </label>
            <label className="ct-amt">
              סכום (ש״ח)
              <input
                value={fields.travelFee}
                inputMode="numeric"
                disabled={fields.travel !== "1"}
                onChange={(e) => setField("travelFee", e.target.value)}
              />
            </label>
          </div>
          <div className="ct-opt">
            <label className="ct-check">
              <input
                type="checkbox"
                checked={fields.returning === "1"}
                onChange={(e) => setField("returning", e.target.checked ? "1" : "")}
              />{" "}
              לקוחה חוזרת (הנחה)
            </label>
            <label className="ct-amt">
              אחוז הנחה (%)
              <input
                value={fields.discountPct}
                inputMode="numeric"
                disabled={fields.returning !== "1"}
                onChange={(e) => setField("discountPct", e.target.value)}
              />
            </label>
          </div>
          <div className="ct-sum">
            סה״כ לתשלום: <b>{contractDisplay(fields).total || "—"} ש״ח</b>
          </div>
        </div>
      </section>

      <div className="ct-doc" ref={docRef} onInput={onDocInput} onClick={onDocClick}>
        {DEFAULT_BODIES.map((_, i) => (
          <article className="ct-sheet" key={i}>
            {i === 0 && <Brand />}
            <div {...bodyProps(i)} />
            {i === DEFAULT_BODIES.length - 1 && (
              <div className="ct-endmark">
                <div className="ct-brand">
                  <span className="ct-name" style={{ fontSize: 18 }}>
                    MICHAL SIBONI
                  </span>
                  <span className="ct-phone">053-418-1051</span>
                  <span className="ct-mail">m0548529277@gmail.com</span>
                </div>
              </div>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}

function Brand() {
  return (
    <div className="ct-brand">
      <span className="ct-name">MICHAL SIBONI</span>
      <span className="ct-phone">053-418-1051</span>
      <span className="ct-mail">m0548529277@gmail.com</span>
    </div>
  );
}

const CSS = `
.ct-root{--paper:#f7f3ee;--ink:#3e3029;--ink-soft:#6e5e52;--blush:#ede0d6;--line:#e8d8ce;--heart:#3e3029;
  font-family:"Heebo","Rubik",Arial,sans-serif;color:var(--ink);display:flex;flex-direction:column;gap:16px;max-width:860px}
.ct-root *{box-sizing:border-box}
.ct-bar{position:sticky;top:8px;z-index:5;background:#fff;border:1px solid var(--line);border-radius:14px;padding:10px 12px;display:flex;flex-wrap:wrap;align-items:center;gap:8px;box-shadow:0 4px 18px rgba(62,48,41,.08)}
.ct-grow{flex:1;min-width:140px;font-size:13px;color:var(--ink-soft)}
.ct-root button{font:inherit;font-size:14px;border-radius:999px;padding:8px 16px;cursor:pointer;border:1px solid var(--ink);background:transparent;color:var(--ink)}
.ct-root button.ct-primary{background:var(--ink);color:#fff}
.ct-root button:disabled{opacity:.5;cursor:default}
.ct-toggle{display:inline-flex;align-items:center;gap:6px;font-size:14px}
.ct-fill{background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px;display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px 14px}
.ct-fill h2{grid-column:1/-1;margin:0;font-size:15px;font-weight:500}
.ct-fill label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--ink-soft);min-width:0}
.ct-fill input[type="text"],.ct-fill input:not([type]),.ct-fill input[type="date"],.ct-fill input[type="time"],.ct-amt input{font:inherit;font-size:15px;padding:8px 10px;border-radius:10px;border:1px solid var(--line);background:transparent;color:var(--ink);min-width:0}
.ct-fill input:disabled{opacity:.45}
.ct-opts{grid-column:1/-1;display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px 14px;padding-top:12px;border-top:1px solid var(--line)}
.ct-opt{display:flex;flex-direction:column;gap:8px}
.ct-check{flex-direction:row!important;align-items:center;gap:8px!important;font-size:14px!important;color:var(--ink)!important;cursor:pointer}
.ct-check input{width:18px;height:18px;accent-color:var(--ink)}
.ct-amt{max-width:200px}
.ct-sum{grid-column:1/-1;font-size:15px;color:var(--ink)}
.ct-sum b{font-weight:500}
.ct-doc{display:flex;flex-direction:column;gap:20px}
.ct-sheet{position:relative;background:var(--paper);color:var(--ink);width:100%;max-width:794px;margin:0 auto;padding:56px 64px 64px;border-radius:4px;box-shadow:0 2px 24px rgba(62,48,41,.10);overflow:hidden;line-height:1.75;font-size:15px;font-weight:300}
.ct-sheet::before{content:"";position:absolute;inset:16px;border:1px solid var(--line);border-radius:2px;pointer-events:none}
.ct-pdf .ct-sheet{width:794px;max-width:none;min-height:1123px;box-shadow:none;border-radius:0}
.ct-pdf .ct-doc{gap:0;width:794px}
.ct-brand{display:flex;flex-direction:column;align-items:center;gap:6px;direction:ltr;font-family:"Montserrat","Rubik",Arial,sans-serif;color:var(--ink);margin-bottom:28px}
.ct-name{font-weight:500;letter-spacing:.24em;font-size:26px;line-height:1.1;margin-right:-.24em}
.ct-phone{font-weight:300;letter-spacing:.32em;font-size:10px;margin-right:-.32em;color:var(--ink-soft)}
.ct-mail{font-weight:300;letter-spacing:.16em;font-size:10px;margin-right:-.16em;color:var(--ink-soft)}
.ct-body .ct-title{margin:0 0 18px;text-align:center;font-size:26px;line-height:1.3;font-weight:300;letter-spacing:.02em;color:var(--ink)}
.ct-body .hello{font-size:17px;font-weight:400;line-height:1.6;margin:0 0 6px}
.ct-body .hello b{font-weight:500}
.ct-body .sec{padding-top:16px;margin-top:16px;border-top:1px solid var(--line);break-inside:avoid;page-break-inside:avoid}
.ct-body .sec h3{margin:0 0 4px;font-size:16px;font-weight:500;letter-spacing:.01em;color:var(--ink)}
.ct-body .sec p{margin:0;color:var(--ink-soft)}
.ct-body .sec ul{margin:2px 0 0;padding-inline-start:18px;color:var(--ink-soft);list-style:disc}
.ct-body .sec li::marker{color:var(--heart)}
.ct-body .pkg{display:grid;grid-template-columns:auto 1fr;gap:2px 16px;margin-top:4px;color:var(--ink-soft)}
.ct-body .pkg dt{font-weight:400;color:var(--ink)}
.ct-body .pkg dd{margin:0}
.ct-body .pkg .tot{margin-top:4px;padding-top:6px;border-top:1px solid var(--line);color:var(--ink);font-weight:500}
.ct-body .pubopts{display:flex;flex-direction:column;gap:7px;margin:10px 0 8px}
.ct-body .opt{display:flex;align-items:center;gap:10px;cursor:pointer;color:var(--ink);user-select:none}
.ct-body .opt::before{content:"";flex:none;width:15px;height:15px;border:1.5px solid var(--ink-soft);border-radius:50%;box-sizing:border-box}
.ct-body .opt.on{font-weight:500}
.ct-body .opt.on::before{background:radial-gradient(circle,var(--ink) 0 4px,transparent 5px)}
.ct-body .rights{font-size:13px}
.ct-body .bank{display:inline-grid;grid-template-columns:auto auto;gap:0 14px;margin-top:6px;padding:10px 16px;background:var(--blush);border-radius:8px;color:var(--ink);font-variant-numeric:tabular-nums}
.ct-body .f{color:var(--ink);font-weight:400;border-bottom:1px dashed var(--heart)}
.ct-pdf .ct-body .f{border-bottom:none}
.ct-body .sign{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin-top:28px}
.ct-body .sign div{border-top:1px solid var(--ink-soft);padding-top:6px;font-size:13px;color:var(--ink-soft);text-align:center}
.ct-body .closing{margin-top:36px;text-align:center;font-weight:400;font-size:16px;line-height:1.7;color:var(--ink)}
.ct-body .closing .heart{color:var(--heart)}
.ct-endmark{display:flex;justify-content:center;margin-top:28px}
.ct-endmark .ct-brand{margin:0}
.ct-body[contenteditable="true"]{outline:none}
.ct-editing .ct-sheet .ct-body:hover{background:rgba(228,153,164,.06)}
.ct-editing .ct-sheet .ct-body:focus{background:rgba(228,153,164,.10)}
@media (max-width:640px){
  .ct-sheet{padding:40px 24px 48px;font-size:14px}
  .ct-name{font-size:20px}
  .ct-body .sign{grid-template-columns:1fr;gap:20px}
}
`;
