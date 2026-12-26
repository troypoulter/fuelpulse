import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { MapPin, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  loadPostcodes,
  postcodesReady,
  prefetchPostcodes,
  searchPostcodes,
  type PostcodeMatch,
} from "@/lib/postcodes";

export function SuburbSearch({
  onSelect,
  placeholder = "Suburb or postcode",
  defaultValue = "",
  autoFocus = false,
  variant = "default",
  className,
}: {
  onSelect: (match: PostcodeMatch) => void;
  placeholder?: string;
  defaultValue?: string;
  autoFocus?: boolean;
  /** Borderless input for use inside an outer rounded pill (e.g. map top bar). */
  variant?: "default" | "embedded";
  className?: string;
}) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [ready, setReady] = useState(postcodesReady);
  const [loading, setLoading] = useState(false);

  const ensureLoaded = useCallback(() => {
    if (postcodesReady()) {
      setReady(true);
      setLoading(false);
      return;
    }
    prefetchPostcodes();
    setLoading(true);
    void loadPostcodes().then(() => {
      setReady(true);
      setLoading(false);
    });
  }, []);

  const matches = useMemo(
    () => (ready ? searchPostcodes(query, 8) : []),
    [query, ready],
  );

  useEffect(() => {
    if (document.activeElement === inputRef.current) return;
    setQuery(defaultValue);
  }, [defaultValue]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (ready) return;
    const start = () => ensureLoaded();
    const idle = window.requestIdleCallback;
    if (typeof idle === "function") {
      const handle = idle(start, { timeout: 1500 });
      return () => window.cancelIdleCallback(handle);
    }
    const timer = window.setTimeout(start, 1);
    return () => window.clearTimeout(timer);
  }, [ensureLoaded, ready]);

  const selectMatch = (match: PostcodeMatch) => {
    setQuery(match.label);
    setOpen(false);
    onSelect(match);
  };

  const showLoading = open && loading && query.trim().length > 0 && matches.length === 0;

  return (
    <div
      className={cn("relative w-full", className)}
      onPointerEnter={ensureLoaded}
    >
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={inputRef}
        value={query}
        autoFocus={autoFocus}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        role="combobox"
        aria-expanded={open && (matches.length > 0 || showLoading)}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-busy={loading && !ready}
        aria-activedescendant={
          open && matches[activeIndex]
            ? `${listId}-${activeIndex}`
            : undefined
        }
        placeholder={placeholder}
        className={cn(
          "h-11 bg-transparent pl-9 pr-3 text-base shadow-none",
          variant === "embedded"
            ? "rounded-none border-0 focus-visible:border-transparent focus-visible:ring-0 focus-visible:ring-offset-0"
            : "rounded-full border border-border focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        )}
        onChange={(event) => {
          ensureLoaded();
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          ensureLoaded();
          if (query.trim()) setOpen(true);
        }}
        onBlur={() => {
          window.setTimeout(() => setOpen(false), 120);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((index) =>
              matches.length === 0 ? 0 : (index + 1) % matches.length,
            );
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((index) =>
              matches.length === 0
                ? 0
                : (index - 1 + matches.length) % matches.length,
            );
          } else if (event.key === "Enter") {
            const match = matches[activeIndex];
            if (open && match) {
              event.preventDefault();
              selectMatch(match);
            }
          } else if (event.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {showLoading ? (
        <p
          id={listId}
          className="absolute z-50 mt-2 w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-muted-foreground"
        >
          Loading suburbs…
        </p>
      ) : null}
      {open && matches.length > 0 ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-50 mt-2 max-h-72 w-full overflow-auto rounded-xl border border-border bg-card py-1"
        >
          {matches.map((match, index) => (
            <li key={`${match.postcode}-${match.suburb}-${match.state}`}>
              <button
                type="button"
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === activeIndex}
                className={cn(
                  "flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm hover:bg-muted",
                  index === activeIndex && "bg-muted",
                )}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => selectMatch(match)}
              >
                <span className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-muted-foreground" />
                  <span>
                    <span className="font-medium">{match.suburb}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      {match.postcode}
                    </span>
                  </span>
                </span>
                <span
                  className={cn(
                    "rounded-full border border-border px-2 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground",
                  )}
                >
                  {match.state}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
