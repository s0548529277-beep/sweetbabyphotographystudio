// A small, quiet mention of the house on /studio-rental (shown while the "house" part is on).
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { LifestyleGate } from "./LifestyleGate";

export function HomeStudioNote() {
  return (
    <LifestyleGate part="house" whileLoading>
      <section className="container-page pb-6" dir="rtl">
        <Link
          to="/lifestyle-home"
          className="group mx-auto flex max-w-3xl items-center gap-4 rounded-2xl border border-[#e8d8ce] bg-[#f5efe8] p-3 pe-5 text-[#3e3029] transition-colors hover:bg-[#fffcf9]"
        >
          <img
            src="/lifestyle/thumbs/sofa-1.jpg"
            alt=""
            loading="lazy"
            decoding="async"
            className="h-16 w-16 shrink-0 rounded-xl object-cover sm:h-20 sm:w-20"
          />
          <div className="min-w-0 flex-1">
            <div className="text-[11px] uppercase tracking-[0.24em] text-[#9c6f5e]">גם בבית שלנו</div>
            <div className="mt-0.5 text-base font-medium sm:text-lg">סטודיו לייפסטייל באור טבעי</div>
            <p className="mt-0.5 text-xs leading-relaxed text-[#6e5e52]">פינות ביתיות להשכרה, אפשר גם לשלב עם הסטודיו.</p>
          </div>
          <ArrowLeft className="h-5 w-5 shrink-0 text-[#9c6f5e] transition-transform group-hover:-translate-x-1" />
        </Link>
      </section>
    </LifestyleGate>
  );
}
