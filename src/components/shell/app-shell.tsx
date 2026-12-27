import { useEffect, type ReactNode } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Settings } from "lucide-react";
import { MobileNav } from "@/components/shell/mobile-nav";
import { SearchPalette } from "@/components/shell/search-palette";
import { Sidebar } from "@/components/shell/sidebar";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { WorkspaceGate } from "@/components/shell/states";
import { useWorkspace } from "@/lib/data/workspace";
import { applyTheme } from "@/lib/data/theme";

export function AppShell({ children }: { children: ReactNode }) {
  const hydrate = useWorkspace((state) => state.hydrate);
  const theme = useWorkspace((state) => state.settings.theme);
  const status = useWorkspace((state) => state.status);
  const router = useRouter();

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (status !== "ready") return;
    applyTheme(theme);
    if (theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [theme, status]);

  return (
    <div className="min-h-dvh overflow-x-hidden bg-canvas text-fg md:h-dvh md:p-4">
      <div className="os-window mx-auto flex min-h-dvh w-full max-w-[1440px] bg-bg md:h-full md:min-h-0 md:overflow-hidden md:rounded-[28px] md:border md:border-line">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col md:min-h-0">
          <header className="relative z-30 mx-auto w-full max-w-6xl shrink-0 px-4 pt-4 md:px-6">
            <div className="mb-3 flex items-center justify-between md:hidden">
              <Link to="/" className="flex h-11 items-center font-display text-2xl leading-none text-fg" aria-label="Command Centre">
                2027
              </Link>
              <div className="flex items-center">
                <ThemeToggle collapsed />
                <Link
                  to="/settings"
                  aria-label="Settings"
                  className="flex size-11 items-center justify-center rounded-lg text-muted"
                >
                  <Settings className="size-5" strokeWidth={1.75} />
                </Link>
              </div>
            </div>
            <div className="mb-3 flex items-center gap-2">
              <div className="mr-1 hidden items-center gap-1.5 md:flex" aria-hidden>
                <span className="size-2.5 rounded-full bg-line" />
                <span className="size-2.5 rounded-full bg-line" />
                <span className="size-2.5 rounded-full bg-line" />
              </div>
              <button
                type="button"
                aria-label="Back"
                onClick={() => router.history.back()}
                className="hidden size-11 items-center justify-center rounded-xl text-muted hover:bg-subtle hover:text-fg md:flex"
              >
                <ChevronLeft className="size-5" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                aria-label="Forward"
                onClick={() => router.history.forward()}
                className="hidden size-11 items-center justify-center rounded-xl text-muted hover:bg-subtle hover:text-fg md:flex"
              >
                <ChevronRight className="size-5" strokeWidth={1.75} />
              </button>
              <SearchPalette />
              <Link
                to="/settings"
                aria-label="Profile and settings"
                className="hidden size-11 shrink-0 items-center justify-center rounded-full border border-line bg-elevated text-muted hover:text-fg md:flex"
              >
                <Settings className="size-5" strokeWidth={1.75} />
              </Link>
            </div>
          </header>
          <div className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 md:min-h-0 md:overflow-y-auto md:px-6 md:pb-8">
            <WorkspaceGate>{children}</WorkspaceGate>
          </div>
        </div>
      </div>
      <MobileNav />
    </div>
  );
}
