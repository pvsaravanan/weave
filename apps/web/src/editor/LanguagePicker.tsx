import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { Popover } from "../components/ui";
import { usePointerHover } from "../components/usePointerHover";

/** Code block languages: the stored id and how it is shown. */
export const CODE_LANGUAGES: { id: string; label: string; words?: string }[] = [
  { id: "plain", label: "Plain text", words: "text none" },
  { id: "javascript", label: "JavaScript", words: "js node" },
  { id: "typescript", label: "TypeScript", words: "ts" },
  { id: "python", label: "Python", words: "py" },
  { id: "rust", label: "Rust", words: "rs" },
  { id: "go", label: "Go", words: "golang" },
  { id: "java", label: "Java" },
  { id: "c", label: "C" },
  { id: "cpp", label: "C++", words: "cpp cplusplus" },
  { id: "css", label: "CSS", words: "styles" },
  { id: "html", label: "HTML", words: "markup" },
  { id: "json", label: "JSON" },
  { id: "bash", label: "Bash", words: "shell sh zsh terminal" },
  { id: "sql", label: "SQL", words: "database query" },
  { id: "markdown", label: "Markdown", words: "md" },
  { id: "yaml", label: "YAML", words: "yml" },
  { id: "mermaid", label: "Mermaid", words: "diagram chart flowchart" },
];

export const languageLabel = (id: string | undefined) =>
  CODE_LANGUAGES.find((l) => l.id === (id ?? "plain"))?.label ??
  id ??
  "Plain text";

/** A code block's language: a button showing its name that opens a searchable list. */
export function LanguagePicker({
  value,
  onChange,
  disabled,
}: {
  value: string | undefined;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const hover = usePointerHover(setActive);
  const list = useRef<HTMLDivElement>(null);
  const current = value ?? "plain";
  const query = q.trim().toLowerCase();
  const items = CODE_LANGUAGES.filter(
    (l) =>
      !query ||
      `${l.label} ${l.id} ${l.words ?? ""}`
        .toLowerCase()
        .split(/\s+/)
        .some((w) => w.startsWith(query)),
  );

  // open with the current language highlighted; typing highlights the first match
  useEffect(() => {
    if (anchor)
      setActive(
        Math.max(
          0,
          items.findIndex((l) => l.id === current),
        ),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor]);
  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    list.current
      ?.querySelector(".lang-option.active")
      ?.scrollIntoView?.({ block: "nearest" });
  }, [active, anchor]);

  const close = () => {
    setAnchor(null);
    setQ("");
  };
  const pick = (id: string) => {
    if (id !== current) onChange(id);
    close();
  };

  return (
    <>
      <button
        type="button"
        className="lang-button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={!!anchor}
        aria-label={`Language: ${languageLabel(current)}`}
        onClick={(e) =>
          anchor ? close() : setAnchor(e.currentTarget.getBoundingClientRect())
        }
      >
        {languageLabel(current)}
        {!disabled && <ChevronDown size={14} />}
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={close} className="lang-menu">
          <label className="lang-search">
            <Search size={15} aria-hidden />
            <input
              autoFocus
              placeholder="Search languages"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onMouseDown={
                (e) =>
                  e.stopPropagation() /* the popover blocks mousedown; let the caret move */
              }
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  if (items.length)
                    setActive(
                      (a) =>
                        (a + (e.key === "ArrowDown" ? 1 : -1) + items.length) %
                        items.length,
                    );
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  if (items[active]) pick(items[active].id);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  close();
                }
              }}
              aria-label="Search languages"
            />
          </label>
          <div
            className="lang-list"
            ref={list}
            role="listbox"
            aria-label="Languages"
          >
            {items.map((l, i) => (
              <button
                key={l.id}
                type="button"
                role="option"
                aria-selected={l.id === current}
                className={`lang-option${i === active ? " active" : ""}${l.id === current ? " selected" : ""}`}
                {...hover(i)}
                onClick={() => pick(l.id)}
              >
                <span className="lang-option-label">{l.label}</span>
                {l.id === current && (
                  <Check size={15} className="lang-option-check" aria-hidden />
                )}
              </button>
            ))}
            {!items.length && (
              <div className="lang-empty">No language matches “{q.trim()}”</div>
            )}
          </div>
        </Popover>
      )}
    </>
  );
}
