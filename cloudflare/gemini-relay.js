// Пересылка запросов «Помощника» к Gemini (Omni) из региона США.
// Ключ здесь не хранится: его присылает сервер «Помощника» в заголовке x-goog-api-key.
const G = 'https://generativelanguage.googleapis.com';
export default {
  async fetch(req) {
    const u = new URL(req.url);
    const okPost = req.method === 'POST' && u.pathname === '/v1beta/interactions';
    const okGet = req.method === 'GET' && /^\/v1beta\/files\/[A-Za-z0-9_-]+:download$/.test(u.pathname);
    if (u.pathname === '/where') { const t = await fetch('https://www.cloudflare.com/cdn-cgi/trace').then((r) => r.text()); return new Response(t, {headers: {'content-type': 'text/plain'}}); }
    if (!okPost && !okGet) return new Response('gemini relay', {status: 404});
    const key = req.headers.get('x-goog-api-key');
    if (!key) return new Response('no key', {status: 401});
    const h = {'x-goog-api-key': key};
    if (okPost) h['content-type'] = 'application/json';
    const r = await fetch(G + u.pathname + u.search, {method: req.method, headers: h, body: okPost ? req.body : undefined});
    return new Response(r.body, {status: r.status, headers: {'content-type': r.headers.get('content-type') || 'application/octet-stream'}});
  },
};
