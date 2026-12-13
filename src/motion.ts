import type { Transition, Variants } from "motion/react";

/** Les fonctions d'animation (dont layoutId) sont chargées après le premier rendu. */
export const loadFeatures = () => import("./motionFeatures").then((m) => m.default);

export const EASE = [0.2, 0.7, 0.2, 1] as const;

export const spring: Transition = { type: "spring", stiffness: 440, damping: 36 };
export const tap = { scale: 0.96 };
export const tapRound = { scale: 0.88 };

/**
 * Changement de page : la nouvelle page remplace l'ancienne tout de suite (pas de sortie à attendre,
 * pas de cascade), déjà lisible, avec un court glissement dans le sens de navigation.
 */
export const pageVariants: Variants = {
  enter: (dir: number) => ({ opacity: 0.55, x: dir * 14 }),
  center: { opacity: 1, x: 0, transition: { duration: 0.09, ease: EASE } },
};

export const overlayMotion = {
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: 16 },
  transition: { duration: 0.14, ease: EASE },
} as const;
