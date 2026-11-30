// Shared layout of the public information pages (accessibility statement, website regulations, testimonials):
// same Header / Footer and the same page frame as /terms, theme tokens only.
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { splitTodoMarks, studioContactRows, type InfoSection } from "@/lib/info-pages";

export function InfoPageShell({
  eyebrow,
  title,
  intro,
  wide = false,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  intro?: string;
  /** wider frame for card grids; text pages keep the narrow reading width */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />
      <main className="flex-1">
        <section className="container-page py-16 md:py-24" dir="rtl">
          <div className={wide ? undefined : "max-w-3xl"}>
            <div className="eyebrow mb-4">{eyebrow}</div>
            <h1 className="font-display text-4xl sm:text-5xl md:text-7xl text-primary leading-none">{title}</h1>
            {intro && (
              <p className={`text-muted-foreground mt-6 leading-relaxed ${wide ? "max-w-2xl" : ""}`}>
                <TodoText text={intro} />
              </p>
            )}
            {children}
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}

/** Plain text, with every "[להשלים...]" marker highlighted so an open item cannot be missed. */
export function TodoText({ text }: { text: string }) {
  return (
    <>
      {splitTodoMarks(text).map((part, i) =>
        part.todo ? (
          <mark key={i} className="rounded bg-peach-deep/25 px-1.5 py-0.5 font-medium text-foreground">
            {part.text}
          </mark>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}

export function InfoSections({ sections }: { sections: InfoSection[] }) {
  return (
    <div className="mt-12 space-y-12">
      {sections.map((s) => (
        <div key={s.title}>
          <h2 className="font-display text-2xl md:text-3xl text-primary mb-4">{s.title}</h2>
          {s.paragraphs && (
            <div className="space-y-3 text-foreground/90">
              {s.paragraphs.map((p, i) => (
                <p key={i} className="leading-relaxed">
                  <TodoText text={p} />
                </p>
              ))}
            </div>
          )}
          {s.items && (
            <ul className={`space-y-3 text-foreground/90 ${s.paragraphs ? "mt-4" : ""}`}>
              {s.items.map((item, i) => (
                <li key={i} className="flex gap-3">
                  <span className="text-peach-deep font-display text-xl leading-none">·</span>
                  <span className="leading-relaxed">
                    <TodoText text={item} />
                  </span>
                </li>
              ))}
            </ul>
          )}
          {s.contact && (
            <ul className="mt-4 space-y-2 rounded-xl bg-cream/40 p-4 text-sm text-foreground/90">
              {studioContactRows().map((row) => (
                <li key={row.label} className="flex flex-wrap gap-x-2">
                  <span className="text-muted-foreground">{row.label}:</span>
                  {row.href ? (
                    <a
                      href={row.href}
                      dir={row.ltr ? "ltr" : undefined}
                      className="underline underline-offset-4 hover:text-peach-deep [overflow-wrap:anywhere]"
                    >
                      {row.value}
                    </a>
                  ) : (
                    <span>{row.value}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {s.link && (
            <p className="mt-4">
              <Link to={s.link.to} className="underline underline-offset-4 text-foreground hover:text-peach-deep">
                {s.link.label}
              </Link>
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
