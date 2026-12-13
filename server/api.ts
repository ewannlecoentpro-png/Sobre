import { randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { SessionStore, type Session } from "./sessions.ts";

/**
 * Backend de Sobre : connexion Google côté serveur (flux « code » OAuth).
 * Le jeton de renouvellement reste sur le serveur ; le navigateur ne garde qu'un cookie
 * de session HttpOnly et demande un jeton d'accès frais quand il en a besoin.
 */

export interface ApiOptions {
  clientId?: string;
  clientSecret?: string;
  /** Dossier des sessions (fichier JSON). */
  dataDir: string;
  /** Adresse publique forcée (ex. https://sobre.example.com) ; sinon déduite de la requête. */
  publicUrl?: string;
}

const SCOPE = "https://www.googleapis.com/auth/youtube.readonly";
const SID = "sobre_sid";
const STATE = "sobre_state";
const YEAR = 365 * 24 * 3600;

type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<boolean>;

export function createApi(opts: ApiOptions): Handler {
  const store = new SessionStore(opts.dataDir);
  const configured = !!(opts.clientId && opts.clientSecret);

  const origin = (req: IncomingMessage) => {
    if (opts.publicUrl) return opts.publicUrl.replace(/\/$/, "");
    const proto =
      (req.headers["x-forwarded-proto"] as string | undefined)?.split(",")[0] ||
      ((req.socket as { encrypted?: boolean }).encrypted ? "https" : "http");
    return `${proto}://${req.headers["x-forwarded-host"] || req.headers.host}`;
  };
  const redirectUri = (req: IncomingMessage) => origin(req) + "/api/auth/callback";
  const secure = (req: IncomingMessage) => origin(req).startsWith("https:");

  async function google(params: Record<string, string>) {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: opts.clientId!, client_secret: opts.clientSecret!, ...params }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };
    if (!res.ok || !body.access_token) {
      const err = new Error(body.error_description || body.error || "Google a refusé la demande") as Error & {
        code?: string;
      };
      err.code = body.error;
      throw err;
    }
    return body as { access_token: string; refresh_token?: string; expires_in?: number };
  }

  /** Jeton d'accès valide pour la session, renouvelé si besoin (une seule demande à la fois par session). */
  const inflight = new Map<string, Promise<Session>>();
  function fresh(id: string, s: Session): Promise<Session> {
    if (s.exp - Date.now() > 120_000) return Promise.resolve(s);
    let p = inflight.get(id);
    if (!p) {
      p = google({ grant_type: "refresh_token", refresh_token: s.refresh })
        .then((t) => {
          const next: Session = {
            ...s,
            access: t.access_token,
            refresh: t.refresh_token || s.refresh,
            exp: Date.now() + (t.expires_in ?? 3600) * 1000,
          };
          store.update(id, next);
          return next;
        })
        .finally(() => inflight.delete(id));
      inflight.set(id, p);
    }
    return p;
  }

  return async (req, res) => {
    const url = new URL(req.url || "/", "http://x");
    if (!url.pathname.startsWith("/api/")) return false;
    const path = url.pathname;
    const cookies = parseCookies(req.headers.cookie);
    const sid = cookies[SID];
    const session = store.get(sid);

    try {
      if (path === "/api/auth/session" && req.method === "GET") {
        return json(res, 200, { configured, signedIn: configured && !!session, redirectUri: redirectUri(req) });
      }

      if (path === "/api/auth/login" && req.method === "GET") {
        if (!configured) return json(res, 503, { error: "not_configured" });
        const state = randomBytes(24).toString("base64url");
        res.setHeader("Set-Cookie", cookie(STATE, state, { maxAge: 600, path: "/api/auth", secure: secure(req) }));
        return redirect(
          res,
          "https://accounts.google.com/o/oauth2/v2/auth?" +
            new URLSearchParams({
              client_id: opts.clientId!,
              redirect_uri: redirectUri(req),
              response_type: "code",
              scope: SCOPE,
              access_type: "offline", // donne un jeton de renouvellement
              prompt: "consent", // le redonne même si l'accès était déjà accordé
              include_granted_scopes: "true",
              state,
            }),
        );
      }

      if (path === "/api/auth/callback" && req.method === "GET") {
        const clearState = cookie(STATE, "", { maxAge: 0, path: "/api/auth", secure: secure(req) });
        const fail = (msg: string) => {
          res.setHeader("Set-Cookie", clearState);
          return redirect(res, "/?auth_error=" + encodeURIComponent(msg));
        };
        if (!configured) return fail("Backend non configuré");
        if (url.searchParams.get("error")) return fail("Connexion refusée : " + url.searchParams.get("error"));
        const code = url.searchParams.get("code");
        if (!code || !sameToken(url.searchParams.get("state"), cookies[STATE]))
          return fail("Réponse de connexion inattendue, réessaie.");
        const t = await google({ grant_type: "authorization_code", code, redirect_uri: redirectUri(req) });
        if (!t.refresh_token) return fail("Google n'a pas donné d'accès durable, réessaie.");
        if (sid && session) store.delete(sid);
        const id = store.create({
          refresh: t.refresh_token,
          access: t.access_token,
          exp: Date.now() + (t.expires_in ?? 3600) * 1000,
          created: Date.now(),
        });
        res.setHeader("Set-Cookie", [clearState, cookie(SID, id, { maxAge: YEAR, path: "/", secure: secure(req) })]);
        return redirect(res, "/");
      }

      // les routes suivantes exigent l'en-tête X-Sobre : un autre site ne peut pas l'envoyer sans CORS
      if (req.headers["x-sobre"] !== "1") return json(res, 403, { error: "forbidden" });

      if (path === "/api/auth/token" && req.method === "GET") {
        if (!sid || !session) return json(res, 401, { error: "signed_out" });
        try {
          const s = await fresh(sid, session);
          res.setHeader("Cache-Control", "no-store");
          return json(res, 200, { token: s.access, exp: s.exp });
        } catch (e) {
          if ((e as { code?: string }).code === "invalid_grant") {
            // accès retiré côté Google ou jeton expiré : la session ne sert plus
            store.delete(sid);
            res.setHeader("Set-Cookie", cookie(SID, "", { maxAge: 0, path: "/", secure: secure(req) }));
            return json(res, 401, { error: "signed_out" });
          }
          throw e;
        }
      }

      if (path === "/api/auth/logout" && req.method === "POST") {
        if (sid && session) {
          store.delete(sid);
          fetch("https://oauth2.googleapis.com/revoke?token=" + encodeURIComponent(session.refresh), {
            method: "POST",
          }).catch(() => {});
        }
        res.setHeader("Set-Cookie", cookie(SID, "", { maxAge: 0, path: "/", secure: secure(req) }));
        return json(res, 200, { ok: true });
      }

      return json(res, 404, { error: "not_found" });
    } catch (e) {
      console.error("[sobre api]", e);
      return json(res, 502, { error: "upstream", message: (e as Error).message });
    }
  };
}

/* ---------- utilitaires HTTP ---------- */

function json(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
  return true;
}

function redirect(res: ServerResponse, location: string) {
  res.statusCode = 302;
  res.setHeader("Location", location);
  res.setHeader("Cache-Control", "no-store");
  res.end();
  return true;
}

function parseCookies(header = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function cookie(name: string, value: string, o: { maxAge: number; path: string; secure: boolean }) {
  return (
    `${name}=${encodeURIComponent(value)}; Max-Age=${o.maxAge}; Path=${o.path}; HttpOnly; SameSite=Lax` +
    (o.secure ? "; Secure" : "")
  );
}

function sameToken(a: string | null | undefined, b: string | undefined) {
  if (!a || !b || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}
