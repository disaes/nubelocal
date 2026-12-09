// Prueba de punta a punta del asistente de instalación de Windows, como un usuario real y desde cero, con capturas:
//   node scripts/prueba-asistente-windows.js <carpetaPlaywright> <carpetaCapturas> <carpetaDatos> <archivoLicencia> [carpetaFotos]
// · Electron de verdad (Playwright `_electron`) con NUBE_PRUEBA=1, NUBE_DISTRO=NubeLocalPrueba y NUBE_DATOS vacía.
// · Motor real: distro de WSL aislada «NubeLocalPrueba» (se borra y se recrea al empezar); las fotos van a la carpeta de
//   pruebas (por defecto D:\NubeLocalPrueba, elegida con «Elegir otra carpeta…»).
// · MEMORIA: todas las distros de WSL2 comparten RAM con Docker Desktop. Mientras dura la prueba se pausa
//   `immich_machine_learning` (la nube que ya había en el equipo) y se reanuda SIEMPRE al acabar (finally, señales y errores).
//   No se toca nada más de esos contenedores, ni el puerto 2283, ni Tailscale, ni %APPDATA%\NubeLocal.
// · Recorre: nube ya existente → «Instalar una nube nueva» → bienvenida (licencia) → dónde → comprobación → disco →
//   instalación → cuenta → «Protege tu acceso» (app autenticadora TOTP + códigos de recuperación) → acceso desde fuera
//   (saltar) → final con QR → panel → sube una foto por la API → el panel la cuenta → «Conecta tu iPhone» paso a paso.
// Resultado: <capturas>/resultado.json + una captura PNG por pantalla (NN-nombre.png). No arregla nada: apunta.
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const [PW, OUT, DATOS, ARCH_LIC, FOTOS_DIR = 'D:\\NubeLocalPrueba'] = process.argv.slice(2);
if (!PW || !OUT || !DATOS || !ARCH_LIC) { console.error('Uso: node scripts/prueba-asistente-windows.js <playwright> <capturas> <datos> <licencia.txt> [carpetaFotos]'); process.exit(2); }
const { _electron: electron } = require(path.join(PW, 'node_modules', 'playwright'));
const S = require('../puerta/seguridad');

const DISTRO = 'NubeLocalPrueba';
const MINUTOS_INSTALAR = 40;
const PUERTO_PRUEBA = 2290;
// NUBE_PRUEBA_SIN_ATAJOS=1: sin fijar el puerto y con un puente viejo de Docker (br-*, 10.213.251.0/24) dejado a propósito en la
// red compartida de WSL2, para comprobar que el programa elige puerto y limpia puentes por sí solo.
const SIN_ATAJOS = process.env.NUBE_PRUEBA_SIN_ATAJOS === '1';
const CORREO = 'prueba@nubelocal.test';
const CLAVE = 'Casa-Azul-Nube-Prueba-2026!x';
const t0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - t0) / 1000)).padStart(5)} s]`, ...a);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const resultado = { inicio: new Date().toISOString(), pasos: [], errores: [], progreso: [] };
const guardar = () => fs.writeFileSync(path.join(OUT, 'resultado.json'), JSON.stringify(resultado, null, 1));

let app = null, w = null, n = 0, pausada = false;
const vigilar = (pg, nombre) => {
  pg.on('pageerror', (e) => { resultado.errores.push(`${nombre} pageerror: ${e.message}`); log('PAGEERROR', nombre, e.message); });
  pg.on('console', (m) => { if (m.type() === 'error') { resultado.errores.push(`${nombre} consola: ${m.text()}`); log('CONSOLA', nombre, m.text().slice(0, 200)); } });
};
const nombreArchivo = (s) => `${String(++n).padStart(2, '0')}-${s}.png`;
async function captura(pg, nombre) {
  const f = path.join(OUT, nombreArchivo(nombre));
  try { await pg.screenshot({ path: f }); } catch (e) { log('no se pudo capturar', nombre, e.message); return null; }
  log('captura', path.basename(f));
  return path.basename(f);
}
async function paso(titulo, fn, { fatal = true } = {}) {
  const ini = Date.now();
  log('▶', titulo);
  try {
    const r = await fn();
    resultado.pasos.push({ paso: titulo, ok: true, segundos: Math.round((Date.now() - ini) / 1000), detalle: typeof r === 'string' ? r : undefined });
    guardar();
    return true;
  } catch (e) {
    log('✕', titulo, '→', e.message.split('\n')[0]);
    let captura_ = null;
    try { captura_ = await captura(w, `ERROR-${titulo.replace(/[^\wáéíóúñ]+/gi, '-').slice(0, 30)}`); } catch { /* sin ventana */ }
    resultado.pasos.push({ paso: titulo, ok: false, segundos: Math.round((Date.now() - ini) / 1000), error: e.message.slice(0, 600), captura: captura_ });
    guardar();
    if (fatal) throw Object.assign(e, { yaApuntado: true });
    return false;
  }
}
const textoVista = () => w.evaluate(() => document.querySelector('#vista')?.innerText || '');
// Las distros de WSL2 comparten la red: al borrar o terminar una, sus puentes de Docker (br-*, 10.213.x) se quedan en el
// kernel y, con la subred fija 10.213.251.0/24 del compose, una reinstalación seguida deja rutas duplicadas y la nube no
// responde (intento 3). Solo se quitan los puentes br-* de 10.213.x (los de esta prueba), nunca los de Docker Desktop.
const limpiarPuentes = () => wsl(['-d', DISTRO, '-u', 'root', '-e', 'sh', '-c', "pkill dockerd 2>/dev/null; sleep 2; for b in $(ip route | awk '/^10\.213\./{print $3}' | sort -u); do case $b in br-*) ip link del $b;; esac; done; ip route | grep 10.213"]);
const wslSh = (cmd) => spawnSync('wsl', ['-d', DISTRO, '-u', 'root', '-e', 'sh', '-c', cmd], { encoding: 'utf8', timeout: 120000 });
const docker = (args) => spawnSync('docker', args, { encoding: 'utf8', timeout: 60000 });
const wsl = (args) => spawnSync('wsl', args, { encoding: 'utf16le', timeout: 120000 });

function reanudarMemoria() {
  // Se llama siempre (finally, señales, errores). Idempotente.
  if (!pausada) return;
  const r = docker(['unpause', 'immich_machine_learning']);
  log('docker unpause immich_machine_learning →', (r.stdout + r.stderr).trim() || `código ${r.status}`);
  if (r.status === 0 || /not paused/i.test(r.stderr || '')) pausada = false;
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'exit']) process.on(s, () => { try { reanudarMemoria(); } catch { /* */ } if (s !== 'exit') process.exit(130); });

// POST /api/assets (multipart) con la clave de API del programa
async function subirFoto(puerto, clave) {
  const base = fs.readFileSync(path.join(__dirname, 'prueba.jpg'));
  const jpg = Buffer.concat([base, Buffer.from(`\n<!-- ${Date.now()}-${Math.random()} -->`)]);   // checksum distinto cada vez
  const ahora = new Date().toISOString();
  const f = new FormData();
  f.set('deviceAssetId', `asistente-${Date.now()}`); f.set('deviceId', 'prueba-asistente');
  f.set('fileCreatedAt', ahora); f.set('fileModifiedAt', ahora);
  f.set('assetData', new Blob([jpg], { type: 'image/jpeg' }), 'prueba-asistente.jpg');
  const r = await fetch(`http://127.0.0.1:${puerto}/api/assets`, { method: 'POST', headers: { 'x-api-key': clave, Accept: 'application/json' }, body: f });
  return { codigo: r.status, texto: (await r.text()).slice(0, 300) };
}
async function contar(puerto, clave) {
  const r = await fetch(`http://127.0.0.1:${puerto}/api/assets/statistics`, { headers: { 'x-api-key': clave, Accept: 'application/json' } });
  const j = await r.json().catch(() => ({}));
  return r.status === 200 ? (j.images || 0) + (j.videos || 0) : `HTTP ${r.status}`;
}
const estadoJson = () => { try { return JSON.parse(fs.readFileSync(path.join(DATOS, 'estado.json'), 'utf8')); } catch { return {}; } };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  let fallo = null;
  try {
    // ---------- preparación: empezar de cero ----------
    await paso('Preparar: pausar el aprendizaje automático de la nube real, borrar la distro de prueba y las carpetas', async () => {
      const p = docker(['pause', 'immich_machine_learning']);
      if (p.status !== 0) throw new Error(`docker pause falló: ${(p.stdout + p.stderr).trim()}`);
      pausada = true;
      if (SIN_ATAJOS) {
        const b = wslSh('ip link add br-0123456789ab type bridge 2>&1; ip addr add 10.213.251.1/24 dev br-0123456789ab 2>&1; ip link set br-0123456789ab up 2>&1; ip route | grep 10.213');
        log('puente viejo creado a mano →', (b.stdout + b.stderr).replace(/\0/g, '').trim());
        resultado.puenteViejo = (b.stdout + b.stderr).replace(/\0/g, '').trim();
      } else try { const l = limpiarPuentes(); log('puentes viejos →', (l.stdout + l.stderr).replace(/\0/g, '').trim() || 'ninguno'); } catch { /* sin distro */ }
      wsl(['--terminate', DISTRO]);
      const u = wsl(['--unregister', DISTRO]);
      log('wsl --unregister →', (u.stdout + u.stderr).replace(/\0/g, '').trim());
      if (path.resolve(FOTOS_DIR).toLowerCase() === 'd:\\nubelocalprueba') fs.rmSync(FOTOS_DIR, { recursive: true, force: true });
      else throw new Error(`Solo borro D:\\NubeLocalPrueba, no ${FOTOS_DIR}`);
      fs.rmSync(DATOS, { recursive: true, force: true }); fs.mkdirSync(DATOS, { recursive: true });
      // El programa elige el puerto libre solo (arranca por 2283), pero en este PC 2283 es la nube que ya había en el equipo y el sondeo de
      // Windows no lo ve ocupado dentro de WSL (intento 2: «failed to bind port 0.0.0.0:2283»). Como en prueba-real.js: puerto 2290.
      if (!SIN_ATAJOS) fs.writeFileSync(path.join(DATOS, 'estado.json'), JSON.stringify({ puerto: PUERTO_PRUEBA }));
      if (/\bNubeLocalPrueba\b/.test(wsl(['-l', '-q']).stdout.replace(/\0/g, ''))) throw new Error('La distro NubeLocalPrueba sigue registrada');
    });

    // ---------- arrancar el programa ----------
    await paso('Abrir el programa (Electron, NUBE_PRUEBA=1, datos vacíos)', async () => {
      app = await electron.launch({
        executablePath: require('electron'), args: [path.join(__dirname, '..')],
        env: { ...process.env, NUBE_DATOS: DATOS, NUBE_PRUEBA: '1', NUBE_DISTRO: DISTRO },
      });
      w = await app.firstWindow();
      vigilar(w, 'asistente');
      app.on('window', (pg) => { if (pg !== w) vigilar(pg, 'ventana-extra'); });
      await w.waitForSelector('#vista h1', { timeout: 30000 });
      await espera(900);
    });

    await paso('Primera pantalla: ¿ya hay una nube en este PC? → «Instalar una nube nueva»', async () => {
      const t = await textoVista();
      await captura(w, 'primera-pantalla');
      if (/Ya tienes tu nube/.test(t)) {
        await w.click('button:has-text("Instalar una nube nueva")');
        await w.waitForSelector('h1:has-text("Tus fotos")', { timeout: 15000 });
        await espera(500);
        return 'Salió «Ya tienes tu nube en este ordenador» (por el Immich que ya había en el equipo en 2283) y se pasó al asistente con el enlace';
      }
      return 'Salió directamente la bienvenida';
    });

    await paso('Bienvenida: licencia y condiciones', async () => {
      await captura(w, 'bienvenida');
      const lic = fs.readFileSync(ARCH_LIC, 'utf8').trim();
      if (await w.locator('#licencia').count()) await w.fill('#licencia', lic);
      await w.click('button.enlace:has-text("condiciones")');
      await w.waitForSelector('#modal:not([hidden])', { timeout: 5000 });
      await captura(w, 'bienvenida-condiciones');
      await w.click('#modalCaja button:has-text("Entendido")');
      await w.check('input[type=checkbox]');
      await captura(w, 'bienvenida-rellena');
      await w.click('button.primario:has-text("Empezar")');
      await w.waitForSelector('h1:has-text("¿Dónde quieres tu nube?")', { timeout: 20000 });
      await espera(700);
    });

    await paso('Dónde instalar: este ordenador', async () => {
      await w.click('.ubi[data-ruta="equipo"]');
      await captura(w, 'donde');
      await w.click('button.primario:has-text("Siguiente")');
      await w.waitForSelector('h1:has-text("tu ordenador está listo")', { timeout: 15000 });
    });

    await paso('Comprobación del ordenador', async () => {
      await w.waitForFunction(() => { const b = [...document.querySelectorAll('#pie button')].find((x) => /Siguiente|Volver a comprobar/.test(x.textContent)); return b && !b.disabled; }, null, { timeout: 120000 });
      await espera(600);
      await captura(w, 'comprobacion');
      const t = await textoVista();
      if (/Tu ordenador aún no cumple/.test(t)) throw new Error(`La comprobación no pasa: ${t.replace(/\s+/g, ' ').slice(0, 400)}`);
      await w.click('button.primario:has-text("Siguiente")');
      await w.waitForSelector('h1:has-text("guardamos tus fotos")', { timeout: 15000 });
      return t.replace(/\s+/g, ' ').slice(0, 500);
    });

    await paso('Disco: elegir la carpeta de pruebas en D:', async () => {
      await espera(500);
      await captura(w, 'disco-lista');
      const discos = await w.$$eval('.ubi[data-ruta]', (b) => b.map((x) => x.innerText.replace(/\s+/g, ' ')));
      log('discos ofrecidos →', JSON.stringify(discos));
      resultado.discos = discos;
      // «Elegir otra carpeta…»: el diálogo nativo no se puede pulsar, se sustituye por una carpeta fija de pruebas
      await app.evaluate(({ dialog }, carpeta) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [carpeta] }); }, FOTOS_DIR);
      fs.mkdirSync(FOTOS_DIR, { recursive: true });
      await w.click('button.ubi:has-text("Elegir otra carpeta")');
      await w.waitForSelector('.ubi[data-extra]', { timeout: 10000 });
      await captura(w, 'disco-elegido');
      const sel = await w.$eval('.ubi.sel', (b) => b.dataset.ruta);
      if (!/NubeLocalPrueba/i.test(sel)) throw new Error(`La carpeta elegida no quedó seleccionada: ${sel}`);
      resultado.carpeta = sel;
      await w.click('button.primario:has-text("Instalar")');
      await w.waitForSelector('h1:has-text("Instalando tu nube")', { timeout: 15000 });
      return `Carpeta ${sel}; discos: ${discos.join(' | ')}`;
    });

    // ---------- instalación ----------
    let tInstalar = Date.now();
    await paso(`Instalación (hasta ${MINUTOS_INSTALAR} min)`, async () => {
      tInstalar = Date.now();
      let ultimo = '', ultimaCaptura = 0;
      while (Date.now() - tInstalar < MINUTOS_INSTALAR * 60e3) {
        const est = await w.evaluate(() => ({
          h1: document.querySelector('#vista h1')?.textContent || '',
          ancho: document.querySelector('.barra-prog i')?.style.width || '',
          msg: document.querySelector('#vista p.sub')?.textContent || '',
          pasos: [...document.querySelectorAll('.paso')].map((p) => `${p.className.replace('paso ', '')}:${p.querySelector('.t')?.textContent || ''}`),
          error: document.querySelector('#vista .msg.error')?.textContent || '',
          pre: document.querySelector('#vista details pre')?.textContent || '',
        })).catch(() => null);
        if (!est) { await espera(3000); continue; }
        const linea = `${est.ancho} ${est.msg}`;
        if (linea !== ultimo) { ultimo = linea; log('   instalación', linea); resultado.progreso.push({ s: Math.round((Date.now() - tInstalar) / 1000), linea }); }
        if (Date.now() - ultimaCaptura > 4 * 60e3) { ultimaCaptura = Date.now(); await captura(w, `instalando-${Math.round((Date.now() - tInstalar) / 60000)}min`); }
        if (/Crea tu cuenta/.test(est.h1)) { await espera(600); return `Instalada en ${Math.round((Date.now() - tInstalar) / 1000)} s`; }
        if (/reiniciar/i.test(est.h1)) throw new Error('El asistente pide reiniciar Windows (no se reinicia en la prueba)');
        if (est.error) { throw new Error(`${est.error.trim()}\n--- detalles ---\n${est.pre.slice(-1500)}`); }
        await espera(5000);
      }
      throw new Error(`La instalación no terminó en ${MINUTOS_INSTALAR} min`);
    });
    resultado.puertoElegido = estadoJson().puerto;
    log('puerto elegido por el programa →', resultado.puertoElegido);
    try { resultado.rutasTrasInstalar = wslSh('ip route | grep 10.213; ip -br link | grep br-').stdout.trim(); } catch { /* */ }
    resultado.segundosInstalacion = Math.round((Date.now() - tInstalar) / 1000);
    guardar();

    // ---------- cuenta ----------
    await paso('Crear la cuenta', async () => {
      await captura(w, 'cuenta-vacia');
      await w.fill('#c-nombre', 'Prueba');
      await w.fill('#c-email', CORREO);
      await w.fill('#c-clave', CLAVE);
      await w.fill('#c-clave2', CLAVE);
      await captura(w, 'cuenta-rellena');
    });

    let secreto = null, codigosRec = [];
    await paso('Protege tu acceso: app autenticadora (TOTP) y códigos de recuperación', async () => {
      const [pv] = await Promise.all([app.waitForEvent('window', { timeout: 6 * 60e3 }), w.click('button.primario:has-text("Crear cuenta")')]);
      vigilar(pv, 'puerta');
      await pv.waitForSelector('.clave-app [data-copiar]', { timeout: 60000 });
      await espera(800);
      await captura(pv, 'puerta-proteger');
      try { await pv.screenshot({ path: path.join(OUT, nombreArchivo('puerta-proteger-completa')), fullPage: true }); } catch { /* sin página completa */ }
      secreto = await pv.getAttribute('.clave-app [data-copiar]', 'data-copiar');
      fs.writeFileSync(path.join(DATOS, 'secreto-totp.txt'), secreto);
      // evitar el cambio de ventana de 30 s a mitad de código
      const rest = 30 - (Math.floor(Date.now() / 1000) % 30);
      if (rest < 6) await espera((rest + 1) * 1000);
      await pv.fill('form[action="/puerta/proteger/app"] input[name=codigo]', S.codigoTotp(secreto, Math.floor(Date.now() / 30000)));
      await pv.click('form[action="/puerta/proteger/app"] button');
      await pv.waitForURL(/ok=app/, { timeout: 30000 });
      await espera(500);
      await captura(pv, 'puerta-app-activada');
      await pv.click('form[action="/puerta/proteger/listo"] button');
      await pv.waitForURL(/\/puerta\/recuperacion/, { timeout: 30000 });
      codigosRec = await pv.$$eval('.codigos code', (c) => c.map((x) => x.textContent));
      fs.writeFileSync(path.join(DATOS, 'codigos-recuperacion.txt'), codigosRec.join('\n'));
      await captura(pv, 'puerta-codigos-recuperacion');
      if (codigosRec.length !== 10) throw new Error(`Se esperaban 10 códigos de recuperación y hay ${codigosRec.length}`);
      await pv.check('input[type=checkbox]');
      await pv.click('button:has-text("Terminar")');
      await w.waitForSelector('h1:has-text("fuera de casa")', { timeout: 60000 });
      await espera(700);
      return `secreto TOTP de ${secreto.length} caracteres y ${codigosRec.length} códigos de recuperación`;
    });

    // ---------- acceso desde fuera (se salta: ni Tailscale ni router) ----------
    await paso('Acceso desde fuera: captura y «Saltar por ahora»', async () => {
      await captura(w, 'acceso-fuera');
      const opciones = await w.$$eval('[role=radio]', (b) => b.map((x) => x.innerText.replace(/\s+/g, ' ')));
      if (await w.locator('button:has-text("Saltar por ahora")').count() === 0) throw new Error('No hay botón para saltar el acceso desde fuera');
      await w.click('button:has-text("Saltar por ahora")');
      await w.waitForSelector('h1:has-text("Ya tienes tu nube")', { timeout: 20000 });
      return opciones.join(' | ');
    });

    await paso('Final: «Ya tienes tu nube» con QR y pasos del iPhone', async () => {
      await w.waitForSelector('.qr img, .tarjeta.qr', { timeout: 60000 });
      await espera(3500);   // confeti + QR
      await captura(w, 'final');
      const t = await textoVista();
      const qr = await w.locator('.tarjeta.qr img').count();
      resultado.final = t.replace(/\s+/g, ' ').slice(0, 700);
      if (!qr) throw new Error(`No hay QR en la pantalla final: ${t.replace(/\s+/g, ' ').slice(0, 300)}`);
      return resultado.final;
    });

    await paso('Final: «Importar por cable» y «Añadir a alguien de tu familia» (solo captura)', async () => {
      await w.click('#pie button:has-text("Importar por cable")');
      await w.waitForSelector('#modal:not([hidden])', { timeout: 5000 });
      await captura(w, 'final-importar-cable');
      await w.click('#modalCaja button:has-text("Cerrar")');
      await w.click('#vista button.enlace:has-text("Añadir a alguien de tu familia")');
      await w.waitForSelector('#modal:not([hidden])', { timeout: 5000 });
      await espera(500);
      await captura(w, 'final-familia');
      await w.keyboard.press('Escape');
      await espera(300);
    }, { fatal: false });

    // ---------- panel y foto de prueba ----------
    let puerto = null, clave = null;
    await paso('Panel: «Tu nube está encendida»', async () => {
      await w.evaluate(() => ir('panel'));
      await w.waitForSelector('text=Tu nube está encendida', { timeout: 90000 });
      await espera(2500);
      await captura(w, 'panel-vacio');
      const e = estadoJson();
      puerto = e.puerto;
      return `puerto ${puerto}, carpeta ${e.carpeta}, cuenta ${e.cuenta}, puertaActiva ${e.puertaActiva}`;
    });

    await paso('Subir una foto de prueba por la API y comprobar que el panel la cuenta', async () => {
      const cifrada = estadoJson().apiKey;
      clave = cifrada?.startsWith('llavero:') ? await app.evaluate(({ safeStorage }, b64) => safeStorage.decryptString(Buffer.from(b64, 'base64')), cifrada.slice(8)) : cifrada;
      if (!clave) throw new Error('No hay clave de API en el estado');
      const antes = await contar(puerto, clave);
      const s = await subirFoto(puerto, clave);
      log('subida →', s.codigo, s.texto);
      if (s.codigo >= 300) throw new Error(`La subida dio HTTP ${s.codigo}: ${s.texto}`);
      let ahora = antes;
      for (let i = 0; i < 24; i++) { ahora = await contar(puerto, clave); if (typeof ahora === 'number' && ahora > antes) break; await espera(5000); }
      if (!(ahora > antes)) throw new Error(`La API no cuenta la foto: antes ${antes}, ahora ${ahora}`);
      await w.evaluate(() => ir('panel'));
      await w.waitForFunction(() => /^\s*1\s*$/.test(document.querySelector('.stats strong')?.textContent || ''), null, { timeout: 90000 })
        .catch(() => { throw new Error(`El panel no muestra «1» en Fotos y vídeos: ${document_texto()}`); });
      await espera(1500);
      await captura(w, 'panel-con-foto');
      return `API: ${antes} → ${ahora}; el panel muestra 1`;
    });

    // ---------- conectar el iPhone ----------
    await paso('Conecta tu iPhone: recorrer todas las pantallas', async () => {
      await w.click('#pie button:has-text("Conectar mi iPhone")');
      await w.waitForSelector('.mv-h1, .msg.error', { timeout: 120000 });
      let i = 0;
      const titulos = [];
      for (; i < 20; i++) {
        const info = await w.evaluate(() => ({
          h1: document.querySelector('.mv-h1')?.textContent || document.querySelector('#vista h1')?.textContent || '',
          cab: document.querySelector('.mv-cab .pequeno')?.textContent || '',
          error: document.querySelector('#vista .msg.error')?.textContent || '',
          est: document.querySelector('.mv-estado')?.innerText || '',
        }));
        titulos.push(`${info.cab} · ${info.h1}`);
        await espera(1200);
        await captura(w, `iphone-${String(i + 1).padStart(2, '0')}`);
        if (info.error) throw new Error(`Pantalla del iPhone con error: ${info.error}`);
        if (/Todo\s+a salvo/.test(info.h1)) break;
        // paso que se comprueba solo: si no se puede, esperar a «No puedo comprobarlo, sigo» (aparece a los 60 s)
        const sig = w.locator('#pie .der button.primario');
        if (await w.locator('#mv-cero').count()) { await w.check('#mv-cero'); await captura(w, `iphone-${String(i + 1).padStart(2, '0')}-cero`); }
        const habilitado = await sig.isEnabled().catch(() => false);
        if (!habilitado) {
          const saltar = w.locator('#pie button:has-text("No puedo comprobarlo, sigo")');
          try { await saltar.waitFor({ state: 'visible', timeout: 75000 }); } catch { /* quizá el paso se complete */ }
          await captura(w, `iphone-${String(i + 1).padStart(2, '0')}-sin-poder-comprobar`);
          if (await saltar.isVisible().catch(() => false)) { await saltar.click(); await espera(900); continue; }
          if (!(await sig.isEnabled().catch(() => false))) throw new Error(`El paso «${info.h1}» no deja seguir: ${info.est.replace(/\s+/g, ' ')}`);
        }
        const textoBoton = (await sig.textContent()).trim();
        if (/Terminar/.test(textoBoton) && await w.locator('#mv-cero').count()) {
          await w.check('#mv-cero'); await captura(w, `iphone-${String(i + 1).padStart(2, '0')}-cero`);
        }
        await sig.click();
        await espera(900);
      }
      resultado.pasosIphone = titulos;
      return titulos.join(' || ');
    });

    await paso('Volver al panel', async () => {
      if (await w.locator('button:has-text("Ir al panel")').count()) await w.click('button:has-text("Ir al panel")');
      else await w.evaluate(() => ir('panel'));
      await w.waitForSelector('text=Tu nube está encendida', { timeout: 30000 });
      await espera(1500);
      await captura(w, 'panel-final');
    }, { fatal: false });
  } catch (e) {
    fallo = e;
    if (!e.yaApuntado) { resultado.pasos.push({ paso: 'Excepción', ok: false, error: e.stack }); guardar(); }
    log('ABORTADO:', e.message.split('\n')[0]);
  } finally {
    // ---------- cierre: programa, distro y memoria ----------
    try { if (app) await app.close(); } catch { /* ya cerrado */ }
    try { limpiarPuentes(); } catch { /* */ }
    try { const t = wsl(['--terminate', DISTRO]); log('wsl --terminate →', (t.stdout + t.stderr).replace(/\0/g, '').trim() || 'ok'); } catch { /* */ }
    reanudarMemoria();
    const ps = docker(['ps', '--format', '{{.Names}} {{.Status}}']);
    resultado.dockerPs = ps.stdout.trim().split('\n');
    try { const r = await fetch('http://127.0.0.1:2283/api/server/ping'); resultado.ping2283 = `${r.status} ${await r.text()}`; } catch (e) { resultado.ping2283 = `ERROR ${e.message}`; }
    resultado.nubePreviaSana = /immich_server .*\(healthy\)/.test(ps.stdout) && !/Paused/i.test(ps.stdout) && /pong/.test(resultado.ping2283);
    resultado.fin = new Date().toISOString();
    resultado.totalSegundos = Math.round((Date.now() - t0) / 1000);
    guardar();
    log('docker ps →', resultado.dockerPs.join(' | '));
    log('ping 2283 →', resultado.ping2283, '· nube previa sana:', resultado.nubePreviaSana);
    log(`errores de consola/pantalla: ${resultado.errores.length}`);
    for (const p of resultado.pasos) console.log(p.ok ? 'OK ' : 'MAL', p.paso, p.error ? `→ ${p.error.split('\n')[0]}` : '');
    process.exit(fallo ? 1 : 0);
  }
})();
const document_texto = () => 'sin dato';
