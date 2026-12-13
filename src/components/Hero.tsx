import { m } from "motion/react";
import type { ReactNode } from "react";
import { EASE } from "../motion";

const heroIn = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.16, ease: EASE } };

/** Grand titre ; `animKey` relance l'apparition quand le contexte change. */
export function Hero({ animKey, title, subtitle }: { animKey: string; title: ReactNode; subtitle: string }) {
  return (
    <section className="hero">
      <m.h1 key={animKey} {...heroIn}>
        {title}
      </m.h1>
      <p>{subtitle}</p>
    </section>
  );
}
