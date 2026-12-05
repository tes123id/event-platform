export const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;

export function turnstileConfigured(): boolean {
  return Boolean(turnstileSiteKey);
}
