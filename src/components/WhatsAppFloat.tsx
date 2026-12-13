// A small, quiet WhatsApp button in the corner of the site: one tap opens a chat with the studio's WhatsApp line (053-418-1051)
// with a short greeting already typed. Shown only while the option "site_whatsapp_button" is on (OptionGate in __root.tsx), never on admin
// screens. Round, soft and small on purpose, so it does not compete with the chat bubble under it.
export const WHATSAPP_LINE = "972534181051";
export const WHATSAPP_GREETING = "שלום, פונה מהאתר של סוויט בייבי";

export function whatsAppLink(text: string = WHATSAPP_GREETING): string {
  return `https://wa.me/${WHATSAPP_LINE}?text=${encodeURIComponent(text)}`;
}

export function WhatsAppFloat() {
  return (
    <a
      href={whatsAppLink()}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="שליחת הודעה בוואטסאפ: 053-418-1051"
      title="שלחי לנו הודעה בוואטסאפ"
      className="fixed bottom-[5.25rem] left-4 z-[90] flex h-11 w-11 items-center justify-center rounded-full border border-primary/15 bg-card/90 text-[#2f9e5b] shadow-sm backdrop-blur transition hover:bg-card hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:bottom-[6.25rem] sm:left-6"
    >
      <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="currentColor" aria-hidden="true">
        <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91A9.85 9.85 0 0 0 12.04 2Zm0 18.15h-.01a8.2 8.2 0 0 1-4.18-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24a8.2 8.2 0 0 1 8.23 8.25c0 4.54-3.7 8.23-8.24 8.23Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.12-.16.25-.64.81-.78.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.15.16-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.22.25-.86.85-.86 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.1-.23-.16-.48-.29Z" />
      </svg>
    </a>
  );
}
