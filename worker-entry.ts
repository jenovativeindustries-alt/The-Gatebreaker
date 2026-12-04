// Worker entry — wraps the TanStack Start server handler to add security
// headers to EVERY response.
//
// Why a wrapper: the public/_headers file is NOT honored by this deploy
// path (deploy-assets uploads the worker + assets through the API, and the
// custom worker serves the HTML — a live check showed no CSP /
// X-Frame-Options on either the page or static assets). So the worker
// itself must set the headers. This file is the esbuild entry (see
// publish/deploy: esbuild worker-entry.ts --outfile=dist/worker-bundle.js);
// it imports the built server entry and re-exports its fetch, wrapped.
//
// The CSP keeps 'unsafe-inline' for scripts and styles because the app
// needs its inline theme-init script and the framework's hydration scripts,
// plus Google Fonts. It still blocks clickjacking (frame-ancestors),
// plugins (object-src), base-tag injection (base-uri), and MIME sniffing.
// javascript: links are already rejected by safeHttpUrl in code; this is
// the second layer, not the first.

import serverHandler from "./dist/server/index.js";

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Content-Security-Policy":
    "default-src 'self'; img-src 'self' data: https:; font-src 'self' https://fonts.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self' mailto:; object-src 'none'",
};

type FetchHandler = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Response | Promise<Response>;
};

const inner = serverHandler as unknown as FetchHandler;

export default {
  async fetch(request: Request, env: unknown, ctx: unknown): Promise<Response> {
    const response = await inner.fetch(request, env, ctx);
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      if (!headers.has(name)) headers.set(name, value);
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
};
