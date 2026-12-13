/**
 * Pont avec le lecteur YouTube intégré (iframe), sans charger le script de l'API officielle :
 * on parle le même protocole postMessage qu'elle (embed avec `enablejsapi=1`).
 * - l'iframe envoie l'heure de lecture et l'état (lecture, pause…) dans des messages « infoDelivery » ;
 * - on lui envoie des commandes (seekTo pour SponsorBlock).
 */

const YT_ORIGIN = "https://www.youtube.com";

/** États du lecteur YouTube : -1 non démarré, 0 fini, 1 lecture, 2 pause, 3 chargement, 5 prêt. */
export type PlayerState = -1 | 0 | 1 | 2 | 3 | 5;

export class EmbedBridge {
  private time = 0;
  private at = 0;
  private rate = 1;
  state: PlayerState = -1;
  private ready = false;
  private listeners = new Set<() => void>();
  private hello = 0;
  private queue: unknown[] = [];
  /** Vidéo chargée (loadVideoById) ou préparée (cueVideoById) dans le lecteur. */
  loaded = "";
  cued = "";

  constructor(private iframe: HTMLIFrameElement) {
    window.addEventListener("message", this.onMessage);
    // « je t'écoute » répété jusqu'à la première réponse (l'iframe peut ne pas être encore prête)
    const ping = () => this.post({ event: "listening", id: 1, channel: "widget" });
    iframe.addEventListener("load", ping);
    ping();
    this.hello = window.setInterval(() => (this.ready ? clearInterval(this.hello) : ping()), 500);
  }

  /** Heure de lecture actuelle, extrapolée entre deux messages de l'iframe. */
  currentTime(): number {
    if (this.state !== 1) return this.time;
    return this.time + ((performance.now() - this.at) / 1000) * this.rate;
  }

  get playing() {
    return this.state === 1;
  }

  /** Prévenu à chaque nouvelle info (heure, état). Retourne la fonction de désabonnement. */
  subscribe(cb: () => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  seekTo(seconds: number) {
    this.command("seekTo", [seconds, true]);
    this.time = seconds;
    this.at = performance.now();
  }

  /** Lance une vidéo dans le lecteur déjà démarré (bien plus rapide qu'une nouvelle iframe). */
  play(id: string) {
    if (this.loaded === id) this.command("playVideo");
    else if (this.cued === id) {
      this.loaded = id;
      this.command("playVideo");
    } else {
      this.loaded = id;
      this.time = 0;
      this.at = performance.now();
      this.command("loadVideoById", [{ videoId: id }]);
    }
    this.cued = "";
  }

  /** Prépare une vidéo (au survol) : YouTube récupère ses infos avant le clic. */
  cue(id: string) {
    if (id === this.loaded || id === this.cued) return;
    this.cued = id;
    this.loaded = "";
    this.command("cueVideoById", [{ videoId: id }]);
  }

  pause() {
    this.command("pauseVideo");
  }

  command(func: string, args: unknown[] = []) {
    const msg = { event: "command", func, args, id: 1, channel: "widget" };
    if (this.ready) this.post(msg);
    else this.queue.push(msg); // envoyé dès que le lecteur répond
  }

  dispose() {
    clearInterval(this.hello);
    window.removeEventListener("message", this.onMessage);
    this.listeners.clear();
  }

  private post(msg: unknown) {
    this.iframe.contentWindow?.postMessage(JSON.stringify(msg), YT_ORIGIN);
  }

  private onMessage = (e: MessageEvent) => {
    if (e.origin !== YT_ORIGIN || e.source !== this.iframe.contentWindow || typeof e.data !== "string") return;
    let msg: { event?: string; info?: { currentTime?: number; playerState?: number; playbackRate?: number } | number };
    try {
      msg = JSON.parse(e.data);
    } catch {
      return;
    }
    if (!this.ready) {
      this.ready = true;
      this.queue.splice(0).forEach((m) => this.post(m));
    }
    const info = msg.info;
    if (msg.event === "onStateChange" && typeof info === "number") this.setState(info);
    if ((msg.event === "infoDelivery" || msg.event === "initialDelivery") && info && typeof info === "object") {
      if (typeof info.playbackRate === "number") this.rate = info.playbackRate;
      if (typeof info.playerState === "number") this.setState(info.playerState);
      if (typeof info.currentTime === "number") {
        this.time = info.currentTime;
        this.at = performance.now();
      }
    }
    this.listeners.forEach((cb) => cb());
  };

  private setState(s: number) {
    // l'heure extrapolée est figée au changement d'état
    this.time = this.currentTime();
    this.at = performance.now();
    this.state = s as PlayerState;
  }
}

/* ---------- lecteur permanent : préparation au survol depuis la liste ---------- */

let shared: EmbedBridge | null = null;
let sharedOpen = false;
let hoverTimer = 0;
/** Dernière vidéo demandée en préparation (gardée si le lecteur n'est pas encore démarré). */
let wanted = "";

/** Appelé par le lecteur : pont actif et lecteur ouvert ou non. */
export function shareBridge(bridge: EmbedBridge | null, open: boolean) {
  shared = bridge;
  sharedOpen = open;
  if (bridge && !open && wanted) bridge.cue(wanted);
}

/**
 * Prépare une vidéo si le lecteur est fermé : au survol ou à l'appui sur sa ligne, et d'office pour
 * la première de la page affichée (le clic le plus probable, utile aussi sur écran tactile).
 */
export function prepareVideo(id: string, now = false) {
  clearTimeout(hoverTimer);
  const go = () => {
    wanted = id;
    if (!sharedOpen) shared?.cue(id);
  };
  if (now) go();
  else hoverTimer = window.setTimeout(go, 120); // évite de préparer chaque ligne survolée en passant
}
