import { m } from "motion/react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CategorySelect } from "./CategorySelect";
import { BookmarkIcon } from "./Icons";
import { Overlay } from "./Overlay";
import { EmbedBridge, shareBridge } from "../lib/embed";
import { cleanTitle, formatDuration } from "../lib/format";
import { sponsorSegments } from "../lib/sponsors";
import { type Video } from "../lib/youtube";
import { tap } from "../motion";

interface Props {
  /** Dernière vidéo ouverte (null : lecteur préchauffé, rien d'ouvert encore). */
  video: Video | null;
  /** Le lecteur reste monté (iframe YouTube démarrée) ; fermé, il est masqué et en pause. */
  open: boolean;
  overrides: Record<string, string>;
  setCat: (channelId: string, cat: string) => void;
  later: boolean;
  onLater: () => void;
  seen: boolean;
  onUnsee: () => void;
  skipSponsors: boolean;
  onClose: () => void;
}

/**
 * Lecteur YouTube permanent : l'iframe démarre une seule fois (au chargement de Sobre, en tâche de
 * fond) puis change de vidéo par commande (loadVideoById). On évite ainsi de recharger tout le
 * lecteur YouTube à chaque clic, le plus long de l'attente.
 */
export function Player(props: Props) {
  const { video, open, overrides, setCat, later, onLater, seen, onUnsee, skipSponsors, onClose } = props;
  const title = video ? cleanTitle(video.title) : "";
  const frame = useRef<HTMLIFrameElement>(null);
  const [bridge, setBridge] = useState<EmbedBridge | null>(null);
  const [toast, setToast] = useState("");
  // lecteur vide au départ : les vidéos y sont chargées par commande
  const [src] = useState(
    () => "https://www.youtube.com/embed/?enablejsapi=1&rel=0&playsinline=1&origin=" + encodeURIComponent(location.origin),
  );

  // pont avec l'iframe YouTube : heure de lecture (SponsorBlock) et commandes
  useEffect(() => {
    const b = new EmbedBridge(frame.current!);
    setBridge(b);
    return () => {
      b.dispose();
      shareBridge(null, false);
      setBridge(null);
    };
  }, []);

  // ouverture : lance la vidéo (déjà préparée si elle a été survolée) ; fermeture : pause
  const id = video?.id;
  useEffect(() => {
    if (!bridge) return;
    shareBridge(bridge, open);
    if (!open || !id) return bridge.pause();
    bridge.play(id);
    // mesure : temps entre l'ouverture et le début réel de la lecture (console du navigateur)
    const t0 = performance.now();
    const stop = bridge.subscribe(() => {
      if (bridge.state !== 1) return;
      console.info(`[sobre] ouverture → lecture : ${Math.round(performance.now() - t0)} ms`);
      stop();
    });
    return () => void stop();
  }, [bridge, open, id]);

  // SponsorBlock : saute chaque passage sponsorisé une fois (y revenir en arrière reste possible)
  useEffect(() => {
    if (!skipSponsors || !bridge || !open || !id) return;
    const ac = new AbortController();
    let segments: [number, number][] = [];
    const done = new Set<number>();
    let timer = 0;
    sponsorSegments(id, ac.signal)
      .then((s) => (segments = s))
      .catch(() => {});
    const check = () => {
      if (!bridge.playing) return;
      const t = bridge.currentTime();
      segments.forEach(([start, end], i) => {
        if (!done.has(i) && t >= start && t < end - 0.5) {
          done.add(i);
          bridge.seekTo(end);
          setToast("Passage sponsorisé sauté");
          clearTimeout(timer);
          timer = window.setTimeout(() => setToast(""), 2500);
        }
      });
    };
    const iv = window.setInterval(check, 250);
    return () => {
      ac.abort();
      clearInterval(iv);
      clearTimeout(timer);
    };
  }, [id, skipSponsors, bridge, open]);

  const head = video && (
    <>
      <h2>{title}</h2>
      <div className="pmeta">
        <span>
          {video.ch} · {formatDuration(video.dur)}
        </span>
        <CategorySelect size="sm" value={overrides[video.chId]} auto={video.auto} onChange={(c) => setCat(video.chId, c)} />
        <m.button className={"pill sm" + (later ? " on" : "")} whileTap={tap} aria-pressed={later} onClick={onLater}>
          <BookmarkIcon filled={later} />
          {later ? "Gardée" : "Plus tard"}
        </m.button>
        {seen && (
          <button className="link" onClick={onUnsee}>
            marquer non vue
          </button>
        )}
      </div>
    </>
  );

  return (
    <Overlay onClose={onClose} label={title || "Lecteur"} head={head} open={open}>
      <div className="stage">
        <div
          className="fwrap"
          style={{ "--ar": 16 / 9 } as CSSProperties}
        >
          <div className="frame">
            <iframe
              ref={frame}
              src={src}
              title={title || "Lecteur YouTube"}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              referrerPolicy="strict-origin-when-cross-origin"
            />
            {toast && (
              <span className="vtoast" role="status">
                {toast}
              </span>
            )}
          </div>
        </div>
      </div>
    </Overlay>
  );
}
