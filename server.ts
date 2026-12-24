import compression from 'compression';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { decode, encode } from '@msgpack/msgpack';
import { WebSocketServer, WebSocket } from 'ws';
import { dispatchRpc } from './server/handlers.js';
import { db } from './server/db.js';
import type { RpcEvent, RpcRequest } from './shared/types.js';

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.disable('x-powered-by');
app.use(compression());
app.use(express.json({ limit: '2mb' }));
app.use(express.raw({ type: 'application/msgpack', limit: '2mb' }));

const clients = new Set<WebSocket>();

function broadcast(event: RpcEvent): void {
  if (clients.size === 0) return;
  const packed = encode(event);
  for (const ws of clients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(packed);
    }
  }
}

app.get('/api/health', (_req, res) => {
  const journalMode = String(db.pragma('journal_mode', { simple: true }));
  res.json({ ok: true, engine: 'sqlite', journalMode, wsClients: clients.size });
});

// Lightweight HTTP fallback matching the exact same binary MessagePack RPC contract
app.post('/api/rpc', (req, res) => {
  const contentType = req.headers['content-type'] || '';
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  let rpcReq: RpcRequest;
  try {
    if (contentType.includes('application/msgpack') && Buffer.isBuffer(req.body)) {
      rpcReq = decode(req.body) as RpcRequest;
    } else {
      rpcReq = req.body as RpcRequest;
    }
  } catch {
    res.status(400).json({ id: 0, ok: false, error: 'Malformed RPC payload.' });
    return;
  }

  const response = dispatchRpc(
    {
      id: Number(rpcReq?.id) || 0,
      method: String(rpcReq?.method ?? ''),
      params: rpcReq?.params ?? {},
      token: bearerToken ?? rpcReq?.token ?? null,
    },
    broadcast
  );

  if (req.headers.accept?.includes('application/msgpack')) {
    res.setHeader('Content-Type', 'application/msgpack');
    res.send(Buffer.from(encode(response)));
    return;
  }
  res.json(response);
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  clients.add(ws);
  ws.on('message', (raw, isBinary) => {
    try {
      let rpcReq: RpcRequest;
      if (isBinary) {
        const buf = raw instanceof Buffer ? raw : Buffer.from(raw as ArrayBuffer);
        rpcReq = decode(buf) as RpcRequest;
      } else {
        rpcReq = JSON.parse(raw.toString()) as RpcRequest;
      }
      const response = dispatchRpc(rpcReq, broadcast);
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(encode(response));
      }
    } catch {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(encode({ id: 0, ok: false, error: 'Invalid binary RPC frame.' }));
      }
    }
  });
  ws.on('close', () => clients.delete(ws));
  ws.on('error', () => clients.delete(ws));
});

async function start() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(
        express.static(distDir, {
          maxAge: '1y',
          immutable: true,
          index: false,
        })
      );
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`OpenMedium server running on http://localhost:${PORT} (SQLite WAL + WS Binary RPC)`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
