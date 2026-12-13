import { useLayoutEffect, useState, type RefObject } from "react";

const rowHeight = () =>
  parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--row-h")) || 72;

/** Nombre de lignes (hauteur --row-h) qui tiennent dans l'élément, recalculé au redimensionnement. */
export function usePageSize(ref: RefObject<HTMLElement | null>, fallback = 6) {
  const [size, setSize] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize(Math.max(2, Math.floor(el.clientHeight / rowHeight())));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      removeEventListener("resize", measure);
    };
  }, [ref]);
  return size;
}
