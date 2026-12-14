import { m } from "motion/react";
import { timeAgo } from "../lib/format";
import { tapRound } from "../motion";

interface Props {
  active: boolean;
  loading: boolean;
  /** null : avancement inconnu (pas de pourcentage affiché). */
  progress: number | null;
  /** D'autres vidéos restent à charger : la dernière page affichée n'est pas la fin. */
  more?: boolean;
  updatedAt: number | null;
  /** false pour une liste locale (Plus tard) : rien à actualiser. */
  refreshable: boolean;
  onRefresh: () => void;
  online: boolean;
  /** Erreur de chargement alors qu'une liste en cache reste affichée. */
  error: string;
  page: number;
  pages: number;
  onPage: (delta: number) => void;
}

export function Footer(props: Props) {
  const { active, loading, progress, more, updatedAt, refreshable, onRefresh, online, error, page, pages, onPage } =
    props;
  let status = null;
  if (active && refreshable) {
    if (loading) status = <span>Chargement…{progress == null ? "" : ` ${Math.round(progress * 100)} %`}</span>;
    else if (!online)
      status = (
        <span className="warn">
          Hors ligne{updatedAt ? <span className="ago"> · actualisé {timeAgo(updatedAt)}</span> : null}
        </span>
      );
    else if (error)
      status = (
        <span className="warn" title={error}>
          <span className="ago">Échec de l'actualisation · </span>
          <button className="link" onClick={onRefresh}>
            Réessayer
          </button>
        </span>
      );
    else
      status = (
        <span>
          {updatedAt ? <span className="ago">Actualisé {timeAgo(updatedAt)} · </span> : null}
          <button className="link" onClick={onRefresh} title={updatedAt ? "Actualisé " + timeAgo(updatedAt) : undefined}>
            Actualiser
          </button>
        </span>
      );
  }

  return (
    <div className="foot">
      {status}
      <span className="sp" />
      {active && pages > 1 && (
        <>
          <m.button
            className="rnd"
            whileTap={tapRound}
            disabled={page <= 0}
            onClick={() => onPage(-1)}
            aria-label="Page précédente"
          >
            ←
          </m.button>
          <span className="pgn" aria-live="polite">
            {page + 1} / {pages}
            {page === pages - 1 ? (more ? " · …" : " · fin") : ""}
          </span>
          <m.button
            className="rnd"
            whileTap={tapRound}
            disabled={page >= pages - 1}
            onClick={() => onPage(1)}
            aria-label="Page suivante"
          >
            →
          </m.button>
        </>
      )}
    </div>
  );
}
