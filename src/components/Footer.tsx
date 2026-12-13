import { whatsAppLink } from "@/components/WhatsAppFloat";
import logo from "@/assets/logo-peach.png";
import { Link } from "@tanstack/react-router";
import { LifestyleGate } from "@/components/lifestyle/LifestyleGate";
import { NewsletterSignup } from "@/components/NewsletterSignup";
import { InstallAppButton } from "@/components/InstallAppButton";
import { useSiteOptions } from "@/lib/use-site-options";
import { infoPageLinks } from "@/lib/info-pages";

export function Footer() {
  // Information pages (accessibility statement, website regulations, testimonials) are linked only while their switch in the options center is on.
  const { on } = useSiteOptions();
  const infoLinks = infoPageLinks(on);
  return (
    <footer className="mt-14 md:mt-24 bg-foreground text-background border-t border-foreground">
      <div className="container-page py-12 md:py-20">
        <div className="grid gap-8 md:gap-12 md:grid-cols-12 border-b border-background/15 pb-10 md:pb-12">
          <div className="md:col-span-5">
            <img src={logo} alt="Sweetbaby" className="h-16 w-auto -mr-3 opacity-90" />
            <p className="text-background/70 text-sm mt-4 max-w-sm leading-relaxed">
              סטודיו Sweetbaby — היצירה הראשונה שלי. מעל 400 אביזרים מעוצבים להשכרה לצילומי ניוברן, גיל שנה, חלאקה ומשפחה.
            </p>
            <LifestyleGate part="house" whileLoading>
              <Link to="/lifestyle-home" className="mt-3 inline-block py-1 text-sm text-background/85 underline decoration-background/30 underline-offset-4 transition-colors hover:text-background">
                הבית כסטודיו לייפסטייל
              </Link>
            </LifestyleGate>
          </div>
          <div className="md:col-span-3 text-sm space-y-2">
            <h4 className="text-[10px] tracking-[0.35em] uppercase text-sand mb-4">Contact</h4>
            <p className="text-background/85">תלמוד ירושלמי 24, בית שמש</p>
            <a href="tel:0548529277" dir="ltr" className="block py-1 text-start text-background/85 hover:text-background">054-8529277</a>
            <a href={whatsAppLink()} target="_blank" rel="noopener noreferrer" className="block py-1 text-start text-background/85 hover:text-background">וואטסאפ: <span dir="ltr">053-418-1051</span></a>
            <a href="mailto:m0548529277@gmail.com" dir="ltr" className="block py-1 text-start text-background/85 hover:text-background [overflow-wrap:anywhere]">m0548529277@gmail.com</a>
          </div>
          <div className="md:col-span-4 text-sm space-y-2">
            <h4 className="text-[10px] tracking-[0.35em] uppercase text-sand mb-4">Hours</h4>
            <p className="text-background/85">איסוף והחזרה תוך 24 שעות · עד השעה 22:00</p>
            <p className="text-background/85">מינימום הזמנה 100 ש״ח</p>
          </div>
        </div>
        <NewsletterSignup className="border-b border-background/15 py-8 md:py-12" />
        <div className="flex justify-center pt-8">
          <InstallAppButton className="text-background" />
        </div>
        <div className="flex flex-col md:flex-row justify-between gap-4 pt-8 text-[11px] tracking-[0.28em] uppercase text-background/50">
          <span>© {new Date().getFullYear()} Sweetbaby Studio · <span className="normal-case tracking-normal">בבעלות מיכל אפרת שיר עשור · עוסק פטור · כתובת רשומה: טורי זהב 26, גני מודיעין (משרד, ללא קבלת קהל)</span></span>
          <div className="flex flex-wrap items-center gap-x-6">
            <Link to="/terms" className="inline-block py-2 hover:text-background transition-colors">
              תנאים והגבלות
            </Link>
            {infoLinks.map((l) => (
              <Link key={l.to} to={l.to} className="inline-block py-2 hover:text-background transition-colors">
                {l.label}
              </Link>
            ))}
          </div>
          <span>Photography Props · Est. 2023</span>
        </div>
      </div>
    </footer>
  );
}
