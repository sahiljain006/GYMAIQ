import type { IncomingMessage, ServerResponse } from 'http';
import { createApiApp } from '../server/app.ts';

const app = createApiApp();

interface VercelRequest extends IncomingMessage {
  body?: unknown;
  _body?: boolean;
}

export default function handler(req: VercelRequest, res: ServerResponse) {
  if (req.url) {
    try {
      const parsedUrl = new URL(req.url, 'http://localhost');
      const routeParam = parsedUrl.searchParams.get('__route');
      if (routeParam !== null) {
        parsedUrl.searchParams.delete('__route');
        const cleanRoute = routeParam.replace(/^\/+/, '');
        if (parsedUrl.pathname === '/api/index' || parsedUrl.pathname === '/api') {
          parsedUrl.pathname = cleanRoute ? `/api/${cleanRoute}` : '/api/health';
        }
        const qs = parsedUrl.searchParams.toString();
        req.url = qs ? `${parsedUrl.pathname}?${qs}` : parsedUrl.pathname;
      }
    } catch {
      // Preserve original URL if URL parsing fails
    }
  }

  // If Vercel runtime pre-parsed req.body and drained the request stream,
  // flag _body so Express's express.json() skips waiting on an ended stream.
  if (req.body !== undefined && req.readableEnded) {
    if (typeof req.body === 'string') {
      try {
        req.body = req.body.trim() ? JSON.parse(req.body) : {};
      } catch {
        req.body = {};
      }
    }
    req._body = true;
  }

  return app(req as unknown as Parameters<typeof app>[0], res as unknown as Parameters<typeof app>[1]);
}
