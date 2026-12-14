import { AnimatePresence, m } from "motion/react";
import { prepareVideo } from "../lib/embed";
import { memo, useEffect } from "react";
import { CAT } from "../lib/categories";
import { cleanTitle, formatDuration, timeAgo } from "../lib/format";
import type { Video } from "../lib/youtube";
import { pageVariants } from "../motion";
import { BookmarkIcon } from "./Icons";

export type ListVideo = Video & { cat: string };

const rowTap = { scale: 0.985 };

interface RowProps {
  video: ListVideo;
  seen: boolean;
  later: boolean;
  /** Liste d'une seule chaîne : son nom n'est pas répété sur chaque ligne. */
  hideChannel?: boolean;
  onOpen: (v: ListVideo) => void;
  onLater: (v: ListVideo) => void;
}

const Row = memo(function Row({ video, seen, later, hideChannel, onOpen, onLater }: RowProps) {
  const cat = CAT[video.cat]!;
  return (
    <div className={"row" + (seen ? " seen" : "")}>
      <m.button
        className="row-main"
        whileTap={rowTap}
        onClick={() => onOpen(video)}
        // le lecteur YouTube prépare la vidéo dès le survol / l'appui, avant le clic
        onPointerEnter={(e) => e.pointerType === "mouse" && prepareVideo(video.id)}
        onPointerDown={() => prepareVideo(video.id, true)}
        onFocus={() => prepareVideo(video.id)}
      >
        <span className="txt">
          <span className="t">{cleanTitle(video.title)}</span>
          <span className="m">
            <i className="dot" style={{ background: cat.color }} />
            <span className="ms">
              {seen && "Vue · "}
              {cat.label}
              {hideChannel ? "" : " · " + video.ch} · {formatDuration(video.dur)} · {timeAgo(Date.parse(video.date))}
            </span>
          </span>
        </span>
        <span className="go" aria-hidden="true">
          →
        </span>
      </m.button>
      <button
        className={"row-act" + (later ? " on" : "")}
        aria-pressed={later}
        aria-label={later ? "Retirer de « Plus tard »" : "Garder pour plus tard"}
        title={later ? "Retirer de « Plus tard »" : "Garder pour plus tard"}
        onClick={() => onLater(video)}
      >
        <BookmarkIcon filled={later} />
      </button>
    </div>
  );
});

interface PageProps {
  videos: ListVideo[];
  pageKey: string;
  direction: number;
  seen: Record<string, number>;
  laterIds: Set<string>;
  hideChannel?: boolean;
  onOpen: (v: ListVideo) => void;
  onLater: (v: ListVideo) => void;
}

/** Une page de vidéos ; la nouvelle page s'affiche aussitôt, avec un court glissement dans le sens de navigation. */
export function VideoPage({ videos, pageKey, direction, seen, laterIds, hideChannel, onOpen, onLater }: PageProps) {
  // la première vidéo de la page est préparée d'avance dans le lecteur (un survol prend ensuite le relais)
  const first = videos[0]?.id;
  useEffect(() => {
    if (first) prepareVideo(first);
  }, [first]);

  return (
    <AnimatePresence custom={direction} initial={false}>
      <m.div
        key={pageKey}
        className="pg"
        custom={direction}
        variants={pageVariants}
        initial="enter"
        animate="center"
      >
        {videos.map((v) => (
          <Row
            key={v.id}
            video={v}
            seen={!!seen[v.id]}
            later={laterIds.has(v.id)}
            hideChannel={hideChannel}
            onOpen={onOpen}
            onLater={onLater}
          />
        ))}
      </m.div>
    </AnimatePresence>
  );
}

interface ChannelPageProps {
  channels: { id: string; title: string; meta: string; color?: string }[];
  pageKey: string;
  direction: number;
  onOpen: (id: string) => void;
}

/** Une page de chaînes (onglet « Chaînes ») : même gabarit de ligne que les vidéos. */
export function ChannelPage({ channels, pageKey, direction, onOpen }: ChannelPageProps) {
  return (
    <AnimatePresence custom={direction} initial={false}>
      <m.div key={pageKey} className="pg" custom={direction} variants={pageVariants} initial="enter" animate="center">
        {channels.map((c) => (
          <div className="row" key={c.id}>
            <m.button className="row-main" whileTap={rowTap} onClick={() => onOpen(c.id)}>
              <span className="txt">
                <span className="t">{c.title}</span>
                <span className="m">
                  {c.color && <i className="dot" style={{ background: c.color }} />}
                  <span className="ms">{c.meta}</span>
                </span>
              </span>
              <span className="go" aria-hidden="true">
                →
              </span>
            </m.button>
          </div>
        ))}
      </m.div>
    </AnimatePresence>
  );
}

export function Skeleton({ rows }: { rows: number }) {
  return (
    <div aria-busy="true" aria-label="Chargement">
      {Array.from({ length: rows }, (_, i) => (
        <div className="sk" key={i}>
          <i style={{ width: 38 + ((i * 17) % 40) + "%" }} />
          <i style={{ width: 22 + ((i * 11) % 18) + "%" }} />
        </div>
      ))}
    </div>
  );
}
