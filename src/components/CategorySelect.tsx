import { useMemo } from "react";
import { CAT, CATEGORIES } from "../lib/categories";
import { Select, type SelectOption } from "./Select";

interface Props {
  value: string | undefined;
  onChange: (value: string) => void;
  /** Catégorie détectée automatiquement, affichée dans l'option « Auto ». */
  auto?: string;
  size?: "sm" | "md";
}

export function CategorySelect({ value, onChange, auto, size }: Props) {
  const autoLabel = auto ? CAT[auto]?.label : undefined;
  const options = useMemo<SelectOption[]>(
    () => [
      { value: "", label: "Auto", hint: autoLabel ? `· ${autoLabel}` : undefined, color: "" },
      ...CATEGORIES.map((c) => ({ value: c.id, label: c.label, color: c.color })),
    ],
    [autoLabel],
  );
  return (
    <Select
      value={value || ""}
      options={options}
      onChange={onChange}
      label="Catégorie de la chaîne"
      size={size}
      className="cat"
    />
  );
}
