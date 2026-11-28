const genres = ['Animasyon', 'Bilim Kurgu', 'Aksiyon', 'Komedi', 'Dram', 'Fantastik', 'Macera', 'Gizem', 'Belgesel', 'Klasik', 'Diğer'];
const encoder = new TextEncoder();
const cookieName = '__Host-film-admin';

function json(data, status = 200, headers = {}) {
  return Response.json(data, {status, headers: {'Cache-Control':'no-store', ...headers}});
}

async function readJson(req) {
  if (!req.headers.get('content-type')?.startsWith('application/json')) throw new Error('Geçersiz istek.');
  const reader = req.body?.getReader();
  if (!reader) throw new Error('Form bilgileri eksik.');
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  while (true) {
    const {value, done} = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 4096) {
      await reader.cancel();
      throw new Error('İstek çok uzun.');
    }
    text += decoder.decode(value, {stream:true});
  }
  const value = JSON.parse(text + decoder.decode());
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Geçersiz form.');
  return value;
}

function clean(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.normalize('NFKC').replace(/\s+/gu,' ').trim();
  if (!trimmed || trimmed.length > 100 || !/[\p{L}\p{N}]/u.test(trimmed)) return '';
  if (/[\p{Cc}\p{Cf}<>@]|https?:|www\.|(?:\d[\s().-]*){7}/iu.test(trimmed)) return '';
  return trimmed;
}

async function sign(password, value) {
  const key = await crypto.subtle.importKey('raw',encoder.encode(password), {name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes = await crypto.subtle.sign('HMAC',key, encoder.encode(value));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2,'0')).join('');
}

function equal(a, b) {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return result === 0;
}

async function isAdmin(req, secret) {
  const cookie = req.headers.get('cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='));
  const [expires, signature] = cookie?.slice(cookieName.length+1).split('.') ?? [];
  if (!secret || !/^\d{10}$/.test(expires ?? '') || !signature || Number(expires) < Math.floor(Date.now()/1000)) return false;
  return equal(signature, await sign(secret, 'session:' + expires));
}

function setCookie(value, age) {
  return {[ 'Set-Cookie' ]: cookieName+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age};
}

async function rateAllowed(db, req, secret, action, max) {
  const slot = Math.floor(Date.now() / (10 * 60 * 1000));
  const visitor = await sign(secret, action + ':' + slot + ':' + (req.headers.get('cf-connecting-ip') || 'unknown'));
  const [, result] = await db.batch([
    db.prepare('DELETE FROM submission_limits WHERE slot < ?').bind(slot - 1),
    db.prepare('INSERT INTO submission_limits(visitor,slot,count) VALUES(?,?,1) ON CONFLICT(visitor,slot) DO UPDATE SET count=count+1 RETURNING count').bind(visitor,slot)
  ]);
  return result.results[0].count <= max;
}

async function board(db, admin) {
  const settings = await db.prepare('SELECT is_open FROM board_settings WHERE id=1').first();
  const rows = await db.prepare(
    'SELECT s.id,s.title,s.director,s.genre,s.hidden,p.title AS parent_title FROM submissions s ' +
    'LEFT JOIN submissions p ON p.id=s.parent_id AND p.hidden=0 ' +
    (admin ? '' : 'WHERE s.hidden=0 ') + 'ORDER BY s.created_at DESC,s.id LIMIT 1000'
  ).all();
  return {open:Boolean(settings.is_open),films:rows.results,genres};
}

async function submit(db, req, secret) {
  const body = await readJson(req);
  const title = clean(body.title);
  const director = clean(body.director);
  const genre = body.genre;
  if (!title || !director || !genres.includes(genre)) return json({error:'Yönetmen, film adı ve geçerli bir film türü gir.'},400);

  let parent = null;
  if (body.parent != null) {
    if (typeof body.parent !== 'string' || body.parent.length !== 36) return json({error:'Geçersiz film bağlantısı.'},400);
    const item = await db.prepare('SELECT genre FROM submissions WHERE id=? AND hidden=0').bind(body.parent).first();
    if (!item || item.genre !== genre) return json({error:'Bu filme aynı türden bir öneri ekleyebilirsin.'},400);
    parent = body.parent;
  }
  if (!(await rateAllowed(db,req,secret,'film',24))) return json({error:'Çok sık öneri gönderildi. Birkaç dakika sonra tekrar dene.'},429);

  const fingerprint = JSON.stringify([title.toLocaleLowerCase('tr-TR'),director.toLocaleLowerCase('tr-TR'),genre]);
  const id = crypto.randomUUID();
  const added = await db.prepare(
    'INSERT INTO submissions(id,title,director,genre,parent_id,fingerprint,created_at) ' +
    'SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM board_settings WHERE id=1 AND is_open=1) ' +
    'AND (SELECT count(*) FROM submissions)<1000 ON CONFLICT(fingerprint) DO NOTHING RETURNING id'
  ).bind(id,title,director,genre,parent,fingerprint,Date.now()).first();
  if (added) return json({ok:true,id},201);
  const settings = await db.prepare('SELECT is_open FROM board_settings WHERE id=1').first();
  if (!settings.is_open) return json({error:'Pano yeni önerilere kapalı.'},409);
  const existing = await db.prepare('SELECT id,hidden FROM submissions WHERE fingerprint=?').bind(fingerprint).first();
  if (existing?.hidden) return json({error:'Bu öneri şu anda panoda yayımlanamıyor.'},409);
  if (existing) return json({error:'Bu film bu türde zaten yer alıyor.'},409);
  return json({error:'Pano kapasitesine ulaştı.'},409);
}

async function api(req, env, url) {
  const {pathname:path} = url;
  const secret = env.ADMIN_PASSWORD;
  const db = env.DB;
  if (!db || !secret) return json({error:'Pano şu anda kullanılamıyor.'},503);
  if (req.method !== 'GET' && req.headers.get('origin') !== url.origin) return json({error:'Geçersiz kaynak.'},403);
  if (path === '/api/board' && req.method === 'GET') return json(await board(db,false));
  if (path === '/api/films' && req.method === 'POST') return submit(db,req,secret);
  if (path === '/api/admin/login' && req.method === 'POST') {
    const {password} = await readJson(req);
    if (!(await rateAllowed(db,req,secret,'admin',12))) return json({error:'Çok fazla giriş denemesi. Birkaç dakika sonra tekrar dene.'},429);
    if (typeof password !== 'string' || password.length > 200 ||
        !equal(await sign(secret,'check:'+password),await sign(secret,'check:'+secret))) return json({error:'Parola doğru değil.'},401);
    const lifetime = 8 * 60 * 60;
    const expires = Math.floor(Date.now()/1000)+lifetime;
    return json({ok:true},200,setCookie(expires+'.'+await sign(secret,'session:'+expires),lifetime));
  }
  if (path.startsWith('/api/admin/')) {
    if (!(await isAdmin(req,secret))) return json({error:'Yönetici girişi gerekiyor.'},401);
    if (path === '/api/admin/board' && req.method === 'GET') return json(await board(db,true));
    if (path === '/api/admin/logout' && req.method === 'POST') return json({ok:true},200,setCookie('',0));
    if (path === '/api/admin/settings' && req.method === 'POST') {
      const {open} = await readJson(req);
      if (typeof open !== 'boolean') return json({error:'Geçersiz pano durumu.'},400);
      await db.prepare('UPDATE board_settings SET is_open=? WHERE id=1').bind(Number(open)).run();
      return json({ok:true});
    }
    if (path === '/api/admin/film' && req.method === 'POST') {
      const {id,hidden} = await readJson(req);
      if (typeof id !== 'string' || typeof hidden !== 'boolean') return json({error:'Geçersiz film bilgisi.'},400);
      const updated = await db.prepare('UPDATE submissions SET hidden=? WHERE id=? RETURNING id').bind(Number(hidden),id).first();
      return updated ? json({ok:true}) : json({error:'Film bulunamadı.'},404);
    }
  }
  return json({error:'Sayfa bulunamadı.'},404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await api(req,env,url);
      } catch (error) {
        if (error instanceof SyntaxError || /^(Geçersiz istek|Geçersiz form|Form bilgileri eksik|İstek çok uzun)/.test(error.message)) {
          return json({error:'Form bilgilerini kontrol et.'},400);
        }
        console.error('Board request failed:',error.message);
        return json({error:'İşlem şu anda tamamlanamadı. Tekrar dene.'},500);
      }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null,{status:405});
    const asset = Object.hasOwn(assets,url.pathname) ? assets[url.pathname] : null;
    if (!asset) return new Response('Sayfa bulunamadı.',{status:404});
    const [type, data] = asset;
    const headers = {
      'Content-Type':type,
      'X-Content-Type-Options':'nosniff',
      'Referrer-Policy':'same-origin',
      'Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'",
      'Cache-Control':'no-cache'
    };
    return new Response(req.method === 'HEAD' ? null : type === 'image/png' ? Uint8Array.from(atob(data),char=>char.charCodeAt(0)) : data,{headers});
  }
};
