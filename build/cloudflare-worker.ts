import handler from "vinext/server/fetch-handler";

export default {
  fetch(request: Request, env: Cloudflare.Env, context: ExecutionContext) {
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

    return handler.fetch(new Request(request, { headers }), env, context);
  },
};
