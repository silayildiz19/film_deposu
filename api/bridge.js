const upstream = 'https://film-panosu.toastyeasel3.chatgpt.site';
const routes = new Set([
  'GET board', 'POST films', 'GET admin/board', 'POST admin/login',
  'POST admin/logout', 'POST admin/settings', 'POST admin/film'
]);

function error(message, status) {
  return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname.slice('/api/'.length);
    const route = path === 'bridge' ? url.searchParams.get('route') : path;
    if (!routes.has(request.method + ' ' + route)) return error('Sayfa bulunamadı.', 404);

    const isPost = request.method === 'POST';
    if (isPost && request.headers.get('origin') !== url.origin) return error('Geçersiz kaynak.', 403);

    const headers = new Headers();
    if (isPost) {
      const contentType = request.headers.get('content-type');
      if (!contentType?.startsWith('application/json')) return error('Geçersiz istek.', 400);
      if (Number(request.headers.get('content-length')) > 4096) return error('İstek çok uzun.', 413);
      headers.set('Content-Type', contentType);
      headers.set('Origin', upstream);
    }
    if (route.startsWith('admin/')) {
      const session = request.headers.get('cookie')?.split(';').map(value => value.trim())
        .find(value => value.startsWith('__Host-film-admin='));
      if (session) headers.set('Cookie', session);
    }

    try {
      const result = await fetch(upstream + '/api/' + route, {
        method: request.method,
        headers,
        body: isPost ? request.body : null,
        ...(isPost && request.body ? { duplex: 'half' } : {}),
        redirect: 'manual',
        signal: AbortSignal.timeout(15000)
      });
      if (!(result.headers.get('content-type') ?? '').includes('application/json')) {
        return error('Film panosuna şu anda ulaşılamıyor.', 502);
      }
      const responseHeaders = new Headers({
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      });
      if (route === 'admin/login' || route === 'admin/logout') {
        const session = result.headers.get('set-cookie');
        if (session?.startsWith('__Host-film-admin=')) responseHeaders.set('Set-Cookie', session);
      }
      return new Response(result.body, { status: result.status, headers: responseHeaders });
    } catch {
      return error('Film panosuna şu anda ulaşılamıyor.', 502);
    }
  }
};
