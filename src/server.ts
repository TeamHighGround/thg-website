import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse
} from '@angular/ssr/node';
import express from 'express';
import { join } from 'node:path';

/**
 * Serveur de rendu du site THG.
 *
 * Il ne sert QUE l'application Angular. En production, nginx route `/api` et
 * `/media` directement vers l'API Express (dépôt `thg-api`) : ces chemins
 * n'arrivent jamais ici.
 *
 * Sans ce fichier — et sans `outputMode: "server"` dans `angular.json` — le
 * build se contente de prérendre les pages et n'émet aucun serveur. Les routes
 * déclarées `RenderMode.Server` dans `app.routes.server.ts` seraient alors
 * figées au moment du build, et le contenu modifié depuis le panel
 * n'apparaîtrait qu'après un redéploiement.
 */
const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
/**
 * nginx forwards `X-Forwarded-For` and `X-Forwarded-Proto`; since Angular 20.3 any
 * proxy header that is not listed here makes the engine fall back to client-side
 * rendering (empty HTML for search engines). `X-Forwarded-Host` and `-Prefix` stay
 * untrusted: the allowed hosts are fixed in `angular.json` (`security.allowedHosts`).
 */
const angularApp = new AngularNodeAppEngine({
  trustProxyHeaders: ['x-forwarded-for', 'x-forwarded-proto']
});

/**
 * Build outputs whose name carries a content hash (`main-QINDNIFO.js`,
 * `chunk-CCkn47_2.js`, `styles-…`, `bundle-assets/…`): a new content means a new
 * URL, so they can be cached for a year. Allow-list on purpose: a generic
 * "-XXXXXXXX" pattern could one day match an unhashed file such as a logo.
 */
const HASHED_FILE =
  /[\\/](?:main|chunk|polyfills|styles)-[A-Za-z0-9_-]{8}\.(?:js|css)$|[\\/]bundle-assets[\\/]/;

/**
 * Content Security Policy of the public site. Scripts: the site, Umami and the X
 * widget (SSBU page) only; `'unsafe-inline'` stays because Angular inlines its event
 * replay script in the server-rendered HTML. Everything else is closed: no plugin, no
 * framing of the site (clickjacking), no `<base>` or form pointing elsewhere, and
 * connections only to the site and its analytics.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://analytics.teamhighground.fr https://platform.twitter.com https://cdn.syndication.twimg.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://platform.twitter.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://analytics.teamhighground.fr",
  'frame-src https://platform.twitter.com https://syndication.twitter.com',
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'"
].join('; ');

/**
 * Security headers on everything this server sends (pages and static files). The API
 * sets its own (helmet). HSTS matches the API's, already sent on this domain; it and
 * `upgrade-insecure-requests` only apply behind HTTPS, so the local dev server on
 * http://localhost keeps working.
 */
app.use((req, res, next) => {
  const https = req.get('x-forwarded-proto') === 'https';
  res.setHeader(
    'Content-Security-Policy',
    https ? `${CONTENT_SECURITY_POLICY}; upgrade-insecure-requests` : CONTENT_SECURITY_POLICY
  );
  if (https) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  next();
});

/**
 * Fichiers statiques du bundle navigateur.
 * `index: false` : la page d'accueil doit passer par le rendu Angular, pas être
 * servie telle quelle depuis le disque.
 * Everything without a hash (robots.txt, sitemap.xml, files from `public/` and
 * `src/assets/`) keeps its URL across deploys: `no-cache` makes browsers
 * revalidate it (ETag, 304) instead of keeping a stale copy for a year.
 */
app.use(
  express.static(browserDistFolder, {
    cacheControl: false,
    index: false,
    redirect: false,
    setHeaders: (res, path) => {
      res.setHeader(
        'Cache-Control',
        HASHED_FILE.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache'
      );
    }
  })
);

/** Tout le reste part au moteur de rendu Angular. */
app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) =>
      response ? writeResponseToNodeResponse(response, res) : next()
    )
    .catch(next);
});

if (isMainModule(import.meta.url)) {
  const port = Number(process.env['PORT'] ?? 4000);
  app.listen(port, () => {
    console.log(`Serveur SSR THG démarré sur http://localhost:${port}`);
  });
}

export const reqHandler = createNodeRequestHandler(app);
