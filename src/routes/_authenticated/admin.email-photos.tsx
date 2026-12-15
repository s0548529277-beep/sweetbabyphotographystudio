import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ImageIcon, Loader2, Save } from "lucide-react";
import { AdminCard, AdminPageHeader } from "@/components/admin/AdminUI";
import { GalleryImagePicker } from "@/components/GalleryImagePicker";
import { getPriceListPhotos, savePriceListPhotos } from "@/lib/price-list-photos.functions";
import { PHOTO_TOPICS, type PhotoTopic } from "@/lib/price-list-photos";
import { heError } from "@/lib/he-errors";

// תמונות למחירונים: the four photos on top of the price-list mail of every topic (and of the drafts the assistant prepares),
// plus the photos of the lifestyle price cards. The same photos are used by the draft assistant, the one-click mail and the
// "תמונות" row of /admin/whatsapp. Newborn / outdoor card photos stay in /admin/email-design.

export const Route = createFileRoute("/_authenticated/admin/email-photos")({
  component: EmailPhotosAdmin,
});

type Strips = Record<PhotoTopic, string[]>;
const emptyStrips = (): Strips => ({ newborn: [], outdoor: [], halaka: [], smash: [], lifestyle: [], studio: [] });

function EmailPhotosAdmin() {
  const load = useServerFn(getPriceListPhotos);
  const save = useServerFn(savePriceListPhotos);
  const { data, isLoading } = useQuery({ queryKey: ["email-photos-admin"], queryFn: () => load() });
  const [strips, setStrips] = useState<Strips>(emptyStrips());
  const [cards, setCards] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!data || dirty) return;
    const s = emptyStrips();
    for (const t of PHOTO_TOPICS) s[t.id] = [...(data.saved.strips[t.id] ?? [])];
    setStrips(s);
    setCards([...(data.saved.cards.lifestyle ?? [])]);
  }, [data, dirty]);

  const setSlot = (topic: PhotoTopic, i: number, v: string | null) => {
    setStrips((o) => {
      const arr = [...o[topic]];
      if (v) arr[i] = v;
      else arr.splice(i, 1);
      return { ...o, [topic]: arr.filter(Boolean) };
    });
    setDirty(true);
  };
  const setCard = (i: number, v: string | null) => {
    setCards((o) => {
      const arr = [...o];
      if (v) arr[i] = v;
      else arr.splice(i, 1);
      return arr.filter(Boolean);
    });
    setDirty(true);
  };

  const onSave = async () => {
    setSaving(true);
    try {
      await save({ data: { strips, cards: { lifestyle: cards } } });
      setDirty(false);
      toast.success("התמונות נשמרו — הטיוטות והמיילים הבאים ייצאו איתן");
    } catch (e: any) {
      toast.error(heError(e, "השמירה נכשלה"));
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <Loader2 className="mx-auto mt-10 size-6 animate-spin" />;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="תקשורת ושיווק"
        title="תמונות למחירונים"
        icon={ImageIcon}
        description="ארבע תמונות בראש המייל של כל נושא. אותן תמונות משמשות את הטיוטות המוכנות, את שליחת המחירון בלחיצה אחת ואת שורת התמונות בוואטסאפ."
        actions={
          <button
            type="button"
            onClick={onSave}
            disabled={saving || !dirty}
            className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            שמירה
          </button>
        }
      />
      <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
        רק תמונות של תינוקות וילדים. ריק = ברירת המחדל (מוצגת מתחת לכל נושא). אפשר לבחור מהגלריה של אתר הצלמת, להעלות מהמכשיר או להדביק קישור.
      </p>

      {PHOTO_TOPICS.map((t) => {
        const own = strips[t.id];
        const inUse = data?.current.strips[t.id] ?? [];
        return (
          <AdminCard key={t.id} title={t.label} icon={ImageIcon}>
            <p className="text-xs text-muted-foreground">{t.hint}</p>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <GalleryImagePicker key={i} value={own[i]} onChange={(v) => setSlot(t.id, i, v)} />
              ))}
            </div>
            {own.length === 0 && inUse.length > 0 && (
              <div className="mt-3">
                <div className="mb-1 text-xs text-muted-foreground">כרגע בשימוש (ברירת מחדל):</div>
                <div className="flex flex-wrap gap-2">
                  {inUse.map((u, i) => (
                    <img key={`${u}-${i}`} src={u} alt="" loading="lazy" className="h-16 w-16 rounded-lg border object-cover opacity-80" />
                  ))}
                </div>
              </div>
            )}
          </AdminCard>
        );
      })}

      <AdminCard title="כרטיסי מחירון לייף סטייל" icon={ImageIcon}>
        <p className="text-xs text-muted-foreground">שלוש תמונות לכרטיסי החבילות (א׳, ב׳, ג׳). ריק = שלוש התמונות הראשונות של לייף סטייל. הכרטיסים של ניו בורן וצילומי חוץ נקבעים ב״עיצוב מיילים״.</p>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <GalleryImagePicker key={i} value={cards[i]} onChange={(v) => setCard(i, v)} />
          ))}
        </div>
      </AdminCard>
    </div>
  );
}
