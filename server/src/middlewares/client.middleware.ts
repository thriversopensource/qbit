import { extname, resolve } from 'node:path';
import express, { Router } from 'express';

/** Serves the built Angular app the way client/nginx.conf does. */
export function serveClient(dir: string): Router {
  const root = resolve(dir);
  const router = Router();
  router.use(
    express.static(root, {
      index: false,
      setHeaders: (res, path) => {
        // Hashed bundles never change under the same name.
        const hashed = ['.js', '.css'].includes(extname(path));
        res.set('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    }),
  );
  // Any other address is a page of the app. A missing bundle must stay a 404.
  router.get(/.*/, (req, res, next) => {
    if (['.js', '.css'].includes(extname(req.path))) return next();
    res.set('Cache-Control', 'no-cache').sendFile('index.html', { root });
  });
  return router;
}
