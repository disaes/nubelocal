// «Ver mis fotos»: visor propio dentro de la app (sin navegador ni carpetas), encima de la API de Immich sin modificarla.
// La ventana no ve nunca la clave de la API: pide las cosas a nubefotos://nube/api/<ruta> y aquí se reenvían a la nube con la
// clave, solo para una lista cerrada de rutas de lectura (más poner nombre a una persona). Se abre tras confirmar que
// eres tú con la verificación en dos pasos de la puerta (la misma que el panel), una vez por sesión del programa.
const { BrowserWindow, protocol, session, net } = require('electron');
const path = require('path');
const c = require('./motor/comun');

const ESQUEMA = 'nubefotos';
const PARTICION = 'nubelocal-fotos';

// Antes de app.ready (lo exige Electron): esquema seguro con fetch y vídeo por trozos (Range)
function registrarEsquema() {
  protocol.registerSchemesAsPrivileged([{ scheme: ESQUEMA, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
}

const ID = '[0-9a-f-]{36}';
// [método, ruta] permitidos. Nada que borre, mueva ni comparta.
const PERMITIDAS = [
  ['GET', /^timeline\/buckets$/], ['GET', /^timeline\/bucket$/],
  ['GET', new RegExp(`^assets\\/${ID}$`)], ['GET', new RegExp(`^assets\\/${ID}\\/thumbnail$`)],
  ['GET', new RegExp(`^assets\\/${ID}\\/video\\/playback$`)], ['GET', new RegExp(`^assets\\/${ID}\\/original$`)],
  ['GET', /^people$/], ['GET', new RegExp(`^people\\/${ID}\\/thumbnail$`)], ['PUT', new RegExp(`^people\\/${ID}$`)],
  ['GET', /^albums$/], ['GET', new RegExp(`^albums\\/${ID}$`)],
  ['GET', /^search\/explore$/], ['GET', /^search\/cities$/], ['GET', /^search\/suggestions$/],
  ['POST', /^search\/metadata$/], ['POST', /^search\/smart$/], ['POST', /^search\/random$/], ['POST', /^search\/statistics$/],
  ['GET', /^server\/features$/], ['GET', /^users\/me$/],
];
const permitida = (metodo, ruta) => PERMITIDAS.some(([m, r]) => m === metodo && r.test(ruta));

// Confirmar que eres tú vale 8 horas: el programa de la bandeja vive días y el visor no debe quedar abierto para siempre
const VALIDEZ = 8 * 3600e3;
let ventana = null, verificadoEn = 0, manejador = false, abriendo = null;
const vigente = () => Date.now() - verificadoEn <= VALIDEZ;

// opciones: { puertoApi: async () => puerto, verificar: async () => ({ok, error}), padre, icono }
function iniciar(opciones) {
  if (manejador) return;
  manejador = true;
  const ses = session.fromPartition(PARTICION);
  ses.protocol.handle(ESQUEMA, async (peticion) => {
    const u = new URL(peticion.url);
    // un solo origen: nubefotos://nube/api/<ruta> es la nube; el resto, las pantallas del visor (src/fotos)
    if (u.host !== 'nube') return new Response('', { status: 404 });
    if (!u.pathname.startsWith('/api/')) {
      const archivo = path.normalize(path.join(__dirname, 'fotos', decodeURIComponent(u.pathname)));
      if (!archivo.startsWith(path.join(__dirname, 'fotos') + path.sep)) return new Response('', { status: 404 });
      return net.fetch(require('url').pathToFileURL(archivo).toString());
    }
    const ruta = u.pathname.slice('/api/'.length);
    if (!permitida(peticion.method, ruta)) return new Response('{"error":"no permitido"}', { status: 403 });
    // pasadas las 8 horas, la ventana deja de ver la nube hasta que vuelvas a confirmar que eres tú
    if (!vigente()) return new Response('{"error":"caducada"}', { status: 401, headers: { 'content-type': 'application/json' } });
    const { apiKey } = c.leerEstado();
    const puerto = await opciones.puertoApi();
    if (!puerto || !apiKey) return new Response('{"error":"La nube no responde"}', { status: 503, headers: { 'content-type': 'application/json' } });
    const cabeceras = { 'x-api-key': apiKey, accept: peticion.headers.get('accept') || '*/*' };
    const rango = peticion.headers.get('range');
    if (rango) cabeceras.range = rango;
    const cuerpo = ['POST', 'PUT'].includes(peticion.method) ? await peticion.text() : undefined;
    if (cuerpo !== undefined) cabeceras['content-type'] = 'application/json';
    try {
      const r = await net.fetch(`http://127.0.0.1:${puerto}/api/${ruta}${u.search}`, { method: peticion.method, headers: cabeceras, body: cuerpo, bypassCustomProtocolHandlers: true });
      // solo las cabeceras que el visor necesita (nada de cookies de la nube)
      const h = new Headers();
      for (const k of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control', 'etag', 'last-modified']) {
        const v = r.headers.get(k);
        if (v) h.set(k, v);
      }
      return new Response(r.body, { status: r.status, headers: h });
    } catch (e) {
      c.log('visor:', ruta, e.message);
      return new Response('{"error":"La nube no responde"}', { status: 502, headers: { 'content-type': 'application/json' } });
    }
  });
  // la ventana del visor no navega a ningún otro sitio ni abre ventanas
  ses.setPermissionRequestHandler((_wc, permiso, cb) => cb(permiso === 'fullscreen'));
}

// Dos clics seguidos (panel y bandeja) comparten la misma apertura: nunca dos visores
function abrir(opciones) {
  if (!abriendo) abriendo = abrirUna(opciones).finally(() => { abriendo = null; });
  return abriendo;
}
async function abrirUna(opciones) {
  iniciar(opciones);
  if (ventana && vigente()) { if (ventana.isMinimized()) ventana.restore(); ventana.focus(); return { ok: true }; }
  if (!vigente()) {
    ventana?.close();
    const r = await opciones.verificar();
    if (!r.ok) return r;
    verificadoEn = Date.now();
  }
  ventana = new BrowserWindow({
    width: 1280, height: 820, minWidth: 900, minHeight: 600, frame: false, show: false, backgroundColor: '#0B0D12',
    title: `${c.marca.producto} · Mis fotos`, icon: opciones.icono,
    webPreferences: { preload: path.join(__dirname, 'fotos', 'preload.js'), contextIsolation: true, sandbox: true, partition: PARTICION },
  });
  ventana.loadURL(`${ESQUEMA}://nube/index.html`);
  ventana.once('ready-to-show', () => ventana.show());
  ventana.webContents.on('will-navigate', (e) => e.preventDefault());
  ventana.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  ventana.on('maximize', () => ventana.webContents.send('fotos:max', true));
  ventana.on('unmaximize', () => ventana.webContents.send('fotos:max', false));
  const esta = ventana;
  ventana.on('closed', () => { if (ventana === esta) ventana = null; });
  return { ok: true };
}

// botones propios de la ventana (no tiene marco)
function controles(accion) {
  if (!ventana) return;
  if (accion === 'minimizar') ventana.minimize();
  else if (accion === 'maximizar') (ventana.isMaximized() ? ventana.unmaximize() : ventana.maximize());
  else if (accion === 'cerrar') ventana.close();
  else if (accion === 'pantalla') ventana.setFullScreen(!ventana.isFullScreen());
}

module.exports = { registrarEsquema, abrir, controles, verificado: () => { verificadoEn = Date.now(); }, _permitida: permitida };
