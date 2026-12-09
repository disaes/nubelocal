// «Traer mis fotos de iCloud», por el camino oficial de Apple: la app «iCloud para Windows» (Microsoft Store) inicia
// sesión y sincroniza Fotos en iCloud en una carpeta del PC (Apple gestiona la contraseña y el código; NubeLocal no los
// ve nunca). NubeLocal importa esa carpeta a la nube sin duplicar (huella SHA-1 contra la nube) y deja las fotos en su
// sitio. iCloud para Windows deja la biblioteca en C: como archivos «solo en la nube» (marcadores): al leer uno,
// Windows lo baja; tras subirlo se devuelve a «solo en la nube» (attrib +U -P) para no llenar el disco C:.
// Respaldo oficial: la copia de datos de privacy.apple.com (zips), que se descomprimen aparte y se importan igual.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const TIENDA = 'ms-windows-store://pdp/?ProductId=9PKTQ5699M62';
const EXT = /\.(heic|heif|jpe?g|png|gif|webp|tiff?|dng|mov|mp4|m4v|hevc)$/i;
const MIN_LIBRE_C = 5 * 2 ** 30;   // por debajo de 5 GB libres en C: se para y lo dice
const AVISO_LLENO = 'El disco C: tiene menos de 5 GB libres: libera espacio y sigue solo.';

const ps = (script, ms = 120e3) => new Promise((ok) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
  { windowsHide: true, timeout: ms, maxBuffer: 256 * 2 ** 20 }, (e, salida) => ok(e ? null : String(salida).trim())));

async function instalado() {
  const s = await ps("Get-AppxPackage AppleInc.iCloud | Select-Object -First 1 -ExpandProperty Version");
  return s ? { ok: true, version: s } : { ok: false };
}
async function abrirApp() {
  const id = await ps("(Get-StartApps | Where-Object { $_.AppID -like 'AppleInc.iCloud_*!iCloud' } | Select-Object -First 1).AppID");
  if (!id) return { ok: false, error: 'iCloud para Windows no está instalado.' };
  execFile('explorer.exe', [`shell:AppsFolder\\${id}`], { windowsHide: true }, () => {});
  return { ok: true };
}
const enMarcha = async () => !!(await ps("Get-Process iCloudHome,iCloudPhotos,iCloudServices,iCloudDrive -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Id"));

// La carpeta de Fotos en iCloud (en el Explorador se ve como «Fotos en iCloud\Fotos»; en el disco, en inglés)
function carpetaFotos() {
  const imagenes = path.join(os.homedir(), 'Pictures');
  for (const c of [path.join(imagenes, 'iCloud Photos', 'Photos'), path.join(imagenes, 'Fotos en iCloud', 'Fotos'), path.join(imagenes, 'iCloud Photos')]) {
    try { if (fs.statSync(c).isDirectory() && fs.readdirSync(c).some((x) => !/^(Downloads|Uploads|Shared|desktop\.ini)$/i.test(x))) return c; } catch { /* no está */ }
  }
  return null;
}

// Archivos de la carpeta con sus atributos: los «solo en la nube» llevan Offline o RecallOnDataAccess (0x400000)
async function listar(carpeta) {
  const lit = carpeta.replace(/'/g, "''");
  const s = await ps(`Get-ChildItem -LiteralPath '${lit}' -Recurse -File -Force -ErrorAction SilentlyContinue | ForEach-Object { '{0}|{1}|{2}|{3}' -f [int]$_.Attributes, $_.Length, $_.LastWriteTimeUtc.ToString('o'), $_.FullName }`, 600e3);
  if (s == null) return null;
  return s.split(/\r?\n/).filter(Boolean).map((l) => {
    const [a, tam, fecha, ...r] = l.split('|');
    const atr = Number(a);
    return { ruta: r.join('|'), tam: Number(tam), fecha, enNube: !!(atr & 0x400000) || !!(atr & 0x1000) };
  }).filter((x) => EXT.test(x.ruta));
}
const libreC = () => { try { const s = fs.statfsSync('C:\\'); return s.bavail * s.bsize; } catch { return Infinity; } };
const sha1 = (p) => new Promise((ok, mal) => {
  const h = crypto.createHash('sha1');
  fs.createReadStream(p).on('data', (d) => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', mal);
});

// ---------- importador ----------
// estado.vigilar: la carpeta de iCloud (se sigue mirando: lo nuevo que llega por iCloud se sube solo)
// estado.zip: lo descomprimido de privacy.apple.com (se borra al subir; los zip se quedan donde estaban)
const est = { activo: false, fase: 'parado', total: 0, enNube: 0, subidas: 0, repetidas: 0, fallos: 0, pendientes: 0, ultimoError: null, aviso: null, ultima: null };
let temporizador = null, ocupado = false, opciones = null, indice = null;

function cargarIndice() {
  if (indice) return indice;
  try { indice = new Set(JSON.parse(fs.readFileSync(opciones.indice, 'utf8'))); } catch { indice = new Set(); }
  return indice;
}
function guardarIndice() { try { fs.writeFileSync(opciones.indice, JSON.stringify([...indice])); } catch { /* se rehace */ } }
const claveDe = (f) => `${f.ruta}|${f.tam}|${f.fecha}`;

async function api(ruta, o = {}) {
  const puerto = await opciones.puerto();
  const r = await fetch(`http://127.0.0.1:${puerto}/api${ruta}`, { ...o, headers: { 'x-api-key': opciones.clave(), ...(o.headers || {}) } });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* no es JSON */ }
  return { codigo: r.status, json: j, texto: t };
}

// Devuelve cuántas quedaron a salvo (subidas o ya estaban), o { parar } si hay que dejarlo para la próxima vuelta.
async function subirTanda(tanda, borrar) {
  const sumas = new Map();
  let lleno = false;
  for (const f of tanda) {
    // leer un «solo en la nube» lo baja a C: (un vídeo puede ocupar GB): el espacio se mira antes de cada archivo
    if (f.enNube && libreC() < MIN_LIBRE_C + f.tam) { lleno = true; break; }
    try { sumas.set(f, await sha1(f.ruta)); } catch (e) { est.fallos++; est.ultimoError = `${path.basename(f.ruta)}: no se pudo leer (${e.code || e.message})`; }
  }
  const lista = [...sumas.keys()];
  if (!lista.length) return lleno ? { parar: 'lleno' } : 0;
  const r = await api('/assets/bulk-upload-check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ assets: lista.map((f, i) => ({ id: String(i), checksum: sumas.get(f) })) }) });
  if (r.codigo !== 200) { est.ultimoError = `Tu nube no responde (${r.codigo}).`; return { parar: 'nube' }; }
  let bien = 0;
  for (const x of r.json.results) {
    const f = lista[Number(x.id)];
    let ok = false;
    if (x.action === 'reject') { est.repetidas++; ok = true; }
    else {
      const st = fs.statSync(f.ruta), fd = new FormData();
      fd.append('deviceAssetId', `nubelocal-${sumas.get(f)}`);
      fd.append('deviceId', 'nubelocal-icloud');
      fd.append('fileCreatedAt', st.mtime.toISOString());
      fd.append('fileModifiedAt', st.mtime.toISOString());
      fd.append('assetData', await fs.openAsBlob(f.ruta), path.basename(f.ruta));
      const s = await api('/assets', { method: 'POST', body: fd, headers: { 'x-immich-checksum': sumas.get(f) } });
      if (s.codigo === 201 || s.codigo === 200) { s.codigo === 201 ? est.subidas++ : est.repetidas++; ok = true; est.ultima = Date.now(); }
      else { est.fallos++; est.ultimoError = `${path.basename(f.ruta)}: ${s.json?.message || s.codigo}`; }
    }
    if (!ok) continue;
    bien++;
    if (borrar) fs.rmSync(f.ruta, { force: true });
    else {
      cargarIndice().add(claveDe(f));
      // lo que era «solo en la nube» vuelve a serlo: libera el espacio que ocupó al leerlo
      if (f.enNube) await new Promise((ok2) => execFile('attrib.exe', ['+U', '-P', f.ruta], { windowsHide: true }, () => ok2()));
    }
  }
  if (!borrar) guardarIndice();
  return lleno ? { parar: 'lleno', bien } : bien;
}

async function vuelta() {
  const carpetas = [opciones.vigilar, opciones.zip].filter(Boolean);
  let total = 0, enNube = 0, pend = 0;
  for (const c of carpetas) {
    const borrar = c === opciones.zip;
    const todos = await listar(c);
    if (!todos) { est.ultimoError = `No se puede leer la carpeta ${c}.`; continue; }
    const hecho = borrar ? null : cargarIndice();
    const falta = todos.filter((f) => borrar || !hecho.has(claveDe(f)));
    total += todos.length; enNube += todos.filter((f) => f.enNube).length; pend += falta.length;
    est.total = total; est.enNube = enNube; est.pendientes = pend;
    // pendientes = lo que aún no está a salvo (los fallos siguen pendientes: se reintentan en la próxima vuelta)
    for (let i = 0; i < falta.length; i += 20) {
      if (libreC() < MIN_LIBRE_C) { est.aviso = AVISO_LLENO; return; }
      est.aviso = null;
      const r = await subirTanda(falta.slice(i, i + 20), borrar);
      const bien = typeof r === 'number' ? r : r.bien || 0;
      pend -= bien; est.pendientes = Math.max(0, pend);
      if (r.parar === 'lleno') { est.aviso = AVISO_LLENO; return; }
      if (r.parar) return;
    }
  }
  est.pendientes = Math.max(0, pend);
  est.fase = est.pendientes ? 'subiendo' : 'al-dia';
}

// opc: { puerto: async () => n, clave: () => apiKey, indice: ruta, vigilar?: carpeta, zip?: carpeta }
function iniciar(opc) {
  opciones = { ...(opciones || {}), ...opc };
  est.activo = true; est.fase = 'subiendo';
  if (temporizador) return;
  const tic = async () => {
    if (ocupado) return; ocupado = true;
    try { await vuelta(); } catch (e) { est.ultimoError = e.message; } finally { ocupado = false; }
  };
  tic(); temporizador = setInterval(tic, 5 * 60e3);   // lo nuevo que traiga iCloud, cada 5 minutos
  iniciar.ahora = tic;
}

// zips de privacy.apple.com: se descomprimen (tar de Windows) en una carpeta aparte y se importan desde ahí
async function descomprimir(zips, destino) {
  fs.mkdirSync(destino, { recursive: true });
  for (const z of zips) {
    const sub = path.join(destino, path.basename(z, path.extname(z)));
    fs.mkdirSync(sub, { recursive: true });
    const ok = await new Promise((r) => execFile('tar.exe', ['-xf', z, '-C', sub], { windowsHide: true, timeout: 3 * 3600e3 }, (e) => r(!e)));
    if (!ok) return { ok: false, error: `No se pudo descomprimir ${path.basename(z)}.` };
  }
  return { ok: true };
}

module.exports = { TIENDA, instalado, abrirApp, enMarcha, carpetaFotos, listar, iniciar, descomprimir, estado: () => ({ ...est, libreC: libreC() }), _vuelta: vuelta };
