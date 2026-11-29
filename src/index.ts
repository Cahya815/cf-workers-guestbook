/**
 * Cloudflare Worker entry point for the Mini Guestbook app.
 *
 * Serves static frontend assets from ./public via env.ASSETS and handles
 * dynamic serverless API routes (/api/health, /api/notes) inside V8 isolates.
 */

export interface Env {
  ASSETS: Fetcher;
  // Optional KV binding so first deploy from GitHub succeeds without extra setup.
  // Once a KV namespace named NOTES_KV is bound in Cloudflare Dashboard,
  // notes persist globally across isolates and deployments.
  NOTES_KV?: KVNamespace;
}

interface GuestNote {
  id: string;
  author: string;
  message: string;
  colo: string;
  createdAt: string;
}

const KV_KEY = 'guestbook:notes:v1';
const MAX_NOTES = 50;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_POSTS = 5;

const SEED_NOTES: GuestNote[] = [
  {
    id: 'seed-1',
    author: 'Cahya',
    message: 'Halo! Ini mini guestbook yang jalan di atas Cloudflare Workers.',
    colo: 'EDGE',
    createdAt: '2026-11-28T07:00:00.000Z',
  },
  {
    id: 'seed-2',
    author: 'Guest',
    message: 'Request kamu diproses langsung oleh serverless function di edge node terdekat.',
    colo: 'EDGE',
    createdAt: '2026-11-28T07:05:00.000Z',
  },
];

// Fallback in-memory storage used only when NOTES_KV is not yet bound.
// Because isolates are stateless and recycled automatically, isolate memory resets on cold start.
let isolateFallbackNotes: GuestNote[] = [...SEED_NOTES];
const postTimestampsByIp = new Map<string, number[]>();

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

/** Builds a JSON response with consistent security and no-cache headers. */
function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
    },
  });
}

/** Extracts Cloudflare edge datacenter code (e.g. SIN, CGK) when available. */
function getEdgeInfo(request: Request): { colo: string; country: string } {
  const cf = (request as Request & { cf?: { colo?: string; country?: string } }).cf;
  return {
    colo: cf?.colo || 'LOCAL',
    country: cf?.country || 'ID',
  };
}

/** Collapses excess whitespace and trims control chars before storage. */
function cleanText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Simple per-isolate sliding window rate limit to prevent burst spam. */
function isRateLimited(ip: string, now: number): boolean {
  const recent = (postTimestampsByIp.get(ip) || []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS
  );
  if (recent.length >= RATE_LIMIT_MAX_POSTS) {
    postTimestampsByIp.set(ip, recent);
    return true;
  }
  recent.push(now);
  postTimestampsByIp.set(ip, recent);
  return false;
}

/** Reads guestbook notes from KV when bound, or falls back to isolate memory. */
async function readNotes(
  env: Env
): Promise<{ notes: GuestNote[]; persistence: 'cloudflare-kv' | 'isolate-memory' }> {
  if (!env.NOTES_KV) {
    return { notes: isolateFallbackNotes, persistence: 'isolate-memory' };
  }

  const stored = await env.NOTES_KV.get<GuestNote[]>(KV_KEY, 'json');
  if (!Array.isArray(stored)) {
    return { notes: [...SEED_NOTES], persistence: 'cloudflare-kv' };
  }

  return { notes: stored, persistence: 'cloudflare-kv' };
}

/** Saves the new note at the top of the list and enforces MAX_NOTES cap. */
async function appendNote(env: Env, note: GuestNote): Promise<GuestNote[]> {
  const { notes } = await readNotes(env);
  const updated = [note, ...notes].slice(0, MAX_NOTES);

  if (env.NOTES_KV) {
    // Single KV write per POST avoids KV's 1-write/sec per-key limit on fresh namespaces.
    await env.NOTES_KV.put(KV_KEY, JSON.stringify(updated));
  } else {
    isolateFallbackNotes = updated;
  }

  return updated;
}

async function handleApi(request: Request, env: Env, pathname: string): Promise<Response> {
  const edge = getEdgeInfo(request);

  if (pathname === '/api/health') {
    if (request.method !== 'GET') {
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }
    return jsonResponse({
      status: 'ok',
      runtime: 'Cloudflare Workers (V8 Isolate)',
      edgeColo: edge.colo,
      country: edge.country,
      persistence: env.NOTES_KV ? 'cloudflare-kv' : 'isolate-memory',
      timestamp: new Date().toISOString(),
    });
  }

  if (pathname === '/api/notes') {
    if (request.method === 'GET') {
      const { notes, persistence } = await readNotes(env);
      return jsonResponse({
        notes,
        persistence,
        edgeColo: edge.colo,
      });
    }

    if (request.method === 'POST') {
      const clientIp = request.headers.get('CF-Connecting-IP') || 'local';
      if (isRateLimited(clientIp, Date.now())) {
        return jsonResponse(
          { error: 'Terlalu banyak pesan dalam 1 menit. Tunggu sebentar ya.' },
          429
        );
      }

      let body: Record<string, unknown>;
      try {
        const parsed = await request.json();
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return jsonResponse({ error: 'Format payload harus JSON object.' }, 400);
        }
        body = parsed as Record<string, unknown>;
      } catch {
        return jsonResponse({ error: 'JSON body tidak valid.' }, 400);
      }

      const author = cleanText(body.author);
      const message = cleanText(body.message);

      if (author.length < 2 || author.length > 40) {
        return jsonResponse({ error: 'Nama harus 2–40 karakter.' }, 400);
      }
      if (message.length < 3 || message.length > 280) {
        return jsonResponse({ error: 'Pesan harus 3–280 karakter.' }, 400);
      }

      const newNote: GuestNote = {
        id: crypto.randomUUID(),
        author,
        message,
        colo: edge.colo,
        createdAt: new Date().toISOString(),
      };

      let notes: GuestNote[];
      try {
        notes = await appendNote(env, newNote);
      } catch {
        return jsonResponse(
          { error: 'Penyimpanan KV sedang sibuk. Coba kirim ulang beberapa detik lagi.' },
          503
        );
      }

      return jsonResponse(
        {
          note: newNote,
          notes,
          total: notes.length,
          edgeColo: edge.colo,
          persistence: env.NOTES_KV ? 'cloudflare-kv' : 'isolate-memory',
        },
        201
      );
    }

    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  return jsonResponse({ error: 'API endpoint not found' }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      return handleApi(request, env, url.pathname);
    }

    // Serve static frontend files from ./public
    const assetResponse = await env.ASSETS.fetch(request);
    const headers = new Headers(assetResponse.headers);
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
      headers.set(key, value);
    }

    return new Response(assetResponse.body, {
      status: assetResponse.status,
      statusText: assetResponse.statusText,
      headers,
    });
  },
} satisfies ExportedHandler<Env>;
