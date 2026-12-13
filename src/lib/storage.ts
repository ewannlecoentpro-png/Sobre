export const KEYS = {
  auth: "sobre_auth",
  set: "sobre_settings",
  feed: "sobre_feed2",
  reco: "sobre_reco2",
  /** Mémoire du chargement : état des chaînes et détails des vidéos déjà connues. */
  chan: "sobre_chan",
  vinfo: "sobre_vinfo",
  chcat: "sobre_chcat",
  seen: "sobre_seen",
  later: "sobre_later",
} as const;

export const store = {
  get<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* stockage plein ou bloqué */
    }
  },
  del(key: string) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignoré */
    }
  },
};

// anciennes clés du flux implicite (jeton dans le navigateur), plus utilisées
for (const old of ["sobre_client", "sobre_token"]) store.del(old);

export function resetAll() {
  for (const key of Object.values(KEYS)) store.del(key);
  location.reload();
}
