// Prueba REAL de la autoactualización del programa (motor/autoactualizar.js + su vigilante), en Windows y aislada:
//   · se compila un «NubeLocal de prueba» con otro nombre (nubelocal-prueba: otra carpeta en Programs, otro appId),
//     así que el NubeLocal instalado del equipo no se toca; estado en F:\NubeAppPrueba\datos (NUBE_DATOS)
//   · servidor de versiones local en 127.0.0.1:8798 con ultima.json firmado con la clave de actualizaciones
// Pasos: instala la 0.1.0 → publica la 0.1.1 → la 0.1.0 la baja, comprueba, se cierra y el vigilante la instala y
//   la arranca (aviso «actualizado») → publica una 0.1.2 ROTA (se cierra nada más abrirse) → el vigilante no ve que
//   arranque y vuelve a la 0.1.1 (aviso «vuelta atrás») → manifiesto con firma falsa e instalador cambiado: no se usan.
// Uso: node scripts/prueba-autoactualizar.js [--sin-compilar]   → docs/prueba-autoactualizar.json
// Al acabar desinstala el NubeLocal de prueba.
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawnSync, spawn, execFileSync } = require('child_process');

const RAIZ = 'F:\\NubeAppPrueba';
const DIST = path.join(RAIZ, 'dist');
const PUBLICO = path.join(RAIZ, 'servidor');
const DATOS = path.join(RAIZ, 'datos');
const CLAVE = process.env.NUBE_CLAVE_ACTUALIZACIONES || 'D:\\NubeLocal-web\\tienda\\datos\\clave-actualizaciones.pem';
const PROYECTO = path.join(__dirname, '..');
const PROGRAMA = path.join(process.env.LOCALAPPDATA, 'Programs', 'nubelocal-prueba');
const EXE = path.join(PROGRAMA, 'NubeLocalPrueba.exe');
const PUERTO = 8798;
const salida = path.join(PROYECTO, 'docs', 'prueba-autoactualizar.json');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

const resultado = { inicio: new Date().toISOString(), pasos: [] };
let fallos = 0;
const apuntar = (paso, ok, detalle) => {
  if (!ok) fallos++;
  resultado.pasos.push({ paso, ok, detalle, hora: new Date().toISOString() });
  console.log(ok ? 'OK ' : 'MAL', paso, detalle ?? '');
  fs.writeFileSync(salida, JSON.stringify(resultado, null, 1));
};

// ---------- compilar tres versiones ----------
function compilar(version, { rota = false } = {}) {
  const roto = path.join(PROYECTO, 'src', 'prueba-rota.js');
  if (rota) fs.writeFileSync(roto, '// solo para la prueba de la vuelta atrás: se cierra nada más abrirse\nprocess.exit(3);\n');
  try {
    const args = ['electron-builder', '--win', 'nsis', '-c.productName=NubeLocalPrueba', '-c.appId=es.assetlab.nubelocal.prueba',
      '-c.extraMetadata.name=nubelocal-prueba', `-c.extraMetadata.version=${version}`, `-c.directories.output=${path.join(DIST, version)}`,
      '-c.nsis.shortcutName=NubeLocalPrueba', '-c.nsis.createDesktopShortcut=false', '-c.nsis.createStartMenuShortcut=false',
      '-c.nsis.runAfterFinish=false', '-c.win.artifactName=NubeLocalPrueba-Instalar-${version}.exe',
      ...(rota ? ['-c.extraMetadata.main=src/prueba-rota.js'] : [])];
    const r = spawnSync('npx', args, { cwd: PROYECTO, shell: true, encoding: 'utf8', timeout: 20 * 60000 });
    const exe = path.join(DIST, version, `NubeLocalPrueba-Instalar-${version}.exe`);
    if (!fs.existsSync(exe)) throw new Error(`sin compilar ${version}: ${(r.stdout + r.stderr).slice(-1500)}`);
    return exe;
  } finally { if (rota) fs.rmSync(roto, { force: true }); }
}

// ---------- publicar (como scripts/publicar-version.js, sin la puerta de Immich: aquí no cambia Immich) ----------
function publicar(version, exe, { firmaFalsa = false, shaFalso = false } = {}) {
  fs.mkdirSync(PUBLICO, { recursive: true });
  const archivo = path.basename(exe);
  fs.copyFileSync(exe, path.join(PUBLICO, archivo));
  const b = fs.readFileSync(exe);
  const win = { archivo, sha256: shaFalso ? '0'.repeat(64) : crypto.createHash('sha256').update(b).digest('hex'), tamano: b.length };
  const datos = Buffer.from(JSON.stringify({ producto: 'nubelocal', version, fecha: new Date().toISOString(), immich: null, notas: 'prueba', win, mac: null })).toString('base64url');
  const privada = firmaFalsa ? crypto.generateKeyPairSync('ed25519').privateKey : crypto.createPrivateKey(fs.readFileSync(CLAVE));
  const firma = crypto.sign(null, Buffer.from(datos), privada).toString('base64url');
  fs.writeFileSync(path.join(PUBLICO, 'ultima.json'), JSON.stringify({ datos, firma }));
}

const versionInstalada = () => { try { return execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-Item -LiteralPath '${EXE}').VersionInfo.ProductVersion`], { encoding: 'utf8' }).trim().split('.').slice(0, 3).join('.'); } catch { return null; } };   // Windows la da con 4 partes (0.1.0.0)
const estado = () => { try { return JSON.parse(fs.readFileSync(path.join(DATOS, 'estado.json'), 'utf8')); } catch { return {}; } };
const registro = () => { try { return fs.readFileSync(path.join(DATOS, 'registro.log'), 'utf8'); } catch { return ''; } };
const leerResultado = () => { try { return fs.readFileSync(path.join(DATOS, 'actualizacion', 'resultado.txt'), 'utf8').replace(/^﻿/, '').trim(); } catch { return 'sin resultado.txt'; } };
const cerrarPrueba = () => spawnSync('powershell.exe', ['-NoProfile', '-Command', `Get-Process | Where-Object { $_.Path -and $_.Path -like '${PROGRAMA}*' } | Stop-Process -Force`]);
const ENTORNO = { ...process.env, NUBE_DATOS: DATOS, NUBE_ACTUALIZACIONES: `http://127.0.0.1:${PUERTO}/`, NUBE_ACTUALIZAR_ESPERA: '3000',
  NUBE_ESPERA_ARRANQUE: '60', NUBE_DISTRO: 'NubeLocalNoExiste', NUBE_PRUEBA: '1' };
const abrir = () => spawn(EXE, ['--servicio'], { env: ENTORNO, detached: true, stdio: 'ignore' }).unref();
async function esperarA(prueba, segundos) { const fin = Date.now() + segundos * 1000; while (Date.now() < fin) { if (prueba()) return true; await espera(2000); } return prueba(); }

(async () => {
  fs.mkdirSync(DATOS, { recursive: true });
  // servidor de versiones
  const srv = http.createServer((req, res) => {
    const nombre = decodeURIComponent(req.url.split('?')[0].slice(1));
    const f = path.join(PUBLICO, nombre);
    if (!/^[\w.-]+$/.test(nombre) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Length': fs.statSync(f).size });
    fs.createReadStream(f).pipe(res);
  }).listen(PUERTO, '127.0.0.1');

  const sinCompilar = process.argv.includes('--sin-compilar');
  const exe = {};
  for (const [v, o] of [['0.1.0', {}], ['0.1.1', {}], ['0.1.2', { rota: true }]]) {
    const ruta = path.join(DIST, v, `NubeLocalPrueba-Instalar-${v}.exe`);
    exe[v] = sinCompilar && fs.existsSync(ruta) ? ruta : compilar(v, o);
  }
  apuntar('compilar 0.1.0, 0.1.1 y 0.1.2 (rota)', true, Object.values(exe).join(' | '));

  // instalar la 0.1.0 (y empezar con el estado limpio)
  cerrarPrueba();
  fs.rmSync(path.join(DATOS, 'estado.json'), { force: true });
  fs.rmSync(path.join(DATOS, 'actualizacion'), { recursive: true, force: true });
  spawnSync(exe['0.1.0'], ['/S'], { timeout: 300000 });
  apuntar('instalar 0.1.0', versionInstalada() === '0.1.0', `${EXE}: ${versionInstalada()}`);

  // 1) firma falsa: no se usa
  publicar('0.1.1', exe['0.1.1'], { firmaFalsa: true });
  abrir();
  await esperarA(() => /firma mal/.test(registro()), 60);
  apuntar('1. manifiesto con firma falsa: no se usa', /firma mal/.test(registro()) && versionInstalada() === '0.1.0', '');
  cerrarPrueba(); await espera(2000);

  // 2) instalador que no coincide con el firmado: no se instala
  publicar('0.1.1', exe['0.1.1'], { shaFalso: true });
  abrir();
  await esperarA(() => /no coincide con el firmado/.test(registro()), 120);
  apuntar('2. instalador cambiado: no se instala', /no coincide con el firmado/.test(registro()) && versionInstalada() === '0.1.0', '');
  cerrarPrueba(); await espera(2000);

  // 3) actualización buena 0.1.0 → 0.1.1
  publicar('0.1.1', exe['0.1.1']);
  let t = Date.now();
  abrir();
  const subio = await esperarA(() => versionInstalada() === '0.1.1' && estado().avisoActualizacion?.tipo === 'ok', 300);
  apuntar('3. se actualiza sola a la 0.1.1 y arranca', subio, `${Math.round((Date.now() - t) / 1000)} s; aviso: ${estado().avisoActualizacion?.texto}`);
  await esperarA(() => leerResultado() === 'ok', 20);   // lo escribe hasta 2 s después de la marca de arranque
  apuntar('3. el vigilante confirma', leerResultado() === 'ok', leerResultado());

  // 4) versión rota 0.1.1 → 0.1.2 → vuelta a la 0.1.1
  publicar('0.1.2', exe['0.1.2']);
  cerrarPrueba(); await espera(2000);
  t = Date.now();
  abrir();
  const volvio = await esperarA(() => estado().avisoActualizacion?.tipo === 'vuelta-atras', 400);
  apuntar('4. versión rota: vuelve sola a la 0.1.1', volvio && versionInstalada() === '0.1.1', `${Math.round((Date.now() - t) / 1000)} s; instalada ${versionInstalada()}; aviso: ${estado().avisoActualizacion?.texto}`);
  const vivo = spawnSync('powershell.exe', ['-NoProfile', '-Command', `@(Get-Process | Where-Object { $_.Path -eq '${EXE}' }).Count`], { encoding: 'utf8' }).stdout.trim();
  apuntar('4. la 0.1.1 sigue en marcha tras volver', Number(vivo) > 0, `${vivo} procesos`);
  await espera(8000);
  apuntar('4. no reintenta la rota enseguida', /0\.1\.2 falló hace poco/.test(registro()) || versionInstalada() === '0.1.1', '');

  // limpiar: cerrar y desinstalar el NubeLocal de prueba
  cerrarPrueba(); await espera(2000);
  const des = path.join(PROGRAMA, 'Uninstall NubeLocalPrueba.exe');
  if (fs.existsSync(des)) spawnSync(des, ['/S'], { timeout: 120000 });
  srv.close();
  resultado.fin = new Date().toISOString();
  resultado.fallos = fallos;
  fs.writeFileSync(salida, JSON.stringify(resultado, null, 1));
  console.log(fallos ? `\n${fallos} FALLOS` : '\nTODO BIEN');
  process.exit(fallos ? 1 : 0);
})().catch((e) => { apuntar('excepción', false, e.stack); process.exit(1); });
