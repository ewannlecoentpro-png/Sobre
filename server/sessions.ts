import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface Session {
  refresh: string;
  access: string;
  /** Expiration du jeton d'accès (ms). */
  exp: number;
  created: number;
}

/** Sessions gardées dans un fichier JSON local (.data/sessions.json, hors git). */
export class SessionStore {
  private file: string;
  private data: Record<string, Session>;

  constructor(dir: string) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    this.file = join(dir, "sessions.json");
    try {
      this.data = JSON.parse(readFileSync(this.file, "utf8"));
    } catch {
      this.data = {};
    }
  }

  get(id: string | undefined): Session | undefined {
    return id ? this.data[id] : undefined;
  }

  create(session: Session): string {
    const id = randomBytes(32).toString("base64url");
    this.data[id] = session;
    this.save();
    return id;
  }

  update(id: string, session: Session) {
    this.data[id] = session;
    this.save();
  }

  delete(id: string) {
    delete this.data[id];
    this.save();
  }

  private save() {
    const tmp = this.file + ".tmp";
    writeFileSync(tmp, JSON.stringify(this.data), { mode: 0o600 });
    renameSync(tmp, this.file);
  }
}
