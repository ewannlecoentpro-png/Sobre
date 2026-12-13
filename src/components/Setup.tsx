import { useState } from "react";
import { Message } from "./Message";

/** Première installation : le backend n'a pas encore ses identifiants Google. */
export function Setup({ redirectUri }: { redirectUri: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    navigator.clipboard
      .writeText(redirectUri)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {});

  return (
    <Message title="Première installation">
      <p>
        Dans Google Cloud, ouvre ton ID client OAuth (type « Application Web ») et ajoute cet « URI de redirection
        autorisé » :
      </p>
      <code className="code">{redirectUri}</code>
      <div className="field">
        <button className="link" onClick={copy}>
          {copied ? "Copié" : "Copier l'adresse"}
        </button>
      </div>
      <p>
        Puis copie <code>.env.example</code> en <code>.env.local</code>, remplis <code>GOOGLE_CLIENT_ID</code> et{" "}
        <code>GOOGLE_CLIENT_SECRET</code>, et relance le serveur.
      </p>
    </Message>
  );
}
