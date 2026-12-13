/** Catégories SponsorBlock sautées : placements payés, autopromo, rappels « abonne-toi ». */
const CATEGORIES = ["sponsor", "selfpromo", "interaction"];

/**
 * Passages à sauter (en secondes). On n'envoie que le début de l'empreinte de l'ID (4 caractères),
 * la liste est filtrée ici : SponsorBlock ne sait pas quelle vidéo tu regardes.
 */
export async function sponsorSegments(id: string, signal: AbortSignal): Promise<[number, number][]> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id));
  const prefix = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 4);
  const res = await fetch(
    `https://sponsor.ajay.app/api/skipSegments/${prefix}?categories=${encodeURIComponent(JSON.stringify(CATEGORIES))}`,
    { signal },
  );
  if (!res.ok) return [];
  const list = (await res.json()) as { videoID: string; segments: { segment: [number, number]; actionType: string }[] }[];
  return (list.find((v) => v.videoID === id)?.segments ?? []).filter((s) => s.actionType === "skip").map((s) => s.segment);
}
