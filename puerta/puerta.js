// La puerta de NubeLocal: se pone delante de la nube de fotos (que va sin modificar) y obliga a la verificación en dos
// pasos. Hace dos cosas en el mismo puerto:
//   1. /puerta/*  → proveedor de inicio de sesión (OIDC) propio: contraseña + segundo paso (correo, app autenticadora
//                   o llave de acceso) y códigos de recuperación. La nube se configura para entrar SOLO por aquí.
//   2. lo demás   → pasa tal cual a la nube (también la app del iPhone, subidas y websockets).
// Configuración por variables de entorno (las pone el instalador). Datos en PUERTA_DATOS/puerta.json.
const http = require('http');
const net = require('net');
const dns = require('dns');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const QRCode = require('qrcode');
const s = require('./seguridad');
const correo = require('./correo');
const P = require('./paginas');
// empaquetada (scripts/empaquetar-puerta.js) lleva cliente.js dentro; suelta, lo lee de al lado
const CLIENTE_JS = typeof PUERTA_CLIENTE_JS === 'string' ? PUERTA_CLIENTE_JS : fs.readFileSync(path.join(__dirname, 'cliente.js'), 'utf8');

const CFG = {
  puerto: Number(process.env.PUERTA_PUERTO) || 8080,
  destino: new URL(process.env.PUERTA_DESTINO || 'http://immich-server:2283'),
  emisor: (process.env.PUERTA_EMISOR || 'http://puerta:8080/puerta').replace(/\/$/, ''),
  datos: process.env.PUERTA_DATOS || '/datos',
  cliente: process.env.PUERTA_CLIENTE || 'nubelocal',
  secreto: process.env.PUERTA_SECRETO || '',
  admin: process.env.PUERTA_ADMIN || '',
  smtp: process.env.SMTP_HOST ? {
    host: process.env.SMTP_HOST, puerto: process.env.SMTP_PUERTO, usuario: process.env.SMTP_USUARIO,
    clave: process.env.SMTP_CLAVE, remitente: process.env.SMTP_REMITENTE, nombre: process.env.SMTP_NOMBRE || 'NubeLocal',
    tls: process.env.SMTP_TLS ? process.env.SMTP_TLS === '1' : undefined,
  } : null,
};
if (!CFG.secreto || CFG.secreto.length < 24 || !CFG.admin || CFG.admin.length < 24) {
  console.error('Faltan PUERTA_SECRETO / PUERTA_ADMIN (mínimo 24 caracteres)');
  process.exit(1);
}
const registro = (...a) => console.log(new Date().toISOString(), ...a);

// ---------- datos guardados (usuarios, métodos, clave de firma) ----------
const ARCHIVO = path.join(CFG.datos, 'puerta.json');
let D = {};
try { D = JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')); } catch { D = {}; }
D.usuarios = D.usuarios || {};
// invitaciones de la familia: enlace de un solo uso (7 días) para que cada uno ponga su contraseña y su verificación
D.invitaciones = D.invitaciones || {};
if (!D.firma) {
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  D.firma = { privada: privateKey.export({ type: 'pkcs8', format: 'pem' }), kid: s.aleatorio(8) };
}
function guardar() {
  fs.mkdirSync(CFG.datos, { recursive: true });
  const tmp = `${ARCHIVO}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(D, null, 1), { mode: 0o600 });
  fs.renameSync(tmp, ARCHIVO);
}
guardar();
const clavePrivada = crypto.createPrivateKey(D.firma.privada);
const jwkPublica = { ...crypto.createPublicKey(clavePrivada).export({ format: 'jwk' }), kid: D.firma.kid, alg: 'RS256', use: 'sig' };
const usuario = (email) => D.usuarios[String(email || '').trim().toLowerCase()];
const metodos = (u) => ({ correo: !!u?.correo, app: !!u?.app, llave: (u?.llaves || []).length > 0 });
const tieneMetodo = (u) => { const m = metodos(u); return m.correo || m.app || m.llave; };

// ---------- memoria (flujos de entrada, sesiones, códigos de un solo uso) ----------
const flujos = new Map(), sesiones = new Map(), codigosOidc = new Map(), accesos = new Map(), tickets = new Map(), enlaces = new Map(), bloqueos = new Map(), ritmo = new Map();
const MIN = 60000;
// Topes de memoria: quien no tiene cuenta puede crear flujos y fallos sin parar; al llegar al tope se olvida lo más viejo
const TOPE = { flujos: 5000, bloqueos: 20000, ritmo: 20000 };
function ponerConTope(mapa, clave, valor, tope) {
  if (!mapa.has(clave) && mapa.size >= tope) mapa.delete(mapa.keys().next().value);
  mapa.set(clave, valor);
}
const VENTANA_RITMO = 5 * MIN, MAX_PETICIONES = 300, MAX_ENVIOS = 60;
setInterval(() => {
  const t = Date.now();
  for (const m of [flujos, sesiones, codigosOidc, accesos, tickets, enlaces]) for (const [k, v] of m) if (v.caduca < t) m.delete(k);
  for (const [k, b] of bloqueos) if (b.hasta < t && b.visto < t - 60 * MIN) bloqueos.delete(k);
  for (const [k, r] of ritmo) if (r.desde < t - VENTANA_RITMO) ritmo.delete(k);
}, 60000).unref();

// ---------- quién llama ----------
// Proxy de confianza: el contenedor de Tailscale (Funnel/serve), el único que pone x-forwarded-* de verdad (la IP de
// quien entra desde internet). Lo demás (red de casa, WireGuard, el programa en localhost) habla directo con la puerta
// y sus x-forwarded-* no se creen: los escribiría quien quisiera.
const PROXY = process.env.PUERTA_PROXY || 'tailscale';
let ipsProxy = new Set();
const mirarProxy = () => dns.lookup(PROXY, { all: true }, (err, l) => { ipsProxy = new Set(err ? [] : l.map((x) => x.address)); });
mirarProxy();
setInterval(mirarProxy, 30000).unref();
const limpiaIp = (ip) => String(ip || '').replace(/^::ffff:/, '');
const desdeProxy = (req) => ipsProxy.has(limpiaIp(req.socket.remoteAddress));
function ipCliente(req) {
  if (desdeProxy(req)) {
    // Tailscale pone la IP de origen al final de la lista
    const x = String(req.headers['x-forwarded-for'] || '').split(',').map((p) => limpiaIp(p.trim())).filter(Boolean);
    if (x.length && net.isIP(x[x.length - 1])) return x[x.length - 1];
  }
  return limpiaIp(req.socket.remoteAddress);
}

// Bloqueo progresivo: 5 fallos de una cuenta desde una IP → 1 min, y se dobla hasta 15 min. Además, por IP en todas
// las cuentas (10 fallos). Va por cuenta+IP para que los fallos de otro no dejen fuera al dueño con su contraseña.
// El segundo paso (que ya exige la contraseña) cuenta también por cuenta en total: probar códigos desde muchas IPs.
const espera = (clave) => { const b = bloqueos.get(clave); return b && b.hasta > Date.now() ? Math.ceil((b.hasta - Date.now()) / 1000) : 0; };
function apuntarFallo(clave, umbral) {
  const b = bloqueos.get(clave) || { n: 0, hasta: 0, castigo: 0 };
  b.n += 1; b.visto = Date.now();
  if (b.n >= umbral) { b.castigo = Math.min((b.castigo || 30000) * 2, 15 * MIN); b.hasta = Date.now() + b.castigo; b.n = 0; }
  ponerConTope(bloqueos, clave, b, TOPE.bloqueos);
}
const clavesFallo = (email, ip, segundoPaso) => [[`c:${email}|${ip}`, 5], [`ip:${ip}`, 10], ...(segundoPaso ? [[`f2:${email}`, 20]] : [])];
const bloqueada = (email, ip, segundoPaso = false) => Math.max(...clavesFallo(email, ip, segundoPaso).map(([k]) => espera(k)));
function fallo(email, ip, segundoPaso = false) { for (const [k, u] of clavesFallo(email, ip, segundoPaso)) apuntarFallo(k, u); }
const aciertos = (email, ip) => { bloqueos.delete(`c:${email}|${ip}`); bloqueos.delete(`f2:${email}`); };

// Ritmo por IP en las pantallas de la puerta (aparte de los fallos): frena a quien prueba a lo bruto o llena la memoria
function demasiadas(req) {
  const ip = ipCliente(req), t = Date.now();
  let r = ritmo.get(ip);
  if (!r || r.desde < t - VENTANA_RITMO) { r = { desde: t, n: 0, envios: 0 }; ponerConTope(ritmo, ip, r, TOPE.ritmo); }
  r.n += 1;
  if (req.method === 'POST') r.envios += 1;
  return r.n > MAX_PETICIONES || r.envios > MAX_ENVIOS;
}

// ---------- utilidades HTTP ----------
function cookies(req) {
  const o = {};
  for (const p of String(req.headers.cookie || '').split(';')) { const i = p.indexOf('='); if (i > 0) try { o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); } catch { /* cookie mal formada: se ignora (antes tumbaba la puerta) */ } }
  return o;
}
// Origen que ve el navegador: el fijo (PUERTA_ORIGEN), o el Host de la petición; las cabeceras x-forwarded-* solo si
// vienen del proxy de confianza. La puerta habla http: https solo puede ser a través de Tailscale.
const ORIGEN_FIJO = (process.env.PUERTA_ORIGEN || '').replace(/\/$/, '');
const HOST_VALIDO = /^([a-z0-9.-]+|\[[0-9a-f:.]+\])(:\d{1,5})?$/i;
function origen(req) {
  if (ORIGEN_FIJO) {
    const u = new URL(ORIGEN_FIJO);
    return { origen: u.origin, rpId: u.hostname.replace(/^\[|\]$/g, ''), segura: u.protocol === 'https:' || u.hostname === 'localhost' };
  }
  const proxy = desdeProxy(req);
  let host = String((proxy && req.headers['x-forwarded-host']) || req.headers.host || '').split(',')[0].trim();
  if (!HOST_VALIDO.test(host)) host = 'localhost';
  const hostSolo = host.replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  const xfp = proxy ? String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase() : '';
  const proto = ['http', 'https'].includes(xfp) ? xfp : proxy && /\.ts\.net$/i.test(hostSolo) ? 'https' : 'http';
  return { origen: `${proto}://${host}`, rpId: hostSolo, segura: proto === 'https' || hostSolo === 'localhost' };
}
function cookie(res, req, nombre, valor, segundos) {
  const seguro = origen(req).origen.startsWith('https:') ? '; Secure' : '';
  const previas = [].concat(res.getHeader('Set-Cookie') || []);
  res.setHeader('Set-Cookie', [...previas, `${nombre}=${encodeURIComponent(valor)}; Path=/puerta; HttpOnly; SameSite=Lax; Max-Age=${segundos}${seguro}`]);
}
const CABECERAS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self' app.immich: http: https:; frame-ancestors 'none'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store',
};
function html(res, codigo, cuerpo) { res.writeHead(codigo, { ...CABECERAS, 'Content-Type': 'text/html; charset=utf-8' }); res.end(cuerpo); }
function json(res, codigo, obj, extra = {}) { res.writeHead(codigo, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra }); res.end(JSON.stringify(obj)); }
function ir(res, destino) { res.writeHead(303, { Location: destino, 'Cache-Control': 'no-store' }); res.end(); }
function leerCuerpo(req, max = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let t = '';
    req.on('data', (c) => { t += c; if (t.length > max) { reject(new Error('demasiado grande')); req.destroy(); } });
    req.on('end', () => {
      if (/json/.test(req.headers['content-type'] || '')) { try { resolve(JSON.parse(t || '{}')); } catch { resolve({}); } } else resolve(Object.fromEntries(new URLSearchParams(t)));
    });
    req.on('error', reject);
  });
}
const esAdmin = (req) => s.iguales(String(req.headers.authorization || ''), `Bearer ${CFG.admin}`);

// ---------- flujo (una entrada en curso) y sesión (ya verificado) ----------
function nuevoFlujo(req, res, datos) {
  const id = s.aleatorio(24);
  const f = { id, csrf: s.aleatorio(18), caduca: Date.now() + 30 * MIN, ...datos };
  ponerConTope(flujos, id, f, TOPE.flujos);
  cookie(res, req, 'nl_flujo', id, 1800);
  return f;
}
const flujoDe = (req) => flujos.get(cookies(req).nl_flujo);
function sesionDe(req) { const x = sesiones.get(cookies(req).nl_sesion); return x && usuario(x.email) ? x : null; }
function abrirSesion(req, res, email) {
  const id = s.aleatorio(24);
  sesiones.set(id, { email, desde: Date.now(), caduca: Date.now() + 12 * 60 * MIN });
  cookie(res, req, 'nl_sesion', id, 12 * 3600);
}
const csrfOk = (f, cuerpo, req) => f && s.iguales(cuerpo.t || req.headers['x-csrf'] || '', f.csrf);
const tapar = (email) => email.replace(/^(.)(.*)(@.*)$/, (_m, a, b, c) => `${a}${'•'.repeat(Math.min(b.length, 6))}${c}`);

// ---------- OIDC ----------
function jwt(datos) {
  const cab = s.b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: D.firma.kid }));
  const cuerpo = s.b64u(JSON.stringify(datos));
  return `${cab}.${cuerpo}.${s.b64u(crypto.sign('sha256', Buffer.from(`${cab}.${cuerpo}`), clavePrivada))}`;
}
const descubrimiento = () => ({
  issuer: CFG.emisor, authorization_endpoint: `${CFG.emisor}/autorizar`, token_endpoint: `${CFG.emisor}/token`,
  userinfo_endpoint: `${CFG.emisor}/userinfo`, jwks_uri: `${CFG.emisor}/jwks`,
  response_types_supported: ['code'], grant_types_supported: ['authorization_code'], subject_types_supported: ['public'],
  id_token_signing_alg_values_supported: ['RS256'], scopes_supported: ['openid', 'email', 'profile'],
  token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic'], code_challenge_methods_supported: ['S256'],
  claims_supported: ['sub', 'email', 'email_verified', 'name', 'iss', 'aud', 'exp', 'iat', 'nonce', 'amr'],
});
// La nube solo vuelve a sus propias direcciones (web) o a la app del iPhone
function redireccionValida(uri, req) {
  if (uri === 'app.immich:///oauth-callback' || uri === 'app.immich:/oauth-callback') return true;
  try {
    const u = new URL(uri);
    return u.origin === origen(req).origen && ['/auth/login', '/user-settings', '/api/oauth/mobile-redirect'].includes(u.pathname);
  } catch { return false; }
}

// Termina un flujo ya verificado: según de dónde venga, vuelve a la nube, al panel, al asistente o a Ajustes
function terminar(req, res, f, { renovar = true } = {}) {
  const u = usuario(f.email);
  flujos.delete(f.id);
  // sin ningún método activado no hay sesión ni código para la nube, venga de donde venga
  if (!u || !tieneMetodo(u)) { registro('terminar sin método: rechazado', f.email); return '/puerta/entrar'; }
  if (renovar) { abrirSesion(req, res, u.email); aciertos(u.email, ipCliente(req)); }
  if (f.modo === 'oidc') {
    const code = s.aleatorio(32);
    codigosOidc.set(code, { email: u.email, redirect: f.auth.redirect_uri, reto: f.auth.code_challenge, nonce: f.auth.nonce, caduca: Date.now() + MIN, cuando: Math.floor(Date.now() / 1000) });
    const sep = f.auth.redirect_uri.includes('?') ? '&' : '?';
    return `${f.auth.redirect_uri}${sep}code=${encodeURIComponent(code)}${f.auth.state ? `&state=${encodeURIComponent(f.auth.state)}` : ''}`;
  }
  if (f.modo === 'panel' || f.modo === 'asistente') {
    const ticket = s.aleatorio(24);
    tickets.set(ticket, { email: u.email, modo: f.modo, caduca: Date.now() + 2 * MIN });
    return `/puerta/${f.modo}-listo?ticket=${ticket}`;
  }
  if (f.modo === 'invitacion') return '/puerta/invitacion-lista';
  return '/puerta/ajustes';
}

// ---------- pantallas ----------
async function pantallaProteger(req, res, f, avisos = {}) {
  const u = usuario(f.email);
  if (!f.app) { const secreto = s.nuevoSecretoTotp(); f.app = { secreto, uri: s.uriTotp(secreto, u.email, 'NubeLocal') }; }
  const qr = await QRCode.toString(f.app.uri, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  const m = metodos(u);
  const portable = m.correo || m.app;
  const o = origen(req);
  html(res, 200, P.proteger({
    csrf: f.csrf, obligatorio: f.obligatorio, email: u.email, metodos: m, correoListo: !!CFG.smtp, correoEnviado: !!f.codigoAlta,
    app: { ...f.app, qr }, llaves: u.llaves || [], segura: o.segura, modo: f.modo,
    puedeSeguir: f.modo === 'asistente' ? portable : tieneMetodo(u), faltaPortable: f.modo === 'asistente' && m.llave && !portable, ...avisos,
  }));
}
function pantallaVerificar(req, res, f, avisos = {}) {
  const u = usuario(f.email);
  const rp = origen(req).rpId;
  html(res, 200, P.verificar({
    csrf: f.csrf, nombre: u.nombre || u.email, metodos: metodos(u), correoTapado: tapar(u.email), correoEnviado: !!f.codigoEntrada,
    hayLlave: (u.llaves || []).some((l) => l.rpId === rp) && origen(req).segura, ...avisos,
  }));
}
// Tras la contraseña (o un enlace del asistente): verificar si ya hay métodos; si no, activar uno (obligatorio)
function siguientePaso(req, res, f) {
  const u = usuario(f.email);
  if (f.verificado || !tieneMetodo(u)) { f.obligatorio = !tieneMetodo(u) || f.modo === 'asistente'; f.paso = 'proteger'; return ir(res, '/puerta/proteger'); }
  f.paso = 'verificar';
  return ir(res, '/puerta/verificar');
}

async function enviarCodigo(u, f, campo, para) {
  const ahora = Date.now();
  f.envios = (f.envios || []).filter((t) => t > ahora - 60 * MIN);
  if (f.envios.length >= 5) throw new Error('Has pedido muchos códigos. Espera un rato o usa otro método.');
  if (f[campo] && f[campo].enviado > ahora - 30000) throw new Error('Espera 30 segundos antes de pedir otro código.');
  const codigo = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  const anterior = f[campo];
  f[campo] = { hash: s.b64u(s.sha256(codigo)), caduca: ahora + 10 * MIN, intentos: 0, enviado: ahora };
  f.envios.push(ahora);
  try {
  await correo.enviar(CFG.smtp, {
    para: u.email,
    asunto: `${codigo} es tu código de NubeLocal`,
    texto: `Tu código para ${para} en NubeLocal es: ${codigo}\n\nCaduca en 10 minutos. Si no has sido tú, no hagas nada: sin el código nadie puede entrar.`,
    html: `<div style="font:16px/1.5 -apple-system,Segoe UI,sans-serif;color:#1D1C22;max-width:420px"><p>Tu código para ${para} en <b>NubeLocal</b>:</p>
<p style="font-size:34px;font-weight:700;letter-spacing:.2em;margin:8px 0;color:#2F6BFF">${codigo}</p>
<p style="color:#6B6A73;font-size:14px">Caduca en 10 minutos. Si no has sido tú, no hagas nada: sin el código nadie puede entrar.</p></div>`,
  });
  } catch (e) {
    if (f[campo]?.enviado === ahora) { if (anterior) f[campo] = anterior; else delete f[campo]; }
    f.envios = f.envios.filter((t) => t !== ahora);
    throw e;
  }
}
function comprobarCodigoCorreo(f, campo, codigo) {
  const c = f[campo];
  if (!c || c.caduca < Date.now()) return 'El código ha caducado. Pide otro.';
  if (++c.intentos > 5) { delete f[campo]; return 'Demasiados intentos. Pide otro código.'; }
  const limpio = String(codigo || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(limpio) || !s.iguales(s.b64u(s.sha256(limpio)), c.hash)) return 'Código incorrecto.';
  delete f[campo];
  return null;
}

// ---------- rutas de la puerta ----------
async function rutaPuerta(req, res, url) {
  const ruta = url.pathname.replace(/^\/puerta/, '') || '/';
  const metodo = req.method;

  // estáticos y OIDC
  if (ruta === '/estilo.css') { res.writeHead(200, { 'Content-Type': 'text/css', 'Cache-Control': 'max-age=3600' }); return res.end(P.ESTILO); }
  if (ruta === '/cliente.js') { res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'max-age=3600' }); return res.end(CLIENTE_JS); }
  if (ruta === '/.well-known/openid-configuration') return json(res, 200, descubrimiento());
  if (ruta === '/jwks') return json(res, 200, { keys: [jwkPublica] });

  if (ruta === '/autorizar' && metodo === 'GET') {
    const q = Object.fromEntries(url.searchParams);
    if (q.client_id !== CFG.cliente) return html(res, 400, P.mensaje('No se puede entrar', 'Petición de acceso no válida (cliente).'));
    if (!redireccionValida(q.redirect_uri, req)) return html(res, 400, P.mensaje('No se puede entrar', 'Petición de acceso no válida (dirección de vuelta).'));
    if (q.response_type !== 'code') return html(res, 400, P.mensaje('No se puede entrar', 'Petición de acceso no válida (tipo).'));
    // PKCE obligatorio (Immich lo manda siempre: la puerta lo anuncia en su descubrimiento)
    if (!/^[\w-]{43,128}$/.test(q.code_challenge || '') || q.code_challenge_method !== 'S256') return html(res, 400, P.mensaje('No se puede entrar', 'Petición de acceso no válida (PKCE).'));
    const auth = { redirect_uri: q.redirect_uri, state: q.state, nonce: q.nonce, code_challenge: q.code_challenge };
    const ses = sesionDe(req);
    if (ses && tieneMetodo(usuario(ses.email))) return ir(res, terminar(req, res, { id: '', modo: 'oidc', email: ses.email, auth }, { renovar: false }));
    nuevoFlujo(req, res, { modo: 'oidc', auth, paso: 'contrasena' });
    return ir(res, '/puerta/entrar');
  }

  if (ruta === '/token' && metodo === 'POST') {
    const b = await leerCuerpo(req);
    let id = b.client_id, secreto = b.client_secret;
    const basic = /^Basic (.+)$/.exec(req.headers.authorization || '');
    if (basic) [id, secreto] = Buffer.from(basic[1], 'base64').toString().split(':').map(decodeURIComponent);
    const fallo = (codigo, error, motivo) => { registro('token rechazado:', motivo); return json(res, codigo, { error, ...(motivo === 'PKCE' ? { error_description: 'PKCE' } : {}) }); };
    if (id !== CFG.cliente || !s.iguales(secreto || '', CFG.secreto)) return fallo(401, 'invalid_client', 'cliente o secreto');
    const c = codigosOidc.get(b.code);
    codigosOidc.delete(b.code);
    if (b.grant_type !== 'authorization_code' || !c || c.caduca < Date.now()) return fallo(400, 'invalid_grant', 'código no válido o caducado');
    if (c.redirect !== b.redirect_uri) return fallo(400, 'invalid_grant', `dirección de vuelta distinta (${b.redirect_uri})`);
    if (!c.reto || !s.iguales(s.b64u(s.sha256(String(b.code_verifier || ''))), c.reto)) return fallo(400, 'invalid_grant', 'PKCE');
    const u = usuario(c.email);
    if (!u) return json(res, 400, { error: 'invalid_grant' });
    const ahora = Math.floor(Date.now() / 1000);
    const token = s.aleatorio(32);
    accesos.set(token, { email: u.email, caduca: Date.now() + 10 * MIN });
    const id_token = jwt({ iss: CFG.emisor, sub: u.id, aud: CFG.cliente, exp: ahora + 600, iat: ahora, auth_time: c.cuando, ...(c.nonce ? { nonce: c.nonce } : {}), email: u.email, email_verified: true, name: u.nombre || u.email, amr: ['pwd', 'mfa'] });
    return json(res, 200, { access_token: token, token_type: 'Bearer', expires_in: 600, id_token, scope: 'openid email profile' });
  }

  if (ruta === '/userinfo') {
    const a = accesos.get(String(req.headers.authorization || '').replace(/^Bearer /, ''));
    const u = a && a.caduca > Date.now() && usuario(a.email);
    if (!u) registro('userinfo rechazado');
    if (!u) return json(res, 401, { error: 'invalid_token' }, { 'WWW-Authenticate': 'Bearer error="invalid_token"' });
    return json(res, 200, { sub: u.id, email: u.email, email_verified: true, name: u.nombre || u.email });
  }

  // ---------- API del programa (panel y asistente), con la clave de administración ----------
  if (ruta.startsWith('/api/')) {
    if (!esAdmin(req)) return json(res, 401, { error: 'no autorizado' });
    const b = metodo === 'POST' ? await leerCuerpo(req) : {};
    if (ruta === '/api/usuario' && metodo === 'POST') {
      const email = String(b.email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+$/.test(email) || String(b.clave || '').length < 8) return json(res, 400, { error: 'Correo o contraseña no válidos' });
      const u = D.usuarios[email] || { id: crypto.randomUUID(), email, llaves: [], recuperacion: [] };
      Object.assign(u, { nombre: b.nombre || u.nombre || '', hash: s.hashClave(b.clave) });
      // el id que ve la nube es el de su propia cuenta: no cambia aunque se reinstale la puerta y pierda sus datos
      if (/^[0-9a-f-]{36}$/i.test(String(b.id || ''))) u.id = b.id;
      D.usuarios[email] = u; guardar();
      registro('usuario guardado', email);
      return json(res, 200, { ok: true, metodos: metodos(u) });
    }
    // Familia: el programa crea la cuenta en la nube y aquí deja una invitación; la persona elige su contraseña y su
    // verificación desde su propio móvil (el dueño nunca sabe su contraseña)
    if (ruta === '/api/invitacion' && metodo === 'POST') {
      const email = String(b.email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+$/.test(email) || !/^[0-9a-f-]{36}$/i.test(String(b.id || ''))) return json(res, 400, { error: 'Correo o cuenta no válidos' });
      const u = D.usuarios[email] || { email, llaves: [], recuperacion: [] };
      Object.assign(u, { id: b.id, nombre: String(b.nombre || u.nombre || '').slice(0, 60), familia: true });
      D.usuarios[email] = u;
      for (const [t, x] of Object.entries(D.invitaciones)) if (x.email === email || x.caduca < Date.now()) delete D.invitaciones[t];
      const t = s.aleatorio(24);
      D.invitaciones[t] = { email, caduca: Date.now() + 7 * 24 * 60 * MIN };
      guardar();
      registro('invitación creada', email);
      return json(res, 200, { ok: true, ruta: `/puerta/invitacion?t=${t}` });
    }
    if (ruta === '/api/usuarios') {
      const pendiente = new Set(Object.values(D.invitaciones).filter((x) => x.caduca > Date.now()).map((x) => x.email));
      return json(res, 200, { usuarios: Object.values(D.usuarios).map((u) => ({ email: u.email, nombre: u.nombre || '', familia: !!u.familia, metodos: metodos(u), listo: !!u.hash && tieneMetodo(u), invitacion: pendiente.has(u.email) })) });
    }
    if (ruta === '/api/quitar' && metodo === 'POST') {
      const u = usuario(b.email);
      if (!u?.familia) return json(res, 400, { error: 'Solo se pueden quitar cuentas de la familia' });
      delete D.usuarios[u.email];
      for (const [t, x] of Object.entries(D.invitaciones)) if (x.email === u.email) delete D.invitaciones[t];
      for (const [id, x] of sesiones) if (x.email === u.email) sesiones.delete(id);
      guardar();
      registro('cuenta de la familia quitada', u.email);
      return json(res, 200, { ok: true });
    }
    if (ruta === '/api/estado') {
      const u = usuario(url.searchParams.get('email'));
      return json(res, 200, { usuario: !!u, metodos: metodos(u), correo: !!CFG.smtp, recuperacion: (u?.recuperacion || []).length });
    }
    if (ruta === '/api/enlace' && metodo === 'POST') {
      if (!usuario(b.email)) return json(res, 404, { error: 'No existe ese usuario' });
      const t = s.aleatorio(24);
      enlaces.set(t, { email: usuario(b.email).email, modo: b.modo === 'panel' ? 'panel' : 'asistente', caduca: Date.now() + 10 * MIN });
      return json(res, 200, { ruta: `/puerta/asistente?t=${t}` });
    }
    if (ruta === '/api/ticket' && metodo === 'POST') {
      const t = tickets.get(b.ticket);
      tickets.delete(b.ticket);
      return json(res, 200, t && t.caduca > Date.now() ? { ok: true, email: t.email, modo: t.modo, metodos: metodos(usuario(t.email)) } : { ok: false });
    }
    return json(res, 404, { error: 'no existe' });
  }

  // ---------- pantallas ----------
  if (ruta === '/asistente') {
    const e = enlaces.get(url.searchParams.get('t'));
    enlaces.delete(url.searchParams.get('t'));
    if (!e || e.caduca < Date.now()) return html(res, 400, P.mensaje('Enlace caducado', 'Vuelve al programa de NubeLocal y pulsa otra vez el botón.'));
    // el asistente acaba de comprobar la contraseña (la cuenta se creó con ella): el siguiente paso es activar métodos
    // desdeEnlace: este flujo lo abrió el programa (con la clave de administración); solo así se activa el primer método
    const f = nuevoFlujo(req, res, { modo: e.modo, email: e.email, paso: 'proteger', verificado: e.modo === 'asistente', desdeEnlace: true });
    return e.modo === 'asistente' ? siguientePaso(req, res, f) : ir(res, '/puerta/entrar');
  }
  if (ruta === '/invitacion') {
    const t = url.searchParams.get('t') || '';
    const inv = Object.prototype.hasOwnProperty.call(D.invitaciones, t) ? D.invitaciones[t] : null;
    const u = inv && inv.caduca > Date.now() ? usuario(inv.email) : null;
    if (!u) return html(res, 400, P.mensaje('Invitación caducada', 'Pide a quien te invitó que te mande otra desde NubeLocal.'));
    if (metodo === 'GET') {
      const f = nuevoFlujo(req, res, { modo: 'invitacion', paso: 'invitacion', email: u.email, invitacion: t });
      return html(res, 200, P.invitacion({ csrf: f.csrf, t, nombre: u.nombre, email: u.email }));
    }
    const f = flujoDe(req);
    const b = await leerCuerpo(req);
    if (!f || f.invitacion !== t || !csrfOk(f, b, req)) return ir(res, `/puerta/invitacion?t=${encodeURIComponent(t)}`);
    const clave = String(b.clave || '');
    const error = clave.length < 10 ? 'La contraseña tiene que tener al menos 10 caracteres.' : clave !== String(b.clave2 || '') ? 'Las dos contraseñas no coinciden.' : '';
    if (error) return html(res, 200, P.invitacion({ csrf: f.csrf, t, nombre: u.nombre, email: u.email, error }));
    // otra vez, tras leer el cuerpo: dos envíos a la vez no pueden gastar el mismo enlace (revisión de Codex 2026-12-04)
    const sigue = Object.prototype.hasOwnProperty.call(D.invitaciones, t) ? D.invitaciones[t] : null;
    if (!sigue || sigue.email !== u.email || sigue.caduca <= Date.now()) return html(res, 400, P.mensaje('Invitación caducada', 'Pide a quien te invitó que te mande otra desde NubeLocal.'));
    delete D.invitaciones[t];
    u.hash = s.hashClave(clave);
    guardar();
    registro('invitación aceptada', u.email);
    Object.assign(f, { paso: 'proteger', verificado: true, csrf: s.aleatorio(18) });
    delete f.invitacion;
    return siguientePaso(req, res, f);
  }
  if (ruta === '/invitacion-lista') return html(res, 200, P.invitacionLista({ direccion: origen(req).origen }));
  if (ruta === '/asistente-listo' || ruta === '/panel-listo') return html(res, 200, P.mensaje('Listo', 'Ya puedes volver a NubeLocal.'));

  if (ruta === '/entrar') {
    let f = flujoDe(req);
    if (metodo === 'GET') {
      if (!f || url.searchParams.has('panel') || url.searchParams.has('ajustes')) {
        f = nuevoFlujo(req, res, { modo: url.searchParams.has('panel') ? 'panel' : 'ajustes', paso: 'contrasena' });
      }
      return html(res, 200, P.entrar({ csrf: f.csrf }));
    }
    const b = await leerCuerpo(req);
    if (!csrfOk(f, b, req)) return ir(res, '/puerta/entrar');
    const email = String(b.email || '').trim().toLowerCase();
    const ip = ipCliente(req);
    // el programa (flujo abierto con su enlace) no se bloquea: en Windows todo llega desde la misma IP del motor
    const segundos = f.desdeEnlace ? 0 : bloqueada(email, ip);
    if (segundos) return html(res, 200, P.entrar({ csrf: f.csrf, email, error: `Demasiados intentos. Espera ${segundos} s.` }));
    const u = usuario(email);
    // se calcula el hash aunque el correo no exista, para no dar pistas por el tiempo de respuesta
    const ok = u?.hash ? s.comprobarClave(b.clave, u.hash) : (s.comprobarClave(b.clave, 'scrypt$32768$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'), false);
    if (!ok) { if (!f.desdeEnlace) fallo(email, ip); return html(res, 200, P.entrar({ csrf: f.csrf, email, error: 'Correo o contraseña incorrectos.' })); }
    // Cuenta sin ningún método: el primero solo se activa desde el programa (enlace con la clave de administración).
    // Si no, quien supiera la contraseña podría poner su propia app autenticadora.
    if (!tieneMetodo(u) && !f.desdeEnlace) {
      registro('entrar: cuenta sin métodos fuera del programa, rechazado', u.email);
      return html(res, 200, P.entrar({ csrf: f.csrf, email, error: 'Termina la activación en el programa NubeLocal.' }));
    }
    // códigos pedidos antes de entrar con otra cuenta no valen para esta (Codex, 2026-12-02)
    delete f.codigoEntrada; delete f.codigoAlta; delete f.app;
    f.email = u.email;
    f.csrf = s.aleatorio(18);
    return siguientePaso(req, res, f);
  }

  if (ruta === '/verificar' || ruta === '/correo/enviar') {
    const f = flujoDe(req);
    if (!f?.email || f.paso !== 'verificar') return ir(res, '/puerta/entrar');
    const u = usuario(f.email);
    if (metodo === 'GET') return pantallaVerificar(req, res, f);
    const b = await leerCuerpo(req);
    if (!csrfOk(f, b, req)) return ir(res, '/puerta/verificar');
    if (ruta === '/correo/enviar') {
      if (!u.correo || !CFG.smtp) return pantallaVerificar(req, res, f, { error: 'El código por correo no está activado.' });
      try { await enviarCodigo(u, f, 'codigoEntrada', 'entrar'); return pantallaVerificar(req, res, f, { ok: 'Código enviado. Mira tu correo (y la carpeta de spam).' }); } catch (e) {
        registro('correo: fallo', e.message);
        return pantallaVerificar(req, res, f, { error: `No se pudo enviar el correo: ${e.message}` });
      }
    }
    const ip = ipCliente(req);
    const segundos = f.desdeEnlace ? 0 : bloqueada(u.email, ip, true);
    if (segundos) return pantallaVerificar(req, res, f, { error: `Demasiados intentos. Espera ${segundos} s.` });
    let error = null;
    if (b.tipo === 'correo' && u.correo) error = comprobarCodigoCorreo(f, 'codigoEntrada', b.codigo);
    else if (b.tipo === 'app' && u.app) {
      const paso = s.comprobarTotp(u.app.secreto, b.codigo, u.app.ultimoPaso);
      if (paso) { u.app.ultimoPaso = paso; guardar(); } else error = 'Código incorrecto o ya usado. Espera al siguiente.';
    } else if (b.tipo === 'recuperacion') {
      const h = s.hashRecuperacion(b.codigo);
      const i = (u.recuperacion || []).findIndex((x) => s.iguales(x, h));
      if (i >= 0) { u.recuperacion.splice(i, 1); guardar(); registro('código de recuperación usado', u.email); } else error = 'Código de recuperación incorrecto o ya usado.';
    } else error = 'Método no activado.';
    if (error) { if (!f.desdeEnlace) fallo(u.email, ip, true); return pantallaVerificar(req, res, f, { error }); }
    return ir(res, terminar(req, res, f));
  }

  // llaves de acceso (JSON)
  if (ruta.startsWith('/llave/') && metodo === 'POST') {
    const f = flujoDe(req);
    const ses = sesionDe(req);
    const b = await leerCuerpo(req);
    const o = origen(req);
    if (!o.segura) return json(res, 400, { error: 'Las llaves de acceso necesitan la dirección segura (https).' });
    if (ruta === '/llave/opciones-entrar' || ruta === '/llave/entrar') {
      if (!f?.email || f.paso !== 'verificar' || !csrfOk(f, b, req)) return json(res, 400, { error: 'Vuelve a empezar.' });
      const u = usuario(f.email);
      const mias = (u.llaves || []).filter((l) => l.rpId === o.rpId);
      if (ruta === '/llave/opciones-entrar') {
        f.retoLlave = s.aleatorio(32);
        return json(res, 200, { challenge: f.retoLlave, rpId: o.rpId, timeout: 120000, userVerification: 'required', allowCredentials: mias.map((l) => ({ type: 'public-key', id: l.id, transports: l.transportes })) });
      }
      const ip = ipCliente(req);
      const segundos = f.desdeEnlace ? 0 : bloqueada(u.email, ip, true);
      if (segundos) return json(res, 429, { error: `Demasiados intentos. Espera ${segundos} s.` });
      const reto = f.retoLlave; delete f.retoLlave;
      const llave = mias.find((l) => l.id === b.credencial?.id);
      try {
        if (!reto || !llave) throw new Error('Esa llave no es de esta cuenta.');
        llave.contador = s.verificarEntrada(b.credencial, llave, { reto, origen: o.origen, rpId: o.rpId });
        llave.usada = new Date().toISOString(); guardar();
      } catch (e) { if (!f.desdeEnlace) fallo(u.email, ip, true); return json(res, 400, { error: e.message }); }
      return json(res, 200, { ok: true, ir: terminar(req, res, f) });
    }
    // crear una llave: durante la activación obligatoria (flujo) o desde Ajustes (sesión)
    const dueno = f?.paso === 'proteger' && csrfOk(f, b, req) ? f.email : null;
    if (!dueno) return json(res, 400, { error: 'Vuelve a empezar.' });
    const u = usuario(dueno);
    if (ruta === '/llave/opciones-crear') {
      f.retoAlta = s.aleatorio(32);
      return json(res, 200, {
        challenge: f.retoAlta, rp: { name: 'NubeLocal', id: o.rpId }, user: { id: s.b64u(Buffer.from(u.id)), name: u.email, displayName: u.nombre || u.email },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -8 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' }, attestation: 'none', timeout: 120000,
        excludeCredentials: (u.llaves || []).filter((l) => l.rpId === o.rpId).map((l) => ({ type: 'public-key', id: l.id })),
      });
    }
    if (ruta === '/llave/crear') {
      const reto = f.retoAlta; delete f.retoAlta;
      try {
        if (!reto) throw new Error('Vuelve a pulsar el botón.');
        const llave = s.verificarRegistro(b.credencial, { reto, origen: o.origen, rpId: o.rpId });
        if ((u.llaves || []).some((l) => l.id === llave.id)) throw new Error('Esa llave ya estaba guardada.');
        u.llaves = [...(u.llaves || []), { ...llave, nombre: String(b.nombre || 'Llave').slice(0, 40), creada: new Date().toISOString() }];
        guardar();
        registro('llave creada', u.email, o.rpId);
      } catch (e) { return json(res, 400, { error: e.message }); }
      return json(res, 200, { ok: true, ir: '/puerta/proteger?ok=llave' });
    }
  }

  if (ruta.startsWith('/proteger')) {
    let f = flujoDe(req);
    const ses = sesionDe(req);
    // desde Ajustes con la sesión abierta: un flujo nuevo para añadir métodos
    if ((!f || f.paso !== 'proteger') && ses) f = nuevoFlujo(req, res, { modo: 'ajustes', email: ses.email, paso: 'proteger', obligatorio: false });
    if (!f?.email || f.paso !== 'proteger') return ir(res, '/puerta/entrar?ajustes');
    const u = usuario(f.email);
    if (metodo === 'GET') {
      const ok = { llave: 'Llave de acceso creada.', correo: 'Código por correo activado.', app: 'App autenticadora activada.' }[url.searchParams.get('ok')];
      return pantallaProteger(req, res, f, { ok });
    }
    const b = await leerCuerpo(req);
    if (!csrfOk(f, b, req)) return ir(res, '/puerta/proteger');
    if (ruta === '/proteger/correo/enviar') {
      if (!CFG.smtp) return pantallaProteger(req, res, f, { error: 'Esta nube no tiene remitente de correo.' });
      try { await enviarCodigo(u, f, 'codigoAlta', 'activar el código por correo'); } catch (e) {
        registro('correo: fallo', e.message);
        return pantallaProteger(req, res, f, { error: `No se pudo enviar el correo: ${e.message}` });
      }
      return pantallaProteger(req, res, f, { ok: `Código enviado a ${u.email}. Mira también en spam.` });
    }
    if (ruta === '/proteger/correo') {
      const error = comprobarCodigoCorreo(f, 'codigoAlta', b.codigo);
      if (error) return pantallaProteger(req, res, f, { error });
      u.correo = { activado: new Date().toISOString() }; guardar();
      return ir(res, '/puerta/proteger?ok=correo');
    }
    if (ruta === '/proteger/app') {
      const paso = f.app && s.comprobarTotp(f.app.secreto, b.codigo, 0);
      if (!paso) return pantallaProteger(req, res, f, { error: 'Ese código no coincide. Mira que la hora del móvil esté bien y escribe el que sale ahora.' });
      u.app = { secreto: f.app.secreto, ultimoPaso: paso, activado: new Date().toISOString() }; delete f.app; guardar();
      return ir(res, '/puerta/proteger?ok=app');
    }
    if (ruta === '/proteger/listo') {
      const m = metodos(u);
      if (!(f.modo === 'asistente' ? m.correo || m.app : tieneMetodo(u))) return pantallaProteger(req, res, f, { error: 'Activa al menos uno para seguir.' });
      if (!(u.recuperacion || []).length) {
        const r = s.nuevosCodigosRecuperacion();
        u.recuperacion = r.hashes; guardar();
        f.paso = 'recuperacion'; f.codigosNuevos = r.codigos;
        return ir(res, '/puerta/recuperacion');
      }
      return ir(res, terminar(req, res, f, { renovar: f.modo !== 'ajustes' }));
    }
  }

  if (ruta === '/recuperacion') {
    const f = flujoDe(req);
    if (!f?.email || f.paso !== 'recuperacion') return ir(res, '/puerta/entrar');
    if (metodo === 'GET') return html(res, 200, P.recuperacion({ csrf: f.csrf, codigos: f.codigosNuevos }));
    const b = await leerCuerpo(req);
    if (!csrfOk(f, b, req)) return ir(res, '/puerta/recuperacion');
    delete f.codigosNuevos;
    return ir(res, terminar(req, res, f, { renovar: f.modo !== 'ajustes' }));
  }

  if (ruta.startsWith('/ajustes')) {
    const ses = sesionDe(req);
    if (!ses) return ir(res, '/puerta/entrar?ajustes');
    const u = usuario(ses.email);
    let f = flujoDe(req);
    if (!f || f.email !== u.email || f.modo !== 'ajustes') f = nuevoFlujo(req, res, { modo: 'ajustes', email: u.email, paso: 'ajustes' });
    const pintar = (avisos = {}) => html(res, 200, P.ajustes({ csrf: f.csrf, email: u.email, metodos: metodos(u), llaves: u.llaves || [], quedan: (u.recuperacion || []).length, ...avisos }));
    if (metodo === 'GET') return pintar();
    const b = await leerCuerpo(req);
    if (!csrfOk(f, b, req)) return pintar({ error: 'La página había caducado. Vuelve a intentarlo.' });
    // quitar o rehacer exige haber verificado hace poco (15 min)
    if (Date.now() - ses.desde > 15 * MIN) { sesiones.delete(cookies(req).nl_sesion); return ir(res, '/puerta/entrar?ajustes'); }
    if (ruta === '/ajustes/quitar') {
      const m = metodos(u);
      const cuantos = (m.correo ? 1 : 0) + (m.app ? 1 : 0) + (u.llaves || []).length;
      if (cuantos <= 1) return pintar({ error: 'Es tu único método: añade otro antes de quitarlo.' });
      const que = String(b.que || '');
      if (que === 'correo') delete u.correo; else if (que === 'app') delete u.app;
      else if (que.startsWith('llave:')) u.llaves = (u.llaves || []).filter((l) => l.id !== que.slice(6));
      guardar();
      return pintar({ ok: 'Quitado.' });
    }
    if (ruta === '/ajustes/recuperacion') {
      const r = s.nuevosCodigosRecuperacion();
      u.recuperacion = r.hashes; guardar();
      return html(res, 200, P.recuperacion({ csrf: f.csrf, codigos: r.codigos }).replace('action="/puerta/recuperacion"', 'action="/puerta/ajustes"').replace('Terminar', 'Volver'));
    }
    return pintar();
  }

  if (ruta === '/salir') {
    const ses = sesionDe(req);
    sesiones.delete(cookies(req).nl_sesion);
    flujos.delete(cookies(req).nl_flujo);
    if (ses) for (const [k, f] of flujos) if (f.email === ses.email) flujos.delete(k);
    cookie(res, req, 'nl_flujo', '', 0);
    cookie(res, req, 'nl_sesion', '', 0);
    return ir(res, '/');
  }
  if (ruta === '/salud') return json(res, 200, { ok: true });
  return html(res, 404, P.mensaje('No existe', 'Esta página no existe.'));
}

// ---------- paso a la nube ----------
const SALTO = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade']);
function cabecerasHaciaNube(req) {
  const o = origen(req);
  const h = {};
  for (const [k, v] of Object.entries(req.headers)) if (!SALTO.has(k) && !k.startsWith('x-forwarded-')) h[k] = v;
  // a la nube solo le llega lo que la puerta sabe de verdad (no lo que mande el cliente)
  h['x-forwarded-for'] = ipCliente(req);
  h['x-forwarded-proto'] = o.origen.split(':')[0];
  h['x-forwarded-host'] = o.origen.replace(/^https?:\/\//, '');
  return h;
}
// La nube (Express) no distingue mayúsculas, acepta la barra final y descodifica %xx: se compara la ruta como ella
function rutaNormal(p) {
  let r = String(p || '');
  try { r = decodeURIComponent(r); } catch { /* %xx roto: se compara tal cual */ }
  return r.toLowerCase().replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/';
}
function haciaNube(req, res, url) {
  const ruta = rutaNormal(url.pathname);
  // con la verificación activa nadie entra con solo la contraseña (aunque alguien la reactive en la nube)
  if (req.method === 'POST' && ruta === '/api/auth/login' && Object.keys(D.usuarios).length && !esAdmin(req)) {
    return json(res, 403, { message: 'Entra con «Entrar con NubeLocal»: la verificación en dos pasos es obligatoria.' });
  }
  const reescribir = req.method === 'POST' && ruta === '/api/oauth/authorize';
  const cab = cabecerasHaciaNube(req);
  if (reescribir) delete cab['accept-encoding'];
  const p = http.request({ host: CFG.destino.hostname, port: CFG.destino.port, method: req.method, path: req.url, headers: cab }, (r) => {
    const salida = {};
    for (const [k, v] of Object.entries(r.headers)) if (!SALTO.has(k)) salida[k] = v;
    if (!reescribir) { res.writeHead(r.statusCode, salida); return r.pipe(res); }
    // la nube da la dirección interna de la puerta: se cambia por la que ve el navegador o el iPhone
    let t = '';
    r.on('data', (c) => { t += c; });
    r.on('end', () => {
      const cuerpo = t.split(CFG.emisor).join(`${origen(req).origen}/puerta`);
      delete salida['content-length'];
      res.writeHead(r.statusCode, { ...salida, 'content-length': Buffer.byteLength(cuerpo) });
      res.end(cuerpo);
    });
  });
  p.on('error', (e) => {
    if (!res.headersSent) json(res, 502, { message: 'Tu nube está arrancando. Prueba en un minuto.' });
    else res.destroy();
    registro('nube no responde', e.message);
  });
  req.pipe(p);
}

const servidor = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400); return res.end(); }
  const normal = rutaNormal(url.pathname);
  if (normal === '/puerta' || normal.startsWith('/puerta/')) {
    // la puerta no espera más de 60 s a nadie (las subidas de fotos, más abajo, sí: pueden tardar mucho)
    const reloj = setTimeout(() => { if (!res.headersSent) { res.writeHead(408, { Connection: 'close' }); res.end(); } req.destroy(); }, 60000);
    res.on('close', () => clearTimeout(reloj));
    const ruta = url.pathname.replace(/^\/puerta/, '');
    // el ritmo no cuenta los archivos de la página ni lo que pide la nube por dentro (token, userinfo, jwks)
    const interna = ['/estilo.css', '/cliente.js', '/jwks', '/token', '/userinfo', '/salud', '/.well-known/openid-configuration'].includes(ruta);
    if (!interna && !esAdmin(req) && !flujoDe(req)?.desdeEnlace && demasiadas(req)) return html(res, 429, P.mensaje('Demasiados intentos', 'Espera unos minutos y vuelve a intentarlo.'));
    try { await rutaPuerta(req, res, url); } catch (e) {
      registro('error', e.stack || e.message);
      if (!res.headersSent) html(res, 500, P.mensaje('Algo ha fallado', 'Vuelve a intentarlo en un momento.'));
    }
    return;
  }
  haciaNube(req, res, url);
});
servidor.requestTimeout = 0;   // subidas de vídeos grandes (las rutas /puerta tienen su propio tope de 60 s)
servidor.headersTimeout = 60000;
servidor.on('upgrade', (req, sock, cabeza) => {
  if (rutaNormal(String(req.url).split('?')[0]).startsWith('/puerta')) return sock.destroy();
  const arriba = net.connect(Number(CFG.destino.port), CFG.destino.hostname, () => {
    const lineas = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) lineas.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    arriba.write(`${lineas.join('\r\n')}\r\n\r\n`);
    if (cabeza?.length) arriba.write(cabeza);
    sock.pipe(arriba).pipe(sock);
  });
  arriba.on('error', () => sock.destroy());
  sock.on('error', () => arriba.destroy());
});
servidor.listen(CFG.puerto, '0.0.0.0', () => registro(`puerta lista en :${CFG.puerto} → ${CFG.destino.href} · correo ${CFG.smtp ? CFG.smtp.host : 'sin remitente'}`));
