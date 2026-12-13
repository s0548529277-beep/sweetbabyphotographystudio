import { Link, useRouter } from "@tanstack/react-router";
import { ShoppingBag, Heart, User as UserIcon, LogOut, Menu } from "lucide-react";
import { useEffect, useState, type MouseEvent } from "react";
import { useCart } from "@/lib/cart";
import { useWishlist } from "@/lib/wishlist";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import logo from "@/assets/logo-green.png";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useLifestyleOn } from "@/components/lifestyle/LifestyleGate";

const nav: { to: string; label: string; hash?: string; soon?: boolean; lifestyle?: boolean }[] = [
  { to: "/", label: "בית" },
  { to: "/newborn", label: "צילומי ניו-בורן" },
  { to: "/studio-photography", label: "צילומים עם מיכל" },
  { to: "/studio-rental", label: "השכרת סטודיו" },
  { to: "/lifestyle-home", label: "הבית כסטודיו לייפסטייל", lifestyle: true },
  { to: "/rental-catalog", label: "קטלוג אביזרים להשכרה" },
  { to: "/about", label: "אודות ויצירת קשר" },
];

// Testimonials live in a section on the home page — from any other page
// this is a normal SPA navigation to "/#testimonials"; already on "/" it
// just scrolls (no navigation needed, no page reload).
function scrollToHash(hash?: string) {
  return (e: MouseEvent) => {
    if (hash && window.location.pathname === "/") {
      e.preventDefault();
      document.getElementById(hash)?.scrollIntoView({ behavior: "smooth" });
    }
  };
}

export function Header() {
  const { count } = useCart();
  const { count: wishlistCount } = useWishlist();
  const { user, isAdmin, signOut } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [displayName, setDisplayName] = useState<string>("");
  // The house link is in the mobile menu only (the desktop row is already full: a 7th item makes it wrap at every width; the home page,
  // the footer and /studio-rental link to the house instead). It follows the lifestyle switches, kept while the settings load.
  const house = useLifestyleOn("house");
  const navItems = nav.filter((n) => !n.lifestyle || house.isLoading || house.on);
  useEffect(() => {
    let mounted = true;
    if (!user) { setDisplayName(""); return; }
    (async () => {
      const { data } = await supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
      if (!mounted) return;
      const meta = (user.user_metadata as { full_name?: string; name?: string } | null) ?? null;
      setDisplayName(data?.full_name || meta?.full_name || meta?.name || user.email?.split("@")[0] || "");
    })();
    return () => { mounted = false; };
  }, [user]);

  return (
    <header className="sticky top-0 z-40 backdrop-blur-xl bg-background/80 border-b border-border">
      <div className="container-page flex items-center justify-between h-16 md:h-28 gap-2 md:gap-6">
        <Link to="/" className="flex items-center gap-3 shrink-0">
          <img src={logo} alt="Sweetbaby" className="h-10 md:h-20 w-auto" />
        </Link>

        <nav className="hidden md:flex items-center gap-8 text-[14px] tracking-[0.16em] uppercase">

          {nav.filter((n) => !n.lifestyle).map((n) => (
            <Link
              key={n.label}
              to={n.to}
              hash={n.hash}
              onClick={scrollToHash(n.hash)}
              className="text-foreground/70 hover:text-foreground transition-colors relative py-1 inline-flex items-center gap-1.5"
              activeProps={{ className: "text-foreground" }}
            >
              {n.label}
              {n.soon && (
                <span className="text-[9px] tracking-normal normal-case bg-peach-deep/60 text-primary rounded-full px-1.5 py-0.5 leading-none">
                  בקרוב
                </span>
              )}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-0.5 sm:gap-2 md:gap-3">
          <Link
            to="/wishlist"
            className="relative"
            aria-label={`רשימת משאלות${wishlistCount > 0 ? ` (${wishlistCount} פריטים)` : ""}`}
          >
            <Button variant="ghost" size="icon" className="rounded-full h-10 w-10 md:h-12 md:w-12" aria-label="רשימת משאלות">
              <Heart className="!h-5 !w-5 md:!h-6 md:!w-6" />
              {wishlistCount > 0 && (
                <span className="absolute top-0 -right-0.5 md:-top-1 md:-right-1 h-4 w-4 md:h-5 md:w-5 rounded-full bg-peach-deep text-primary text-[10px] md:text-[11px] font-medium flex items-center justify-center">
                  {wishlistCount}
                </span>
              )}
            </Button>
          </Link>

          <Link to="/cart" className="relative" aria-label={`עגלת קניות${count > 0 ? ` (${count} פריטים)` : ""}`}>
            <Button variant="ghost" size="icon" className="rounded-full h-10 w-10 md:h-12 md:w-12" aria-label="עגלת קניות">
              <ShoppingBag className="!h-5 !w-5 md:!h-6 md:!w-6" />
              {count > 0 && (
                <span className="absolute top-0 -right-0.5 md:-top-1 md:-right-1 h-4 w-4 md:h-5 md:w-5 rounded-full bg-peach-deep text-primary text-[10px] md:text-[11px] font-medium flex items-center justify-center">
                  {count}
                </span>
              )}
            </Button>
          </Link>


          {user ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="rounded-full h-10 md:h-12 pl-1.5 pr-1.5 sm:pr-3 gap-2 border border-peach-deep/40 bg-peach/30 hover:bg-peach/50" aria-label="אזור אישי">
                  <span className="hidden sm:flex flex-col items-end leading-tight text-right">
                    <span className="text-[10px] tracking-[0.25em] uppercase text-foreground/60">אזור אישי</span>
                    <span className="text-sm font-medium text-foreground max-w-[140px] truncate">{displayName || "שלום"}</span>
                  </span>
                  <span className="h-8 w-8 md:h-10 md:w-10 rounded-full bg-peach-deep text-primary flex items-center justify-center shrink-0">
                    <UserIcon className="!h-5 !w-5" />
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel className="text-right">
                  <div className="text-[10px] tracking-[0.25em] uppercase text-muted-foreground">אזור אישי</div>
                  <div className="font-display text-base text-primary truncate">{displayName || "לקוח/ה"}</div>
                  <div className="text-xs text-muted-foreground truncate">{user.email}</div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => router.navigate({ to: "/account" })}>
                  הכרטיסייה שלי
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.navigate({ to: "/my-photos" })}>
                  התמונות שלי
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.navigate({ to: "/cart" })}>
                  העגלה שלי
                </DropdownMenuItem>
                {isAdmin && (
                  <DropdownMenuItem onClick={() => router.navigate({ to: "/admin" })}>
                    ניהול מערכת
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => signOut()}>
                  <LogOut className="h-4 w-4 ml-2" /> יציאה
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Link to="/auth" aria-label="כניסה לאזור אישי" title="אזור אישי">
              <Button variant="default" size="icon" className="rounded-full h-10 w-10 md:h-12 md:w-12 bg-peach-deep text-primary hover:bg-peach-deep/90 shadow-md">
                <UserIcon className="!h-5 !w-5" />
              </Button>
            </Link>
          )}

          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden rounded-full h-10 w-10" aria-label="פתיחת תפריט ניווט">
                <Menu className="!h-5 !w-5" />
              </Button>
            </SheetTrigger>

            <SheetContent side="right" className="w-[min(18rem,85vw)] overflow-y-auto">
              <div className="flex flex-col gap-1 pt-8">
                {navItems.map((n) => (
                  <Link
                    key={n.label}
                    to={n.to}
                    hash={n.hash}
                    onClick={(e) => { scrollToHash(n.hash)(e); setOpen(false); }}
                    className="text-lg font-display inline-flex items-center gap-2 min-h-12 py-2 border-b border-border/40"
                  >
                    {n.label}
                    {n.soon && (
                      <span className="text-[10px] font-sans bg-peach-deep/60 text-primary rounded-full px-2 py-0.5 leading-none">
                        בקרוב
                      </span>
                    )}
                  </Link>
                ))}
                {!user && (
                  <Link to="/auth" onClick={() => setOpen(false)}>
                    <Button className="w-full mt-4 rounded-full">התחברות</Button>
                  </Link>
                )}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
