/** Message lisible pour une erreur de chargement. */
export function describeError(e: unknown): string {
  const err = e as Error & { reason?: string; status?: number };
  if (!navigator.onLine || err instanceof TypeError) return "Pas de connexion internet. Réessaie une fois en ligne.";
  if (err.reason === "quotaExceeded") return "Quota quotidien de l'API atteint. Il se réinitialise demain.";
  if (err.status === 403) return "YouTube refuse l'accès : " + (err.message || "autorisation manquante") + ".";
  if (err.status && err.status >= 500) return "YouTube ne répond pas pour l'instant. Réessaie dans un moment.";
  return err.message || "Erreur inconnue.";
}
