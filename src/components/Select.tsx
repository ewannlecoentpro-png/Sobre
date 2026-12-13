import { AnimatePresence, m } from "motion/react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { EASE } from "../motion";

export interface SelectOption {
  value: string;
  label: string;
  /** Pastille de couleur (catégories). */
  color?: string;
  /** Précision affichée en gris après le libellé. */
  hint?: string;
}

interface Props {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  /** Nom accessible, aussi titre de la feuille sur mobile. */
  label: string;
  size?: "sm" | "md";
  className?: string;
}

interface Place {
  left: number;
  width: number;
  maxHeight: number;
  top?: number;
  bottom?: number;
  up: boolean;
}

const GAP = 6;
const EDGE = 8;

/** Sélecteur maison : liste flottante sur ordinateur, feuille en bas d'écran sur mobile. */
export function Select({ value, options, onChange, label, size = "md", className }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState<Place | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const id = useId();
  const sheet = useMediaQuery("(max-width: 640px)");

  const selected = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const current = options[selected];

  const show = () => {
    setActive(selected);
    setPlace(null);
    setOpen(true);
  };
  const close = useCallback((refocus = true) => {
    setOpen(false);
    if (refocus) trigger.current?.focus({ preventScroll: true });
  }, []);
  const pick = (i: number) => {
    if (options[i].value !== value) onChange(options[i].value);
    close();
  };

  /* position de la liste flottante */
  useLayoutEffect(() => {
    if (!open || sheet) return;
    const compute = () => {
      const btn = trigger.current;
      const list = listRef.current;
      if (!btn) return;
      const r = btn.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const vh = innerHeight;
      const width = Math.min(Math.max(r.width, 208), vw - 2 * EDGE);
      const needed = list ? list.scrollHeight : 280;
      const below = vh - r.bottom - GAP - EDGE;
      const above = r.top - GAP - EDGE;
      const up = below < Math.min(needed, 240) && above > below;
      let left = r.left;
      if (left + width > vw - EDGE) left = r.right - width;
      left = Math.max(EDGE, left);
      setPlace({
        left,
        width,
        maxHeight: Math.min(320, up ? above : below),
        up,
        top: up ? undefined : r.bottom + GAP,
        bottom: up ? vh - r.top + GAP : undefined,
      });
    };
    compute();
    addEventListener("resize", compute);
    addEventListener("scroll", compute, true);
    return () => {
      removeEventListener("resize", compute);
      removeEventListener("scroll", compute, true);
    };
  }, [open, sheet]);

  /* focus sur la liste à l'ouverture, clic à l'extérieur pour fermer */
  useEffect(() => {
    if (!open) return;
    listRef.current?.focus({ preventScroll: true });
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (trigger.current?.contains(t) || listRef.current?.contains(t)) return;
      close(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open, close, sheet]);

  /* garde l'option active visible */
  useEffect(() => {
    if (!open) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-i="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [open, active, place]);

  const onTriggerKey = (e: ReactKeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      show();
    }
  };

  const onListKey = (e: ReactKeyboardEvent) => {
    const last = options.length - 1;
    const move = (i: number) => {
      e.preventDefault();
      setActive(Math.max(0, Math.min(last, i)));
    };
    switch (e.key) {
      case "ArrowDown":
        return move(active + 1);
      case "ArrowUp":
        return move(active - 1);
      case "Home":
      case "PageUp":
        return move(0);
      case "End":
      case "PageDown":
        return move(last);
      case "Enter":
      case " ":
        e.preventDefault();
        return pick(active);
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        return close();
      case "Tab":
        e.preventDefault();
        return close();
    }
    // saisie au clavier : saute à l'option qui commence par les lettres tapées
    if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const now = Date.now();
      const t = typed.current;
      t.text = (now - t.at > 700 ? "" : t.text) + e.key.toLowerCase();
      t.at = now;
      const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
      const start = t.text.length === 1 ? active + 1 : active;
      for (let k = 0; k < options.length; k++) {
        const i = (start + k) % options.length;
        if (norm(options[i].label).startsWith(norm(t.text))) {
          setActive(i);
          break;
        }
      }
    }
  };

  const listId = id + "-list";
  const optionsEl = options.map((o, i) => (
    <div
      key={o.value}
      id={`${id}-${i}`}
      data-i={i}
      role="option"
      aria-selected={i === selected}
      className={"opt" + (i === active ? " act" : "")}
      onPointerMove={() => i !== active && setActive(i)}
      onClick={() => pick(i)}
    >
      {o.color !== undefined && <i className="dot" style={{ background: o.color || "transparent" }} />}
      <span className="ol">
        {o.label}
        {o.hint && <span className="oh"> {o.hint}</span>}
      </span>
      {i === selected && <Check />}
    </div>
  ));

  const listProps = {
    ref: listRef,
    id: listId,
    role: "listbox",
    tabIndex: -1,
    "aria-label": label,
    "aria-activedescendant": `${id}-${active}`,
    onKeyDown: onListKey,
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={"sel " + size + (className ? " " + className : "")}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${label} : ${current?.label ?? ""}`}
        onClick={() => (open ? close() : show())}
        onKeyDown={onTriggerKey}
      >
        {current?.color && <i className="dot" style={{ background: current.color }} />}
        <span className="lab">
          {current?.label}
          {current?.hint && <span className="oh"> {current.hint}</span>}
        </span>
        <Chevron />
      </button>
      {createPortal(
        <AnimatePresence>
          {open &&
            (sheet ? (
              <div key="sheet">
                <m.div
                  className="scrim"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                />
                <m.div
                  className="sheet"
                  initial={{ y: "100%" }}
                  animate={{ y: 0 }}
                  exit={{ y: "100%" }}
                  transition={{ duration: 0.28, ease: EASE }}
                >
                  <div className="grab" aria-hidden="true" />
                  <div className="sheet-title">{label}</div>
                  <div className="opts" {...listProps}>
                    {optionsEl}
                  </div>
                </m.div>
              </div>
            ) : (
              <m.div
                key="pop"
                className="pop"
                {...listProps}
                style={{
                  left: place?.left ?? -9999,
                  top: place?.top,
                  bottom: place?.bottom,
                  width: place?.width,
                  maxHeight: place?.maxHeight,
                  transformOrigin: place?.up ? "50% 100%" : "50% 0",
                  pointerEvents: place ? undefined : "none",
                }}
                initial={{ opacity: 0, scale: 0.97, y: place?.up ? 4 : -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.1 } }}
                transition={{ duration: 0.16, ease: EASE }}
              >
                {optionsEl}
              </m.div>
            ))}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}

function Chevron() {
  return (
    <svg className="chev" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Check() {
  return (
    <svg className="ck" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
