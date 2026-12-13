import { m } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import { overlayMotion, tap } from "../motion";

/**
 * Écran plein (lecteur, réglages) avec bouton retour.
 * Le focus entre dans l'écran à l'ouverture et revient d'où il venait à la fermeture ;
 * le reste de la page est rendu inerte par App (le Tab ne peut pas en sortir).
 *
 * `head` : en-tête compact (lecteur) — bouton retour rond à gauche, contenu à droite.
 * `open` : écran toujours monté, simplement masqué quand il est fermé (le lecteur garde ainsi son
 * iframe YouTube démarrée). Sans `open`, l'écran est monté/démonté par AnimatePresence.
 */
export function Overlay({
  onClose,
  narrow,
  label,
  head,
  open = true,
  children,
}: {
  onClose: () => void;
  narrow?: boolean;
  label: string;
  head?: ReactNode;
  open?: boolean;
  children: ReactNode;
}) {
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    // l'écran masqué redevient visible au début de l'animation : on réessaie quelques images
    let r = 0;
    let tries = 0;
    const focus = () => {
      back.current?.focus({ preventScroll: true });
      if (document.activeElement !== back.current && ++tries < 10) r = requestAnimationFrame(focus);
    };
    focus();
    return () => {
      cancelAnimationFrame(r);
      previous?.focus?.({ preventScroll: true });
    };
  }, [open]);

  return (
    <m.div
      className={"overlay" + (narrow ? " narrow" : "") + (head ? " compact" : "")}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      aria-hidden={!open || undefined}
      inert={!open}
      {...overlayMotion}
      initial={open ? overlayMotion.initial : false}
      animate={
        open
          ? { ...overlayMotion.animate, visibility: "visible" }
          : { ...overlayMotion.exit, transitionEnd: { visibility: "hidden" } }
      }
      style={open ? undefined : { pointerEvents: "none" }}
    >
      <div className="ovh">
        {head ? (
          <>
            <m.button ref={back} className="back round" whileTap={tap} onClick={onClose} aria-label="Retour">
              ←
            </m.button>
            <div className="ovh-main">{head}</div>
          </>
        ) : (
          <m.button ref={back} className="back" whileTap={tap} onClick={onClose}>
            ← Retour
          </m.button>
        )}
      </div>
      {children}
    </m.div>
  );
}
