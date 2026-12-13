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
import { Skeleton, VideoPage, type ListVideo } from "./components/VideoList";
import { useLibrary } from "./hooks/useLibrary";
import { useOnline } from "./hooks/useOnline";
import { usePageSize } from "./hooks/usePageSize";
import { useTheme } from "./hooks/useTheme";
import { CAT } from "./lib/categories";
import { describeError } from "./lib/errors";
import { KEYS, store } from "./lib/storage";
import {
  AuthError,
  consumeAuthRedirect,
  fetchSession,
  loadFeed,
  loadReco,
  login,
  logout,
  type AuthState,
  type Feed,
  type Reco,
  type Settings,
  type Video,
} from "./lib/youtube";
import { loadFeatures, tap } from "./motion";

/** Erreur éventuelle renvoyée par Google au retour de connexion (lue une seule fois). */
const AUTH_ERROR = consumeAuthRedirect();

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
  const [tab, setTab] = useState<Tab>("subs");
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
      if (tab === "subs") {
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

  /* ---------- liste ---------- */

  const source = tab === "subs" ? feed : tab === "reco" ? reco : null;
  const hideSeen = !!settings.hideSeen && tab !== "later";

  const videos = useMemo<ListVideo[]>(() => {
    const items: Video[] = tab === "later" ? later : source ? source.items : [];
    return items
      .filter((v) => !hideSeen || !seen[v.id])
      .map((v) => ({
        ...v,
        cat: CAT[overrides[v.chId]] ? overrides[v.chId] : CAT[v.auto] ? v.auto : "autre",
      }));
  }, [tab, later, source, overrides, hideSeen, seen]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: videos.length };
    for (const v of videos) c[v.cat] = (c[v.cat] || 0) + 1;
    return c;
  }, [videos]);

  const filtered = useMemo(
    () => (filter === "all" ? videos : videos.filter((v) => v.cat === filter)),
    [videos, filter],
  );

  const pages = Math.max(1, Math.ceil(filtered.length / perPage));
  const current = Math.min(page, pages - 1);
  pageCount.current = pages;

  const pageVideos = useMemo(
    () => filtered.slice(current * perPage, current * perPage + perPage),
    [filtered, current, perPage],
  );

  const goPage = useCallback((delta: number) => {
    setPage(([p]) => {
      const last = pageCount.current - 1;
      return [Math.max(0, Math.min(last, Math.min(p, last) + delta)), delta];
    });
  }, []);

  const changeTab = (t: Tab) => {
    setTab(t);
    setPage([0, 0]);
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
      if (!history.state?.sobre) history.pushState({ sobre: "p" }, "");
      setPlaying(v);
      setLastVideo(v);
      setSeenState(v.id, true);
    },
    [setSeenState],
  );
  const openSettings = () => {
    if (!history.state?.sobre) history.pushState({ sobre: "s" }, "");
    setSettingsOpen(true);
  };
  const closeOverlay = useCallback(() => {
    if (history.state?.sobre) history.back(); // popstate ferme
    else {
      setPlaying(null);
      setSettingsOpen(false);
    }
  }, []);

  useEffect(() => {
    const onPop = () => {
      setPlaying(null);
      setSettingsOpen(false);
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
      } else if (!overlayOpen && e.key === "ArrowLeft") goPage(-1);
      else if (!overlayOpen && e.key === "ArrowRight") goPage(1);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [overlayOpen, goPage, closeOverlay]);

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

  const firstLoad = loading && !videos.length;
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
  } else if (error && !videos.length && tab !== "later") {
    body = (
      <Message title="Un souci">
        <p className="err">{error}</p>
        <div className="field">
          <m.button className="btn" whileTap={tap} onClick={() => load(true)}>
            Réessayer
          </m.button>
        </div>
      </Message>
    );
  } else if (firstLoad) {
    body = <Skeleton rows={perPage} />;
  } else if (filtered.length) {
    body = (
      <VideoPage
        videos={pageVideos}
        pageKey={tab + filter + current}
        direction={direction}
        seen={seen}
        laterIds={laterIds}
        onOpen={openPlayer}
        onLater={toggleLater}
      />
    );
  } else {
    body = (
      <Message title="Rien ici">
        <p>
          {filter !== "all"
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
            <Hero animKey={String(ready) + tab + filter + firstLoad} title={title} subtitle={subtitle} />
            <main className="panel">
              {loading && (
                <m.div
                  className="prog"
                  initial={{ scaleX: 0.04 }}
                  animate={{ scaleX: Math.max(0.04, progress) }}
                  transition={{ duration: 0.3 }}
                />
              )}
              {ready && <Chips value={filter} counts={counts} onChange={changeFilter} />}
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
                loading={loading}
                progress={progress}
                updatedAt={source ? source.t : null}
                refreshable={tab !== "later"}
                onRefresh={() => load(true)}
                online={online}
                error={error}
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
