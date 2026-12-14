import { m } from "motion/react";
import { useRef, type KeyboardEvent } from "react";
import { spring, tap } from "../motion";

export type Tab = "subs" | "chan" | "reco" | "later";

const TABS: [Tab, string][] = [
  ["subs", "Abonnements"],
  ["chan", "Chaînes"],
  ["reco", "Suggestions"],
  ["later", "Plus tard"],
];

interface Props {
  showTabs: boolean;
  tab: Tab;
  onTab: (t: Tab) => void;
  laterCount: number;
  onSettings?: () => void;
}

export function Header({ showTabs, tab, onTab, laterCount, onSettings }: Props) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  // flèches gauche/droite, Début/Fin : passe d'un onglet à l'autre (motif « tablist »)
  const onKey = (e: KeyboardEvent) => {
    const i = TABS.findIndex(([id]) => id === tab);
    const next =
      e.key === "ArrowRight" ? (i + 1) % TABS.length
      : e.key === "ArrowLeft" ? (i - 1 + TABS.length) % TABS.length
      : e.key === "Home" ? 0
      : e.key === "End" ? TABS.length - 1
      : -1;
    if (next < 0) return;
    e.preventDefault();
    onTab(TABS[next][0]);
    refs.current[next]?.focus();
  };

  return (
    <header className="top">
      <div className="brand">Sobre</div>
      {showTabs && (
        <nav className="tabs" role="tablist" aria-label="Listes" onKeyDown={onKey}>
          {TABS.map(([id, label], i) => (
            <button
              key={id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              role="tab"
              aria-selected={tab === id}
              tabIndex={tab === id ? 0 : -1}
              className={"tab" + (tab === id ? " on" : "")}
              onClick={() => onTab(id)}
            >
              {tab === id && <m.i className="tabbg" layoutId="tabbg" transition={spring} />}
              <span>
                {label}
                {id === "later" && laterCount > 0 && <span className="tab-n">{laterCount}</span>}
              </span>
            </button>
          ))}
        </nav>
      )}
      {onSettings && (
        <m.button className="ghost" whileTap={tap} onClick={onSettings}>
          Réglages
        </m.button>
      )}
    </header>
  );
}
