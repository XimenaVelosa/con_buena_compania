// Same-origin proxy. BACKEND_URL may override the verified production backend.
// Passwords and session tokens never appear in public configuration or browser storage.
module.exports = async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  const backend = process.env.BACKEND_URL || 'https://con-buena-compania-backend.vercel.app';
  const requestUrl = new URL(request.url, 'https://crm.local');
  const route = requestUrl.searchParams.get('route') || (typeof request.query?.route === 'string' ? request.query.route : '');
  const path = route ? `/${route}` : requestUrl.pathname.replace(/^\/api/, '');
  const serviceRequestRoute = (path === '/service-requests' && ['GET', 'POST'].includes(request.method))
    || (path === '/service-requests/options' && request.method === 'GET')
    || (path === '/service-requests/scheduled' && request.method === 'GET')
    || (/^\/service-requests\/[a-f0-9-]{36}$/.test(path) && request.method === 'DELETE')
    || (/^\/service-requests\/[a-f0-9-]{36}\/(?:schedule|quotation)$/.test(path) && request.method === 'POST');
  const crmRoute = (/^\/(?:auth\/(?:login|logout|session)|clients(?:\/(?:privacy-notice|activity-options))?)$/.test(path)
    && ['GET', 'POST'].includes(request.method))
    || (/^\/clients\/[a-f0-9-]{36}$/.test(path) && ['GET', 'DELETE'].includes(request.method));
  const serviceOrderRoute = (/^\/clients\/[a-f0-9-]{36}\/service-orders$/.test(path) && request.method === 'POST')
    || (/^\/clients\/[a-f0-9-]{36}\/service-orders\/[a-f0-9-]{36}$/.test(path) && ['PUT', 'DELETE'].includes(request.method));
  const pbaRoute = /^\/clients\/[a-f0-9-]{36}\/pba$/.test(path) && request.method === 'PUT';
  const usersRoute = (path === '/users' && ['GET', 'POST'].includes(request.method))
    || (/^\/users\/[a-f0-9-]{36}\/password$/.test(path) && request.method === 'PATCH')
    || (/^\/users\/[a-f0-9-]{36}$/.test(path) && request.method === 'DELETE');
  const companionRoute = (path === '/companion/orders' && request.method === 'GET')
    || (/^\/companion\/orders\/[a-f0-9-]{36}\/start$/.test(path) && request.method === 'POST');
  if (!serviceRequestRoute && !crmRoute && !serviceOrderRoute && !pbaRoute && !usersRoute && !companionRoute) {
    response.status(404).json({ message: 'Ruta no disponible.' }); return;
  }
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method) && request.headers['x-crm-request'] !== '1') {
    response.status(403).json({ message: 'Solicitud no autorizada.' }); return;
  }
  try {
    const base = new URL(backend.endsWith('/') ? backend : `${backend}/`);
    if (base.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(base.hostname)) throw new Error('Invalid backend protocol');
    const headers = { 'Content-Type': 'application/json', 'X-CRM-Request': '1' };
    if (request.headers.cookie) headers.Cookie = request.headers.cookie;
    if (request.headers.origin) headers.Origin = request.headers.origin;
    const upstreamUrl = new URL(path.slice(1), base);
    const page = requestUrl.searchParams.get('page');
    if (path === '/service-requests' && request.method === 'GET' && page !== null) {
      upstreamUrl.searchParams.set('page', page);
    }
    const serviceDate = requestUrl.searchParams.get('date');
    if (path === '/companion/orders' && request.method === 'GET' && serviceDate !== null) upstreamUrl.searchParams.set('date', serviceDate);
    const upstream = await fetch(upstreamUrl, {
      method: request.method, headers, redirect: 'error', signal: AbortSignal.timeout(20000),
      ...(['POST', 'PUT', 'PATCH'].includes(request.method) ? { body: typeof request.body === 'string' ? request.body : JSON.stringify(request.body || {}) } : {}),
    });
    const cookies = upstream.headers.getSetCookie();
    if (cookies.length) response.setHeader('Set-Cookie', cookies);
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.status(upstream.status).send(await upstream.text());
  } catch {
    response.status(502).json({ message: 'No pudimos conectar con el sistema. Vuelve a intentar en unos momentos.' });
  }
};
