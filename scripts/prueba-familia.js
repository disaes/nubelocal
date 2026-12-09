// Prueba real de «Añadir a alguien de tu familia» en «Tu servidor privado» (sin Electron), contra un Immich de verdad:
//   node scripts/prueba-familia.js <host> <puertoSsh> <usuario> <contraseña> <datos> <carpetaPlaywright> <capturas> <foto.jpg>
// 1) Sin puerta (como una nube que ya tenías): el dueño entra con su contraseña, crea la cuenta con contraseña
//    inicial (cambio obligatorio), la persona entra con ella y sube una foto; se quita la cuenta.
// 2) Con puerta: el dueño confirma que es él (OAuth por la puerta con su app de códigos), crea la cuenta compartiendo
//    como pareja y con cuota; la persona abre su invitación, elige contraseña y app de códigos, entra como la app del
//    iPhone (redirección propia), sube una foto y ve las del dueño; nueva invitación; se quita la cuenta.
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const c = require('../src/motor/comun');
const servidor = require('../src/motor/servidor');
const familia = require('../src/motor/familia');
const S = require('../puerta/seguridad');

const [host, puertoSsh, usuario, clave, DATOS, PW, OUT, FOTO] = process.argv.slice(2);
const { chromium } = require(path.join(PW, 'node_modules', 'playwright'));
fs.mkdirSync(DATOS, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
c.iniciarRegistro(DATOS);
c.iniciarEstado(DATOS);
const t0 = Date.now();
const paso = (...a) => console.log(`[${Math.round((Date.now() - t0) / 1000)} s]`, ...a);
servidor.usarLlavero((t) => fs.writeFileSync(path.join(DATOS, 'clave-prueba'), t), () => { try { return fs.readFileSync(path.join(DATOS, 'clave-prueba'), 'utf8'); } catch { return null; } });
const DUENO = { nombre: 'Dueño', email: 'dueno@nubelocal.test', clave: 'DuenoPrueba2026!' };
const res = {};
const esperarTotp = async () => { const s = 30 - (Math.floor(Date.now() / 1000) % 30); if (s < 6) await new Promise((r) => setTimeout(r, (s + 1) * 1000)); };
const totp = (secreto) => S.codigoTotp(secreto, Math.floor(Date.now() / 30000));

function subirFoto(puerto, token) {
  const jpg = fs.readFileSync(FOTO);
  const limite = '----nubelocal' + Date.now();
  const campos = { deviceAssetId: `familia-${Date.now()}`, deviceId: 'prueba-familia', fileCreatedAt: new Date().toISOString(), fileModifiedAt: new Date().toISOString() };
  const partes = Object.entries(campos).map(([k, v]) => `--${limite}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`).join('');
  const cuerpo = Buffer.concat([Buffer.from(`${partes}--${limite}\r\nContent-Disposition: form-data; name="assetData"; filename="familia.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`), jpg, Buffer.from(`\r\n--${limite}--\r\n`)]);
  return new Promise((ok) => {
    const req = http.request({ host: '127.0.0.1', port: puerto, path: '/api/assets', method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/form-data; boundary=${limite}`, 'Content-Length': cuerpo.length } },
      (rr) => { let t = ''; rr.on('data', (x) => { t += x; }); rr.on('end', () => { let j = null; try { j = JSON.parse(t); } catch { /* */ } ok({ codigo: rr.statusCode, json: j, texto: t }); }); });
    req.on('error', (e) => ok({ codigo: 0, texto: e.message }));
    req.end(cuerpo);
  });
}
const misFotos = async (puerto, token) => (await c.peticion(puerto, 'POST', '/api/search/statistics', { type: 'IMAGE' }, token)).json?.total ?? null;

(async () => {
  c.guardarEstado({ destino: 'servidor' });
  const r = await servidor.comprobar({ host, puertoSsh, usuario, clave });
  if (!r.ok) { paso('comprobar falló', JSON.stringify(r.items)); process.exit(1); }
  let ultimo = '';
  const ins = await servidor.instalar({ carpeta: c.leerEstado().carpeta || r.ubicaciones[0].ruta, emitir: (e) => {
    const a = (e.pasos || []).find((p) => p.estado === 'activo' || p.estado === 'error');
    const linea = `${e.porcentaje}% ${a ? `${a.titulo}: ${a.detalle}` : e.mensaje}`;
    if (linea !== ultimo) { ultimo = linea; paso(linea); }
  } });
  paso('instalar →', ins.ok ? 'ok' : JSON.stringify(ins));
  if (!ins.ok) { console.log(c.detalles().slice(-3000)); process.exit(2); }
  const puerto = await servidor.apiLocal();
  let { apiKey } = c.leerEstado();
  if (!apiKey) {
    const k = await c.crearCuenta(puerto, DUENO);
    paso('crearCuenta →', k.ok || k.error);
    if (!k.ok) process.exit(3);
    apiKey = k.apiKey;
    c.guardarEstado({ apiKey, cuenta: DUENO.email, usuarioId: k.usuarioId });
  }

  // ---------- 1) sin puerta (nube que ya tenías) ----------
  if (!c.leerEstado().puertaActiva) {
    const yo = await familia.entrarConClave(puerto, DUENO.email, DUENO.clave);
    const mal = await familia.entrarConClave(puerto, DUENO.email, 'otra-cosa-123');
    res.sinPuerta_claveMalRechazada = !mal.ok && /contraseña/i.test(mal.error);
    const a = await familia.anadir(puerto, yo.token, { nombre: 'Ana Prueba', email: 'ana@nubelocal.test', cuotaGB: '' }, {});
    paso('sin puerta: añadir →', a.ok, a.error || '', a.clave ? '(clave inicial dada)' : '');
    res.sinPuerta_crear = a.ok && /^[\w]{4}-[\w]{4}-[\w]{4}$/.test(a.clave);
    const dup = await familia.anadir(puerto, yo.token, { nombre: 'Ana', email: 'ANA@nubelocal.test' }, {});
    res.sinPuerta_duplicadoRechazado = !dup.ok && /ya hay una cuenta/i.test(dup.error);
    if (!res.sinPuerta_duplicadoRechazado) paso("duplicado →", dup.error);
    const e = await familia.entrarConClave(puerto, 'ana@nubelocal.test', a.clave);
    const me = e.ok ? await c.peticion(puerto, 'GET', '/api/users/me', null, e.token) : {};
    res.sinPuerta_entraYDebeCambiar = e.ok && !e.admin && me.json?.shouldChangePassword === true;
    const sube = e.ok ? await subirFoto(puerto, e.token) : {};
    await new Promise((x) => setTimeout(x, 3000));
    res.sinPuerta_subeFoto = sube.codigo === 201 && (await misFotos(puerto, e.token)) === 1;
    paso('sin puerta: la persona entra y sube →', sube.codigo, sube.json?.status || sube.texto?.slice(0, 120));
    const q = await familia.quitar(puerto, yo.token, a.persona, { ya: true });
    await new Promise((x) => setTimeout(x, 3000));
    const tras = await familia.entrarConClave(puerto, 'ana@nubelocal.test', a.clave);
    res.sinPuerta_quitar = q.ok && !tras.ok;
    await familia.cerrarSesion(puerto, yo.token);
    paso('sin puerta →', JSON.stringify(res));
  }

  // ---------- 2) con puerta ----------
  if (!c.leerEstado().puertaActiva) {
    const p = await c.prepararPuerta(puerto, DUENO, apiKey);
    paso('prepararPuerta →', JSON.stringify(p));
    if (!p.ok) process.exit(4);
    await c.cambiarAClaveReducida(puerto);
  }
  const { puerta } = c.leerEstado();
  const BASE = `http://localhost:${puerto}`;
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const errores = [];
  const contexto = async (nombre) => {
    const ctx = await browser.newContext({ viewport: { width: 480, height: 860 } });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errores.push(`${nombre}: ${e.message}`));
    return { ctx, pg };
  };
  // el dueño activa su app de códigos (como en «Protege tu acceso»), si no lo hizo en otra pasada
  let secretoDueno = (() => { try { return fs.readFileSync(path.join(DATOS, 'totp-dueno.txt'), 'utf8').trim(); } catch { return null; } })();
  if (!secretoDueno) {
    const a = await contexto('asistente');
    const e1 = await c.puertaApi(puerto, puerta.admin, 'POST', 'enlace', { email: DUENO.email, modo: 'asistente' });
    await a.pg.goto(BASE + e1.ruta);
    await a.pg.waitForURL(/\/puerta\/proteger/);
    secretoDueno = await a.pg.getAttribute('.clave-app [data-copiar]', 'data-copiar');
    await esperarTotp();
    await a.pg.fill('form[action="/puerta/proteger/app"] input[name=codigo]', totp(secretoDueno));
    await a.pg.click('form[action="/puerta/proteger/app"] button');
    await a.pg.waitForURL(/ok=app/);
    await a.pg.click('form[action="/puerta/proteger/listo"] button');
    await a.pg.waitForURL(/\/puerta\/recuperacion/);
    await a.pg.check('input[type=checkbox]');
    await a.pg.click('button:has-text("Terminar")');
    await a.pg.waitForURL(/\/puerta\/asistente-listo/);
    fs.writeFileSync(path.join(DATOS, 'totp-dueno.txt'), secretoDueno);
    await a.ctx.close();
    paso('dueño: app de códigos activada');
    await new Promise((x) => setTimeout(x, 31000));   // el mismo código no vale dos veces
  }

  // sesionDueno (main.js) con puerta: OAuth propio por la puerta; aquí la ventana es Playwright
  const o = await familia.oauthEmpezar(puerto);
  paso('oauthEmpezar →', o.ok, o.error || o.url?.replace(/\?.*/, ''));
  const d = await contexto('dueño');
  let vuelta = null;
  await d.ctx.route(/\/api\/oauth\/callback|\/_app\//, (route) => route.abort());
  d.pg.on('framenavigated', (f) => { if (f === d.pg.mainFrame() && f.url().startsWith(`${o.redirectUri}?`)) vuelta = f.url(); });
  await d.pg.goto(o.url);
  await d.pg.waitForURL(/\/puerta\/entrar/, { timeout: 60000 });
  await d.pg.fill('input[name=email]', DUENO.email);
  await d.pg.fill('input[name=clave]', DUENO.clave);
  await d.pg.click('button:has-text("Continuar")');
  await d.pg.waitForURL(/\/puerta\/verificar/);
  await esperarTotp();
  await d.pg.fill('form:has(input[value=app]) input[name=codigo]', totp(secretoDueno));
  await d.pg.click('form:has(input[value=app]) button');
  try { await d.pg.waitForURL((u) => u.href.startsWith(`${o.redirectUri}?`), { timeout: 60000 }); vuelta = d.pg.url(); }
  catch (e) { await d.pg.screenshot({ path: path.join(OUT, 'fallo-dueno.png'), fullPage: true }); paso('dueño: se quedó en', d.pg.url(), (await d.pg.textContent('body')).slice(0, 300)); throw e; }
  const s = await familia.oauthTerminar(puerto, vuelta, o);
  res.puerta_duenoConfirma = s.ok && s.admin;
  paso('dueño confirma que es él →', s.ok, s.admin, s.error || '');
  await d.ctx.close();
  if (!s.ok) { await browser.close(); paso('RESULTADO', JSON.stringify(res)); process.exit(5); }

  const a = await familia.anadir(puerto, s.token, { nombre: 'Leo Prueba', email: 'leo@nubelocal.test', cuotaGB: 5, pareja: true }, { puerta });
  paso('con puerta: añadir →', a.ok, a.error || '', a.invitacion ? a.invitacion.replace(/t=.*/, 't=…') : '', a.aviso || '');
  const admin = a.ok ? (await c.peticion(puerto, 'GET', `/api/admin/users/${a.persona.id}`, null, s.token)).json : null;
  res.puerta_crear = a.ok && !!a.invitacion && !a.clave && admin?.quotaSizeInBytes === 5 * 2 ** 30 && a.persona.pareja === true;
  const dup2 = await familia.anadir(puerto, s.token, { nombre: 'Leo', email: 'LEO@nubelocal.test' }, { puerta });
  res.puerta_duplicadoRechazado = !dup2.ok && /ya hay una cuenta/i.test(dup2.error);
  if (!res.puerta_duplicadoRechazado) paso('duplicado →', dup2.error);
  await familia.cerrarSesion(puerto, s.token);
  const est0 = await familia.estados(puerto, puerta, [a.persona]);
  res.puerta_estadoPendiente = est0[0].listo === false && est0[0].invitacionPendiente === true;
  // la contraseña sola (la aleatoria de la nube) no sirve: la nube solo deja entrar por la puerta
  res.puerta_sinEntradaConContrasena = (await c.peticion(puerto, 'POST', '/api/auth/login', { email: 'leo@nubelocal.test', password: 'x'.repeat(12) })).codigo === 403;

  // la persona abre su invitación en su móvil
  const m = await contexto('invitación');
  await m.pg.goto(BASE + a.invitacion);
  await m.pg.screenshot({ path: path.join(OUT, 'familia-1-invitacion.png'), fullPage: true });
  await m.pg.fill('input[name=clave]', 'LeoPrueba2026');
  await m.pg.fill('input[name=clave2]', 'LeoPrueba2026');
  await m.pg.click('button:has-text("Continuar")');
  await m.pg.waitForURL(/\/puerta\/proteger/);
  const secretoLeo = await m.pg.getAttribute('.clave-app [data-copiar]', 'data-copiar');
  await esperarTotp();
  await m.pg.fill('form[action="/puerta/proteger/app"] input[name=codigo]', totp(secretoLeo));
  await m.pg.click('form[action="/puerta/proteger/app"] button');
  await m.pg.waitForURL(/ok=app/);
  await m.pg.click('form[action="/puerta/proteger/listo"] button');
  await m.pg.waitForURL(/\/puerta\/recuperacion/);
  await m.pg.check('input[type=checkbox]');
  await m.pg.click('button:has-text("Terminar")');
  await m.pg.waitForURL(/\/puerta\/invitacion-lista/, { timeout: 30000 });
  await m.pg.screenshot({ path: path.join(OUT, 'familia-2-lista.png'), fullPage: true });
  res.puerta_invitacionAceptada = /Liberar espacio/.test(await m.pg.content());
  const usada = await m.ctx.newPage();
  await usada.goto(BASE + a.invitacion);
  res.puerta_invitacionUnSoloUso = /caducada/i.test(await usada.content());
  await m.ctx.close();
  const est1 = await familia.estados(puerto, puerta, [a.persona]);
  res.puerta_estadoListo = est1[0].listo === true && est1[0].invitacionPendiente === false;
  paso('invitación →', res.puerta_invitacionAceptada, res.puerta_invitacionUnSoloUso, res.puerta_estadoListo);

  // entra como la app de Immich del iPhone (redirección propia app.immich:///oauth-callback)
  await new Promise((x) => setTimeout(x, 31000));
  const ver = crypto.randomBytes(32).toString('base64url');
  const state = crypto.randomBytes(16).toString('base64url');
  const az = await c.peticion(puerto, 'POST', '/api/oauth/authorize', { redirectUri: 'app.immich:///oauth-callback', state, codeChallenge: crypto.createHash('sha256').update(ver).digest('base64url') });
  const i = await contexto('app');
  let alApp = null;
  await i.pg.route('**/puerta/verificar', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const rr = await route.fetch({ maxRedirects: 0 });
    const loc = rr.headers().location || '';
    if (loc.startsWith('app.immich:')) { alApp = loc; return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>vuelta a la app</p>' }); }
    return route.fulfill({ response: rr });
  });
  await i.pg.goto(az.json.url);
  await i.pg.fill('input[name=email]', 'leo@nubelocal.test');
  await i.pg.fill('input[name=clave]', 'LeoPrueba2026');
  await i.pg.click('button:has-text("Continuar")');
  await i.pg.waitForURL(/\/puerta\/verificar/);
  await esperarTotp();
  await i.pg.fill('form:has(input[value=app]) input[name=codigo]', totp(secretoLeo));
  await i.pg.click('form:has(input[value=app]) button');
  await i.pg.waitForSelector('text=vuelta a la app', { timeout: 60000 });
  const cb = await c.peticion(puerto, 'POST', '/api/oauth/callback', { url: alApp, state, codeVerifier: ver });
  const tokLeo = cb.json?.accessToken;
  res.puerta_entraDesdeLaApp = !!tokLeo && cb.json?.userEmail === 'leo@nubelocal.test' && cb.json?.userId === a.persona.id;
  paso('la persona entra desde la app →', cb.codigo, cb.json?.userEmail);
  await i.ctx.close();
  const sube = tokLeo ? await subirFoto(puerto, tokLeo) : {};
  await new Promise((x) => setTimeout(x, 3000));
  res.puerta_subeFoto = sube.codigo === 201 && (await misFotos(puerto, tokLeo)) === 1;
  const parejas = tokLeo ? (await c.peticion(puerto, 'GET', '/api/partners?direction=shared-with', null, tokLeo)).json : null;
  res.puerta_veFotosDelDueno = Array.isArray(parejas) && parejas.some((x) => x.email === DUENO.email);
  paso('sube foto →', sube.codigo, '· ve al dueño →', res.puerta_veFotosDelDueno);
  // nueva invitación (sin la sesión del dueño)
  const ri = await familia.reinvitar(puerto, puerta, a.persona);
  res.puerta_nuevaInvitacion = ri.ok && ri.invitacion !== a.invitacion;

  // quitar (con la sesión del dueño otra vez)
  await new Promise((x) => setTimeout(x, 31000));
  const o2 = await familia.oauthEmpezar(puerto);
  const d2 = await contexto('dueño2');
  let vuelta2 = null;
  await d2.ctx.route(/\/api\/oauth\/callback|\/_app\//, (route) => route.abort());
  d2.pg.on('framenavigated', (f) => { if (f === d2.pg.mainFrame() && f.url().startsWith(`${o2.redirectUri}?`)) vuelta2 = f.url(); });
  await d2.pg.goto(o2.url);
  await d2.pg.fill('input[name=email]', DUENO.email);
  await d2.pg.fill('input[name=clave]', DUENO.clave);
  await d2.pg.click('button:has-text("Continuar")');
  await d2.pg.waitForURL(/\/puerta\/verificar/);
  await esperarTotp();
  await d2.pg.fill('form:has(input[value=app]) input[name=codigo]', totp(secretoDueno));
  await d2.pg.click('form:has(input[value=app]) button');
  await d2.pg.waitForURL((u) => u.href.startsWith(`${o2.redirectUri}?`), { timeout: 60000 });
  vuelta2 = d2.pg.url();
  const s2 = await familia.oauthTerminar(puerto, vuelta2, o2);
  const q = s2.ok ? await familia.quitar(puerto, s2.token, a.persona, { puerta, ya: true }) : { ok: false, error: s2.error };
  await new Promise((x) => setTimeout(x, 4000));
  const sigue = s2.ok ? await c.peticion(puerto, 'GET', `/api/admin/users/${a.persona.id}`, null, s2.token) : {};
  const enPuerta = (await c.puertaApi(puerto, puerta.admin, 'GET', 'usuarios')).usuarios || [];
  res.puerta_quitar = q.ok && (sigue.codigo === 404 || sigue.codigo === 400 || !!sigue.json?.deletedAt) && !enPuerta.some((x) => x.email === 'leo@nubelocal.test');
  res.puerta_tokenDeLaPersonaYaNoVale = (await c.peticion(puerto, 'GET', '/api/users/me', null, tokLeo)).codigo === 401;
  paso('quitar →', q.ok, q.error || '', sigue.codigo, sigue.json?.deletedAt || '');
  if (s2.ok) await familia.cerrarSesion(puerto, s2.token);
  await browser.close();
  paso('RESULTADO', JSON.stringify(res, null, 1));
  paso('errores JS:', errores.length ? errores : 0);
  fs.writeFileSync(path.join(OUT, 'prueba-familia.json'), JSON.stringify({ fecha: new Date().toISOString(), res, errores }, null, 1));
  servidor.cerrar?.();
  process.exit(Object.values(res).every(Boolean) ? 0 : 6);
})().catch((e) => { console.error('ERROR', e.stack); process.exit(9); });
