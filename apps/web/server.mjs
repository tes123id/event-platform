import { createReadStream, existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, 'dist');
const indexHtmlPath = path.join(distDir, 'index.html');
const apiInternalUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000';
const port = Number(process.env.WEB_LISTEN_PORT ?? process.env.PORT ?? 3001);
const appOrigin = process.env.APP_ORIGIN ?? `http://localhost:${port}`;

const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

let baseHtmlCache = { mtimeMs: -1, html: '' };

async function getBaseHtml() {
  const fileStat = await stat(indexHtmlPath);

  if (fileStat.mtimeMs !== baseHtmlCache.mtimeMs) {
    baseHtmlCache = {
      mtimeMs: fileStat.mtimeMs,
      html: await readFile(indexHtmlPath, 'utf8'),
    };
  }

  return baseHtmlCache.html;
}

await getBaseHtml();

function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character] ?? character,
  );
}

function replaceMeta(html, meta) {
  let output = html;
  output = output.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(meta.title)}</title>`);
  output = output.replace(
    /<meta\s+name="description"[\s\S]*?\/>/,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
  );

  const tags = [
    `<meta property="og:type" content="${meta.type ?? 'website'}" />`,
    meta.platformName
      ? `<meta property="og:site_name" content="${escapeHtml(meta.platformName)}" />`
      : '',
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(meta.url)}" />`,
    meta.image ? `<meta property="og:image" content="${escapeHtml(meta.image)}" />` : '',
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<link rel="canonical" href="${escapeHtml(meta.url)}" />`,
    meta.faviconUrl ? `<link rel="icon" href="${escapeHtml(meta.faviconUrl)}" />` : '',
    meta.noindex ? '<meta name="robots" content="noindex, nofollow" />' : '',
    meta.jsonLd
      ? `<script type="application/ld+json">${JSON.stringify(meta.jsonLd).replaceAll('<', '\\u003c')}</script>`
      : '',
  ]
    .filter(Boolean)
    .join('\n    ');

  output = output.replace('</head>', `    ${tags}\n  </head>`);

  if (meta.fallbackHtml) {
    output = output.replace('<div id="root"></div>', `<div id="root">${meta.fallbackHtml}</div>`);
  }

  return output;
}

function eventFallbackHtml(event) {
  const date = new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: event.timezone,
  }).format(new Date(event.startsAt));
  const location = event.locationName || (event.locationType === 'online' ? 'Online' : '');

  return `
    <main style="max-width:760px;margin:0 auto;padding:48px 20px;font-family:system-ui,sans-serif;color:#0f172a;">
      <p style="font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#4f46e5;">${escapeHtml(event.organization?.name ?? 'Event')}</p>
      <h1 style="font-size:36px;line-height:1.15;margin:12px 0;">${escapeHtml(event.name)}</h1>
      <p style="color:#475569;">${escapeHtml(date)}${location ? ` · ${escapeHtml(location)}` : ''}</p>
      <p style="line-height:1.7;color:#334155;">${escapeHtml(event.description ?? '')}</p>
      <p><a href="/events/${escapeHtml(event.slug)}/register" style="color:#4f46e5;font-weight:600;">Registrasi event</a></p>
    </main>
  `;
}

async function fetchJson(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(3_000) });
    if (!response.ok) {
      return null;
    }
    return await response.json();
  } catch {
    return null;
  }
}

let brandingCache = { platformName: 'EventPlatform', faviconUrl: '', expiresAt: 0 };

async function getBranding() {
  if (Date.now() < brandingCache.expiresAt) {
    return brandingCache;
  }

  const payload = await fetchJson(`${apiInternalUrl}/api/v1/public/branding`);
  const branding = payload?.data ?? {};
  brandingCache = {
    platformName:
      typeof branding.platformName === 'string' && branding.platformName.trim().length > 0
        ? branding.platformName
        : 'EventPlatform',
    faviconUrl: typeof branding.faviconUrl === 'string' ? branding.faviconUrl : '',
    expiresAt: Date.now() + 60_000,
  };

  return brandingCache;
}

async function renderHtml(requestUrl) {
  const url = new URL(requestUrl, appOrigin);
  const pathname = decodeURIComponent(url.pathname);
  const canonicalUrl = `${appOrigin}${url.pathname}`;
  const baseHtml = await getBaseHtml();
  const branding = await getBranding();
  const platformName = branding.platformName;
  const baseMeta = {
    title: `${platformName} — Event Management Platform`,
    description: `${platformName} — kelola event, peserta, registrasi, QR check-in, dan laporan dalam satu platform.`,
    url: canonicalUrl,
    type: 'website',
    platformName,
    faviconUrl: branding.faviconUrl,
  };

  if (
    pathname === '/' ||
    pathname === '/events' ||
    pathname === '/terms' ||
    pathname === '/privacy'
  ) {
    const titles = {
      '/': `${platformName} — Event Management Platform`,
      '/events': `Katalog Event — ${platformName}`,
      '/terms': `Ketentuan Penggunaan — ${platformName}`,
      '/privacy': `Kebijakan Privasi — ${platformName}`,
    };
    return replaceMeta(baseHtml, { ...baseMeta, title: titles[pathname] });
  }

  if (pathname.startsWith('/app') || pathname.startsWith('/admin')) {
    return replaceMeta(baseHtml, { ...baseMeta, noindex: true });
  }

  if (pathname.startsWith('/q/') || pathname.startsWith('/certificates/')) {
    return replaceMeta(baseHtml, {
      ...baseMeta,
      title: `Tiket / Sertifikat — ${platformName}`,
      noindex: true,
    });
  }

  const registerMatch = pathname.match(/^\/events\/([^/]+)\/register$/);
  if (registerMatch) {
    const eventPayload = await fetchJson(
      `${apiInternalUrl}/api/v1/public/events/${encodeURIComponent(registerMatch[1])}`,
    );
    const event = eventPayload?.data?.event;
    return replaceMeta(baseHtml, {
      ...baseMeta,
      title: event
        ? `Registrasi ${event.name} — ${platformName}`
        : `Registrasi Event — ${platformName}`,
      description: event?.description ?? baseMeta.description,
      noindex: true,
    });
  }

  const eventMatch = pathname.match(/^\/events\/([^/]+)$/);
  if (eventMatch) {
    const eventPayload = await fetchJson(
      `${apiInternalUrl}/api/v1/public/events/${encodeURIComponent(eventMatch[1])}`,
    );
    const event = eventPayload?.data?.event;
    if (event) {
      const description =
        event.description ??
        `${event.name} pada ${new Intl.DateTimeFormat('id-ID', {
          dateStyle: 'long',
          timeZone: event.timezone,
        }).format(new Date(event.startsAt))}.`;
      return replaceMeta(baseHtml, {
        ...baseMeta,
        title: `${event.name} — ${platformName}`,
        description,
        image: event.posterUrl ?? undefined,
        fallbackHtml: eventFallbackHtml(event),
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'Event',
          name: event.name,
          description: event.description ?? undefined,
          startDate: event.startsAt,
          endDate: event.endsAt,
          eventStatus: 'https://schema.org/EventScheduled',
          eventAttendanceMode:
            event.locationType === 'online'
              ? 'https://schema.org/OnlineEventAttendanceMode'
              : 'https://schema.org/OfflineEventAttendanceMode',
          location:
            event.locationType === 'online'
              ? {
                  '@type': 'VirtualLocation',
                  url: event.onlineUrl ?? canonicalUrl,
                }
              : {
                  '@type': 'Place',
                  name: event.locationName ?? event.address ?? 'Lokasi event',
                  address: event.address ?? undefined,
                },
          organizer: event.organization
            ? {
                '@type': 'Organization',
                name: event.organization.name,
              }
            : undefined,
          url: canonicalUrl,
          image: event.posterUrl ?? undefined,
        },
      });
    }
  }

  return replaceMeta(baseHtml, baseMeta);
}

function securityHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  };
}

async function proxyRequest(req, res) {
  try {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(chunk);
    }

    const headers = {};
    for (const [key, value] of Object.entries(req.headers)) {
      if (
        ['host', 'connection', 'content-length', 'transfer-encoding'].includes(key) ||
        value === undefined
      ) {
        continue;
      }
      headers[key] = Array.isArray(value) ? value.join(', ') : value;
    }
    headers['x-forwarded-host'] = req.headers.host ?? '';
    headers['x-forwarded-proto'] = req.headers['x-forwarded-proto'] ?? 'http';

    const response = await fetch(`${apiInternalUrl}${req.url}`, {
      method: req.method,
      headers,
      body: ['GET', 'HEAD'].includes(req.method ?? 'GET') ? undefined : Buffer.concat(chunks),
      signal: AbortSignal.timeout(60_000),
      redirect: 'manual',
    });

    const responseHeaders = securityHeaders();
    const contentType = response.headers.get('content-type');
    if (contentType) {
      responseHeaders['Content-Type'] = contentType;
    }
    const cacheControl = response.headers.get('cache-control');
    if (cacheControl) {
      responseHeaders['Cache-Control'] = cacheControl;
    }
    const contentDisposition = response.headers.get('content-disposition');
    if (contentDisposition) {
      responseHeaders['Content-Disposition'] = contentDisposition;
    }
    const location = response.headers.get('location');
    if (location) {
      responseHeaders.Location = location;
    }
    const setCookies = response.headers.getSetCookie?.() ?? [];
    if (setCookies.length > 0) {
      responseHeaders['Set-Cookie'] = setCookies;
    }

    res.writeHead(response.status, responseHeaders);
    const buffer = Buffer.from(await response.arrayBuffer());
    res.end(buffer);
  } catch {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ success: false, error: { code: 'API_UNAVAILABLE' } }));
  }
}

async function serveStatic(req, res, pathname) {
  const relative = pathname.replace(/^\/+/, '');
  const filePath = path.resolve(distDir, relative);

  if (!filePath.startsWith(distDir) || !existsSync(filePath)) {
    return false;
  }

  const extension = path.extname(filePath).toLowerCase();
  const isAppleAssociation = pathname === '/.well-known/apple-app-site-association';
  const headers = {
    ...securityHeaders(),
    'Content-Type': isAppleAssociation
      ? 'application/json; charset=utf-8'
      : (mimeTypes[extension] ?? 'application/octet-stream'),
    'Cache-Control': pathname.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=300',
  };

  res.writeHead(200, headers);
  createReadStream(filePath).pipe(res);
  return true;
}

async function serveSitemap(res) {
  const payload = await fetchJson(`${apiInternalUrl}/api/v1/public/events?limit=50`);
  const events = payload?.data?.items ?? [];
  const urls = [
    `${appOrigin}/`,
    `${appOrigin}/events`,
    ...events.map((event) => `${appOrigin}/events/${event.slug}`),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((url) => `  <url><loc>${escapeHtml(url)}</loc></url>`)
    .join('\n')}\n</urlset>`;
  res.writeHead(200, {
    ...securityHeaders(),
    'Content-Type': 'application/xml; charset=utf-8',
    'Cache-Control': 'public, max-age=600',
  });
  res.end(xml);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', appOrigin);
  const pathname = decodeURIComponent(url.pathname);

  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/uploads/') ||
    pathname === '/get-app' ||
    pathname === '/get-app/' ||
    pathname === '/health' ||
    pathname.startsWith('/health/')
  ) {
    await proxyRequest(req, res);
    return;
  }

  if (pathname === '/robots.txt') {
    res.writeHead(200, {
      ...securityHeaders(),
      'Content-Type': 'text/plain; charset=utf-8',
    });
    res.end(
      `User-agent: *\nAllow: /\nDisallow: /app\nDisallow: /admin\nSitemap: ${appOrigin}/sitemap.xml\n`,
    );
    return;
  }

  if (pathname === '/sitemap.xml') {
    await serveSitemap(res);
    return;
  }

  if (
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/.well-known/') ||
    path.extname(pathname)
  ) {
    const served = await serveStatic(req, res, pathname);
    if (served) {
      return;
    }

    res.writeHead(404, {
      ...securityHeaders(),
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end('Not found');
    return;
  }

  try {
    const html = await renderHtml(req.url ?? '/');
    res.writeHead(200, {
      ...securityHeaders(),
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(html);
  } catch {
    res.writeHead(500, {
      ...securityHeaders(),
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(
      await getBaseHtml().catch(
        () =>
          '<!doctype html><html lang="id"><head><meta charset="UTF-8" /></head><body></body></html>',
      ),
    );
  }
});

server.listen(port, () => {
  console.log(`Web SSR server listening on http://localhost:${port}`);
});
