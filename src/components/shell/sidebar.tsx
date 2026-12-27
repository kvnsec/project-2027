import { Link } from "@tanstack/react-router";
import { PanelLeftClose, PanelLeftOpen, Settings } from "lucide-react";
import { MAIN_NAV } from "@/components/shell/nav";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { useWorkspace } from "@/lib/data/workspace";
import { cn } from "@/lib/utils";

const GROUPS = [
  { label: "Today", items: MAIN_NAV.slice(0, 3) },
  { label: "Life", items: MAIN_NAV.slice(3, 11) },
  { label: "Review", items: MAIN_NAV.slice(11) },
];

export function Sidebar() {
  const collapsed = useWorkspace((state) => state.settings.sidebarCollapsed);
  const displayName = useWorkspace((state) => state.settings.displayName);
  const ready = useWorkspace((state) => state.status) === "ready";
  const saveSettings = useWorkspace((state) => state.saveSettings);
  const name = displayName.trim();
  const initial = (name || "27").slice(0, 2).toUpperCase();

  const itemClass = cn(
    "nav-link flex h-11 items-center gap-3 rounded-xl text-sm text-muted hover:bg-subtle hover:text-fg",
    collapsed ? "justify-center px-0" : "px-3",
  );

  return (
    <aside
      className={cn(
        "sidebar hidden h-full shrink-0 flex-col border-r border-line bg-bg md:flex",
        collapsed ? "w-16" : "w-60",
      )}
    >
      <Link
        to="/settings"
        aria-label="Profile and settings"
        title={name || "Profile and settings"}
        className={cn("flex items-center gap-3 py-4", collapsed ? "justify-center px-2" : "px-4")}
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-subtle text-xs font-semibold text-fg">
          {initial}
        </span>
        {collapsed ? null : (
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-fg">{name || "PROJECT 2027"}</span>
            <span className="block truncate text-xs text-faint">On this device</span>
          </span>
        )}
      </Link>
      <nav className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 pb-2" aria-label="Primary">
        {GROUPS.map((group) => (
          <div key={group.label} className="grid gap-1">
            {collapsed ? null : (
              <p className="px-3 text-xs font-medium tracking-wide text-faint">{group.label}</p>
            )}
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  activeOptions={{ exact: item.to === "/" }}
                  aria-label={item.label}
                  title={item.label}
                  className={itemClass}
                >
                  <Icon className="size-5 shrink-0" strokeWidth={1.75} />
                  {collapsed ? null : <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="grid gap-2 border-t border-line p-2">
        <ThemeToggle collapsed={collapsed} />
        <Link to="/settings" aria-label="Settings" title="Settings" className={itemClass}>
          <Settings className="size-5 shrink-0" strokeWidth={1.75} />
          {collapsed ? null : <span className="truncate">Settings</span>}
        </Link>
        <button
          type="button"
          disabled={!ready}
          aria-pressed={collapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          onClick={() => void saveSettings({ sidebarCollapsed: !collapsed })}
          className={cn(itemClass, "disabled:opacity-50")}
        >
          {collapsed ? (
            <PanelLeftOpen className="size-5 shrink-0" strokeWidth={1.75} />
          ) : (
            <PanelLeftClose className="size-5 shrink-0" strokeWidth={1.75} />
          )}
          {collapsed ? null : <span className="truncate">Collapse</span>}
        </button>
      </div>
    </aside>
  );
}
