// Prueba real de la verificación en dos pasos en «Tu servidor privado» (sin Electron), sobre una instalación ya hecha:
//   node scripts/prueba-puerta-servidor.js <host> <puertoSsh> <usuario> <contraseña> <datos> <correo> <clave> <carpetaPlaywright> <capturas>
// Reinstala (ahora con la puerta), da de alta la cuenta en la puerta, cierra la entrada con contraseña sola y prueba
// por el túnel: el asistente «Protege tu acceso» (app autenticadora + llave de acceso), la web entrando a la nube,
// la app del iPhone (redirección propia) y el bloqueo del panel.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const c = require('../src/motor/comun');
const servidor = require('../src/motor/servidor');
const S = require('../puerta/seguridad');

const [host, puertoSsh, usuario, clave, DATOS, EMAIL, CLAVE, PW, OUT] = process.argv.slice(2);
const { chromium } = require(path.join(PW, 'node_modules', 'playwright'));
c.iniciarRegistro(DATOS);
c.iniciarEstado(DATOS);
const t0 = Date.now();
const paso = (...a) => console.log(`[${Math.round((Date.now() - t0) / 1000)} s]`, ...a);
servidor.usarLlavero((t) => fs.writeFileSync(path.join(DATOS, 'clave-prueba'), t), () => { try { return fs.readFileSync(path.join(DATOS, 'clave-prueba'), 'utf8'); } catch { return null; } });
const res = {};

(async () => {
  const r = await servidor.comprobar({ host, puertoSsh, usuario, clave });
  if (!r.ok) { paso('comprobar falló', JSON.stringify(r.items)); process.exit(1); }
  let ultimo = '';
  const ins = await servidor.instalar({ carpeta: c.leerEstado().carpeta || r.ubicaciones[0].ruta, emitir: (e) => {
    const a = (e.pasos || []).find((p) => p.estado === 'activo' || p.estado === 'error');
    const linea = `${e.porcentaje}% ${a ? `${a.titulo}: ${a.detalle}` : e.mensaje}`;
    if (linea !== ultimo) { ultimo = linea; paso(linea); }
  } });
  paso('instalar →', JSON.stringify(ins));
  if (!ins.ok) { console.log(c.detalles().slice(-3000)); process.exit(2); }
  const puerto = await servidor.apiLocal();
  let { apiKey } = c.leerEstado();
  if (!apiKey) { const k = await c.crearCuenta(puerto, { nombre: 'Prueba', email: EMAIL, clave: CLAVE }); paso('crearCuenta →', k.ok || k.error); apiKey = k.apiKey; c.guardarEstado({ apiKey }); }
  const p = await c.prepararPuerta(puerto, { nombre: 'Prueba', email: EMAIL, clave: CLAVE }, apiKey);
  paso('prepararPuerta →', JSON.stringify(p));
  if (!p.ok) process.exit(3);
  const f = await c.peticion(puerto, 'GET', '/api/server/features');
  res.oauthAutomatico = !!(f.json?.oauth && f.json?.oauthAutoLaunch && !f.json?.passwordLogin);
  const l = await c.peticion(puerto, 'POST', '/api/auth/login', { email: EMAIL, password: CLAVE });
  res.contrasenaSolaBloqueada = l.codigo === 403;
  res.programaSigueConSuClave = (await c.contarFotos(puerto, apiKey)) !== null;
  paso('nube →', JSON.stringify(res));

  const { puerta } = c.leerEstado();
  const BASE = `http://localhost:${puerto}`;
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const errores = [];
  const contexto = async (nombre) => {
    const ctx = await browser.newContext({ viewport: { width: 480, height: 820 } });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errores.push(`${nombre}: ${e.message}`));
    const cdp = await ctx.newCDPSession(pg);
    await cdp.send('WebAuthn.enable');
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
    return { ctx, pg, cdp, authenticatorId };
  };
  const ticket = async (pg, modo) => {
    await pg.waitForURL(new RegExp(`/puerta/${modo}-listo\\?ticket=`), { timeout: 60000 });
    const t = new URL(pg.url()).searchParams.get('ticket');
    return c.puertaApi(puerto, puerta.admin, 'POST', 'ticket', { ticket: t });
  };

  // 1) asistente tras crear la cuenta: lo que abre la ventana «Protege tu acceso» del programa
  const a = await contexto('asistente');
  const e1 = await c.puertaApi(puerto, puerta.admin, 'POST', 'enlace', { email: EMAIL, modo: 'asistente' });
  await a.pg.goto(BASE + e1.ruta);
  await a.pg.waitForURL(/\/puerta\/proteger/);
  await a.pg.screenshot({ path: `${OUT}/srv-1-asistente.png`, fullPage: true });
  const secreto = await a.pg.getAttribute('.clave-app [data-copiar]', 'data-copiar');
  await a.pg.fill('form[action="/puerta/proteger/app"] input[name=codigo]', S.codigoTotp(secreto, Math.floor(Date.now() / 30000)));
  await a.pg.click('form[action="/puerta/proteger/app"] button');
  await a.pg.waitForURL(/ok=app/);
  await a.pg.click('[data-llave=crear]');
  await a.pg.waitForURL(/ok=llave/, { timeout: 30000 });
  await a.pg.click('form[action="/puerta/proteger/listo"] button');
  await a.pg.waitForURL(/\/puerta\/recuperacion/);
  const codigosRec = await a.pg.$$eval('.codigos code', (n) => n.map((x) => x.textContent));
  await a.pg.check('input[type=checkbox]');
  await a.pg.click('button:has-text("Terminar")');
  const t1 = await ticket(a.pg, 'asistente');
  res.asistente = !!(t1.ok && t1.metodos?.app && t1.metodos?.llave && codigosRec.length === 10);
  paso('asistente →', JSON.stringify(t1));

  // 2) la web de la nube: contraseña + llave de acceso → dentro (la nube del servidor habla con la puerta por dentro)
  const w = await contexto('web');
  const { credentials } = await a.cdp.send('WebAuthn.getCredentials', { authenticatorId: a.authenticatorId });
  for (const cr of credentials) await w.cdp.send('WebAuthn.addCredential', { authenticatorId: w.authenticatorId, credential: cr });
  w.pg.on('response', async (r) => { if (/\/api\/oauth|\/puerta\/token/.test(r.url())) paso('  red', r.request().method(), r.url().replace(BASE, ''), r.status(), r.status() >= 400 ? (await r.text().catch(() => '')).slice(0, 300) : ''); });
  await w.pg.goto(BASE + '/');
  await w.pg.waitForURL(/\/puerta\/entrar/, { timeout: 90000 });
  await w.pg.fill('input[name=email]', EMAIL);
  await w.pg.fill('input[name=clave]', CLAVE);
  await w.pg.click('button:has-text("Continuar")');
  await w.pg.waitForURL(/\/puerta\/verificar/);
  await w.pg.click('[data-llave=entrar]');
  await w.pg.waitForURL((u) => !u.pathname.startsWith('/puerta') && !u.pathname.startsWith('/auth/login'), { timeout: 120000 });
  await w.pg.waitForTimeout(4000);
  res.webConLlave = !!(await w.ctx.cookies()).find((x) => x.name === 'immich_access_token');
  await w.pg.screenshot({ path: `${OUT}/srv-2-nube.png` });
  paso('web con llave →', res.webConLlave, w.pg.url());

  // 3) la app del iPhone: pide la entrada con su redirección propia, verifica con la app autenticadora
  await new Promise((r2) => setTimeout(r2, 31000));
  const verificador = crypto.randomBytes(32).toString('base64url');
  const state = crypto.randomBytes(16).toString('base64url');
  const az = await c.peticion(puerto, 'POST', '/api/oauth/authorize', { redirectUri: 'app.immich:///oauth-callback', state, codeChallenge: crypto.createHash('sha256').update(verificador).digest('base64url') });
  const i = await contexto('app');
  let vuelta = null;
  await i.pg.route('**/puerta/verificar', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const rr = await route.fetch({ maxRedirects: 0 });
    const loc = rr.headers().location || '';
    if (loc.startsWith('app.immich:')) { vuelta = loc; return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>vuelta a la app</p>' }); }
    return route.fulfill({ response: rr });
  });
  await i.pg.goto(az.json.url);
  await i.pg.fill('input[name=email]', EMAIL);
  await i.pg.fill('input[name=clave]', CLAVE);
  await i.pg.click('button:has-text("Continuar")');
  await i.pg.waitForURL(/\/puerta\/verificar/);
  await i.pg.fill('form:has(input[value=app]) input[name=codigo]', S.codigoTotp(secreto, Math.floor(Date.now() / 30000)));
  await i.pg.click('form:has(input[value=app]) button');
  await i.pg.waitForSelector('text=vuelta a la app', { timeout: 30000 });
  const cb = await c.peticion(puerto, 'POST', '/api/oauth/callback', { url: vuelta, state, codeVerifier: verificador });
  res.appIphone = !!cb.json?.accessToken && cb.json?.userEmail === EMAIL;
  paso('app iPhone →', cb.codigo, cb.json?.userEmail);

  // 4) el panel del programa: confirmar que eres tú (aquí con un código de recuperación)
  const pnl = await contexto('panel');
  const e2 = await c.puertaApi(puerto, puerta.admin, 'POST', 'enlace', { email: EMAIL, modo: 'panel' });
  await pnl.pg.goto(BASE + e2.ruta);
  await pnl.pg.waitForURL(/\/puerta\/entrar/);
  await pnl.pg.fill('input[name=email]', EMAIL);
  await pnl.pg.fill('input[name=clave]', CLAVE);
  await pnl.pg.click('button:has-text("Continuar")');
  await pnl.pg.waitForURL(/\/puerta\/verificar/);
  await pnl.pg.click('summary');
  await pnl.pg.fill('form:has(input[value=recuperacion]) input[name=codigo]', codigosRec[0]);
  await pnl.pg.click('form:has(input[value=recuperacion]) button');
  const t2 = await ticket(pnl.pg, 'panel');
  res.panel = !!t2.ok && t2.modo === 'panel';
  res.ticketUnSoloUso = !(await c.puertaApi(puerto, puerta.admin, 'POST', 'ticket', { ticket: new URL(pnl.pg.url()).searchParams.get('ticket') })).ok;
  res.apiSinClaveRechazada = (await c.puertaApi(puerto, 'otra-clave-cualquiera-1234567890', 'POST', 'enlace', { email: EMAIL })).codigo === 401;
  await browser.close();
  paso('RESULTADO', JSON.stringify(res));
  paso('errores JS:', errores.length ? errores : 0);
  servidor.cerrar?.();
  process.exit(Object.values(res).every(Boolean) ? 0 : 4);
})().catch((e) => { console.error('ERROR', e.stack); process.exit(9); });
