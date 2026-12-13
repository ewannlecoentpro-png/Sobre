import { m } from "motion/react";
import { useId } from "react";
import { spring } from "../motion";

interface Props<T extends string> {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}

/** Choix exclusif court (2 à 4 options), pastille qui glisse sous l'option active. */
export function Segmented<T extends string>({ value, options, onChange, label }: Props<T>) {
  const id = useId();
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={"seg-opt" + (value === o.value ? " on" : "")}
          onClick={() => onChange(o.value)}
        >
          {value === o.value && <m.i className="seg-bg" layoutId={id + "seg"} transition={spring} />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}
