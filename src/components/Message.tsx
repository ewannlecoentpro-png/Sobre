import { m } from "motion/react";
import type { ReactNode } from "react";

/** Message centré dans la liste (connexion, erreur, liste vide…). */
export function Message({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <m.div className="center" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
      <h2>{title}</h2>
      {children}
    </m.div>
  );
}
