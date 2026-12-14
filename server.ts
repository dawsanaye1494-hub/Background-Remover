import express from 'express';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';

const app = express();
const port = Number(process.env.PORT) || 3000;
const distDir = path.resolve(process.cwd(), 'dist');
const IMGLY_CDN_BASE =
  'https://staticimgly.com/@imgly/background-removal-data/1.7.0/dist';

app.disable('x-powered-by');
app.set('trust proxy', true);

// Enable crossOriginIsolated for multi-threaded ONNX WebAssembly without blocking fonts/CDN assets
app.use((_req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  next();
});

app.get('/healthz', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

// Same-origin streaming proxy for @imgly/background-removal model & wasm assets
app.get('/api/imgly/:file', async (req, res) => {
  const file = req.params.file;
  if (!/^[a-zA-Z0-9._-]+$/.test(file)) {
    res.status(400).json({ error: 'Invalid asset name' });
    return;
  }

  try {
    const upstream = await fetch(`${IMGLY_CDN_BASE}/${file}`);
    if (!upstream.ok || !upstream.body) {
      res.status(upstream.status || 502).end();
      return;
    }

    const contentType = upstream.headers.get('content-type');
    const contentLength = upstream.headers.get('content-length');
    if (contentType) res.setHeader('Content-Type', contentType);
    if (contentLength) res.setHeader('Content-Length', contentLength);
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');

    const nodeStream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
    nodeStream.on('error', () => {
      if (!res.headersSent) res.status(502).end();
      else res.end();
    });
    nodeStream.pipe(res);
  } catch {
    if (!res.headersSent) {
      res.status(502).json({ error: 'Failed to fetch segmentation asset' });
    }
  }
});

if (fs.existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      maxAge: '1h',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    })
  );

  app.get('*', (req, res) => {
    if (req.path.startsWith('/assets/') || req.path.startsWith('/src/assets/')) {
      res.status(404).end();
      return;
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(port, '0.0.0.0', () => {
  console.log(`ClearCut Studio listening on http://0.0.0.0:${port}`);
});
