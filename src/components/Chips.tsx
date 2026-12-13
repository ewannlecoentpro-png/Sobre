import { m } from "motion/react";
import { CATEGORIES } from "../lib/categories";
import { spring, tap } from "../motion";

const FILTERS = [{ id: "all", label: "Tout", color: "" }, ...CATEGORIES];

interface Props {
  value: string;
  counts: Record<string, number>;
  onChange: (id: string) => void;
}

export function Chips({ value, counts, onChange }: Props) {
  return (
    <div className="chips">
      {FILTERS.map((c) => (
        <m.button
          key={c.id}
          whileTap={tap}
          className={"chip" + (value === c.id ? " on" : "")}
          aria-pressed={value === c.id}
          onClick={() => onChange(c.id)}
        >
          {value === c.id && <m.i className="chipbg" layoutId="chipbg" transition={spring} />}
          {c.color && <i className="dot" style={{ background: c.color }} />}
          <span>{c.label}</span>
          <span className="n">{counts[c.id] || 0}</span>
        </m.button>
      ))}
    </div>
  );
}
