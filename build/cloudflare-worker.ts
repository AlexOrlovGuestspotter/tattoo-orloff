import { createGuest } from '../app/guest-access';
import { readIdentity, readSessionToken, makeSessionCookie, normalizeEmail, isLocalAuthRequest, allowAttempt } from '../app/orloff-auth';
import handler from "vinext/server/fetch-handler";

export default {
  async fetch(request: Request, env: Cloudflare.Env, context: ExecutionContext) {
    const url = new URL(request.url);
    if (url.pathname === "/api/stripe" || url.pathname === "/mcp") {
      return new Response("Not found", { status: 404 });
    }
    if (request.method === "POST" && request.headers.get("origin") !== url.origin) {
      return new Response("Forbidden", { status: 403 });
    }
    const headers = new Headers(request.headers);
    for (const name of [...headers.keys()]) {
      if (name.startsWith("oai-authenticated-user-")) headers.delete(name);
    }

    if (request.method === "GET" && url.pathname === "/" && url.searchParams.has("studio")) {
      const email = normalizeEmail(env.ARTIST_EMAIL ?? "");
      const token = readSessionToken(headers.get("cookie"), isLocalAuthRequest(url, env.ORLOFF_DEPLOYMENT));
      const identity = env.DB && token ? await readIdentity(env.DB, token, email) : null;
      if (identity?.role !== "artist") {
        const location = "/signin?mode=artist&return_to=" + encodeURIComponent(url.pathname + url.search);
        return new Response(null, { status: 303, headers: { Location: location, "Cache-Control": "private, no-store" } });
      }
    }

    let guestToken: string | undefined;
    if (env.DB && ['/api/workspace', '/api/flash', '/api/assets', '/api/availability'].includes(url.pathname)) {
      const token = readSessionToken(headers.get('cookie'), isLocalAuthRequest(url, env.ORLOFF_DEPLOYMENT));
      const identity = token ? await readIdentity(env.DB, token, (env.ARTIST_EMAIL ?? '').trim().toLowerCase()) : null;
      if (!identity) {
        const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
        if (!await allowAttempt(env.DB, env.AUTH_CODE_SECRET ?? 'guest-session', 'guest:ip:' + ip, 60, 60_000)) {
          return new Response('Please try again later.', { status: 429 });
        }
        guestToken = await createGuest(env.DB);
        headers.set('cookie', (headers.get('cookie') ?? '').split(';').filter(part => !/^\s*(?:__Host-orloff_session|orloff_local_session)=/.test(part)).join(';') + '; ' + makeSessionCookie(guestToken, url, env.ORLOFF_DEPLOYMENT).split(';')[0]);
      }
    }
    if (env.DB && url.pathname === '/api/assets' && request.method === 'POST') {
      const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
      if (!await allowAttempt(env.DB, env.AUTH_CODE_SECRET ?? 'guest-upload', 'upload:ip:' + ip, 60, 15 * 60_000)) {
        return new Response('Please wait before uploading more files.', { status: 429 });
      }
    }
    const response = await handler.fetch(new Request(request, { headers }), env, context);
    if (!guestToken) return response;
    const outgoing = new Response(response.body, response);
    outgoing.headers.append('Set-Cookie', makeSessionCookie(guestToken, url, env.ORLOFF_DEPLOYMENT));
    outgoing.headers.set('Cache-Control', 'private, no-store');
    return outgoing;
  },
};
