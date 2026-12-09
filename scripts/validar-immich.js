// Puerta de calidad antes de publicar: prueba de verdad la versión de Immich fijada en src/motor/versiones.js
// (instalar, subir fotos como la app del iPhone, vuelta atrás, inicio de sesión con la puerta, visor) y, solo si
// todo pasa, la apunta en docs/immich-validado.json (lo exige scripts/publicar-version.js).
//   node scripts/validar-immich.js --playwright <carpeta con node_modules/playwright> [--limpiar]
// Deja el resultado de cada paso en docs/validar-immich.json.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const DISTRO = 'NubeLocalActualizar';
const RAIZ = process.env.NUBE_PRUEBA_RAIZ || 'F:\\NubeActualizarPrueba';   // igual que prueba-actualizar.js
const BASE_PUERTO = 2295;
const docs = path.join(__dirname, '..', 'docs');
const salida = path.join(docs, 'validar-immich.json');
const validado = path.join(docs, 'immich-validado.json');
process.env.NUBE_DISTRO = DISTRO;

const args = process.argv.slice(2);
const limpiar = args.includes('--limpiar');
const iPW = args.indexOf('--playwright');
const PW = iPW >= 0 ? args[iPW + 1] : null;
if (!PW) { console.error('Uso: node scripts/validar-immich.js --playwright <carpeta con node_modules/playwright> [--limpiar]'); process.exit(2); }

const { immich } = require('../src/motor/versiones');
const resultado = { inicio: new Date().toISOString(), version: immich.version, pasos: [] };
let fallos = 0;
const apuntar = (paso, ok, detalle) => {
  if (!ok) fallos++;
  resultado.pasos.push({ paso, ok: !!ok, detalle, hora: new Date().toISOString() });
  console.log(ok ? 'OK ' : 'MAL', paso, detalle ?? '');
  fs.mkdirSync(docs, { recursive: true });
  fs.writeFileSync(salida, JSON.stringify(resultado, null, 1));
};
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const hijo = (cmd, a) => spawnSync(cmd, a, { stdio: 'inherit', env: process.env, cwd: path.join(__dirname, '..') }).status;

// Termina: para la distro (sin borrarla) y sale
function terminar() {
  spawnSync('wsl', ['--terminate', DISTRO], { stdio: 'ignore' });
  resultado.fin = new Date().toISOString();
  resultado.fallos = fallos;
  fs.writeFileSync(salida, JSON.stringify(resultado, null, 1));
  process.exit(fallos ? 1 : 0);
}

(async () => {
  // ---------- 1) limpiar ----------
  if (limpiar) {
    const lista = spawnSync('wsl', ['-l', '-q'], { encoding: 'buffer' });
    const existe = (lista.stdout || Buffer.alloc(0)).toString('utf16le').replace(/\0/g, '').split(/\r?\n/).map((x) => x.trim()).includes(DISTRO);
    if (existe) {
      const u = spawnSync('wsl', ['--unregister', DISTRO], { stdio: 'inherit' });
      apuntar('limpiar: quitar la distro', u.status === 0, DISTRO);
      if (u.status !== 0) return terminar();
    } else apuntar('limpiar: quitar la distro', true, 'no existía');
    if (path.basename(path.resolve(RAIZ)) === 'NubeActualizarPrueba') {   // solo borra una carpeta con ese nombre exacto
      fs.rmSync(RAIZ, { recursive: true, force: true });
      apuntar('limpiar: borrar la carpeta', !fs.existsSync(RAIZ), RAIZ);
      if (fs.existsSync(RAIZ)) return terminar();
    } else { apuntar('limpiar: borrar la carpeta', false, 'ruta inesperada'); return terminar(); }
  } else if (fs.existsSync(RAIZ) && !args.includes('--seguir')) {   // --seguir: continúa una instalación cortada (se reanuda sola)
    apuntar('carpeta de prueba', false, 'usa --limpiar para empezar de cero o --seguir para continuar');
    return terminar();
  }

  // ---------- 2) instalar, subir, vuelta atrás, subida ----------
  const codigo = hijo(process.execPath, ['scripts/prueba-actualizar.js']);
  apuntar('prueba-actualizar.js (instalar, subir fotos, vuelta atrás, subida)', codigo === 0, `código ${codigo}`);
  let pa = null;
  try { pa = JSON.parse(fs.readFileSync(path.join(docs, 'prueba-actualizar.json'), 'utf8')); } catch { /* sin resultado */ }
  const pasosPA = pa?.pasos || [];
  const ok = (re) => { const p = pasosPA.filter((x) => re.test(x.paso)); return p.length > 0 && p.every((x) => x.ok); };
  const pruebas = {
    instalar_y_subir: codigo === 0 && ok(/^instalar con Immich/) && ok(/subida de una foto como el iPhone/),
    vuelta_atras: codigo === 0 && ok(/^1\. /),
    subida: codigo === 0 && ok(/^2\. /),
    login_puerta: false,
    visor: false,
  };
  apuntar('resultado de prueba-actualizar.json', !!pa && pa.fallos === 0, `${pasosPA.length} pasos, fallos ${pa?.fallos}`);
  if (codigo !== 0) return terminar();

  let cuenta;
  try { cuenta = JSON.parse(fs.readFileSync(path.join(RAIZ, 'cuenta.json'), 'utf8')); } catch (e) { apuntar('leer cuenta.json', false, e.message); return terminar(); }
  const { email, clave } = cuenta;

  // ---------- 3) app autenticadora (TOTP) ----------
  const c = require('../src/motor/comun');
  const S = require('../puerta/seguridad');
  c.iniciarRegistro(path.join(RAIZ, 'datos'));
  c.iniciarEstado(path.join(RAIZ, 'datos'));
  const { puerta, puerto: puertoEstado } = c.leerEstado();
  const puerto = puertoEstado || BASE_PUERTO;
  const BASE = `http://localhost:${puerto}`;
  const { chromium } = require(path.join(PW, 'node_modules', 'playwright'));
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  let secreto = null;
  try {
    const ctx = await browser.newContext({ viewport: { width: 480, height: 820 } });
    const pg = await ctx.newPage();
    const e1 = await c.puertaApi(puerto, puerta.admin, 'POST', 'enlace', { email, modo: 'asistente' });
    await pg.goto(BASE + e1.ruta);
    await pg.waitForURL(/\/puerta\/proteger/);
    secreto = await pg.getAttribute('.clave-app [data-copiar]', 'data-copiar');
    await pg.fill('form[action="/puerta/proteger/app"] input[name=codigo]', S.codigoTotp(secreto, Math.floor(Date.now() / 30000)));
    await pg.click('form[action="/puerta/proteger/app"] button');
    await pg.waitForURL(/ok=app/);
    fs.writeFileSync(path.join(RAIZ, 'totp.txt'), secreto);
    apuntar('activar app autenticadora (TOTP)', true, 'secreto guardado en totp.txt');
  } catch (e) { apuntar('activar app autenticadora (TOTP)', false, e.message); await browser.close(); return terminar(); }

  // ---------- 4) inicio de sesión como la app del iPhone ----------
  try {
    await espera(31000);   // otro código TOTP distinto del ya usado
    const verificador = crypto.randomBytes(32).toString('base64url');
    const state = crypto.randomBytes(16).toString('base64url');
    const az = await c.peticion(puerto, 'POST', '/api/oauth/authorize', { redirectUri: 'app.immich:///oauth-callback', state, codeChallenge: crypto.createHash('sha256').update(verificador).digest('base64url') });
    if (!az.json?.url) throw new Error(`authorize ${az.codigo}`);
    const ctx = await browser.newContext({ viewport: { width: 480, height: 820 } });
    const pg = await ctx.newPage();
    let vuelta = null;
    await pg.route('**/puerta/verificar', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      const rr = await route.fetch({ maxRedirects: 0 });
      const loc = rr.headers().location || '';
      if (loc.startsWith('app.immich:')) { vuelta = loc; return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>vuelta a la app</p>' }); }
      return route.fulfill({ response: rr });
    });
    await pg.goto(az.json.url);
    await pg.fill('input[name=email]', email);
    await pg.fill('input[name=clave]', clave);
    await pg.click('button:has-text("Continuar")');
    await pg.waitForURL(/\/puerta\/verificar/);
    await pg.fill('form:has(input[value=app]) input[name=codigo]', S.codigoTotp(secreto, Math.floor(Date.now() / 30000)));
    await pg.click('form:has(input[value=app]) button');
    await pg.waitForSelector('text=vuelta a la app', { timeout: 30000 });
    const cb = await c.peticion(puerto, 'POST', '/api/oauth/callback', { url: vuelta, state, codeVerifier: verificador });
    if (!cb.json?.accessToken) throw new Error(`callback ${cb.codigo}`);
    const yo = await c.peticion(puerto, 'GET', '/api/users/me', null, cb.json.accessToken);
    pruebas.login_puerta = yo.codigo === 200 && yo.json?.email === email;
    apuntar('inicio de sesión como la app del iPhone', pruebas.login_puerta, `users/me ${yo.codigo} ${yo.json?.email}`);
  } catch (e) { apuntar('inicio de sesión como la app del iPhone', false, e.message); }
  await browser.close();

  // ---------- 5) visor ----------
  if (pruebas.login_puerta) {
    await espera(31000);   // código TOTP nuevo para el visor
    const v = hijo(process.execPath, ['scripts/prueba-visor.js', path.join(RAIZ, 'datos'), email, clave, path.join(RAIZ, 'totp.txt'), PW, path.join(RAIZ, 'capturas-visor')]);
    pruebas.visor = v === 0;
    apuntar('visor (prueba-visor.js)', pruebas.visor, `código ${v}`);
  }

  // ---------- 6) apuntar la versión validada ----------
  if (!fallos && Object.values(pruebas).every(Boolean)) {
    let datos = { validadas: [] };
    try { datos = JSON.parse(fs.readFileSync(validado, 'utf8')); } catch { /* aún no existe */ }
    datos.validadas = (datos.validadas || []).filter((x) => x.version !== immich.version);
    datos.validadas.push({ version: immich.version, server: immich.server, ml: immich.ml, fecha: new Date().toISOString(), pruebas });
    fs.writeFileSync(validado, JSON.stringify(datos, null, 1));
    apuntar('apuntar en docs/immich-validado.json', true, immich.version);
  } else apuntar('apuntar en docs/immich-validado.json', false, `no se apunta nada: ${JSON.stringify(pruebas)}`);

  // ---------- 7) parar la distro ----------
  terminar();
})().catch((e) => { apuntar('excepción', false, e.stack); terminar(); });
