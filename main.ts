const TARGET_DOMAIN = Deno.env.get("TARGET_DOMAIN") || "";
const RELAY_PATH = Deno.env.get("RELAY_PATH") || "/relay";
const RELAY_KEY = Deno.env.get("RELAY_KEY") || "";
const UPSTREAM_TIMEOUT_MS = Number(Deno.env.get("UPSTREAM_TIMEOUT_MS") || "30000");

function isAllowedMethod(method: string) {
  return ["GET", "POST", "HEAD"].includes(method);
}

function normalizeRelayPath(path: string) {
  if (!path.startsWith("/")) return "/" + path;
  return path.replace(/\/+$/, "");
}

const relayPathNormalized = normalizeRelayPath(RELAY_PATH);

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);

  if (!isAllowedMethod(req.method)) {
    return new Response("Method Not Allowed", { status: 405 });
  }

  if (!url.pathname.startsWith(relayPathNormalized)) {
    return new Response("Not Found", { status: 404 });
  }

  if (RELAY_KEY) {
    const key = req.headers.get("x-relay-key");
    if (key !== RELAY_KEY) {
      return new Response("Forbidden", { status: 403 });
    }
  }

  const upstreamPath = url.pathname.slice(relayPathNormalized.length) || "/";
  const upstreamUrl = `https://${TARGET_DOMAIN}${upstreamPath}${url.search}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const upstreamRes = await fetch(upstreamUrl, {
      method: req.method,
      headers: req.headers,
      body: req.body,
      signal: controller.signal,
      redirect: "manual",
    });

    clearTimeout(timeout);

    const headers = new Headers(upstreamRes.headers);
    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      headers,
    });

  } catch (err) {
    clearTimeout(timeout);
    return new Response("Upstream request failed", { status: 502 });
  }
});
