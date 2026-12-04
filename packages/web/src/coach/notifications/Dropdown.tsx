import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { CheckIcon, ChevronDown } from "./icons";

/**
 * The canvas's styled dropdown (C6b channel menu, C10e client filter): a
 * button showing the choice and a chevron, opening a raised list with a
 * violet check on the chosen option. It follows the select-only combobox
 * pattern: focus stays on the button, arrow keys and Home/End move through
 * the options, Enter or Space chooses, Escape, Tab or a click outside closes.
 */

export interface DropdownOption<T extends string> {
  value: T;
  label: string;
}

export interface DropdownProps<T extends string> {
  id: string;
  /** The accessible name, when no visible label points at `id`. */
  label?: string;
  /** The id of the visible label (C6b's event name). */
  labelledBy?: string;
  value: T;
  options: DropdownOption<T>[];
  disabled?: boolean;
  /** Extra class on the wrapper ("nt-dd-filter", "nt-dd-channel"). */
  className?: string;
  /** Shown before the choice (the client filter's people icon). */
  leading?: ReactNode;
  /** The choice reads grey (C6b "Off"). */
  muted?: boolean;
  onChange: (value: T) => void;
}

export function Dropdown<T extends string>(p: DropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrap = useRef<HTMLSpanElement>(null);
  const chosen = p.options.find((o) => o.value === p.value);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  function show() {
    const at = p.options.findIndex((o) => o.value === p.value);
    setActive(at < 0 ? 0 : at);
    setOpen(true);
  }

  function choose(i: number) {
    const o = p.options[i]!;
    setOpen(false);
    if (o.value !== p.value) p.onChange(o.value);
  }

  function onKey(e: KeyboardEvent) {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        show();
      }
      return;
    }
    const last = p.options.length - 1;
    const moves: Record<string, () => number> = {
      ArrowDown: () => Math.min(active + 1, last),
      ArrowUp: () => Math.max(active - 1, 0),
      Home: () => 0,
      End: () => last,
    };
    const move = moves[e.key];
    if (move) {
      e.preventDefault();
      setActive(move());
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      choose(active);
    } else if (e.key === "Escape" || e.key === "Tab") {
      if (e.key === "Escape") e.preventDefault();
      setOpen(false);
    }
  }

  const listId = `${p.id}-list`;
  return (
    <span className={`nt-dd${p.className ? ` ${p.className}` : ""}`} ref={wrap}>
      <button
        id={p.id}
        type="button"
        role="combobox"
        className={`nt-dd-btn${p.muted ? " muted" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${p.id}-opt-${active}` : undefined}
        aria-label={p.label}
        aria-labelledby={p.labelledBy}
        disabled={p.disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKey}
      >
        {p.leading}
        <span className="nt-dd-val">{chosen?.label ?? ""}</span>
        <ChevronDown size={p.leading ? 16 : 14} />
      </button>
      {open && (
        <ul
          id={listId}
          role="listbox"
          className="nt-dd-menu"
          aria-label={p.label}
          aria-labelledby={p.labelledBy}
        >
          {p.options.map((o, i) => (
            <li
              key={o.value}
              id={`${p.id}-opt-${i}`}
              role="option"
              aria-selected={o.value === p.value}
              className={i === active ? "active" : undefined}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(i)}
            >
              <CheckIcon />
              {o.label}
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}
