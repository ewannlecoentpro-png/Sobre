import { useCallback, useState } from "react";
import { KEYS, store } from "../lib/storage";
import type { Video } from "../lib/youtube";

export type SavedVideo = Video & { savedAt: number };

const SEEN_TTL = 60 * 864e5; // on oublie les vidéos vues il y a plus de 60 jours

function loadSeen(): Record<string, number> {
  const raw = store.get<Record<string, number>>(KEYS.seen, {});
  const limit = Date.now() - SEEN_TTL;
  const out: Record<string, number> = {};
  for (const [id, t] of Object.entries(raw)) if (t > limit) out[id] = t;
  return out;
}

/** Vidéos vues et liste « à voir plus tard », gardées sur l'appareil. */
export function useLibrary() {
  const [seen, setSeen] = useState(loadSeen);
  const [later, setLater] = useState<SavedVideo[]>(() => store.get(KEYS.later, []));

  const setSeenState = useCallback((id: string, value: boolean) => {
    setSeen((prev) => {
      if (!!prev[id] === value) return prev;
      const next = { ...prev };
      if (value) next[id] = Date.now();
      else delete next[id];
      store.set(KEYS.seen, next);
      return next;
    });
  }, []);

  const toggleLater = useCallback((video: Video) => {
    setLater((prev) => {
      const exists = prev.some((v) => v.id === video.id);
      const next = exists
        ? prev.filter((v) => v.id !== video.id)
        : [{ id: video.id, title: video.title, ch: video.ch, chId: video.chId, date: video.date, dur: video.dur, auto: video.auto, savedAt: Date.now() }, ...prev];
      store.set(KEYS.later, next);
      return next;
    });
  }, []);

  return { seen, later, setSeenState, toggleLater };
}
