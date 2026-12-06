'use strict';
const crypto = require('node:crypto');
const { neon } = require('@neondatabase/serverless');
const dolphinGateway = require('../dolphin-gateway');

const COOKIE = 'finquery_session';
const SESSION_DAYS = 7;
const UPSTREAM = 'https://nckhtop1.github.io/vmews-risk-analytics/';
const GOOGLE_CERTS = 'https://www.googleapis.com/oauth2/v3/certs';
const OWNER = 'ngochailuong7274@gmail.com';
let jwksCache = { until: 0, keys: [] };
let cachedSql = null;

function db() {
  if (!process.env.DATABASE_URL || !process.env.FINQUERY_SESSION_PEPPER) {
    throw new Error('FinQuery auth server is not configured');
  }
  if (!cachedSql) cachedSql = neon(process.env.DATABASE_URL);
  return cachedSql;
}
function json(res, status, payload, extra) {
  const headers = Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, private',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer'
  }, extra || {});
  res.writeHead(status, headers);
  res.end(JSON.stringify(payload));
}
function cookieValue(req) {
  const match = String(req.headers.cookie || '').match(/(?:^|;\s*)finquery_session=([A-Za-z0-9_-]{40,100})(?:;|$)/);
  return match ? match[1] : null;
}
function tokenHash(token) {
  return crypto.createHmac('sha256', process.env.FINQUERY_SESSION_PEPPER).update(token).digest('hex');
}
function cookieHeader(token) {
  return COOKIE + '=' + token + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + (SESSION_DAYS * 86400);
}
function expireCookie() {
  return COOKIE + '=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0';
}
function originAllowed(req) {
  const origin = String(req.headers.origin || '');
  const host = String(req.headers.host || '').toLowerCase();
  try {
    const o = new URL(origin);
    return o.protocol === 'https:' && o.host.toLowerCase() === host && !origin.includes('@');
  } catch (_) { return false; }
}
function parseBody(req) {
  const value = req.body;
  if (!value) return {};
  if (typeof value === 'object' && !Buffer.isBuffer(value)) return value;
  if (Buffer.byteLength(String(value)) > 16384) throw new Error('Request too large');
  return JSON.parse(String(value));
}
async function googleClaims(credential) {
  if (typeof credential !== 'string' || credential.length > 12000) throw new Error('Invalid Google credential');
  const parts = credential.split('.');
  if (parts.length !== 3) throw new Error('Malformed Google token');
  let header, claims;
  try {
    header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch (_) { throw new Error('Invalid token encoding'); }
  if (header.alg !== 'RS256' || !/^[A-Za-z0-9_-]{1,120}$/.test(String(header.kid || ''))) {
    throw new Error('Unexpected Google signature');
  }
  const now = Math.floor(Date.now() / 1000);
  const email = String(claims.email || '').trim().toLowerCase();
  if (claims.iss !== 'https://accounts.google.com' && claims.iss !== 'accounts.google.com') throw new Error('Invalid token issuer');
  if (claims.aud !== process.env.FINQUERY_GOOGLE_CLIENT_ID) throw new Error('Invalid token audience');
  if (!Number.isFinite(claims.exp) || claims.exp <= now || !Number.isFinite(claims.iat) || claims.iat > now + 120) throw new Error('Expired Google token');
  if (claims.iat < now - 7200 || (claims.email_verified !== true && claims.email_verified !== 'true')) throw new Error('Google email not verified');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !/^[A-Za-z0-9_-]{3,150}$/.test(String(claims.sub || ''))) throw new Error('Invalid Google identity');
  if (Date.now() >= jwksCache.until || !jwksCache.keys.some(k => k.kid === header.kid)) {
    const response = await fetch(GOOGLE_CERTS, { signal: AbortSignal.timeout(8000), headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error('Google verification is unavailable');
    const body = await response.json();
    if (!Array.isArray(body.keys)) throw new Error('Google verification keys unavailable');
    jwksCache = { keys: body.keys, until: Date.now() + 10 * 60 * 1000 };
  }
  const jwk = jwksCache.keys.find(k => k.kid === header.kid && k.kty === 'RSA' && (!k.alg || k.alg === 'RS256'));
  if (!jwk || !crypto.verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(parts[2], 'base64url'))) {
    throw new Error('Invalid Google signature');
  }
  let avatar = String(claims.picture || '');
  try { const u = new URL(avatar); if (u.protocol !== 'https:' || !/(^|\.)googleusercontent\.com$/.test(u.hostname) || avatar.length > 2000) avatar = ''; }
  catch (_) { avatar = ''; }
  return { sub: String(claims.sub), email, name: String(claims.name || email.split('@')[0]).trim().slice(0, 120), avatar };
}
async function session(req) {
  const token = cookieValue(req);
  if (!token) return null;
  const rows = await db().query(
    'SELECT u.id,u.email,u.full_name,u.avatar_url,u.role,u.status,s.id AS session_id ' +
    'FROM public.finquery_sessions s INNER JOIN public.finquery_users u ON s.user_id=u.id ' +
    'WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() LIMIT 1',
    [tokenHash(token)]
  );
  return rows[0] || null;
}
function exposed(user) {
  return { id: user.id, email: user.email, name: user.full_name || user.email, avatar: user.avatar_url || '', role: user.role, status: user.status };
}
function adminAllowed(user) {
  return user && user.status === 'active' && ['owner', 'admin'].includes(user.role);
}
function redirect(res, location, status) {
  res.writeHead(status || 303, { Location: location, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end();
}
function safeNext(value) {
  const v = String(value || '/financial-report/index.html');
  return v.startsWith('/') && !v.startsWith('//') && !v.includes('\\') && !/[\r\n]/.test(v) ? v : '/financial-report/index.html';
}
async function approveDolphinUsage(user){
 // Durable per-account hourly cap on top of the in-memory burst guard.
 // Store no prompts, financial data, provider credentials or AI response.
 const rows=await db().query(
  "INSERT INTO public.finquery_audit(actor_email,action,target_email,meta) "+
  "SELECT $1,'dolphin_ai_request',$1,$2::jsonb "+
  "WHERE (SELECT COUNT(*) FROM public.finquery_audit "+
  "WHERE actor_email=$1 AND action='dolphin_ai_request' "+
  "AND created_at>NOW()-INTERVAL '1 hour')<40 RETURNING id",
  [String(user.email||''),JSON.stringify({version:'V7'})]
 );
 return rows.length===1;
}
async function audit(actor, action, target, meta) {
  await db().query('INSERT INTO public.finquery_audit(actor_email,action,target_email,meta) VALUES ($1,$2,$3,$4::jsonb)', [
    actor, action, target || null, JSON.stringify(meta || {})
  ]);
}
async function findOrCreateGoogleAccount(identity) {
  // A verified Google subject is the permanent identity, not an editable email address.
  // Existing owner accounts may be pre-seeded by email and are claimed exactly once.
  const sql = db();
  const args = [identity.email, identity.sub, identity.name, identity.avatar];
  const existingSubject = await sql.query(
    'SELECT id,email,google_sub FROM public.finquery_users WHERE google_sub=$1 LIMIT 1',
    [identity.sub]
  );
  if (existingSubject.length) {
    // Keep user ID and role intact when a verified Google account changes its email.
    const updated = await sql.query(
      'UPDATE public.finquery_users SET email=$1,full_name=$3,avatar_url=$4,' +
      'last_login_at=now(),updated_at=now() WHERE google_sub=$2 ' +
      'RETURNING id,email,full_name,avatar_url,role,status',
      args
    );
    return updated[0] || null;
  }

  const emailOwner = await sql.query(
    'SELECT id,google_sub FROM public.finquery_users WHERE email=$1 LIMIT 1',
    [identity.email]
  );
  if (emailOwner.length) {
    if (emailOwner[0].google_sub && emailOwner[0].google_sub !== identity.sub) {
      const e = new Error('This verified email belongs to another Google identity');
      e.code = 'ACCOUNT_IDENTITY_CONFLICT';
      throw e;
    }
    const updated = await sql.query(
      'UPDATE public.finquery_users SET google_sub=$2,full_name=$3,avatar_url=$4,' +
      'last_login_at=now(),updated_at=now() WHERE email=$1 AND google_sub IS NULL ' +
      'RETURNING id,email,full_name,avatar_url,role,status',
      args
    );
    if (updated.length) return updated[0];
    // Another concurrent login may have already associated this subject.
    const raced = await sql.query(
      'SELECT id,email,full_name,avatar_url,role,status ' +
      'FROM public.finquery_users WHERE google_sub=$1 LIMIT 1', [identity.sub]
    );
    if (raced.length) return raced[0];
  }

  // Exactly one persistent row per Google subject. First-time users can sign in
  // immediately, just as in PandaStudy; admins may block them later.
  const created = await sql.query(
    'INSERT INTO public.finquery_users(email,google_sub,full_name,avatar_url,role,status,last_login_at) ' +
    "VALUES($1,$2,$3,$4,'user','active',now()) " +
    'ON CONFLICT (google_sub) DO UPDATE SET email=EXCLUDED.email,' +
    'full_name=EXCLUDED.full_name,avatar_url=EXCLUDED.avatar_url,' +
    'last_login_at=now(),updated_at=now() ' +
    'RETURNING id,email,full_name,avatar_url,role,status',
    args
  );
  return created[0] || null;
}
async function googleSignIn(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  if (!originAllowed(req)) return json(res, 403, { error: 'Invalid request origin' });
  let claims;
  try { claims = await googleClaims(parseBody(req).credential); }
  catch (_) { return json(res, 401, { error: 'Không xác minh được đăng nhập Google.', code: 'GOOGLE_INVALID' }); }
  let user;
  try { user = await findOrCreateGoogleAccount(claims); }
  catch (error) {
    if (error.code === '23505' || error.code === 'ACCOUNT_IDENTITY_CONFLICT') {
      return json(res, 409, { error: 'Email đã được liên kết với tài khoản Google khác. Liên hệ quản trị viên.', code: 'IDENTITY_CONFLICT' });
    }
    throw error;
  }
  if (!user) return json(res, 403, { error: 'Không thể liên kết danh tính tài khoản.' });
  if (user.status === 'blocked') {
    await audit(user.email, 'blocked_login', user.email);
    return json(res, 403, {
      error: 'Tài khoản đã bị khóa. Liên hệ quản trị viên.', code: 'BLOCKED'
    }, { 'Set-Cookie': expireCookie() });
  }
  const oldToken = cookieValue(req);
  if (oldToken) await db().query(
    'UPDATE public.finquery_sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL',
    [tokenHash(oldToken)]
  );
  const newToken = crypto.randomBytes(32).toString('base64url');
  await db().query(
    "INSERT INTO public.finquery_sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '7 days')",
    [user.id,tokenHash(newToken)]
  );
  await audit(user.email,'google_login',user.email,{status:user.status});
  return json(res, 200, { authenticated: true, user: exposed(user) }, { 'Set-Cookie': cookieHeader(newToken) });
}

async function authSession(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  const user = await session(req);
  return json(res, 200, user ? { authenticated: true, user: exposed(user) } : { authenticated: false });
}
async function logout(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  if (!originAllowed(req)) return json(res, 403, { error: 'Invalid request origin' });
  const token = cookieValue(req);
  if (token) await db().query('UPDATE public.finquery_sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL', [tokenHash(token)]);
  return json(res, 200, { ok: true }, { 'Set-Cookie': expireCookie() });
}
async function adminUsers(req, res, user) {
  if (!adminAllowed(user)) return json(res, 403, { error: 'Chỉ quản trị viên mới có quyền truy cập.' });
  const rows = await db().query(
    'SELECT id,email,full_name,role,status,created_at,last_login_at,approved_at,approved_by FROM public.finquery_users ' +
    'ORDER BY CASE status WHEN \'pending\' THEN 0 WHEN \'active\' THEN 1 ELSE 2 END, created_at DESC LIMIT 300'
  );
  return json(res, 200, { users: rows, self: exposed(user) });
}
async function adminAudit(req, res, user) {
  if (!adminAllowed(user)) return json(res, 403, { error: 'Chỉ quản trị viên mới có quyền truy cập.' });
  const rows = await db().query('SELECT id,actor_email,action,target_email,created_at FROM public.finquery_audit ORDER BY id DESC LIMIT 100');
  return json(res, 200, { events: rows });
}
async function adminUpdate(req, res, actor) {
  if (!adminAllowed(actor)) return json(res, 403, { error: 'Chỉ quản trị viên mới có quyền truy cập.' });
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  if (!originAllowed(req)) return json(res, 403, { error: 'Invalid request origin' });
  let data;
  try { data = parseBody(req); } catch (_) { return json(res, 400, { error: 'Dữ liệu không hợp lệ.' }); }
  const id = String(data.id || '');
  const action = String(data.action || '');
  if (!/^[0-9a-f-]{36}$/i.test(id) || !['approve','block','unblock','set_role','revoke_sessions'].includes(action)) {
    return json(res, 400, { error: 'Yêu cầu không hợp lệ.' });
  }
  const rows = await db().query('SELECT id,email,role,status FROM public.finquery_users WHERE id=$1 LIMIT 1', [id]);
  const target = rows[0];
  if (!target) return json(res, 404, { error: 'Không tìm thấy tài khoản.' });
  if (target.role === 'owner' || target.email.toLowerCase() === OWNER || target.id === actor.id) {
    return json(res, 403, { error: 'Không thể thay đổi tài khoản chủ sở hữu hoặc tài khoản đang sử dụng.' });
  }
  if (actor.role !== 'owner' && target.role === 'admin') return json(res, 403, { error: 'Chỉ chủ sở hữu mới được quản lý tài khoản Admin.' });
  let change = null;
  if (action === 'approve' || action === 'unblock') {
    change = await db().query('UPDATE public.finquery_users SET status=\'active\',approved_at=now(),approved_by=$2,updated_at=now() WHERE id=$1 RETURNING email,role,status', [id,actor.email]);
  } else if (action === 'block') {
    change = await db().query('UPDATE public.finquery_users SET status=\'blocked\',updated_at=now() WHERE id=$1 RETURNING email,role,status', [id]);
    await db().query('UPDATE public.finquery_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [id]);
  } else if (action === 'set_role') {
    const role = String(data.role || '');
    if (actor.role !== 'owner' || !['admin','user'].includes(role)) return json(res,403,{ error:'Chỉ chủ sở hữu được phân quyền Admin.' });
    change = await db().query('UPDATE public.finquery_users SET role=$2,updated_at=now() WHERE id=$1 RETURNING email,role,status', [id,role]);
    await db().query('UPDATE public.finquery_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [id]);
  } else if (action === 'revoke_sessions') {
    await db().query('UPDATE public.finquery_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [id]);
  }
  await audit(actor.email, action, target.email, { role: data.role || null });
  return json(res, 200, { ok:true, user: change && change[0] ? change[0] : {email:target.email} });
}

function workspaceView(row) {
  return row ? {
    watchlist: row.watchlist || [], strategies: row.strategies || [],
    settings: row.settings || {}, revision: Number(row.revision || 0),
    updatedAt: row.updated_at || null
  } : { watchlist: [], strategies: [], settings: {}, revision: 0, updatedAt: null };
}
function sanitizedWorkspace(body) {
  if (!body || typeof body !== 'object') return null;
  const jsonSize = Buffer.byteLength(JSON.stringify(body), 'utf8');
  if (jsonSize > 24000 || jsonSize < 4) return null;
  const revision = Number(body.revision);
  if (!Number.isSafeInteger(revision) || revision < 0) return null;
  if (!Array.isArray(body.watchlist) || body.watchlist.length > 100 ||
      !Array.isArray(body.strategies) || body.strategies.length > 30) return null;
  const tickers = [...new Set(body.watchlist.map(s => String(s || '').trim().toUpperCase()))];
  if (tickers.some(s => !/^[A-Z]{3,5}$/.test(s))) return null;
  const strategies = [];
  for (const raw of body.strategies) {
    if (!raw || typeof raw !== 'object' ||
        typeof raw.name !== 'string' || raw.name.length > 100 ||
        !Array.isArray(raw.conditions) || raw.conditions.length > 24) return null;
    const conditions = [];
    for (const cond of raw.conditions) {
      if (!cond || typeof cond !== 'object') return null;
      const left = String(cond.left || ''), rightIndicator = String(cond.rightIndicator || '');
      const op = String(cond.op || ''), rightType = cond.rightType === 'indicator' ? 'indicator' : 'value';
      if (!/^[a-zA-Z0-9_]{1,35}$/.test(left) ||
          (rightType === 'indicator' && !/^[a-zA-Z0-9_]{1,35}$/.test(rightIndicator)) ||
          !['gt','gte','lt','lte','cross_up','cross_down','rising','falling'].includes(op)) return null;
      const right = Number(cond.rightValue);
      if (rightType === 'value' && !['rising','falling'].includes(op) && !Number.isFinite(right)) return null;
      conditions.push({id:String(cond.id || '').slice(0,50),left,op,rightType,
        rightIndicator: rightType === 'indicator' ? rightIndicator : '',
        rightValue: rightType === 'value' ? right : 0});
    }
    const matches = Array.isArray(raw.lastMatches) ? raw.lastMatches.slice(0,100)
      .map(s=>String(s||'').toUpperCase()).filter(s=>/^[A-Z]{3,5}$/.test(s)) : [];
    strategies.push({
      id: String(raw.id || '').slice(0,64),
      name: raw.name.trim(), join: raw.join === 'OR' ? 'OR':'AND',
      scope: ['ALL','LIVE','CORE','LIQUID','DISCOVERY'].includes(raw.scope) ? raw.scope:'ALL',
      conditions, alert: raw.alert === true, lastMatches: matches,
      lastCheckedSourceTime: String(raw.lastCheckedSourceTime || '').slice(0,48),
      createdAt: String(raw.createdAt || '').slice(0,48)
    });
  }
  const settings = {};
  if (body.settings && typeof body.settings === 'object') {
    if (['company','watchlist','new','vietnam','sbv','global'].includes(body.settings.newsMode)) {
      settings.newsMode = body.settings.newsMode;
    }
  }
  return {watchlist: tickers, strategies, settings, revision};
}
async function userWorkspace(req, res, user) {
  if (!user || user.status !== 'active') {
    return json(res,401,{error:'Vui lòng đăng nhập để sử dụng hồ sơ cá nhân.',code:'LOGIN_REQUIRED'});
  }
  if (req.method === 'GET') {
    const rows = await db().query(
      'SELECT watchlist,strategies,settings,revision,updated_at ' +
      'FROM public.finquery_user_workspaces WHERE user_id=$1 LIMIT 1', [user.id]);
    return json(res,200,{ok:true,workspace:workspaceView(rows[0])});
  }
  if (req.method !== 'PUT') return json(res,405,{error:'Method not allowed'});
  if (!originAllowed(req)) return json(res,403,{error:'Yêu cầu không hợp lệ.'});
  let body;
  try { body = sanitizedWorkspace(parseBody(req)); } catch(_) {}
  if (!body) return json(res,400,{error:'Dữ liệu hồ sơ không hợp lệ.',code:'INVALID_WORKSPACE'});
  const rows = await db().query(
    'INSERT INTO public.finquery_user_workspaces(user_id,watchlist,strategies,settings,revision) ' +
    'VALUES($1,$2::jsonb,$3::jsonb,$4::jsonb,1) ' +
    'ON CONFLICT(user_id) DO UPDATE SET watchlist=EXCLUDED.watchlist,' +
    'strategies=EXCLUDED.strategies,settings=EXCLUDED.settings,' +
    'revision=public.finquery_user_workspaces.revision+1,updated_at=now() ' +
    'WHERE public.finquery_user_workspaces.revision=$5 ' +
    'RETURNING watchlist,strategies,settings,revision,updated_at',
    [user.id,JSON.stringify(body.watchlist),JSON.stringify(body.strategies),
      JSON.stringify(body.settings),body.revision]);
  if (!rows.length) {
    const current = await db().query(
      'SELECT watchlist,strategies,settings,revision,updated_at ' +
      'FROM public.finquery_user_workspaces WHERE user_id=$1 LIMIT 1', [user.id]);
    return json(res,409,{error:'Hồ sơ đã được cập nhật trên thiết bị khác.',
      code:'REVISION_CONFLICT',workspace:workspaceView(current[0])});
  }
  return json(res,200,{ok:true,workspace:workspaceView(rows[0])});
}

function htmlToolbar() {
  return "<style id=\"finquery-auth-site-style\">#site-unlock-form,.finquery-google-account{display:none!important}\n.finquery-login-toolbar{display:flex;align-items:center;justify-content:flex-end;gap:10px;margin-left:auto;font:600 12px/1.4 system-ui,sans-serif;color:#274167;flex-wrap:wrap}\n.finquery-account-details{display:flex;flex-direction:column;gap:3px;max-width:240px}\n.finquery-account-label{font-size:10px;color:#8996ad;font-weight:600}\n.finquery-account-email{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}\n.finquery-account-avatar{height:37px;width:37px;border-radius:50%;object-fit:cover;border:1px solid #cbd7e8}\n.finquery-login-toolbar a.finquery-admin-link{background:#315ed3;color:white!important;font-weight:700;text-decoration:none;padding:10px 12px;border-radius:9px;white-space:nowrap}\n.finquery-login-toolbar .finquery-logout{background:#fff;border:1px solid #cbd8ea;color:#3a577d;border-radius:9px;padding:9px 12px;cursor:pointer;font:inherit}\n.header nav a.finquery-nav-admin{color:#264fc8;font-weight:700}\n@media(max-width:750px){.finquery-login-toolbar{width:100%;justify-content:flex-start;margin-top:10px}.finquery-account-details{max-width:100%}}\n</style>" +
    "<script>try{sessionStorage.setItem(\"finquery-site-access\",\"1\")}catch(_){}</script>";
}
function toolbarCode() {
  return "<script>(function(){\n  function logout(){\n    fetch('/api/auth/logout',{method:'POST',credentials:'same-origin'})\n      .finally(function(){window.location.replace('/login.html');});\n  }\n  function el(tag,klass,text){\n    var n=document.createElement(tag);\n    if(klass)n.className=klass;\n    if(text!==undefined)n.textContent=text;\n    return n;\n  }\n  function init(){\n    fetch('/api/auth/session',{credentials:'same-origin',cache:'no-store'})\n      .then(function(r){if(!r.ok)throw Error('SESSION_ERROR');return r.json();})\n      .then(function(result){\n        if(!result.authenticated||result.user.status!=='active'){\n          window.location.replace('/login.html');return;\n        }\n        var user=result.user, parent=document.querySelector('.intro');\n        if(!parent||document.getElementById('finquery-secure-account'))return;\n        var bar=el('div','finquery-login-toolbar');\n        bar.id='finquery-secure-account';\n        var label=el('div','finquery-account-details');\n        label.append(el('span','finquery-account-label','Tài khoản FinQuery'));\n        label.append(el('strong','finquery-account-email',user.email));\n        bar.append(label);\n        if(user.avatar){\n          var avatar=el('img','finquery-account-avatar');\n          avatar.src=user.avatar;avatar.alt='';avatar.referrerPolicy='no-referrer';\n          bar.prepend(avatar);\n        }\n        if(user.role==='owner'||user.role==='admin'){\n          var admin=el('a','finquery-admin-link','Quản trị hệ thống');\n          admin.href='/admin';\n          bar.append(admin);\n          var nav=document.querySelector('.header nav');\n          if(nav&&!nav.querySelector('.finquery-nav-admin')){\n            var navAdmin=el('a','finquery-nav-admin','Quản trị');\n            navAdmin.href='/admin';nav.append(navAdmin);\n          }\n        }\n        var out=el('button','finquery-logout','Đăng xuất');\n        out.type='button';out.addEventListener('click',logout);\n        bar.append(out);parent.append(bar);\n      })\n      .catch(function(){window.location.replace('/login.html');});\n  }\n  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);\n  else init();\n})();</script>";
}

// Manual ON observations supplement the existing verified crawl without replacing it.
const canEditOn = user => Boolean(user && user.status === 'active' &&
  String(user.email || '').toLowerCase() === OWNER && user.role === 'owner');
function todayVN() {
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
}
function validOnDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0,10) === value &&
    value <= todayVN() && value >= '2000-01-01';
}
async function onObservations(req,res,user) {
  if (!user || user.status !== 'active') return json(res,401,{error:'Authentication required'});
  if (req.method === 'GET') {
    const rows=await db().query(
      'SELECT observation_date::text AS date,rate_percent::float8 AS value ' +
      'FROM public.finquery_on_manual ORDER BY observation_date DESC LIMIT 500');
    return json(res,200,{observations:rows.reverse(),canEdit:canEditOn(user)});
  }
  if (req.method !== 'POST') return json(res,405,{error:'Method not allowed'});
  if (!canEditOn(user)) return json(res,403,{error:'Không có quyền nhập lãi suất ON.'});
  if (!originAllowed(req)) return json(res,403,{error:'Invalid origin'});
  const body=parseBody(req);
  if (!validOnDate(body.date) || typeof body.value !== 'number' ||
      !Number.isFinite(body.value) || body.value<0 || body.value>25 ||
      Math.abs(body.value*10000-Math.round(body.value*10000))>1e-7) {
    return json(res,400,{error:'Ngày hoặc lãi suất ON không hợp lệ (0–25%/năm, tối đa 4 số lẻ).'});
  }
  await db().query(
    'INSERT INTO public.finquery_on_manual(observation_date,rate_percent,entered_by) VALUES($1,$2,$3) '+
    'ON CONFLICT(observation_date) DO UPDATE SET rate_percent=EXCLUDED.rate_percent,entered_by=EXCLUDED.entered_by,updated_at=now()',
    [body.date,body.value,user.id]);
  await audit(user.email,'on_manual_upsert',body.date,{ratePercent:body.value});
  return json(res,200,{ok:true,date:body.date,value:body.value});
}

async function userPortfolio(req,res,user) {
  if (!user || user.status !== 'active') return json(res,401,{error:'Vui lòng đăng nhập để xem danh mục.',code:'LOGIN_REQUIRED'});
  if (req.method==='GET') {
    const rows=await db().query(
      'SELECT event_id,kind,symbol,quantity,unit_price_vnd,fee_vnd,amount_vnd,trade_date,created_at '+
      'FROM public.finquery_portfolio_transactions WHERE user_id=$1 ORDER BY event_id ASC LIMIT 10000',[user.id]);
    if(rows.length>=10000)return json(res,409,{error:'Sổ giao dịch vượt giới hạn hiển thị. Cần kết xuất phân trang.',code:'PAGE_REQUIRED'});
    return json(res,200,{ok:true,events:rows});
  }
  if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
  if(!originAllowed(req))return json(res,403,{error:'Invalid request origin'});
  let data;try{data=parseBody(req);}catch(_){return json(res,400,{error:'Dữ liệu không hợp lệ.'});}
  if(!data || typeof data!=='object')return json(res,400,{error:'Dữ liệu không hợp lệ.'});
  const kind=String(data.kind||'').toUpperCase();
  const key=String(data.requestKey||'');
  const symbol=typeof data.symbol==='string'?data.symbol.trim().toUpperCase():null;
  const date=String(data.tradeDate||'');
  const num=(v)=>v===null||v===undefined||v===''?null:Number(v);
  const q=num(data.quantity),p=num(data.unitPriceVnd),f=num(data.feeVnd??0),amount=num(data.amountVnd);
  if(!['DEPOSIT','WITHDRAW','BUY','SELL','DIVIDEND'].includes(kind)||
     !/^[A-Za-z0-9:_-]{16,100}$/.test(key)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||
     !Number.isFinite(f)||f<0||f>1000000000 ||
     (['BUY','SELL'].includes(kind) &&
       (!/^[A-Z0-9]{2,12}$/.test(symbol||'')||!Number.isSafeInteger(q)||q<1||q>1000000000||
        !Number.isFinite(p)||p<=0||p>1000000000||amount!==null)) ||
     (['DEPOSIT','WITHDRAW','DIVIDEND'].includes(kind) &&
       (!Number.isFinite(amount)||amount<=0||amount>1e12||q!==null||p!==null||f!==0)) ||
     (['DEPOSIT','WITHDRAW'].includes(kind)&&symbol!==null) ||
     (kind==='DIVIDEND'&&!/^[A-Z0-9]{2,12}$/.test(symbol||''))) {
       return json(res,400,{error:'Dữ liệu giao dịch không hợp lệ.',code:'INVALID_EVENT'});
  }
  try {
    const result=await db().query(
      'SELECT event_id,duplicate FROM public.finquery_append_portfolio_event($1::uuid,$2::varchar,$3::varchar,$4::varchar,$5::bigint,$6::numeric,$7::numeric,$8::numeric,$9::date)',
      [user.id,key,kind,symbol,q,p,f,amount,date]);
    return json(res,200,{ok:true,eventId:String(result[0].event_id),duplicate:result[0].duplicate});
  }catch(err){
    const msg=String(err?.message||'');
    const errors={FINQUERY_INVALID_EVENT:400,FINQUERY_INVALID_TRADE:400,FINQUERY_INVALID_CASHFLOW:400,
      FINQUERY_INVALID_DIVIDEND:400,FINQUERY_INSUFFICIENT_CASH:409,FINQUERY_INSUFFICIENT_SHARES:409,
      FINQUERY_TRADE_DATE_OUT_OF_ORDER:409,FINQUERY_IDEMPOTENCY_CONFLICT:409};
    const code=Object.keys(errors).find(k=>msg.includes(k));
    if(code)return json(res,errors[code],{error:({
      FINQUERY_INSUFFICIENT_CASH:'Số dư tiền mặt không đủ.',FINQUERY_INSUFFICIENT_SHARES:'Số cổ phiếu không đủ.',
      FINQUERY_TRADE_DATE_OUT_OF_ORDER:'Ngày giao dịch phải theo thứ tự mới nhất.',
      FINQUERY_IDEMPOTENCY_CONFLICT:'Mã yêu cầu đã được dùng cho nội dung khác.'})[code]||'Giao dịch không hợp lệ.',code});
    throw err;
  }
}


async function userPortfolioPolicy(req,res,user){
  if(!user||user.status!=='active')return json(res,401,{error:'Vui lòng đăng nhập.',code:'LOGIN_REQUIRED'});
  if(req.method==='GET'){
    const rows=await db().query('SELECT preset,cash_pct,drift_pct,revision,updated_at FROM public.finquery_portfolio_policies WHERE user_id=$1 LIMIT 1',[user.id]);
    return json(res,200,{ok:true,policy:rows[0]||null});
  }
  if(req.method!=='PUT')return json(res,405,{error:'Method not allowed'});
  if(!originAllowed(req))return json(res,403,{error:'Yêu cầu không hợp lệ.'});
  let data;try{data=parseBody(req);}catch(_){return json(res,400,{error:'Dữ liệu không hợp lệ.'});}
  const preset=String(data?.preset||'');
  const cash=Number(data?.cashPct),drift=Number(data?.driftPct),revision=Number(data?.revision);
  if(!['balanced','equal','defensive','focused'].includes(preset)||
      !Number.isSafeInteger(cash)||cash<0||cash>50||
      !Number.isSafeInteger(drift)||drift<2||drift>15||
      !Number.isSafeInteger(revision)||revision<0||revision>1000000000){
    return json(res,400,{error:'Thông số phân bổ chưa hợp lệ.',code:'INVALID_POLICY'});
  }
  const sql='INSERT INTO public.finquery_portfolio_policies(user_id,preset,cash_pct,drift_pct,revision) '+
    'VALUES($1,$2,$3,$4,1) ON CONFLICT(user_id) DO UPDATE SET preset=EXCLUDED.preset,'+
    'cash_pct=EXCLUDED.cash_pct,drift_pct=EXCLUDED.drift_pct,'+
    'revision=public.finquery_portfolio_policies.revision+1,updated_at=now() '+
    'WHERE public.finquery_portfolio_policies.revision=$5 '+
    'RETURNING preset,cash_pct,drift_pct,revision,updated_at';
  const rows=await db().query(sql,[user.id,preset,cash,drift,revision]);
  if(!rows.length){
    const latest=await db().query('SELECT preset,cash_pct,drift_pct,revision,updated_at FROM public.finquery_portfolio_policies WHERE user_id=$1 LIMIT 1',[user.id]);
    return json(res,409,{error:'Cấu hình vừa thay đổi trên thiết bị khác. Hãy tải lại.',code:'POLICY_CONFLICT',policy:latest[0]||null});
  }
  return json(res,200,{ok:true,policy:rows[0]});
}

async function gateway(req, res, route, user) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res,405,{error:'Method not allowed'});
  if (!user || user.status !== 'active') {
    const url = new URL(req.url, 'https://' + String(req.headers.host || 'finquery.info.vn'));
    if (req.method === 'GET' && (/\.html?$/i.test(route) || route === '' || route === 'financial-report')) {
      return redirect(res,'/login?next=' + encodeURIComponent(safeNext(url.pathname + url.search)),307);
    }
    return json(res,401,{error:'Đăng nhập và được phê duyệt để sử dụng FinQuery.',code:user ? user.status.toUpperCase() : 'LOGIN_REQUIRED'});
  }
  const clean = route.replace(/^\/+/, '');
  if (!clean || clean.includes('\\') || clean.includes('\0') || clean.split('/').some(s => s === '..' || s === '.')) {
    return json(res,400,{error:'Invalid path'});
  }
  if (clean.startsWith('api/') || clean.startsWith('_vercel/')) return json(res,404,{error:'Not found'});
  const upstream = new URL(clean, UPSTREAM);
  if (!upstream.href.startsWith(UPSTREAM)) return json(res,400,{error:'Invalid upstream path'});
  const incoming = new URL(req.url, 'https://' + String(req.headers.host || 'finquery.info.vn'));
  for (const [k,v] of incoming.searchParams) if (k !== 'route') upstream.searchParams.append(k,v);
  const upstreamResponse = await fetch(upstream.href, {
    method: req.method,
    redirect:'follow',
    signal:AbortSignal.timeout(90000),
    headers: { Accept: String(req.headers.accept || '*/*') }
  });
  if (!upstreamResponse.url.startsWith(UPSTREAM)) return json(res,502,{error:'Unexpected upstream redirect'});
  if (!upstreamResponse.ok) return json(res,upstreamResponse.status,{error:'Không tải được tài nguyên FinQuery.'});
  const type = upstreamResponse.headers.get('content-type') || 'application/octet-stream';
  const headers = {
    'Content-Type':type,
    'Cache-Control':'no-store, private',
    'X-Content-Type-Options':'nosniff',
    'X-Frame-Options':'SAMEORIGIN',
    'Referrer-Policy':'strict-origin-when-cross-origin'
  };
  if (req.method === 'HEAD') { res.writeHead(200,headers);return res.end(); }
  if (type.includes('text/html')) {
    let html = await upstreamResponse.text();
    html = html.replace(/(<meta name="finquery-google-client-id" content=")[^"]*/i, '$1');
    html = html.replace(/<\/head>/i,htmlToolbar()+'<script defer src="/user-workspace.js"></script></head>');
    html = html.replace(/<\/body>/i,toolbarCode()+'</body>');
    res.writeHead(200,Object.assign(headers,{'Content-Type':'text/html; charset=utf-8'}));
    return res.end(html);
  }
  // Stream large analytical datasets. Buffering 10–40 MB JSON responses would
  // exceed Vercel's 4.5 MB non-streaming function payload limit.
  if (!upstreamResponse.body) {
    res.writeHead(200,headers);
    return res.end();
  }
  const { Readable } = require('node:stream');
  res.writeHead(200,headers);
  await new Promise((resolve,reject)=>{
    const stream = Readable.fromWeb(upstreamResponse.body);
    stream.once('error', reject);
    res.once('error', reject);
    res.once('finish', resolve);
    res.once('close', resolve);
    stream.pipe(res);
  });
}
module.exports = async function handler(req,res) {
  const requestUrl = new URL(req.url,'https://'+String(req.headers.host || 'finquery.info.vn'));
  const route = String((req.query && req.query.route) || requestUrl.searchParams.get('route') || requestUrl.pathname.replace(/^\/+/,''));
  try {
    if (route === 'healthz') {
      const configured = Boolean(process.env.DATABASE_URL && process.env.FINQUERY_SESSION_PEPPER &&
        process.env.FINQUERY_GOOGLE_CLIENT_ID);
      if (!configured) return json(res,503,{
        ok:false,service:'finquery-auth',authConfigured:false,databaseReachable:false
      });
      const rows = await db().query('SELECT 1 AS healthy');
      const databaseReachable = Number(rows[0]?.healthy) === 1;
      return json(res,databaseReachable?200:503,{
        ok:databaseReachable,service:'finquery-auth',authConfigured:true,databaseReachable
      });
    }
    if (route === 'login' || route === 'login.html') return redirect(res,'/login.html',307);
    if (route === 'api/auth/google') return googleSignIn(req,res);
    if (route === 'api/auth/session') return authSession(req,res);
    if (route === 'api/auth/logout') return logout(req,res);
    const user = await session(req);
    if (route === 'admin') {
      if (!adminAllowed(user)) return redirect(res,'/login?next=%2Fadmin',307);
      return redirect(res,'/admin.html',307);
    }
    if (route === 'api/admin/users') return adminUsers(req,res,user);
    if (route === 'api/admin/audit') return adminAudit(req,res,user);
    if (route === 'api/admin/user') return adminUpdate(req,res,user);
    if (route === 'api/user/workspace') return userWorkspace(req,res,user);
    if (route === 'api/user/portfolio') return userPortfolio(req,res,user);
    if (route === 'api/user/portfolio-policy') return userPortfolioPolicy(req,res,user);
    if (route === 'api/market/on-observations') return onObservations(req,res,user);
    if (route === 'api/ai/dolphin') return dolphinGateway(req,res,user,{originAllowed,approveUsage:approveDolphinUsage});
    if (route.startsWith('api/')) return json(res,404,{error:'Not found'});
    return gateway(req,res,route,user);
  } catch (err) {
    console.error('[finquery-auth]',err && err.message ? err.message : 'unexpected error');
    // Headers are already committed for a streaming response; never write JSON
    // over a partially sent binary/data stream.
    if (res.headersSent) { if (typeof res.destroy === 'function') res.destroy(); return; }
    return json(res,503,{error:'Hệ thống xác thực tạm thời chưa sẵn sàng. Vui lòng thử lại.'});
  }
};
