import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import { createApiApp } from './backend/apiApp.js';
import { emitLog } from './backend/logger.js';

const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  const app = createApiApp();

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    emitLog('info', 'System', `KxnLy Tool Ultimate backend initialized on port ${PORT}.`);
    console.log(`KxnLy Tool Ultimate running on http://localhost:${PORT}`);
  });
}

startServer();
