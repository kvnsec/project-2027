import { cn } from "@/lib/utils";

export function Ring({ value, className, label }: { value: number; className?: string; label?: string }) {
  const safe = Math.max(0, Math.min(100, Math.round(value)));
  const radius = 16;
  const circumference = 2 * Math.PI * radius;
  return (
    <div className={cn("relative size-16 shrink-0", className)}>
      <svg viewBox="0 0 40 40" className="size-full" aria-hidden>
        <circle cx="20" cy="20" r={radius} fill="none" className="stroke-subtle" strokeWidth="3.5" />
        <circle
          cx="20"
          cy="20"
          r={radius}
          fill="none"
          className="stroke-focus"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - safe / 100)}
          transform="rotate(-90 20 20)"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-sm font-semibold tabular-nums text-fg">
        {safe}
      </span>
      <span className="sr-only">{label ?? `${safe} percent`}</span>
    </div>
  );
}
