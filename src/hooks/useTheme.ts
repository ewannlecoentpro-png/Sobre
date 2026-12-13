import { useLayoutEffect } from "react";
import { useMediaQuery } from "./useMediaQuery";

export type ThemePref = "auto" | "light" | "dark";
export type Theme = "light" | "dark";

/** Couleur de la barre du navigateur / de la PWA, par thème. */
const BAR: Record<Theme, string> = { dark: "#180a15", light: "#fbf1ec" };

/** Applique le thème choisi ; « auto » suit le réglage clair/sombre du téléphone ou de l'ordinateur. */
export function useTheme(pref: ThemePref | undefined): Theme {
  const systemDark = useMediaQuery("(prefers-color-scheme: dark)");
  const theme: Theme = pref === "light" || pref === "dark" ? pref : systemDark ? "dark" : "light";
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", BAR[theme]));
  }, [theme]);
  return theme;
}
