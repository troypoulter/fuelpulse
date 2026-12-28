import { useEffect, useId, useRef, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export function FilterPickerPill({
  pillId,
  testId,
  label,
  value,
  active,
  open,
  onOpenChange,
  children,
  className,
}: {
  pillId?: string;
  testId: string;
  label: string;
  value: string;
  active?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  className?: string;
}) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target)) return;
      if ((target as Element).closest?.("[data-filter-pill-trigger]")) return;
      onOpenChange(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onOpenChange, open]);

  return (
    <div ref={rootRef} className={cn("relative min-w-0 flex-1", className)}>
      <button
        type="button"
        data-testid={testId}
        data-filter-pill-trigger=""
        data-filter-pill-id={pillId ?? testId}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listId : undefined}
        className={cn(
          "fuel-focus-ring flex h-11 w-full min-w-0 flex-col items-center justify-center rounded-full border px-0.5 text-center",
          active || open
            ? "border-foreground bg-foreground text-background"
            : "border-border bg-card/95 text-foreground",
        )}
        onClick={() => onOpenChange(!open)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && open) {
            event.preventDefault();
            onOpenChange(false);
          }
        }}
      >
        <span className="whitespace-nowrap text-[8px] font-medium uppercase leading-none tracking-wide opacity-80">
          {label}
        </span>
        <span className="mt-0.5 flex w-full min-w-0 items-center justify-center gap-px font-mono text-[10px] font-semibold tabular-nums leading-none">
          <span
            data-testid={`${testId}-value`}
            className="whitespace-nowrap"
          >
            {value}
          </span>
          <ChevronDown
            className={cn("h-2.5 w-2.5 shrink-0 transition-transform", open && "rotate-180")}
            aria-hidden
          />
        </span>
      </button>
      {open ? (
        <div
          id={listId}
          role="listbox"
          className="absolute left-0 top-[calc(100%+0.35rem)] z-120 max-h-[min(52dvh,18rem)] min-w-42 overflow-y-auto overscroll-contain rounded-2xl border border-border bg-card p-1.5 shadow-lg"
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

export function FilterPickerOption({
  testId,
  selected,
  onSelect,
  children,
}: {
  testId?: string;
  selected?: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="option"
      data-testid={testId}
      aria-selected={selected}
      className={cn(
        "fuel-focus-ring flex min-h-11 w-full items-center rounded-xl px-3 text-left text-sm",
        selected ? "bg-muted font-medium" : "hover:bg-muted/60",
      )}
      onClick={onSelect}
    >
      {children}
    </button>
  );
}