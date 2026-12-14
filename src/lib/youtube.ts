import { classify, type CatId } from "./categories";
import { parseIsoDuration } from "./format";
import { KEYS, store } from "./storage";

const API = "https://www.googleapis.com/youtube/v3/";
const FEED_TTL = 3 * 36e5; // 3 h
const DAY = 864e5;

export interface Settings {
  days: number;
  lang: string;
  /** Masque les vidéos déjà ouvertes (abonnements et suggestions). */
  hideSeen?: boolean;
  /** Saute les passages sponsorisés via SponsorBlock (défaut : oui). */
  skipSponsors?: boolean;
  /** auto : suit le thème du système. */
  theme?: "auto" | "light" | "dark";
}

export interface Video {
  id: string;
  title: string;
  ch: string;
  chId: string;
  date: string;
  dur: number;
  auto: CatId;
}

export interface Sub {
  id: string;
  title: string;
}

export interface Feed {
  t: number;
  days: number;
  subs: Sub[];
  items: Video[];
}

export interface Reco {
  t: number;
  day: string;
  lang: string;
  items: Video[];
}

/** Session expirée ou absente : l'interface repasse sur l'écran de connexion. */
export class AuthError extends Error {}

interface ApiError extends Error {
  status?: number;
  reason?: string;
}

/* ---------- authentification (via le backend, server/api.ts) ---------- */
// Le jeton de renouvellement reste sur le serveur ; ici on ne garde le jeton d'accès qu'en mémoire.

export interface AuthState {
  /** Le serveur a GOOGLE_CLIENT_ID et GOOGLE_CLIENT_SECRET. */
  configured: boolean;
  signedIn: boolean;
  /** URI de redirection à déclarer dans Google Cloud. */
  redirectUri: string;
}

const H = { "X-Sobre": "1" };

export async function fetchSession(): Promise<AuthState> {
  const res = await fetch("/api/auth/session", { headers: H, cache: "no-store" });
  if (!res.ok || !res.headers.get("content-type")?.includes("json")) throw new Error("Backend injoignable");
  return res.json();
}

let cached: { v: string; exp: number } | null = null;
let inflight: Promise<string> | null = null;

/** Jeton d'accès valide ; le backend le renouvelle tout seul. AuthError si la session n'existe plus. */
export function accessToken(force = false): Promise<string> {
  if (!force && cached && cached.exp - Date.now() > 60_000) return Promise.resolve(cached.v);
  inflight ??= fetch("/api/auth/token", { headers: H, cache: "no-store" })
    .then(async (res) => {
      if (res.status === 401) throw new AuthError();
      if (!res.ok) {
        const err: ApiError = new Error("Le serveur Sobre ne répond pas correctement (" + res.status + ")");
        err.status = res.status;
        throw err;
      }
      const t = (await res.json()) as { token: string; exp: number };
      cached = { v: t.token, exp: t.exp };
      return t.token;
    })
    .finally(() => (inflight = null));
  return inflight;
}

export function login() {
  location.href = "/api/auth/login";
}

export async function logout() {
  cached = null;
  await fetch("/api/auth/logout", { method: "POST", headers: H }).catch(() => {});
}

/** Lit l'erreur de connexion renvoyée par le backend (?auth_error=…), une seule fois, au chargement. */
export function consumeAuthRedirect(): string {
  const p = new URLSearchParams(location.search);
  const err = p.get("auth_error");
  if (err == null) return "";
  history.replaceState(null, "", location.pathname);
  return err;
}

/* ---------- API ---------- */

async function api<T = any>(
  path: string,
  params: Record<string, string | number>,
  retry = true,
  attempt = 0,
): Promise<T> {
  const token = await accessToken();
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  const res = await fetch(API + path + "?" + qs, {
    headers: { Authorization: "Bearer " + token },
  });
  if (res.status === 401) {
    // jeton refusé : on en redemande un neuf une fois, puis on abandonne
    if (retry) {
      await accessToken(true);
      return api(path, params, false);
    }
    throw new AuthError();
  }
  if (!res.ok) {
    const err: ApiError = new Error("Erreur " + res.status);
    err.status = res.status;
    try {
      const body = await res.json();
      err.message = body.error.message || err.message;
      err.reason = body.error.errors[0].reason;
    } catch {
      /* corps illisible */
    }
    // trop de requêtes d'un coup : on patiente un peu et on réessaie (2 fois au plus)
    if (attempt < 2 && (res.status === 429 || /rateLimitExceeded/i.test(err.reason || ""))) {
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1) + Math.random() * 400));
      return api(path, params, retry, attempt + 1);
    }
    throw err;
  }
  return res.json();
}

/** Limite le nombre d'appels simultanés ; les suivants attendent leur tour. */
function limiter(limit: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  return <R>(fn: () => Promise<R>): Promise<R> =>
    new Promise<R>((resolve, reject) => {
      const go = () => {
        active++;
        fn()
          .then(resolve, reject)
          .finally(() => {
            active--;
            queue.shift()?.();
          });
      };
      if (active < limit) go();
      else queue.push(go);
    });
}

// googleapis.com parle HTTP/2 : des dizaines de requêtes passent en parallèle sur une seule connexion
const slot = limiter(48);

interface VideoInfo {
  dur: number;
  live: string;
  title: string;
  ch: string;
  chId: string;
  date: string;
  auto: CatId;
}

/** Détails des vidéos, par lots de 50 lancés en parallèle. */
async function videoDetails(ids: string[]) {
  const out: Record<string, VideoInfo> = {};
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += 50) batches.push(ids.slice(i, i + 50));
  await Promise.all(
    batches.map((batch) =>
      slot(async () => {
        const r = await api("videos", {
          part: "contentDetails,snippet",
          id: batch.join(","),
          maxResults: 50,
          fields:
            "items(id,contentDetails/duration,snippet(title,channelTitle,channelId,publishedAt,tags,categoryId,liveBroadcastContent))",
        });
        for (const v of r.items || []) {
          const s = v.snippet;
          out[v.id] = {
            dur: parseIsoDuration(v.contentDetails.duration),
            live: s.liveBroadcastContent,
            title: s.title,
            ch: s.channelTitle,
            chId: s.channelId,
            date: s.publishedAt,
            auto: classify(s.title, s.channelTitle, s.tags, s.categoryId),
          };
        }
      }),
    ),
  );
  return out;
}

/** Abonnements, page par page (chaque page donne le jeton de la suivante) ; `onPage` dès qu'une page arrive. */
async function subscriptions(onPage?: (page: Sub[]) => void): Promise<Sub[]> {
  const subs: Sub[] = [];
  let pageToken = "";
  do {
    const params: Record<string, string | number> = {
      part: "snippet",
      mine: "true",
      maxResults: 50,
      order: "alphabetical",
      fields: "nextPageToken,items/snippet(title,resourceId/channelId)",
    };
    if (pageToken) params.pageToken = pageToken;
    const r = await api("subscriptions", params);
    const page: Sub[] = (r.items || []).map((it: any) => ({ id: it.snippet.resourceId.channelId, title: it.snippet.title }));
    subs.push(...page);
    onPage?.(page);
    pageToken = r.nextPageToken || "";
  } while (pageToken);
  return subs;
}

interface Upload {
  id: string;
  /** true si lu depuis la playlist complète (Shorts possibles). */
  fb: boolean;
  date: string;
}

/** Ce qu'on retient d'une chaîne d'un chargement à l'autre, pour ne pas refaire les appels inutiles. */
interface ChannelMemo {
  /** Pas de playlist « vidéos longues » (UULF) : on lit directement la playlist complète (UU). */
  fb?: 1;
  /** Date (ms) de sa vidéo la plus récente ; 0 si aucune. */
  last?: number;
  /** Dernière vérification (ms). */
  t?: number;
}

const DORMANT_AFTER = 45 * DAY; // rien publié depuis 45 jours : chaîne « endormie »
const DORMANT_RECHECK = 12 * 36e5; // revérifiée toutes les 12 h seulement

const isFatal = (e: unknown) => e instanceof AuthError || (e as ApiError).reason === "quotaExceeded";

/** 5 dernières vidéos longues d'une chaîne (playlist UULF), sinon toutes les vidéos (UU). */
async function latestUploads(sub: Sub, memo: ChannelMemo): Promise<Upload[]> {
  const read = async (prefix: string, fb: boolean) => {
    const r = await slot(() =>
      api("playlistItems", {
        part: "contentDetails,snippet",
        maxResults: 5,
        playlistId: prefix + sub.id.slice(2),
        fields: "items(contentDetails(videoId,videoPublishedAt),snippet/publishedAt)",
      }),
    );
    return (r.items || []).map((it: any) => ({
      id: it.contentDetails.videoId,
      fb,
      date: it.contentDetails.videoPublishedAt || it.snippet?.publishedAt,
    }));
  };
  const fallback = async () => {
    try {
      return await read("UU", true);
    } catch (e) {
      if (isFatal(e)) throw e;
      return [];
    }
  };
  if (memo.fb) return fallback();
  try {
    return await read("UULF", false);
  } catch (e) {
    if (isFatal(e)) throw e;
    if ((e as ApiError).status === 404) memo.fb = 1; // retenu : plus de double appel la prochaine fois
    return fallback();
  }
}

/** Un lot de vidéos d'une chaîne ; `next` (vide à la fin) se repasse tel quel pour le lot suivant. */
export interface ChannelPage {
  items: Video[];
  next: string;
}

/**
 * Vidéos d'une chaîne, de la plus récente à la plus ancienne, par lots de 50 (2 unités de quota par lot).
 * Sert à remonter dans les archives d'un abonnement, au-delà de la période du flux.
 */
export async function loadChannelVideos(sub: Sub, pageToken = ""): Promise<ChannelPage> {
  const memos = store.get<Record<string, ChannelMemo>>(KEYS.chan, {});
  // le jeton de page n'est valable que pour sa playlist : on le garde avec son préfixe (« UULF:jeton »)
  const cut = pageToken.indexOf(":");
  let prefix = cut > 0 ? pageToken.slice(0, cut) : memos[sub.id]?.fb ? "UU" : "UULF";
  let token = cut > 0 ? pageToken.slice(cut + 1) : "";

  const read = () => {
    const params: Record<string, string | number> = {
      part: "contentDetails,snippet",
      maxResults: 50,
      playlistId: prefix + sub.id.slice(2),
      fields: "nextPageToken,items(contentDetails(videoId,videoPublishedAt),snippet/publishedAt)",
    };
    if (token) params.pageToken = token;
    return slot(() => api("playlistItems", params));
  };

  const items: Video[] = [];
  // un lot peut ne contenir que des Shorts ou des directs : on avance alors d'un lot (4 au plus par appel)
  for (let turn = 0; turn < 4 && !items.length; turn++) {
    let r: any;
    try {
      r = await read();
    } catch (e) {
      if ((e as ApiError).status !== 404) throw e;
      if (prefix === "UU" || token) return { items, next: "" }; // chaîne sans vidéo publique
      // pas de playlist « vidéos longues » : on lit la playlist complète, et on le retient
      prefix = "UU";
      const all = store.get<Record<string, ChannelMemo>>(KEYS.chan, {});
      (all[sub.id] ??= {}).fb = 1;
      store.set(KEYS.chan, all);
      try {
        r = await read();
      } catch (e2) {
        if ((e2 as ApiError).status !== 404) throw e2;
        return { items, next: "" };
      }
    }
    const ups: { id: string; date: string }[] = (r.items || [])
      .map((it: any) => ({
        id: it.contentDetails?.videoId,
        date: it.contentDetails?.videoPublishedAt || it.snippet?.publishedAt,
      }))
      .filter((u: { id?: string }) => !!u.id);
    const info = await videoDetails(ups.map((u) => u.id));
    for (const u of ups) {
      const d = info[u.id]; // absente : vidéo privée ou supprimée
      if (!d || d.live !== "none" || d.dur === 0 || (prefix === "UU" && d.dur <= 180)) continue;
      items.push({ ...toVideo(u.id, d), date: u.date || d.date });
    }
    token = r.nextPageToken || "";
    if (!token) break;
  }
  return { items, next: token && items.length ? prefix + ":" + token : "" };
}

const toVideo =(id: string, d: VideoInfo): Video => ({
  id,
  title: d.title,
  ch: d.ch,
  chId: d.chId,
  date: d.date,
  dur: d.dur,
  auto: d.auto,
});

/**
 * Vidéos récentes des abonnements. Pour aller vite :
 * - les chaînes sont interrogées en parallèle, dès que la liste d'abonnements arrive (page par page),
 *   ou tout de suite depuis la liste gardée du chargement précédent ;
 * - une chaîne sans vidéo depuis 45 jours n'est revérifiée que toutes les 12 h ;
 * - les détails d'une vidéo déjà connue ne sont pas redemandés ; ceux des nouvelles sont demandés
 *   au fil de l'eau, sans attendre la dernière chaîne.
 */
export async function loadFeed(
  settings: Settings,
  force: boolean,
  onProgress?: (p: number) => void,
): Promise<Feed> {
  const cached = store.get<Feed | null>(KEYS.feed, null);
  if (!force && cached && cached.days === settings.days && Date.now() - cached.t < FEED_TTL) return cached;

  const now = Date.now();
  const memos = store.get<Record<string, ChannelMemo>>(KEYS.chan, {});
  const known = store.get<Record<string, VideoInfo>>(KEYS.vinfo, {});
  const lists = new Map<string, Promise<Upload[]>>();
  let done = 0;
  let total = 0;
  const since = now - settings.days * DAY;
  const isRecent = (u: Upload) => !!u.id && !!u.date && Date.parse(u.date) >= since;

  // détails des nouvelles vidéos : demandés par paquets dès qu'une chaîne répond
  const info: Record<string, VideoInfo> = {};
  const asked = new Set<string>();
  const jobs: Promise<void>[] = [];
  let batch: string[] = [];
  let timer = 0;
  const flush = () => {
    clearTimeout(timer);
    timer = 0;
    if (!batch.length) return;
    const job = videoDetails(batch).then((r) => void Object.assign(info, r));
    job.catch(() => {}); // relevée plus bas par Promise.all
    jobs.push(job);
    batch = [];
  };
  const wantDetails = (ups: Upload[]) => {
    for (const u of ups)
      if (isRecent(u) && !known[u.id] && !asked.has(u.id)) {
        asked.add(u.id);
        batch.push(u.id);
      }
    if (batch.length >= 50) flush();
    else if (batch.length && !timer) timer = window.setTimeout(flush, 60);
  };

  const fetchChannel = (sub: Sub) => {
    if (lists.has(sub.id)) return;
    const memo = (memos[sub.id] ??= {});
    if (memo.t && memo.last !== undefined && now - memo.last > DORMANT_AFTER && now - memo.t < DORMANT_RECHECK) {
      lists.set(sub.id, Promise.resolve([])); // endormie et vérifiée récemment : rien à lire
      return;
    }
    total++;
    const p = latestUploads(sub, memo).then((ups) => {
      memo.last = Math.max(0, ...ups.map((u) => Date.parse(u.date) || 0));
      memo.t = now;
      onProgress?.(++done / total);
      wantDetails(ups);
      return ups;
    });
    p.catch(() => {}); // l'erreur est relevée plus bas par Promise.all ; ici on évite juste le rejet orphelin
    lists.set(sub.id, p);
  };

  // chaînes déjà connues : interrogées sans attendre la liste d'abonnements (rafraîchie en parallèle)
  for (const sub of cached?.subs ?? []) fetchChannel(sub);
  const subs = await subscriptions((page) => page.forEach(fetchChannel));
  const uploads = (await Promise.all(subs.map((s) => lists.get(s.id)!))).flat();

  const recent = uploads.filter(isRecent);
  flush();
  await Promise.all(jobs);

  const items: Video[] = [];
  const keep: Record<string, VideoInfo> = {};
  for (const u of recent) {
    const d = info[u.id] ?? known[u.id];
    if (!d) continue;
    // un direct ou une première peut devenir une vidéo normale : on ne retient que les vidéos terminées
    if (d.live === "none") keep[u.id] = d;
    if (d.live !== "none" || d.dur === 0 || (u.fb && d.dur <= 180)) continue;
    items.push({ ...toVideo(u.id, d), date: u.date });
  }
  items.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));

  const ids = new Set(subs.map((s) => s.id));
  for (const id of Object.keys(memos)) if (!ids.has(id)) delete memos[id]; // désabonné
  store.set(KEYS.chan, memos);
  store.set(KEYS.vinfo, keep);

  const feed: Feed = { t: Date.now(), days: settings.days, subs, items };
  store.set(KEYS.feed, feed);
  return feed;
}

/** 10 suggestions du jour, hors abonnements, d'après les thèmes dominants des chaînes suivies. */
export async function loadReco(settings: Settings, force: boolean): Promise<Reco> {
  const today = new Date().toISOString().slice(0, 10);
  const cached = store.get<Reco | null>(KEYS.reco, null);
  if (!force && cached && cached.day === today && cached.lang === settings.lang) return cached;

  const subIds = (await loadFeed(settings, false)).subs.map((s) => s.id);
  const topicCount: Record<string, number> = {};
  const groups: string[][] = [];
  for (let i = 0; i < subIds.length; i += 50) groups.push(subIds.slice(i, i + 50));
  const channelPages = await Promise.all(
    groups.map((ids) =>
      slot(() =>
        api("channels", { part: "topicDetails", id: ids.join(","), maxResults: 50, fields: "items/topicDetails/topicIds" }),
      ),
    ),
  );
  for (const r of channelPages)
    for (const ch of r.items || [])
      for (const t of ch.topicDetails?.topicIds || []) topicCount[t] = (topicCount[t] || 0) + 1;
  const topics = Object.keys(topicCount)
    .sort((a, b) => topicCount[b] - topicCount[a])
    .slice(0, 3);

  const subbed = new Set(subIds);
  const after = new Date(Date.now() - 14 * DAY).toISOString();
  // les recherches (2 par thème) partent toutes en même temps
  const perTopic: string[][] = await Promise.all(
    topics.map(async (topicId) => {
      const results = await Promise.all(
        ["medium", "long"].map((videoDuration) => {
          const params: Record<string, string | number> = {
            part: "snippet",
            type: "video",
            topicId,
            videoDuration,
            order: "viewCount",
            publishedAfter: after,
            maxResults: 15,
            safeSearch: "moderate",
            fields: "items(id/videoId,snippet/channelId)",
          };
          if (settings.lang) params.relevanceLanguage = settings.lang;
          return slot(() => api("search", params));
        }),
      );
      const ids: string[] = [];
      for (const r of results)
        for (const it of r.items || [])
          if (it.id?.videoId && !subbed.has(it.snippet.channelId)) ids.push(it.id.videoId);
      return ids;
    }),
  );

  // entrelace les thèmes pour varier
  const mixed: string[] = [];
  for (let i = 0; i < 30; i++) for (const ids of perTopic) if (ids[i]) mixed.push(ids[i]);
  const unique = [...new Set(mixed)];
  const info = await videoDetails(unique);

  const items: Video[] = [];
  const seenChannels = new Set<string>();
  for (const id of unique) {
    const d = info[id];
    if (!d || d.live !== "none" || d.dur <= 180 || seenChannels.has(d.chId)) continue;
    seenChannels.add(d.chId);
    items.push(toVideo(id, d));
    if (items.length >= 10) break;
  }

  const reco: Reco = { t: Date.now(), day: today, lang: settings.lang, items };
  store.set(KEYS.reco, reco);
  return reco;
}

export function embedUrl(id: string) {
  // youtube.com (et non youtube-nocookie.com) : le lecteur voit ta session Google du navigateur,
  // ce qui évite la page « Sign in to confirm you're not a bot ».
  return "https://www.youtube.com/embed/" + encodeURIComponent(id) + "?autoplay=1&rel=0&enablejsapi=1&origin=" + encodeURIComponent(location.origin);
}
