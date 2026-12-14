import { AnimatePresence, LazyMotion, m, MotionConfig } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type TouchEvent } from "react";
import { Chips } from "./components/Chips";
import { Footer } from "./components/Footer";
import { Header, type Tab } from "./components/Header";
import { Hero } from "./components/Hero";
import { Message } from "./components/Message";
import { Player } from "./components/Player";
import { SettingsPanel } from "./components/SettingsPanel";
import { Setup } from "./components/Setup";
import { ChannelPage, Skeleton, VideoPage, type ListVideo } from "./components/VideoList";
import { useLibrary } from "./hooks/useLibrary";
import { useOnline } from "./hooks/useOnline";
import { usePageSize } from "./hooks/usePageSize";
import { useTheme } from "./hooks/useTheme";
import { CAT } from "./lib/categories";
import { describeError } from "./lib/errors";
import { timeAgo } from "./lib/format";
import { KEYS, store } from "./lib/storage";
import {
  AuthError,
  consumeAuthRedirect,
  fetchSession,
  loadChannelVideos,
  loadFeed,
  loadReco,
  login,
  logout,
  type AuthState,
  type Feed,
  type Reco,
  type Settings,
  type Sub,
  type Video,
} from "./lib/youtube";
import { loadFeatures, tap } from "./motion";

/** Erreur éventuelle renvoyée par Google au retour de connexion (lue une seule fois). */
const AUTH_ERROR = consumeAuthRedirect();

/** Entrées d'historique : « p » lecteur, « s » réglages (écrans pleins), « c » chaîne ouverte. */
const isOverlayState = (s: unknown) => {
  const k = (s as { sobre?: string } | null)?.sobre;
  return k === "p" || k === "s";
};
/** Chaîne ouverte avant un rechargement de la page (gardée dans l'entrée d'historique). */
const channelFromHistory = (): Sub | null => (history.state?.sobre === "c" ? (history.state.sub as Sub) : null);

/** Comparaison souple pour la recherche : sans majuscules ni accents. */
const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

interface ChannelVideos {
  id: string;
  items: Video[];
  /** Jeton du lot suivant ; vide quand tout est chargé. */
  next: string;
}

const defaultSettings = (): Settings => ({
  days: 7,
  lang: (navigator.language || "fr").slice(0, 2),
  ...store.get<Partial<Settings>>(KEYS.set, {}),
});

export function App() {
  // dernier état connu (affichage immédiat), confirmé par le backend au démarrage
  const [auth, setAuthState] = useState<AuthState | null>(() => store.get(KEYS.auth, null));
  const [backendDown, setBackendDown] = useState(false);
  const [settings, setSettingsState] = useState(defaultSettings);
  const [overrides, setOverrides] = useState<Record<string, string>>(() => store.get(KEYS.chcat, {}));
  const [tab, setTab] = useState<Tab>(() => (channelFromHistory() ? "chan" : "subs"));
  // onglet « Chaînes » : chaîne ouverte (sinon la liste des abonnements), recherche, vidéos chargées par lots
  const [channel, setChannel] = useState<Sub | null>(channelFromHistory);
  const [chanQuery, setChanQuery] = useState("");
  const [chanVideos, setChanVideos] = useState<ChannelVideos | null>(null);
  const [chanLoading, setChanLoading] = useState(false);
  const [chanError, setChanError] = useState("");
  const [filter, setFilter] = useState("all");
  const [[page, direction], setPage] = useState<[number, number]>([0, 0]);
  const [feed, setFeed] = useState<Feed | null>(() => store.get(KEYS.feed, null));
  const [reco, setReco] = useState<Reco | null>(() => store.get(KEYS.reco, null));
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(AUTH_ERROR);
  const [playing, setPlaying] = useState<ListVideo | null>(null);
  // dernière vidéo ouverte : le lecteur reste monté (iframe YouTube déjà démarrée) entre deux vidéos
  const [lastVideo, setLastVideo] = useState<ListVideo | null>(null);
  // lecteur YouTube démarré en tâche de fond après l'affichage : le premier clic n'attend plus son chargement
  const [warm, setWarm] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  const busy = useRef(false);
  const pending = useRef(false);
  const channelRef = useRef(channel);
  channelRef.current = channel;
  const chanCache = useRef(new Map<string, Omit<ChannelVideos, "id">>()); // le temps de la visite
  const chanReq = useRef(0);
  const chanKey = useRef("");
  const chanListPage = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);
  const pageCount = useRef(1);
  const touchX = useRef<number | null>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const gradient = useRef<import("./lib/gradient").GradientHandle | null>(null);

  const perPage = usePageSize(listRef);
  const online = useOnline();
  const { seen, later, setSeenState, toggleLater } = useLibrary();
  const laterIds = useMemo(() => new Set(later.map((v) => v.id)), [later]);
  const theme = useTheme(settings.theme);
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const configured = !!auth?.configured;
  const signedIn = configured && !!auth?.signedIn;
  const ready = signedIn;

  const setAuth = useCallback((a: AuthState) => {
    setAuthState(a);
    store.set(KEYS.auth, a);
  }, []);
  const signOut = useCallback(() => {
    setAuthState((a) => {
      const next = a ? { ...a, signedIn: false } : a;
      store.set(KEYS.auth, next);
      return next;
    });
  }, []);

  useEffect(() => {
    fetchSession().then(
      (a) => {
        setBackendDown(false);
        setAuth(a);
      },
      () => setBackendDown(true),
    );
  }, [setAuth]);

  const setSettings = (s: Settings) => {
    setSettingsState(s);
    store.set(KEYS.set, s);
  };

  const setCat = useCallback(
    (channelId: string, cat: string) =>
      setOverrides((prev) => {
        const next = { ...prev };
        if (cat) next[channelId] = cat;
        else delete next[channelId];
        store.set(KEYS.chcat, next);
        return next;
      }),
    [],
  );

  /* ---------- fond animé (chargé une fois la page prête) ---------- */

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let dead = false;
    const start = () =>
      import("./lib/gradient").then((m) => {
        if (!dead && bgRef.current) gradient.current = m.mountGradient(bgRef.current, themeRef.current);
      });
    const hasIdle = "requestIdleCallback" in window;
    const idle = hasIdle ? requestIdleCallback(start, { timeout: 1500 }) : window.setTimeout(start, 200);
    return () => {
      dead = true;
      if (hasIdle) cancelIdleCallback(idle);
      else clearTimeout(idle);
      gradient.current?.destroy();
      gradient.current = null;
    };
  }, []);

  useEffect(() => {
    gradient.current?.setTheme(theme);
  }, [theme]);

  /* ---------- chargement ---------- */

  async function load(force: boolean) {
    if (!signedIn || tab === "later") return;
    if (busy.current) {
      pending.current = true; // relancé dès la fin du chargement en cours
      return;
    }
    busy.current = true;
    setLoading(true);
    setError("");
    setProgress(0);
    try {
      if (tab === "subs" || tab === "chan") {
        // l'onglet « Chaînes » lit la liste d'abonnements tenue à jour avec le flux
        setFeed(await loadFeed(settings, force, setProgress));
      } else {
        const r = await loadReco(settings, force);
        setFeed(store.get(KEYS.feed, null));
        setReco(r);
      }
      if (force) setPage([0, 0]);
    } catch (e) {
      if (e instanceof AuthError) signOut();
      else setError(describeError(e));
    }
    busy.current = false;
    setLoading(false);
    if (pending.current) {
      pending.current = false;
      setReloadTick((n) => n + 1);
    }
  }

  useEffect(() => {
    load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, signedIn, settings.days, settings.lang, reloadTick]);

  // retour dans l'app (onglet, PWA rouverte) ou retour du réseau : on recharge si le cache a expiré
  useEffect(() => {
    const wake = () => {
      if (!document.hidden && navigator.onLine) setReloadTick((n) => n + 1);
    };
    document.addEventListener("visibilitychange", wake);
    addEventListener("online", wake);
    return () => {
      document.removeEventListener("visibilitychange", wake);
      removeEventListener("online", wake);
    };
  }, []);

  /* ---------- vidéos d'une chaîne (onglet « Chaînes ») ---------- */

  /** Charge le lot suivant de la chaîne (ou repart du début avec `reset`). */
  const loadChannel = useCallback(
    async (sub: Sub, reset: boolean) => {
      const prev = reset ? undefined : chanCache.current.get(sub.id);
      if (prev && !prev.next) return;
      const key = sub.id + "|" + (prev?.next ?? "");
      if (chanKey.current === key) return; // ce lot est déjà demandé
      chanKey.current = key;
      const req = ++chanReq.current;
      setChanLoading(true);
      setChanError("");
      try {
        const r = await loadChannelVideos(sub, prev?.next);
        if (chanReq.current !== req) return; // une autre chaîne a été ouverte entre-temps
        const have = new Set(prev?.items.map((v) => v.id));
        const data = { items: [...(prev?.items ?? []), ...r.items.filter((v) => !have.has(v.id))], next: r.next };
        chanCache.current.set(sub.id, data);
        setChanVideos({ id: sub.id, ...data });
      } catch (e) {
        if (chanReq.current !== req) return;
        if (e instanceof AuthError) signOut();
        else setChanError(describeError(e));
      }
      chanKey.current = "";
      setChanLoading(false);
    },
    [signOut],
  );

  const channelId = tab === "chan" ? channel?.id : undefined;
  useEffect(() => {
    // changement de chaîne : la demande en cours (s'il y en a une) ne compte plus
    chanReq.current++;
    chanKey.current = "";
    setChanLoading(false);
    setChanError("");
    const sub = channelRef.current;
    if (!signedIn || !channelId || !sub) return;
    const kept = chanCache.current.get(channelId);
    if (kept) setChanVideos({ id: channelId, ...kept });
    else {
      setChanVideos(null);
      loadChannel(sub, false);
    }
  }, [signedIn, channelId, loadChannel]);

  /* ---------- liste ---------- */

  const inChannel = tab === "chan" && !!channel;
  const chanList = tab === "chan" && !channel;
  const source = tab === "subs" ? feed : tab === "reco" ? reco : null;
  const hideSeen = !!settings.hideSeen && tab !== "later" && tab !== "chan";
  // les catégories ne filtrent pas l'onglet « Chaînes »
  const activeFilter = tab === "chan" ? "all" : filter;
  const channelItems = inChannel && chanVideos?.id === channel!.id ? chanVideos.items : null;

  const channels = useMemo(() => {
    if (tab !== "chan") return [];
    const memos = store.get<Record<string, { last?: number }>>(KEYS.chan, {});
    const q = fold(chanQuery.trim());
    return (feed?.subs ?? [])
      .filter((s) => !q || fold(s.title).includes(q))
      .map((s) => {
        const cat = CAT[overrides[s.id]];
        const last = memos[s.id]?.last;
        const when = last ? "Dernière vidéo " + timeAgo(last) : "Voir les vidéos";
        return { id: s.id, title: s.title, color: cat?.color, meta: cat ? cat.label + " · " + when : when };
      });
  }, [tab, feed, chanQuery, overrides]);

  const videos = useMemo<ListVideo[]>(() => {
    const items: Video[] = tab === "later" ? later : tab === "chan" ? (channelItems ?? []) : source ? source.items : [];
    return items
      .filter((v) => !hideSeen || !seen[v.id])
      .map((v) => ({
        ...v,
        cat: CAT[overrides[v.chId]] ? overrides[v.chId] : CAT[v.auto] ? v.auto : "autre",
      }));
  }, [tab, later, source, channelItems, overrides, hideSeen, seen]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: videos.length };
    for (const v of videos) c[v.cat] = (c[v.cat] || 0) + 1;
    return c;
  }, [videos]);

  const filtered = useMemo(
    () => (activeFilter === "all" ? videos : videos.filter((v) => v.cat === activeFilter)),
    [videos, activeFilter],
  );

  const total = chanList ? channels.length : filtered.length;
  const pages = Math.max(1, Math.ceil(total / perPage));
  const current = Math.min(page, pages - 1);
  pageCount.current = pages;

  const pageVideos = useMemo(
    () => filtered.slice(current * perPage, current * perPage + perPage),
    [filtered, current, perPage],
  );
  const pageChannels = useMemo(
    () => channels.slice(current * perPage, current * perPage + perPage),
    [channels, current, perPage],
  );

  // chaîne ouverte : le lot suivant (plus ancien) est demandé un peu avant d'arriver à la dernière page
  const moreToLoad = inChannel && !!channelItems && !!chanVideos?.next;
  useEffect(() => {
    if (moreToLoad && !chanLoading && !chanError && current >= pages - 2 && channelRef.current)
      loadChannel(channelRef.current, false);
  }, [moreToLoad, chanLoading, chanError, current, pages, chanVideos, loadChannel]);

  const goPage = useCallback((delta: number) => {
    setPage(([p]) => {
      const last = pageCount.current - 1;
      return [Math.max(0, Math.min(last, Math.min(p, last) + delta)), delta];
    });
  }, []);

  const changeTab = (t: Tab) => {
    if (history.state?.sobre === "c") history.back(); // on quitte la chaîne ouverte
    setChannel(null);
    setTab(t);
    setPage([0, 0]);
  };
  const openChannel = (id: string) => {
    const sub = feed?.subs.find((s) => s.id === id);
    if (!sub) return;
    chanListPage.current = current;
    // entrée d'historique : le bouton retour du téléphone / navigateur revient à la liste des chaînes
    history.pushState({ sobre: "c", sub: { id: sub.id, title: sub.title } }, "");
    setChannel(sub);
    setPage([0, 1]);
  };
  const closeChannel = useCallback(() => {
    if (history.state?.sobre === "c") history.back(); // popstate ferme
    else {
      setChannel(null);
      setPage([chanListPage.current, -1]);
    }
  }, []);
  /** « Actualiser » / « Réessayer » : selon ce qui est affiché. */
  const refresh = () => {
    if (!inChannel) return load(true);
    if (chanError && channelItems?.length) return loadChannel(channel!, false); // reprend au lot manquant
    chanCache.current.delete(channel!.id);
    setChanVideos(null);
    setPage([0, 0]);
    loadChannel(channel!, true);
  };
  const changeFilter = (f: string) => {
    setFilter(f);
    setPage([0, 0]);
  };

  /* ---------- écrans plein (lecteur, réglages) liés à l'historique ---------- */
  // ouvrir pousse une entrée : le bouton retour du téléphone / navigateur ferme l'écran au lieu de quitter l'app

  const overlayOpen = !!playing || settingsOpen;

  const openPlayer = useCallback(
    (v: ListVideo) => {
      if (!isOverlayState(history.state)) history.pushState({ sobre: "p" }, "");
      setPlaying(v);
      setLastVideo(v);
      setSeenState(v.id, true);
    },
    [setSeenState],
  );
  const openSettings = () => {
    if (!isOverlayState(history.state)) history.pushState({ sobre: "s" }, "");
    setSettingsOpen(true);
  };
  const closeOverlay = useCallback(() => {
    if (isOverlayState(history.state)) history.back(); // popstate ferme
    else {
      setPlaying(null);
      setSettingsOpen(false);
    }
  }, []);

  useEffect(() => {
    const onPop = () => {
      setPlaying(null);
      setSettingsOpen(false);
      const st = history.state;
      if (st?.sobre === "c") {
        // retour du lecteur vers la chaîne, ou « suivant » du navigateur vers une chaîne
        if (channelRef.current?.id !== st.sub.id) {
          setChannel(st.sub);
          setTab("chan");
          setPage([0, 1]);
        }
      } else if (!isOverlayState(st) && channelRef.current) {
        setChannel(null);
        setPage([chanListPage.current, -1]);
      }
    };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);

  // préchauffe le lecteur YouTube une fois l'app affichée et au repos (sauf en mode économie de données)
  useEffect(() => {
    if (!signedIn || warm) return;
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const start = () => setWarm(true);
    if ("requestIdleCallback" in window) {
      const h = requestIdleCallback(start, { timeout: 4000 });
      return () => cancelIdleCallback(h);
    }
    const t = setTimeout(start, 1500);
    return () => clearTimeout(t);
  }, [signedIn, warm]);

  /* ---------- clavier et balayage ---------- */

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.closest('[role="listbox"],[role="tablist"]')) return;
      if (e.key === "Escape") {
        if (overlayOpen) closeOverlay();
        else if (inChannel) closeChannel();
      } else if (!overlayOpen && e.key === "ArrowLeft") goPage(-1);
      else if (!overlayOpen && e.key === "ArrowRight") goPage(1);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [overlayOpen, inChannel, goPage, closeOverlay, closeChannel]);

  const onTouchStart = (e: TouchEvent) => {
    touchX.current = e.touches[0].clientX;
  };
  const onTouchEnd = (e: TouchEvent) => {
    if (touchX.current == null) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    touchX.current = null;
    if (Math.abs(dx) > 60) goPage(dx < 0 ? 1 : -1);
  };

  /* ---------- textes ---------- */

  const listEmpty = chanList ? !feed?.subs.length : !videos.length;
  const shownError = inChannel ? chanError : error;
  // chaîne tout juste ouverte : ses vidéos ne sont pas encore là
  const firstLoad = ((inChannel ? chanLoading : loading) && listEmpty) || (inChannel && !channelItems && !chanError);
  let title: ReactNode;
  let subtitle: string;
  if (!auth) {
    title = heading("Tes vidéos,", "sans le bruit.");
    subtitle = backendDown ? "Le serveur Sobre ne répond pas." : "Ni miniature, ni Short, ni fil infini.";
  } else if (!configured) {
    title = heading("Bienvenue.", "Un dernier réglage.");
    subtitle = "Relie l'app à ton compte, une seule fois.";
  } else if (!signedIn) {
    title = heading("Tes vidéos,", "sans le bruit.");
    subtitle = "Ni miniature, ni Short, ni fil infini.";
  } else if (firstLoad) {
    title = heading("Un instant,", "je fais le tri.");
    subtitle = "Récupération des vidéos.";
  } else if (inChannel) {
    title = heading(channel!.title + ",", "toutes ses vidéos.");
    subtitle = "De la plus récente à la plus ancienne";
  } else if (chanList) {
    const n = channels.length;
    title = heading((n === 0 ? "Aucune chaîne" : n + (n > 1 ? " chaînes" : " chaîne")) + ",", "à ton rythme.");
    subtitle = "Tes abonnements, de A à Z" + (chanQuery.trim() ? " · « " + chanQuery.trim() + " »" : "");
  } else if (tab === "later") {
    const n = filtered.length;
    title = heading((n === 0 ? "Aucune vidéo" : n + (n > 1 ? " vidéos" : " vidéo")) + ",", "à voir plus tard.");
    subtitle = "Gardées sur cet appareil" + (filter !== "all" ? " · " + CAT[filter]!.label : "");
  } else {
    const n = filtered.length;
    title = heading((n === 0 ? "Aucune vidéo" : n + (n > 1 ? " vidéos" : " vidéo")) + ",", "puis c'est tout.");
    subtitle =
      (tab === "subs" ? `Abonnements · ${settings.days} derniers jours` : "Suggestions du jour") +
      (filter !== "all" ? " · " + CAT[filter]!.label : "");
  }

  /* ---------- contenu de la liste ---------- */

  let body: ReactNode;
  if (!auth) {
    body = backendDown ? (
      <Message title="Serveur arrêté">
        <p>
          Sobre a besoin de son serveur pour te connecter. Lance <code>npm run dev</code> (ou <code>npm start</code>{" "}
          après un build), puis recharge la page.
        </p>
      </Message>
    ) : (
      <Skeleton rows={perPage} />
    );
  } else if (!configured) {
    body = <Setup redirectUri={auth.redirectUri} />;
  } else if (!signedIn) {
    body = (
      <Message title="Connexion">
        <p>Connecte ton compte pour lire tes abonnements. L'accès est en lecture seule.</p>
        {error && <p className="err">{error}</p>}
        <div className="field">
          <m.button className="btn" whileTap={tap} onClick={login}>
            Se connecter avec Google →
          </m.button>
        </div>
      </Message>
    );
  } else if (shownError && listEmpty && tab !== "later") {
    body = (
      <Message title="Un souci">
        <p className="err">{shownError}</p>
        <div className="field">
          <m.button className="btn" whileTap={tap} onClick={refresh}>
            Réessayer
          </m.button>
        </div>
      </Message>
    );
  } else if (firstLoad) {
    body = <Skeleton rows={perPage} />;
  } else if (chanList) {
    body = channels.length ? (
      <ChannelPage channels={pageChannels} pageKey={"chan" + current} direction={direction} onOpen={openChannel} />
    ) : (
      <Message title="Rien ici">
        <p>{chanQuery.trim() ? "Aucune chaîne ne correspond." : "Aucun abonnement trouvé sur ce compte."}</p>
      </Message>
    );
  } else if (filtered.length) {
    body = (
      <VideoPage
        videos={pageVideos}
        pageKey={tab + (channel?.id ?? "") + activeFilter + current}
        direction={direction}
        seen={seen}
        laterIds={laterIds}
        hideChannel={inChannel}
        onOpen={openPlayer}
        onLater={toggleLater}
      />
    );
  } else {
    body = (
      <Message title="Rien ici">
        <p>
          {inChannel
            ? "Aucune vidéo longue sur cette chaîne."
            : filter !== "all"
            ? "Aucune vidéo dans cette catégorie."
            : tab === "later"
              ? "Touche le signet d'une vidéo pour la garder ici."
              : hideSeen && source?.items.length
                ? "Tout est vu. Les vidéos vues sont masquées dans les réglages."
                : tab === "subs"
              ? `Aucune vidéo sur les ${settings.days} derniers jours.`
                  : "Pas de suggestion aujourd'hui."}
        </p>
      </Message>
    );
  }

  return (
    <LazyMotion features={loadFeatures}>
      <MotionConfig reducedMotion="user">
        <div className="app">
          <div className="bg" ref={bgRef} aria-hidden="true" />
          <div className="shell" inert={overlayOpen}>
            <Header
              showTabs={ready}
              tab={tab}
              onTab={changeTab}
              laterCount={later.length}
              onSettings={configured ? openSettings : undefined}
            />
            <Hero
              animKey={String(ready) + tab + (channel?.id ?? "") + activeFilter + firstLoad}
              title={title}
              subtitle={subtitle}
            />
            <main className="panel">
              {loading && (
                <m.div
                  className="prog"
                  initial={{ scaleX: 0.04 }}
                  animate={{ scaleX: Math.max(0.04, progress) }}
                  transition={{ duration: 0.3 }}
                />
              )}
              {ready && tab !== "chan" && <Chips value={filter} counts={counts} onChange={changeFilter} />}
              {ready && tab === "chan" && (
                <div className="chanbar">
                  {channel ? (
                    <>
                      <m.button className="chip" whileTap={tap} onClick={closeChannel}>
                        <span>← Chaînes</span>
                      </m.button>
                      <span className="chan-name">{channel.title}</span>
                    </>
                  ) : (
                    <input
                      type="search"
                      value={chanQuery}
                      onChange={(e) => {
                        setChanQuery(e.target.value);
                        setPage([0, 0]);
                      }}
                      placeholder="Chercher une chaîne"
                      aria-label="Chercher une chaîne"
                    />
                  )}
                </div>
              )}
              <div
                ref={listRef}
                className={"list" + (ready ? "" : " bare")}
                onTouchStart={onTouchStart}
                onTouchEnd={onTouchEnd}
              >
                {body}
              </div>
              <Footer
                active={ready}
                loading={inChannel ? chanLoading : loading}
                progress={inChannel ? null : progress}
                more={moreToLoad}
                updatedAt={source ? source.t : chanList && feed ? feed.t : null}
                refreshable={tab !== "later"}
                onRefresh={refresh}
                online={online}
                error={shownError}
                page={current}
                pages={pages}
                onPage={goPage}
              />
            </main>
          </div>
          {(warm || lastVideo) && signedIn && (
            <Player
              video={lastVideo}
              open={!!playing}
              overrides={overrides}
              setCat={setCat}
              later={!!lastVideo && laterIds.has(lastVideo.id)}
              onLater={() => lastVideo && toggleLater(lastVideo)}
              seen={!!lastVideo && !!seen[lastVideo.id]}
              onUnsee={() => lastVideo && setSeenState(lastVideo.id, false)}
              skipSponsors={settings.skipSponsors !== false}
              onClose={closeOverlay}
            />
          )}
          <AnimatePresence>
            {settingsOpen && (
              <SettingsPanel
                key="s"
                settings={settings}
                setSettings={setSettings}
                subs={feed ? feed.subs : []}
                overrides={overrides}
                setCat={setCat}
                onClose={closeOverlay}
                onLogout={() => {
                  closeOverlay();
                  logout().then(signOut);
                }}
              />
            )}
          </AnimatePresence>
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}

function heading(first: string, second: string) {
  return (
    <>
      {first}
      <br />
      <em>{second}</em>
    </>
  );
}
