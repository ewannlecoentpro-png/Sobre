const EMOJI = /[\p{Extended_Pictographic}️‍]/gu;
const NOT_LETTER = /[^\p{L}]/gu;
const NOT_UPPER = /[^\p{Lu}]/gu;

/** Titre « sobre » : sans emoji, sans !!!, sans MAJUSCULES criardes. */
export function cleanTitle(raw: string): string {
  let s = String(raw)
    .replace(EMOJI, "")
    .replace(/([!?])[!?]+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  const letters = s.replace(NOT_LETTER, "");
  if (letters.length > 8 && letters.replace(NOT_UPPER, "").length / letters.length > 0.6) {
    s = s.charAt(0) + s.slice(1).toLowerCase();
  }
  return s || "(sans titre)";
}

export function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h ? `${h} h ${String(m).padStart(2, "0")}` : `${Math.max(m, 1)} min`;
}

export function timeAgo(ts: number): string {
  const h = Math.floor((Date.now() - ts) / 36e5);
  if (h < 1) return "à l'instant";
  if (h < 24) return `il y a ${h} h`;
  const d = Math.floor(h / 24);
  if (d < 60) return `il y a ${d} j`;
  if (d < 730) return `il y a ${Math.floor(d / 30.44)} mois`;
  return `il y a ${Math.floor(d / 365.25)} ans`;
}

export function parseIsoDuration(iso: string | undefined): number {
  const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || "");
  return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0;
}
