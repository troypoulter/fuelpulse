import { useEffect, useId, useMemo, useRef, useState } from "react";
import { MapPin, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  searchPostcodes,
  type PostcodeMatch,
} from "@/lib/postcodes";

export function SuburbSearch({
  onSelect,
  placeholder = "Suburb or postcode",
  defaultValue = "",
  autoFocus = false,
  className,
}: {
  onSelect: (match: PostcodeMatch) => void;
  placeholder?: string;
  defaultValue?: string;
  autoFocus?: boolean;
  className?: string;
}) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const matches = useMemo(() => searchPostcodes(query, 8), [query]);

  useEffect(() => {
    setQuery(defaultValue);
  }, [defaultValue]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const selectMatch = (match: PostcodeMatch) => {
    setQuery(match.label);
    setOpen(false);
    onSelect(match);
  };

  return (
    <div className={cn("relative w-full", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={inputRef}
        value={query}
        autoFocus={autoFocus}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        role="combobox"
        aria-expanded={open && matches.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={
          open && matches[activeIndex]
            ? `${listId}-${activeIndex}`
            : undefined
        }
        placeholder={placeholder}
        className="h-12 rounded-xl border-slate-200 bg-white pl-9 pr-3 text-base shadow-sm"
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => {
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
      {open && matches.length > 0 ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-50 mt-2 max-h-72 w-full overflow-auto rounded-xl border bg-white py-1 shadow-lg"
        >
          {matches.map((match, index) => (
            <li key={`${match.postcode}-${match.suburb}-${match.state}`}>
              <button
                type="button"
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === activeIndex}
                className={cn(
                  "flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm hover:bg-blue-50",
                  index === activeIndex && "bg-blue-50",
                )}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => selectMatch(match)}
              >
                <span className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-[#007DFC]" />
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
                    "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                    match.state === "NSW"
                      ? "bg-blue-100 text-[#007DFC]"
                      : "bg-slate-100 text-slate-600",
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
