import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { MapPin, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { MAJOR_AU_CITIES } from "@/lib/major-cities";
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
  const noResultsId = `${listId}-empty`;
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [ready, setReady] = useState(postcodesReady);
  const [loading, setLoading] = useState(false);
  const [noMatchHint, setNoMatchHint] = useState(false);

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

  const trimmed = query.trim();
  const showCities = open && trimmed.length === 0;
  const matches = useMemo(
    () => (ready && trimmed ? searchPostcodes(query, 8) : []),
    [query, ready, trimmed],
  );
  const options = showCities ? MAJOR_AU_CITIES : matches;
  const showLoading =
    open && loading && trimmed.length > 0 && matches.length === 0;
  const showNoResults =
    open &&
    ready &&
    !loading &&
    trimmed.length > 0 &&
    !showCities &&
    options.length === 0;
  const listboxOpen =
    open && (options.length > 0 || showLoading || showNoResults);

  useEffect(() => {
    if (document.activeElement === inputRef.current) return;
    setQuery(defaultValue);
  }, [defaultValue]);

  useEffect(() => {
    setActiveIndex(0);
    setNoMatchHint(false);
  }, [query, showCities]);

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

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const root = rootRef.current;
      if (!root || root.contains(event.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const dismissKeyboard = () => {
    inputRef.current?.blur();
  };

  const selectMatch = (match: PostcodeMatch) => {
    setQuery(match.label);
    setOpen(false);
    setNoMatchHint(false);
    onSelect(match);
    dismissKeyboard();
  };

  const clearQuery = () => {
    setQuery("");
    setOpen(true);
    setActiveIndex(0);
    setNoMatchHint(false);
    inputRef.current?.focus();
  };

  return (
    <div
      ref={rootRef}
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
        enterKeyHint="search"
        role="combobox"
        aria-expanded={listboxOpen}
        aria-controls={listboxOpen ? listId : undefined}
        aria-autocomplete="list"
        aria-busy={loading && !ready}
        aria-activedescendant={
          open && options[activeIndex] ? `${listId}-${activeIndex}` : undefined
        }
        placeholder={placeholder}
        aria-label={placeholder}
        className={cn(
          "h-11 bg-transparent pl-9 text-base shadow-none",
          variant === "embedded"
            ? "rounded-none border-0 pr-3 focus-visible:border-transparent focus-visible:ring-0 focus-visible:ring-offset-0"
            : "rounded-full border border-border focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          variant !== "embedded" && (query ? "pr-12" : "pr-3"),
          variant === "embedded" && query && "pr-10",
        )}
        onChange={(event) => {
          ensureLoaded();
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          ensureLoaded();
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((index) =>
              options.length === 0 ? 0 : (index + 1) % options.length,
            );
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((index) =>
              options.length === 0
                ? 0
                : (index - 1 + options.length) % options.length,
            );
          } else if (event.key === "Enter") {
            event.preventDefault();
            const match = options[activeIndex];
            if (open && match) {
              selectMatch(match);
              return;
            }
            if (open && trimmed && !showCities && options.length === 0) {
              setNoMatchHint(true);
              return;
            }
            dismissKeyboard();
          } else if (event.key === "Escape") {
            setOpen(false);
            setNoMatchHint(false);
            dismissKeyboard();
          }
        }}
      />
      {query ? (
        <button
          type="button"
          data-testid="suburb-search-clear"
          aria-label="Clear suburb search"
          className="absolute right-0 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground"
          onPointerDown={(event) => event.preventDefault()}
          onClick={clearQuery}
        >
          <X className="h-4 w-4" />
        </button>
      ) : null}
      {noMatchHint && !showNoResults ? (
        <p role="status" className="sr-only">
          No matching suburbs for {trimmed}
        </p>
      ) : null}
      {showLoading ? (
        <p
          id={listId}
          role="listbox"
          className="absolute z-50 mt-2 w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-muted-foreground"
        >
          Loading suburbs…
        </p>
      ) : null}
      {showNoResults ? (
        <p
          id={listId}
          role="listbox"
          data-testid="suburb-search-no-results"
          className="absolute z-50 mt-2 w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-muted-foreground"
        >
          <span id={noResultsId} role="status">
            No suburbs or postcodes match “{trimmed}”. Try another spelling or a
            4-digit postcode.
          </span>
          {noMatchHint ? (
            <span className="mt-1 block text-xs" aria-live="polite">
              Press Enter after fixing your search, or pick a major city below.
            </span>
          ) : null}
        </p>
      ) : null}
      {open && options.length > 0 ? (
        <ul
          id={listId}
          role="listbox"
          data-testid={showCities ? "major-city-picks" : "suburb-search-results"}
          className="absolute z-50 mt-2 max-h-72 w-full overflow-auto rounded-xl border border-border bg-card py-1"
        >
          {showCities ? (
            <li className="px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
              Major cities
            </li>
          ) : null}
          {options.map((match, index) => (
            <li key={`${match.postcode}-${match.suburb}-${match.state}`}>
              <button
                type="button"
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === activeIndex}
                className={cn(
                  "flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm hover:bg-muted",
                  index === activeIndex && "bg-muted",
                )}
                onPointerDown={(event) => {
                  event.preventDefault();
                  selectMatch(match);
                }}
              >
                <span className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-muted-foreground" />
                  <span>
                    <span className="font-medium">{match.suburb}</span>
                    {showCities ? (
                      <span className="text-muted-foreground"> {match.state}</span>
                    ) : (
                      <span className="text-muted-foreground">
                        {" "}
                        {match.postcode}
                      </span>
                    )}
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