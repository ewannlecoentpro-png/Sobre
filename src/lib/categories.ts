export type CatId = "div" | "doc" | "actu" | "fin" | "biz" | "autre";

export interface Category {
  id: CatId;
  label: string;
  color: string;
}

export const CATEGORIES: readonly Category[] = [
  { id: "div", label: "Divertissement", color: "#f26a2e" },
  { id: "doc", label: "Documentaire", color: "#8b5cf6" },
  { id: "actu", label: "Actualité", color: "#e5484d" },
  { id: "fin", label: "Finance", color: "#12a594" },
  { id: "biz", label: "Entrepreneuriat", color: "#3e63dd" },
  { id: "autre", label: "Autre", color: "#9ba1a6" },
];

export const CAT: Record<string, Category | undefined> = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c]),
);

const RULES: [CatId, RegExp][] = [
  [
    "fin",
    /\b(bourse|boursi\w+|invest\w*|etf|pea|crypto\w*|bitcoin|btc|ethereum|finance\w*|financi\w+|patrimoine|immobilier|trading|traders?|dividendes?|epargn\w+|inflation|economie|economi\w+|economy|stock market|stocks|wall street|cac ?40|nasdaq|taux d'interet|interest rates?|recession|banques?|bancaire|banking|impots?|fiscalite|retraite|assurance[- ]vie|rentier|budget)\b/,
  ],
  [
    "biz",
    /\b(entrepreneu\w+|entreprendre|business|startups?|start-ups?|freelance\w*|e-?commerce|dropshipping|marketing|saas|chiffre d'affaires|side hustle|founders?|fondat\w+|levee de fonds|solopreneu\w+|copywriting|personal branding|auto-?entrepreneu\w+|micro-?entreprise|creer (sa|son|une) (boite|entreprise)|pdg|ceo)\b/,
  ],
  [
    "doc",
    /\b(documentaires?|documentary|documentaries|reportages?|enquetes?|investigation\w*|docu|arte|grand format|l'histoire d[eu']|history of|the story of|national geographic)\b/,
  ],
  [
    "actu",
    /\b(actu\w*|journal|jt|news|infos?|politi\w+|elections?|electoral\w*|debats?|breaking|geopoliti\w+|gouvernement|assemblee nationale|president\w*|guerre|war|revue de presse)\b/,
  ],
];

/** Catégories YouTube (categoryId) utilisées en dernier recours. */
const YT_CATEGORY: Record<string, CatId> = {
  25: "actu",
  1: "div",
  10: "div",
  17: "div",
  20: "div",
  23: "div",
  24: "div",
  27: "doc",
};

export function classify(
  title: string,
  channel: string,
  tags: string[] | undefined,
  categoryId: string,
): CatId {
  const text = [title, channel, (tags || []).slice(0, 15).join(" ")]
    .join(" ")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’`]/g, "'");
  for (const [id, re] of RULES) if (re.test(text)) return id;
  return YT_CATEGORY[categoryId] || "autre";
}
