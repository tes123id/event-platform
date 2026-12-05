import { useEffect, useRef } from 'react';
import { turnstileSiteKey } from '../../lib/turnstile';

const scriptId = 'cf-turnstile-script';

async function loadTurnstileScript(): Promise<void> {
  if (window.turnstile) {
    return;
  }

  const existing = document.getElementById(scriptId) as HTMLScriptElement | null;
  if (existing) {
    await new Promise<void>((resolve) => {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => resolve(), { once: true });
    });
    return;
  }

  await new Promise<void>((resolve) => {
    const script = document.createElement('script');
    script.id = scriptId;
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.addEventListener('load', () => resolve(), { once: true });
    script.addEventListener('error', () => resolve(), { once: true });
    document.head.appendChild(script);
  });
}

export function TurnstileWidget({ onToken }: { onToken: (token: string | null) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const siteKey = turnstileSiteKey;

    if (!siteKey || !containerRef.current) {
      return;
    }

    let widgetId: string | undefined;
    let cancelled = false;

    void loadTurnstileScript().then(() => {
      if (cancelled || !window.turnstile || !containerRef.current) {
        return;
      }

      widgetId = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        theme: 'auto',
        callback: (token) => onToken(token),
        'expired-callback': () => onToken(null),
        'error-callback': () => onToken(null),
      });
    });

    return () => {
      cancelled = true;
      if (widgetId && window.turnstile) {
        window.turnstile.remove(widgetId);
      }
    };
  }, [onToken]);

  if (!turnstileSiteKey) {
    return null;
  }

  return <div ref={containerRef} className="mt-4" />;
}
