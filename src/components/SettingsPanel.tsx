import { m } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { CategorySelect } from "./CategorySelect";
import { Overlay } from "./Overlay";
import { Segmented } from "./Segmented";
import { Switch } from "./Switch";
import { Select, type SelectOption } from "./Select";
import { resetAll } from "../lib/storage";
import type { Settings, Sub } from "../lib/youtube";
import { tap } from "../motion";

interface Props {
  settings: Settings;
  setSettings: (s: Settings) => void;
  subs: Sub[];
  overrides: Record<string, string>;
  setCat: (channelId: string, cat: string) => void;
  onClose: () => void;
  onLogout: () => void;
}

/** Chaînes affichées d'un coup (puis « Voir plus »). */
const PAGE = 10;

const PERIODS: SelectOption[] = [2, 3, 7, 14].map((d) => ({ value: String(d), label: `${d} derniers jours` }));

const THEMES = [
  { value: "auto", label: "Auto" },
  { value: "light", label: "Jour" },
  { value: "dark", label: "Nuit" },
] as const;

const LANGS: SelectOption[] = [
  { value: "", label: "Toutes les langues" },
  { value: "fr", label: "Français" },
  { value: "en", label: "English" },
  { value: "es", label: "Español" },
  { value: "de", label: "Deutsch" },
  { value: "it", label: "Italiano" },
  { value: "pt", label: "Português" },
  { value: "nl", label: "Nederlands" },
];

export function SettingsPanel({ settings, setSettings, subs, overrides, setCat, onClose, onLogout }: Props) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [confirmReset, setConfirmReset] = useState(false);

  const langs = useMemo(
    () =>
      LANGS.some((l) => l.value === settings.lang)
        ? LANGS
        : [...LANGS, { value: settings.lang, label: settings.lang.toUpperCase() }],
    [settings.lang],
  );

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? subs.filter((s) => s.title.toLowerCase().includes(q)) : subs;
  }, [subs, query]);

  const customCount = subs.filter((s) => overrides[s.id]).length;

  useEffect(() => {
    if (!confirmReset) return;
    const t = setTimeout(() => setConfirmReset(false), 4000);
    return () => clearTimeout(t);
  }, [confirmReset]);

  return (
    <Overlay onClose={onClose} narrow label="Réglages">
      <div className="sbody">
        <h2>Réglages</h2>

        <section className="sec">
          <h3>Apparence</h3>
          <div className="card">
            <div className="srow">
              <div className="nm">
                Thème
                <span className="sub">
                  {(settings.theme ?? "auto") === "auto" ? "Suit le réglage de ton appareil" : "Fixé sur cet appareil"}
                </span>
              </div>
              <Segmented
                label="Thème"
                value={settings.theme ?? "auto"}
                options={[...THEMES]}
                onChange={(theme) => setSettings({ ...settings, theme })}
              />
            </div>
          </div>
        </section>

        <section className="sec">
          <h3>Vidéos</h3>
          <div className="card">
            <div className="srow">
              <div className="nm">
                Abonnements
                <span className="sub">Vidéos publiées sur la période</span>
              </div>
              <Select
                value={String(settings.days)}
                options={PERIODS}
                onChange={(v) => setSettings({ ...settings, days: +v })}
                label="Période des abonnements"
              />
            </div>
            <div className="srow">
              <div className="nm">
                Passer les sponsors
                <span className="sub">Saute les placements de produit (SponsorBlock)</span>
              </div>
              <Switch
                label="Passer les sponsors"
                checked={settings.skipSponsors !== false}
                onChange={(skipSponsors) => setSettings({ ...settings, skipSponsors })}
              />
            </div>
            <div className="srow">
              <div className="nm">
                Masquer les vidéos vues
                <span className="sub">Une vidéo ouverte disparaît des listes</span>
              </div>
              <Switch
                label="Masquer les vidéos vues"
                checked={!!settings.hideSeen}
                onChange={(hideSeen) => setSettings({ ...settings, hideSeen })}
              />
            </div>
            <div className="srow">
              <div className="nm">
                Suggestions
                <span className="sub">Langue des vidéos proposées</span>
              </div>
              <Select
                value={settings.lang}
                options={langs}
                onChange={(v) => setSettings({ ...settings, lang: v })}
                label="Langue des suggestions"
              />
            </div>
          </div>
        </section>

        <section className="sec">
          <h3>
            Catégories des chaînes
            {subs.length > 0 && (
              <span className="count">
                {customCount ? `${customCount} fixée${customCount > 1 ? "s" : ""} · ` : ""}
                {subs.length} chaîne{subs.length > 1 ? "s" : ""}
              </span>
            )}
          </h3>
          <div className="card">
            {subs.length > 8 && (
              <label className="sfield">
                <SearchIcon />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setLimit(PAGE);
                  }}
                  placeholder="Chercher une chaîne"
                  aria-label="Chercher une chaîne"
                />
              </label>
            )}
            {subs.length === 0 && (
              <p className="empty">La liste apparaîtra après le premier chargement des abonnements.</p>
            )}
            {subs.length > 0 && shown.length === 0 && <p className="empty">Aucune chaîne ne correspond.</p>}
            {shown.slice(0, limit).map((s) => (
              <div className="srow" key={s.id}>
                <span className="nm">{s.title}</span>
                <CategorySelect value={overrides[s.id]} onChange={(c) => setCat(s.id, c)} />
              </div>
            ))}
            {shown.length > limit && (
              <button type="button" className="more" onClick={() => setLimit(limit + 20)}>
                Voir plus <span>· {shown.length - limit} autre{shown.length - limit > 1 ? "s" : ""}</span>
              </button>
            )}
          </div>
        </section>

        <section className="sec">
          <h3>Compte</h3>
          <div className="card">
            <div className="srow">
              <div className="nm">
                Se déconnecter
                <span className="sub">Tes réglages et catégories sont conservés</span>
              </div>
              <m.button className="pill" whileTap={tap} onClick={onLogout}>
                Déconnexion
              </m.button>
            </div>
            <div className="srow">
              <div className="nm">
                Tout réinitialiser
                <span className="sub">Efface le cache, les réglages et les catégories</span>
              </div>
              {confirmReset ? (
                <div className="pair">
                  <m.button className="pill" whileTap={tap} onClick={() => setConfirmReset(false)}>
                    Annuler
                  </m.button>
                  <m.button className="pill danger" whileTap={tap} onClick={resetAll}>
                    Confirmer
                  </m.button>
                </div>
              ) : (
                <m.button className="pill" whileTap={tap} onClick={() => setConfirmReset(true)}>
                  Réinitialiser
                </m.button>
              )}
            </div>
          </div>
        </section>
      </div>
    </Overlay>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
