import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Menu, Settings, X } from "lucide-react";
import { MORE_NAV, MOBILE_TABS } from "@/components/shell/nav";
import { cn } from "@/lib/utils";

export function MobileNav() {
  const [open, setOpen] = useState(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const moreActive = MORE_NAV.some((item) => item.to === pathname) || pathname === "/settings";

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      {open ? (
        <div className="fixed inset-0 z-40 md:hidden">
          <button type="button" className="absolute inset-0 bg-scrim" aria-label="Close menu" onClick={() => setOpen(false)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="More"
            className="absolute inset-x-0 bottom-0 rounded-t-3xl border border-line bg-elevated p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-medium text-fg">More</h2>
              <button type="button" className="flex size-11 items-center justify-center rounded-lg text-muted" aria-label="Close" onClick={() => setOpen(false)}>
                <X className="size-5" />
              </button>
            </div>
            <div className="grid gap-1">
              {MORE_NAV.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setOpen(false)}
                    className="flex h-11 items-center gap-3 rounded-lg px-3 text-sm text-muted data-[status=active]:bg-subtle data-[status=active]:text-fg"
                  >
                    <Icon className="size-5" strokeWidth={1.75} />
                    {item.label}
                  </Link>
                );
              })}
              <Link
                to="/settings"
                onClick={() => setOpen(false)}
                className="flex h-11 items-center gap-3 rounded-lg px-3 text-sm text-muted data-[status=active]:bg-subtle data-[status=active]:text-fg"
              >
                <Settings className="size-5" strokeWidth={1.75} />
                Settings
              </Link>
            </div>
          </div>
        </div>
      ) : null}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-elevated pb-[env(safe-area-inset-bottom)] md:hidden"
        aria-label="Primary"
      >
        <div className="flex h-16">
          {MOBILE_TABS.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                activeOptions={{ exact: item.to === "/" }}
                aria-label={item.label}
                className="flex flex-1 flex-col items-center justify-center gap-1 text-xs text-faint data-[status=active]:text-fg"
              >
                <Icon className="size-5" strokeWidth={1.75} />
                <span className="max-w-full truncate">{item.short ?? item.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            className={cn(
              "flex flex-1 flex-col items-center justify-center gap-1 text-xs",
              moreActive || open ? "text-fg" : "text-faint",
            )}
            aria-expanded={open}
            aria-haspopup="dialog"
            onClick={() => setOpen((value) => !value)}
          >
            <Menu className="size-5" strokeWidth={1.75} />
            <span>More</span>
          </button>
        </div>
      </nav>
    </>
  );
}
