// NubeLocal: instalador y panel. Un solo programa:
//   (sin argumentos)  asistente de instalación, o el panel si ya está instalado
//   --continuar       tras el reinicio que pide Windows: sigue la instalación sola
//   --servicio        al entrar en Windows: mantiene la nube encendida desde la bandeja, sin ventana
//   --demo            simula todo el motor (para ver y probar las pantallas en cualquier equipo)
// Variables para pruebas: NUBE_DISTRO (otra distro de WSL), NUBE_DATOS (otra carpeta de estado),
// NUBE_PRUEBA=1 (sin ventana de administrador ni arranque con Windows: para probar sin tocar el equipo).
const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, Tray, Menu, nativeImage, safeStorage, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const QRCode = require('qrcode');
const c = require('./motor/comun');
const licencia = require('./motor/licencia');
const visor = require('./visor');
const acceso = require('./motor/acceso');
const tsExistente = require('./motor/existente');
const actualizar = require('./motor/actualizar');
const salud = require('./motor/salud');
const autoactualizar = require('./motor/autoactualizar');
const icloudWin = require('./motor/icloudwin');
const dockerDesktop = require('./motor/dockerdesktop');
const familia = require('./motor/familia');

const argv = process.argv.slice(1);
const DEMO = argv.includes('--demo');
const SERVICIO = argv.includes('--servicio');
const PRUEBA = process.env.NUBE_PRUEBA === '1';
const motorEquipo = DEMO ? require('./motor/demo') : process.platform === 'darwin' ? require('./motor/mac') : require('./motor/windows');
const servidor = require('./motor/servidor');
// «Este ordenador» (Windows/Mac) o «Tu servidor privado» (Linux por SSH): lo elige el cliente y queda guardado
const enServidor = () => c.leerEstado().destino === 'servidor';
const m = () => (enServidor() ? servidor : motorEquipo);
const DATOS = process.env.NUBE_DATOS || (DEMO ? path.join(app.getPath('temp'), `${c.marca.id}-demo`) : path.join(app.getPath('appData'), c.marca.id));
// con otra carpeta de estado (pruebas), también otro perfil: no choca con el programa del cliente abierto
if (process.env.NUBE_DATOS) app.setPath('userData', path.join(DATOS, 'perfil'));
if (DEMO) fs.rmSync(path.join(DATOS, 'estado.json'), { force: true });   // la demo empieza siempre de cero
const RECURSOS = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', 'recursos');

c.iniciarRegistro(DATOS);
if (!app.isPackaged) c.lanzador.args = [app.getAppPath()];   // en desarrollo: electron + carpeta de la app
c.iniciarEstado(DATOS);
c.versionPrograma = () => app.getVersion();
if (!DEMO) acceso.migrar();   // instalaciones con solo Tailscale: pasa a «Tailscale principal, sin respaldo»
if (!app.requestSingleInstanceLock()) app.quit();
visor.registrarEsquema();
// Clave SSH propia del panel para el servidor: cifrada con el llavero del sistema, nunca en claro
const rutaClave = path.join(DATOS, 'servidor.clave');
servidor.usarLlavero(
  (texto) => { if (safeStorage.isEncryptionAvailable()) fs.writeFileSync(rutaClave, safeStorage.encryptString(texto)); },
  () => { try { return safeStorage.decryptString(fs.readFileSync(rutaClave)); } catch { return null; } });
// Los secretos de estado.json (clave de la nube, puerta, WireGuard, correo), con el mismo llavero. safeStorage solo
// funciona con la app lista: antes, lo cifrado se deja tal cual y lo nuevo se guarda como estaba.
c.usarLlavero({
  disponible: () => app.isReady() && safeStorage.isEncryptionAvailable(),
  cifrar: (texto) => safeStorage.encryptString(texto),
  descifrar: (b) => safeStorage.decryptString(b),
});

let ventana = null;
const enviar = (canal, datos) => ventana?.webContents.send(canal, datos);

// ---------- actualizaciones (2026-12-03): NubeLocal se actualiza solo; Immich solo dentro de una versión de
// NubeLocal, con copia y vuelta atrás (motor/actualizar.js y motor/autoactualizar.js) ----------
autoactualizar.iniciar({ datos: DATOS, version: app.getVersion(), exe: process.execPath, plataforma: motorEquipo.plataforma,
  empaquetado: app.isPackaged && !DEMO, avisar: actualizar.avisar });
let ultimoAviso = c.leerEstado().avisoActualizacion?.cuando || null;
actualizar.alCambiar((e) => {
  enviar('actualizacion', e);
  // en la bandeja, también como notificación del sistema (una vez por aviso)
  if (e.aviso && e.aviso.cuando !== ultimoAviso && SERVICIO && Notification.isSupported()) {
    new Notification({ title: e.aviso.tipo === 'ok' ? `${c.marca.producto} actualizado` : c.marca.producto, body: e.aviso.texto }).show();
  }
  ultimoAviso = e.aviso?.cuando || ultimoAviso;
});
ipcMain.handle('actualizacion', () => actualizar.estadoActualizacion());
ipcMain.handle('actualizacionVista', () => actualizar.avisoVisto());

// ---------- nube que ya existe («Conectar con mi nube que ya tengo») ----------
// Si en este ordenador ya hay un Immich (montado a mano, p. ej. con Docker Desktop), NubeLocal no instala otro: se entra
// con la cuenta de esa nube y el programa se queda una clave de API propia. Con «existente» el programa NUNCA toca
// sus contenedores, su compose ni sus datos (nada de instalar, arrancar, parar, WSL ni puerta): solo habla con su API.
// Pendiente (requisito de producto, 2026-12-03; no está hecho): en la app final el móvil se empareja
// escaneando un QR del PC que lleva servidor + acceso seguro + sesión, sin escribir URLs ni montar Tailscale a mano,
// y la copia de fotos arranca sola.
const PUERTO_EXISTENTE = c.marca.puerto;   // 2283, el de Immich por defecto
const existente = () => !DEMO && !!c.leerEstado().existente;
const NO_EXISTENTE = 'No disponible con una nube que ya tenías: NubeLocal no toca su instalación.';
// ping corto: si el puerto está tomado por otra cosa que no contesta, no se espera 15 s
const nubeEnEsteOrdenador = () => Promise.race([c.immichResponde(PUERTO_EXISTENTE), new Promise((r) => setTimeout(() => r(false), 3000))]);

function modo() {
  if (existente()) return c.leerEstado().apiKey ? 'panel' : 'instalar';
  if (argv.includes('--continuar') || c.leerEstado().pendienteReinicio) return 'continuar';
  const e = c.leerEstado();
  // instalación anterior a la puerta: se reinstala (despliega la puerta y sus claves) antes de pedir la cuenta
  if (e.instalado && e.cuenta && !e.puertaActiva && !DEMO) return e.puerta ? 'cuenta' : 'instalar';
  return e.instalado && e.cuenta ? 'panel' : 'instalar';
}

function crearVentana() {
  // Mac: los semáforos nativos a la izquierda (como cualquier app de Mac) en vez de los botones de Windows
  const mac = process.platform === 'darwin';
  ventana = new BrowserWindow({
    width: 920, height: 620, resizable: false, maximizable: false, frame: mac, show: false,
    ...(mac ? { titleBarStyle: 'hidden', trafficLightPosition: { x: 16, y: 15 } } : {}),
    backgroundColor: '#F7F5F0', title: c.marca.producto,
    icon: path.join(__dirname, 'ui', 'icono.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  ventana.loadFile(path.join(__dirname, 'ui', 'index.html'), mac ? { query: { so: 'mac' } } : {});
  ventana.once('ready-to-show', () => ventana.show());
  if (process.env.NUBE_CAPTURAS) capturas(process.env.NUBE_CAPTURAS);
  ventana.on('closed', () => { ventana = null; });
}

// Capturas de todas las pantallas (control de calidad y web de venta): NUBE_CAPTURAS=<carpeta> npm run demo
async function capturas(carpeta) {
  fs.mkdirSync(carpeta, { recursive: true });
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  if (ventana.webContents.isLoading()) await new Promise((r) => ventana.webContents.once('did-finish-load', r));
  await espera(1200);
  // icono de la app (PNG 256) a partir del logo
  const svg = fs.readFileSync(path.join(__dirname, 'ui', 'logo.svg'), 'utf8');
  const lienzo = new BrowserWindow({ width: 256, height: 256, show: false, frame: false, transparent: true, useContentSize: true });
  await lienzo.loadURL(`data:text/html,${encodeURIComponent(`<body style="margin:0;background:transparent"><img style="width:256px;height:256px;display:block" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}"></body>`)}`);
  await espera(400);
  fs.writeFileSync(path.join(carpeta, 'icono.png'), (await lienzo.webContents.capturePage()).toPNG());
  lienzo.destroy();
  const lista = [[0, 600], ['\'donde\'', 800], ['\'srv\'', 800], [1, 2500], [2, 1200], [3, 3800], ['\'4b\'', 800], [4, 800], [5, 800], [6, 2600], ['\'panel\'', 1800], ['\'ajustes\'', 1800]];
  for (const [n, ms] of lista) {
    await ventana.webContents.executeJavaScript(`ir(${n})`);
    await espera(ms);
    const img = await ventana.webContents.capturePage();
    fs.writeFileSync(path.join(carpeta, `pantalla-${String(n).replace(/'/g, '')}.png`), img.toPNG());
  }
  app.exit(0);
}

// ---------- API para las pantallas ----------
ipcMain.handle('info', async () => {
  const e = c.leerEstado();
  const md = modo();
  // sin nada instalado por NubeLocal y con un Immich respondiendo aquí: la primera pantalla es entrar en él
  const nubeExistente = md === 'instalar' && !DEMO && !e.instalado && await nubeEnEsteOrdenador();
  return { producto: c.marca.producto, version: app.getVersion(), plataforma: motorEquipo.plataforma, demo: DEMO, modo: md, destino: e.destino || 'equipo', publico: !!e.publico, verificacion: !DEMO && !!e.puertaActiva, licencia: licenciaValida(),
    existente: existente(), nubeExistente, cuenta: existente() ? e.cuenta || null : null };
});

// Entrar en la nube que ya existe: login → clave de API propia del programa → se cierra esa sesión.
// La contraseña solo pasa por aquí: no se guarda.
let entrando = null;   // un solo inicio de sesión a la vez (si no, quedarían dos claves de API)
ipcMain.handle('entrarExistente', (_e, datos) => (entrando ||= entrarExistente(datos).finally(() => { entrando = null; })));
async function entrarExistente({ email, clave } = {}) {
  if (DEMO) return { ok: false, error: 'En la demo no hay una nube a la que entrar.' };
  if (c.leerEstado().instalado && !existente()) return { ok: false, error: 'Este ordenador ya tiene una nube instalada con NubeLocal.' };
  const correo = String(email || '').trim();
  if (!correo || !clave) return { ok: false, error: 'Escribe tu correo y tu contraseña.' };
  if (!await nubeEnEsteOrdenador()) return { ok: false, error: `Tu nube no responde en http://127.0.0.1:${PUERTO_EXISTENTE}. Comprueba que está encendida (Docker Desktop abierto) y vuelve a probar.` };
  const msg = (r) => { const m = r.json?.message; return Array.isArray(m) ? m.join(', ') : m || r.texto.slice(0, 200); };
  const login = await c.peticion(PUERTO_EXISTENTE, 'POST', '/api/auth/login', { email: correo, password: String(clave) });
  const token = login.json?.accessToken;
  if (!token) {
    if (login.codigo === 401 && /incorrect email or password/i.test(msg(login))) return { ok: false, error: 'Correo o contraseña incorrectos' };
    return { ok: false, error: login.codigo === 0 ? `Tu nube no responde (${login.texto}).` : `No se pudo entrar (${login.codigo}): ${msg(login)}` };
  }
  // solo los permisos que usa el programa (c.PERMISOS_CLAVE), no «all»: la clave no puede administrar la nube
  const k = await c.peticion(PUERTO_EXISTENTE, 'POST', '/api/api-keys', { name: `${c.marca.producto} (este ordenador)`, permissions: c.PERMISOS_CLAVE }, token);
  // la sesión de la contraseña no se queda abierta: el programa sigue solo con su clave
  const fuera = await c.peticion(PUERTO_EXISTENTE, 'POST', '/api/auth/logout', {}, token);
  if (fuera.codigo === 0 || fuera.codigo >= 300) c.log('existente: no se pudo cerrar la sesión del login', fuera.codigo, fuera.texto.slice(0, 120));
  const apiKey = k.json?.secret;
  if (!apiKey) return { ok: false, error: `Has entrado, pero tu nube no ha dado la clave para el programa (${k.codigo}): ${msg(k)}` };
  c.guardarEstado({
    instalado: true, existente: true, destino: 'equipo', puerto: PUERTO_EXISTENTE, apiKey, apiKeyId: k.json?.apiKey?.id || null,
    usuarioId: login.json.userId || null, cuenta: { email: login.json.userEmail || correo, nombre: login.json.name || '' }, puertaActiva: false,
  });
  c.log('existente: conectado a la nube de este ordenador', login.json.userEmail || correo);
  return { ok: true };
}

// Cerrar sesión: se borra la clave en la nube (si se puede) y en el programa; se vuelve a la pantalla de entrar
ipcMain.handle('salirExistente', async () => {
  const e = c.leerEstado();
  if (!e.existente) return { ok: false, error: 'No hay ninguna sesión abierta en una nube existente.' };
  let aviso = null;
  if (e.apiKey && e.apiKeyId) {
    const r = await c.peticion(e.puerto || PUERTO_EXISTENTE, 'DELETE', `/api/api-keys/${encodeURIComponent(e.apiKeyId)}`, null, `key:${e.apiKey}`);
    if (r.codigo === 0 || r.codigo >= 300) {
      aviso = `La sesión se ha cerrado aquí, pero no se pudo borrar la clave «${c.marca.producto} (este ordenador)» en tu nube (${r.codigo}${r.codigo ? '' : `: ${r.texto}`}). Puedes quitarla en Immich: Ajustes de la cuenta → Claves de API.`;
      c.log('existente: no se pudo borrar la clave', r.codigo, r.texto.slice(0, 120));
    }
  }
  visor.controles('cerrar');
  c.guardarEstado({ instalado: false, existente: false, apiKey: null, apiKeyId: null, usuarioId: null, cuenta: null, puerto: null });
  c.log('existente: sesión cerrada');
  return { ok: true, aviso };
});
// NubeLocal es gratis (2026-12-09): ya no se pide clave de licencia. La comprobación (licencia.js) se queda para las
// claves que ya se repartieron, pero ninguna pantalla la exige.
const licenciaValida = () => true;
ipcMain.handle('licencia', (_e, clave) => {
  const r = licencia.comprobar(clave);
  if (r.ok) { c.guardarEstado({ licencia: r.clave }); c.log('licencia aceptada', r.id, r.origen); }
  return r.ok ? { ok: true, correo: r.correo } : r;
});
// Elegir dónde vive la nube. Al cambiar de destino se olvida la carpeta y el puerto del otro.
ipcMain.handle('destino', (_e, destino) => {
  const e = c.leerEstado();
  if (e.instalado) return e.destino || 'equipo';
  if ((e.destino || 'equipo') !== destino) c.guardarEstado({ destino, carpeta: null, puerto: null, publico: false });
  return destino;
});
ipcMain.handle('comprobar', () => (existente() ? { ok: false, items: [{ titulo: 'Nube existente', ok: false, detalle: NO_EXISTENTE }], ubicaciones: [] } : motorEquipo.comprobar()));
// datos: { host, puertoSsh, usuario, clave, archivoClave } (archivoClave = ruta: se lee aquí, el texto no pasa a la ventana)
ipcMain.handle('comprobarServidor', async (_e, datos) => {
  if (existente()) return { ok: false, items: [{ titulo: 'Nube existente', ok: false, detalle: NO_EXISTENTE }], ubicaciones: [] };
  const d = { ...datos };
  if (d.archivoClave) {
    try { d.archivoClave = fs.readFileSync(d.archivoClave, 'utf8'); } catch (err) { return { ok: false, items: [{ titulo: 'Archivo de clave', ok: false, detalle: `No se puede leer: ${err.message}` }], ubicaciones: [] }; }
  }
  c.guardarEstado({ destino: 'servidor' });
  if (DEMO) {
    return { ok: true, publico: true, items: [
      { titulo: 'Conexión', ok: true, detalle: `Conectado a ${d.host}` }, { titulo: 'Sistema', ok: true, detalle: 'Ubuntu 24.04 LTS · x86_64' },
      { titulo: 'Permisos de administrador', ok: true, detalle: 'Con sudo' }, { titulo: 'Motor (Docker)', ok: true, aviso: true, detalle: 'No está: lo instalaremos nosotros' },
      { titulo: 'Memoria', ok: true, detalle: '8,0 GB · 4 núcleos' }, { titulo: 'Espacio libre', ok: true, detalle: '3.812 GB libres en el disco con más espacio' }],
    ubicaciones: [{ ruta: '/mnt/datos/nubelocal', nombre: 'Disco /mnt/datos', libreGB: 3812, recomendada: true }, { ruta: '/srv/nubelocal', nombre: 'Disco principal', libreGB: 140 }] };
  }
  const r = await servidor.comprobar(d);
  c.guardarEstado({ publico: !!r.publico });
  return r;
});
ipcMain.handle('elegirClave', async () => {
  const r = await dialog.showOpenDialog(ventana, { title: 'Archivo de clave SSH privada', properties: ['openFile', 'showHiddenFiles'] });
  return r.canceled ? null : r.filePaths[0] || null;
});
ipcMain.handle('elegirCarpeta', async () => {
  const r = await dialog.showOpenDialog(ventana, { title: '¿Dónde guardamos tus fotos?', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  let libreGB = null;
  try { const s = fs.statfsSync(r.filePaths[0]); libreGB = Math.floor((s.bavail * s.bsize) / 2 ** 30); } catch { /* sin dato */ }
  return { ruta: path.join(r.filePaths[0], c.marca.producto), libreGB };
});

let instalando = null;
ipcMain.handle('instalar', (_e, { carpeta } = {}) => {
  if (existente()) return { ok: false, error: NO_EXISTENTE };
  if (!licenciaValida()) return { ok: false, error: 'Falta una clave de licencia válida. Vuelve al principio y escríbela.' };
  if (!instalando) {
    const motor = DEMO ? motorEquipo : m();
    instalando = motor.instalar({ carpeta, carpetaDatos: DATOS, recursos: RECURSOS, emitir: (d) => enviar('progreso', d),
      opciones: { sinAdministrador: PRUEBA, sinArranque: PRUEBA } })
      .catch((e) => { c.log('ERROR inesperado', e.stack || e); return { ok: false, error: `Error inesperado: ${e.message}` }; })
      .finally(() => { instalando = null; });
  }
  return instalando;
});
ipcMain.handle('reiniciar', () => (existente() ? null : motorEquipo.reiniciarEquipo()));

// Puerto desde el que este ordenador habla con la API de la nube: el suyo, o el túnel SSH si está en un servidor
const puertoApi = async () => (enServidor() && !DEMO ? servidor.apiLocal() : c.leerEstado().puerto);

ipcMain.handle('crearCuenta', async (_e, datos) => {
  if (existente()) return { ok: false, error: NO_EXISTENTE };
  const motor = DEMO ? motorEquipo : m();
  // reintento después de crear la cuenta (falló la verificación): la nube ya no acepta la contraseña sola
  const previo = c.leerEstado();
  const r = previo.apiKey && previo.cuenta === datos.email && !DEMO ? { ok: true, apiKey: previo.apiKey, usuarioId: previo.usuarioId }
    : await (motor.crearCuenta ? motor.crearCuenta(datos) : c.crearCuenta(c.leerEstado().puerto, datos));
  // clave nueva (temporal, con todos los permisos) → se apunta su id para borrarla al pasar a la reducida
  if (r.ok) c.guardarEstado({ cuenta: datos.email, apiKey: r.apiKey, usuarioId: r.usuarioId, apiKeyId: r.apiKeyId ?? previo.apiKeyId ?? null, ...(r.apiKeyId ? { claveReducida: false } : {}) });
  if (!r.ok || DEMO) return { ok: r.ok, error: r.error };
  // verificación en dos pasos: la cuenta pasa a la puerta y la nube deja de aceptar la contraseña sola
  const puerto = await puertoApi();
  const p = await c.prepararPuerta(puerto, datos, r.apiKey);
  if (p.ok) await c.cambiarAClaveReducida(puerto);
  return { ok: p.ok, error: p.error };
});

// Ventana de la puerta (en localhost: las llaves de acceso no funcionan con una IP). modo 'asistente' = activar
// métodos tras crear la cuenta; 'panel' = confirmar que eres tú antes de abrir el panel. true si terminó bien.
async function ventanaPuerta(modo) {
  if (DEMO || !c.leerEstado().puertaActiva) return { ok: true };
  const { cuenta, puerta } = c.leerEstado();
  const puerto = await puertoApi();
  const e = await c.puertaApi(puerto, puerta.admin, 'POST', 'enlace', { email: cuenta, modo });
  if (!e.ruta) return { ok: false, error: `No se pudo abrir la verificación (${e.codigo}): ${e.error || ''}` };
  return new Promise((resolve) => {
    const v = new BrowserWindow({
      width: 480, height: 760, parent: ventana || undefined, modal: !!ventana, backgroundColor: '#F7F5F0',
      title: modo === 'panel' ? 'Confirma que eres tú' : 'Protege tu acceso', autoHideMenuBar: true,
      webPreferences: { contextIsolation: true, sandbox: true },
    });
    let hecho = false;
    const mirar = async (_e, url) => {
      const m = String(url).match(/\/puerta\/(asistente|panel)-listo\?ticket=([\w-]+)/);
      if (!m || hecho) return;
      hecho = true;
      const t = await c.puertaApi(puerto, puerta.admin, 'POST', 'ticket', { ticket: m[2] });
      resolve(t.ok && String(t.email).toLowerCase() === String(cuenta).trim().toLowerCase() && t.modo === modo ? { ok: true } : { ok: false, error: 'La verificación no es válida. Vuelve a intentarlo.' });
      v.close();
    };
    v.webContents.on('did-navigate', mirar);
    v.webContents.on('will-redirect', mirar);
    // solo enlaces web: nada de file:, ms-settings: ni otros esquemas que abran programas del equipo
    v.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    v.on('closed', () => { if (!hecho) resolve({ ok: false, error: modo === 'panel' ? 'Confirma que eres tú para abrir el panel.' : 'Activa al menos un método para seguir.' }); });
    v.loadURL(`http://localhost:${puerto}${e.ruta}`);
  });
}
ipcMain.handle('proteger', () => ventanaPuerta('asistente'));
// confirmado en el panel = el visor de fotos no lo vuelve a pedir
ipcMain.handle('verificar', async () => { const r = await ventanaPuerta('panel'); if (r.ok) visor.verificado(); return r; });

// ---------- familia: cuentas para otras personas en la misma nube (2026-12-04) ----------
// La clave del programa no puede administrar la nube: crear o quitar cuentas pide la sesión del dueño. Con la puerta,
// se abre su verificación (OAuth de la nube por la puerta) y la sesión se cierra al acabar; sin puerta (nube que ya
// tenías), con su contraseña, que no se guarda.
const correoDueno = () => { const k = c.leerEstado().cuenta; return String((k && typeof k === 'object' ? k.email : k) || '').trim().toLowerCase(); };
async function sesionDueno(puerto, clave) {
  const e = c.leerEstado();
  if (!e.puertaActiva) {
    if (!clave) return { ok: false, necesitaClave: true, error: 'Escribe la contraseña de tu cuenta de la nube.' };
    const r = await familia.entrarConClave(puerto, correoDueno(), String(clave));
    return r.ok && !r.admin ? { ok: false, error: 'Tu cuenta no es la administradora de la nube.' } : r;
  }
  const o = await familia.oauthEmpezar(puerto);
  if (!o.ok) return o;
  return new Promise((resolve) => {
    const v = new BrowserWindow({
      width: 480, height: 760, parent: ventana || undefined, modal: !!ventana, backgroundColor: '#F7F5F0',
      title: 'Confirma que eres tú', autoHideMenuBar: true,
      // sesión solo en memoria: no se mezcla con la del visor de fotos
      webPreferences: { contextIsolation: true, sandbox: true, partition: `familia-${Date.now()}` },
    });
    let hecho = false;
    const mirar = async (ev, url) => {
      if (hecho || !String(url).startsWith(`${o.redirectUri}?`)) return;
      hecho = true;
      ev.preventDefault?.();
      const r = await familia.oauthTerminar(puerto, String(url), o);
      v.close();
      if (r.ok && !r.admin) { await familia.cerrarSesion(puerto, r.token); return resolve({ ok: false, error: 'Tu cuenta no es la administradora de la nube.' }); }
      resolve(r);
    };
    v.webContents.on('will-redirect', mirar);
    v.webContents.on('will-navigate', mirar);
    v.webContents.on('did-navigate', mirar);
    v.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    v.on('closed', () => { if (!hecho) resolve({ ok: false, error: 'Confirma que eres tú para añadir o quitar a alguien.' }); });
    v.loadURL(o.url);
  });
}
const puertaDe = () => { const e = c.leerEstado(); return e.puertaActiva && e.puerta?.admin ? e.puerta : null; };
// Dirección por la que entra el móvil de la persona (la misma que «Conecta tu iPhone»)
async function direccionMovil() {
  const e = c.leerEstado();
  if (existente()) return { direccion: (await tsExistente.leerTailscale(e.puerto)).direccion || null, tunel: 'tailscale' };
  const f = await datosFinal();
  return { direccion: f.direcciones[0] || f.direccion || null, tunel: f.principal === 'wireguard' ? 'wireguard' : null };
}
ipcMain.handle('familiaLista', async () => {
  const lista = c.leerEstado().familia || [];
  if (DEMO) return { ok: true, familia: lista, puerta: true };
  const puerta = puertaDe();
  try { return { ok: true, familia: await familia.estados(await puertoApi(), puerta, lista), puerta: !!puerta }; }
  catch (err) { return { ok: true, familia: lista, puerta: !!puerta, error: err.message }; }
});
let familiaOcupada = null;   // una operación a la vez (cada una abre y cierra la sesión del dueño)
const OCUPADA = { ok: false, error: 'Espera a que termine lo anterior y vuelve a probar.' };
ipcMain.handle('familiaAnadir', (_e, datos = {}) => (familiaOcupada ? OCUPADA : familiaOcupada = (async () => {
  if (DEMO) return { ok: false, error: 'En la demo no se crean cuentas.' };
  const puerto = await puertoApi();
  const puerta = puertaDe();
  const s = await sesionDueno(puerto, datos.clave);
  if (!s.ok) return s;
  let r;
  try { r = await familia.anadir(puerto, s.token, datos, { puerta }); } finally { await familia.cerrarSesion(puerto, s.token); }
  if (!r.ok) return r;
  c.guardarEstado({ familia: [...(c.leerEstado().familia || []).filter((x) => x.id !== r.persona.id), r.persona] });
  c.log('familia: cuenta creada', r.persona.email, r.persona.pareja ? 'compartiendo como pareja' : '');
  const m = await direccionMovil();
  // con puerta, el QR abre su invitación (pone su contraseña y su verificación desde su propio móvil); sin puerta, la dirección
  const enlace = r.invitacion && m.direccion ? `${m.direccion.replace(/\/+$/, '')}${r.invitacion}` : null;
  return { ok: true, persona: r.persona, aviso: r.aviso, clave: r.clave || null, enlace, direccion: m.direccion, tunel: m.tunel,
    qrEnlace: enlace ? await qr(enlace) : null, qrDireccion: m.direccion ? await qr(m.direccion) : null, qrImmich: await qr(APP_IMMICH) };
})().finally(() => { familiaOcupada = null; })));
ipcMain.handle('familiaInvitar', async (_e, { id } = {}) => {
  const p = (c.leerEstado().familia || []).find((x) => x.id === id);
  const puerta = puertaDe();
  if (!p || !puerta) return { ok: false, error: 'No se puede invitar otra vez a esa persona.' };
  const puerto = await puertoApi();
  const r = await familia.reinvitar(puerto, puerta, p);
  if (!r.ok) return r;
  const m = await direccionMovil();
  const enlace = m.direccion ? `${m.direccion.replace(/\/+$/, '')}${r.invitacion}` : null;
  return { ok: !!enlace, persona: p, enlace, direccion: m.direccion, tunel: m.tunel, error: enlace ? null : 'Tu nube no tiene todavía una dirección para el móvil.',
    qrEnlace: enlace ? await qr(enlace) : null, qrDireccion: m.direccion ? await qr(m.direccion) : null, qrImmich: await qr(APP_IMMICH) };
});
ipcMain.handle('familiaQuitar', (_e, { id, clave } = {}) => (familiaOcupada ? OCUPADA : familiaOcupada = (async () => {
  const p = (c.leerEstado().familia || []).find((x) => x.id === id);
  if (!p) return { ok: false, error: 'Esa persona ya no está en tu lista.' };
  if (DEMO) return { ok: false, error: 'En la demo no se quitan cuentas.' };
  const puerto = await puertoApi();
  const s = await sesionDueno(puerto, clave);
  if (!s.ok) return s;
  let r;
  try { r = await familia.quitar(puerto, s.token, p, { puerta: puertaDe() }); } finally { await familia.cerrarSesion(puerto, s.token); }
  if (r.ok) { c.guardarEstado({ familia: (c.leerEstado().familia || []).filter((x) => x.id !== id) }); c.log('familia: cuenta quitada', p.email); }
  return r;
})().finally(() => { familiaOcupada = null; })));

ipcMain.handle('conectarRemoto', async () => {
  if (existente()) return { ok: false, error: NO_EXISTENTE };
  const { puerto } = c.leerEstado();
  const motor = DEMO ? motorEquipo : m();
  // el enlace público (Funnel) solo si el cliente eligió Tailscale como camino principal; con WireGuard principal se
  // activa una vez (para que el vigía pueda encenderlo de respaldo) y se apaga al momento
  const publico = (c.leerEstado().acceso?.principal || 'tailscale') === 'tailscale';
  if (!DEMO && publico) await acceso.interruptorFunnel(motor, true).catch((e) => c.log('funnel:', e.message));
  const r = motor.conectarRemoto
    ? await motor.conectarRemoto((d) => enviar('remoto', d))
    : await c.conectarRemoto({ docker: motor.docker, compose: motor.compose, abrir: (u) => shell.openExternal(u), emitir: (d) => enviar('remoto', d), puerto, publico });
  if (r.ok) {
    const a = c.leerEstado().acceso;
    c.guardarEstado({ remoto: r.direccion, acceso: { ...(a || { principal: 'tailscale', respaldo: null }), tailscale: { direccion: r.direccion } } });
    try { await motor.escribir('bienvenida/index.html', c.paginaBienvenida(r.direccion)); } catch (e) { c.log('bienvenida:', e.message); }
    if (!DEMO) try { await acceso.escribirArchivos(motor); } catch (e) { c.log('acceso:', e.message); }
  } else {
    enviar('remoto', { estado: 'error', detalle: r.error });
  }
  return r;
});

// ---------- acceso desde fuera de casa (asistente y Ajustes) ----------
// El motor de la plataforma; en Windows, el paso de administrador (cortafuegos de WireGuard) necesita la carpeta de datos.
const motorAcceso = () => {
  const mo = m();
  return mo.plataforma === 'win' ? { ...mo, abrirPuertoWg: (red, modo) => mo.abrirPuertoWg(red, DATOS, modo) } : mo;
};
const qr = (texto) => QRCode.toDataURL(texto, { margin: 1, width: 440, errorCorrectionLevel: 'M', color: { dark: '#1D1C22', light: '#FFFFFF' } });
async function movilConQr(motor, nombre, opciones) {
  const r = DEMO ? await motor.accesoNuevoMovil(nombre) : await acceso.nuevoMovil(motor, nombre, opciones);
  return r.ok ? { ...r, qr: await qr(r.conf) } : r;
}

ipcMain.handle('accesoEstado', async () => {
  if (DEMO) return motorEquipo.accesoEstado();
  // el acceso desde fuera vive en los contenedores de NubeLocal: con una nube existente, por ahora no
  // nube que ya tenías: el acceso desde fuera es el Tailscale de este ordenador; los móviles, sus sesiones de Immich
  if (existente()) { const e = c.leerEstado(); return tsExistente.estado(e.puerto, e.apiKey); }
  const r = await acceso.estado(m());
  // en Mac, WireGuard aún no (la nube vive en una máquina virtual sin paso de UDP): solo Tailscale
  return { ...r, direcciones: acceso.direccionesApp(), direccionWg: acceso.direccionWg(), plataforma: m().plataforma, wireguardDisponible: !!m().abrirPuertoWg };
});

// Elige principal y respaldo (null = sin respaldo). Prepara WireGuard si hace falta (llaves, router), regenera el
// compose y enciende lo elegido. Tailscale sin conectar todavía: la pantalla sigue con «conectarRemoto».
ipcMain.handle('accesoElegir', async (_e, { principal, respaldo = null } = {}) => {
  // nube que ya tenías: solo Tailscale (el de este ordenador), publicada dentro de su red privada
  if (existente()) return principal === 'tailscale' ? tsExistente.activar(c.leerEstado().puerto) : { ok: false, error: 'Con la nube que ya tenías, el acceso desde fuera va por Tailscale.' };
  if (!['tailscale', 'wireguard'].includes(principal) || (respaldo && (respaldo === principal || !['tailscale', 'wireguard'].includes(respaldo)))) {
    return { ok: false, error: 'Elección no válida.' };
  }
  if (DEMO) return motorEquipo.accesoElegir({ principal, respaldo }, (d) => enviar('acceso', d));
  // la actualización de Immich (en el proceso de la bandeja) para la nube y copia su base de datos: no se toca a la vez
  if (c.leerEstado().actualizandoNube) return { ok: false, error: 'Tu nube se está actualizando. Prueba otra vez en unos minutos.' };
  const r = await acceso.elegir(motorAcceso(), { principal, respaldo }, (d) => enviar('acceso', d));
  if (r.movil?.ok) r.movil.qr = await qr(r.movil.conf);   // el primer móvil de WireGuard sale ya con su QR
  return r;
});

ipcMain.handle('accesoNuevoMovil', async (_e, { nombre = 'iPhone', sustituir = false } = {}) => {
  if (existente()) return { ok: false, error: NO_EXISTENTE };
  const limpio = String(nombre).replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 30) || 'iPhone';
  return movilConQr(DEMO ? motorEquipo : motorAcceso(), limpio, { sustituir });
});
ipcMain.handle('accesoQuitarMovil', (_e, ip) => (DEMO ? { ok: true } : existente() ? { ok: false, error: NO_EXISTENTE } : acceso.quitarMovil(motorAcceso(), String(ip))));

// Servidor: cambiar el acceso necesita ser administrador allí. Si su sudo pide contraseña, la pantalla la pide
// (solo para esta sesión, no se guarda).
ipcMain.handle('accesoAdministrar', async (_e, { clave } = {}) => {
  if (DEMO || !enServidor() || existente()) return { ok: true };
  if (clave) servidor.usarClave(String(clave));
  return servidor.puedeAdministrar();
});

async function datosFinal() {
  const e = c.leerEstado();
  const motor = DEMO ? motorEquipo : m();
  const ip = motor.ipCasa?.();
  // «Abrir mis fotos» desde este ordenador: en un servidor, por su IP de casa o por el túnel SSH
  const api = enServidor() && !DEMO ? await puertoApi() : null;
  const local = enServidor() && !DEMO ? (ip ? `http://${ip}:${e.puerto}` : e.remoto || (api ? `http://127.0.0.1:${api}` : null))
    : `http://localhost:${e.puerto || c.marca.puerto}`;
  // principal y respaldo, por orden (nube que ya tenías: la dirección de Tailscale de este ordenador, si está publicada)
  const tsEquipo = !DEMO && existente() ? (await tsExistente.leerTailscale(e.puerto)).direccion : null;
  const fuera = DEMO ? [] : existente() ? (tsEquipo ? [tsEquipo] : []) : acceso.direccionesApp();
  const direccion = fuera[0] || e.remoto || (ip ? `http://${ip}:${e.puerto}` : local);
  // la página de bienvenida va por el enlace de Tailscale (con WireGuard, el QR de la app WireGuard sale en su paso)
  // (con WireGuard principal el Funnel de Tailscale está apagado mientras WireGuard va: el QR lleva la dirección de WireGuard)
  const contenidoQR = e.remoto && e.acceso?.principal !== 'wireguard' ? `${e.remoto}/empezar/` : direccion || '';
  const qr = contenidoQR && await QRCode.toDataURL(contenidoQR, { margin: 1, width: 440, color: { dark: '#1D1C22', light: '#FFFFFF' } });
  return { direccion, qr, local, remoto: !!e.remoto, servidor: enServidor(), publico: !!e.publico, direcciones: fuera, principal: e.acceso?.principal || null, respaldo: e.acceso?.respaldo || null };
}
ipcMain.handle('final', datosFinal);

// ---------- asistente «Conecta tu iPhone» ----------
// Lo que el ordenador puede dejar hecho, hecho solo (acceso seguro publicado); lo que solo se hace en el iPhone, paso a
// paso y comprobado desde aquí (Tailscale del móvil, sesión de la app, fotos que entran). Solo lee: no toca la nube.
const APP_TAILSCALE = 'https://apps.apple.com/app/tailscale/id1470499037';
const APP_IMMICH = 'https://apps.apple.com/app/immich/id1613945652';
let demoFotos = 0;
ipcMain.handle('movilPreparar', async () => {
  // capturas reales de cada paso, si las hay (src/ui/movil/paso-<id>.png); si no, la pantalla dibuja una maqueta
  let capturas = [];
  try { capturas = fs.readdirSync(path.join(__dirname, 'ui', 'movil')).filter((f) => /^paso-[\w-]+\.png$/.test(f)); } catch { /* sin capturas */ }
  const qrs = async (direccion) => ({ capturas, qrDireccion: direccion ? await qr(direccion) : null, qrTailscale: await qr(APP_TAILSCALE), qrImmich: await qr(APP_IMMICH) });
  if (DEMO) { demoFotos = 0; return { ok: true, direccion: 'https://mi-nube.ejemplo.ts.net:2284', tunel: 'tailscale', desde: Date.now(), ...(await qrs('https://mi-nube.ejemplo.ts.net:2284')) }; }
  const e = c.leerEstado();
  let direccion = null, tunel = null, error = null;
  if (existente()) {
    // la app Immich entra por la dirección https de Tailscale (por la http://100.x:2283 del Docker se rompen las subidas)
    tunel = 'tailscale';
    let t = await tsExistente.leerTailscale(e.puerto);
    if (t.conectado && !t.direccion) {
      const r = await tsExistente.activar(e.puerto);
      if (r.ok) t = { ...t, direccion: r.direccion }; else error = r.error;
    } else if (!t.conectado) error = t.error || 'Tailscale no está conectado en este ordenador.';
    direccion = t.direccion || null;
  } else {
    const f = await datosFinal();
    direccion = f.direcciones[0] || f.direccion || null;
    tunel = f.principal === 'wireguard' ? 'wireguard' : null;   // con Tailscale (Funnel) la dirección es pública: el móvil no necesita app
  }
  return { ok: !!direccion, direccion, tunel, error: direccion ? null : error || 'Tu nube no tiene todavía una dirección para el móvil.', desde: Date.now(), ...(await qrs(direccion)) };
});
ipcMain.handle('movilComprobar', async (_e, { paso } = {}) => {
  if (DEMO) {
    if (paso === 'fotos') { demoFotos += 7; return { ok: true, fotos: 1234 + demoFotos }; }
    return { ok: true, detalle: paso === 'tailscale' ? 'iphone conectado' : 'iPhone · entró hace un momento' };
  }
  const e = c.leerEstado();
  if (paso === 'tailscale') {
    const r = await tsExistente.movilesTailscale();
    if (!r.ok) return r;
    const on = r.moviles.filter((x) => x.enLinea), ios = on.filter((x) => /ios/i.test(x.sistema));
    const vistos = (ios.length ? ios : on).map((x) => x.nombre);
    if (vistos.length) return { ok: true, detalle: `${vistos.join(', ')} conectado a tu red privada` };
    return { ok: false, detalle: r.moviles.length ? `${r.moviles.map((x) => x.nombre).join(', ')} está en tu red, pero con Tailscale apagado: ábrelo en el iPhone y actívalo.` : 'Todavía no aparece ningún móvil en tu red privada.' };
  }
  const puerto = await puertoApi();
  if (paso === 'sesion') {
    const l = (await tsExistente.moviles(puerto, e.apiKey)).sort((a, b) => String(b.ultima).localeCompare(String(a.ultima)));
    if (!l.length) return { ok: false, detalle: 'Todavía no ha entrado ningún móvil con tu cuenta.' };
    const hora = new Date(l[0].ultima).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    return { ok: true, detalle: `${/ios/i.test(l[0].sistema) ? 'iPhone' : l[0].nombre} (${l[0].nombre}) con tu cuenta · última vez ${hora}` };
  }
  if (paso === 'fotos') {
    const n = await c.contarFotos(puerto, e.apiKey);
    return n == null ? { ok: false, error: 'Tu nube no responde ahora mismo.' } : { ok: true, fotos: n };
  }
  return { ok: false, error: 'Paso desconocido.' };
});

ipcMain.handle('estado', async () => {
  const e = c.leerEstado();
  const api = DEMO ? null : await puertoApi();
  const encendido = DEMO ? true : !!api && await c.immichResponde(api);
  let libreGB = null;
  if (enServidor() && !DEMO) libreGB = await servidor.libreGB();
  else if (existente()) {   // la carpeta de la nube que ya tenías no es nuestra: el espacio lo dice la propia nube
    const r = encendido ? await c.peticion(api, 'GET', '/api/server/storage', null, `key:${e.apiKey}`) : null;
    if (r?.json?.diskAvailableRaw != null) libreGB = Math.floor(r.json.diskAvailableRaw / 2 ** 30);
  }
  else try { const s = fs.statfsSync(e.carpeta); libreGB = Math.floor((s.bavail * s.bsize) / 2 ** 30); } catch { /* sin dato */ }
  const fotos = DEMO ? 1234 : encendido ? await c.contarFotos(api, e.apiKey) : null;
  const f = await datosFinal();
  // nube que ya tenías, apagada: ¿es Docker Desktop? (el panel ofrece arrancarlo)
  let docker = !encendido && existente() && !DEMO ? (await dockerDesktop.diagnostico()).docker : null;
  // montaje rancio del disco de fotos: se arregla solo (reiniciar Docker Desktop), como mucho cada 15 min
  if (docker === 'montaje-rancio' && Date.now() - ultimoArreglo > 15 * 60e3) {
    ultimoArreglo = Date.now();
    c.log('nube existente: montaje rancio del disco de fotos en Docker Desktop: se reinicia solo');
    dockerDesktop.arrancar(async () => c.immichResponde(await puertoApi()), (t) => enviar('docker', t)).then((r) => c.log('arreglo del montaje:', JSON.stringify(r)));
  }
  if (docker === 'montaje-rancio' && Date.now() - ultimoArreglo < 15 * 60e3) docker = 'arreglando';
  return { encendido, docker, direccion: f.direccion, local: f.local, libreGB, fotos, servidor: enServidor(), existente: existente(), primera: primeraCopia(fotos) };
});

let ultimoArreglo = 0;
ipcMain.handle('arrancarDocker', async () => {
  if (!existente() || DEMO) return { ok: false, error: 'Solo para la nube que ya tenías en Docker Desktop.' };
  const r = await dockerDesktop.arrancar(async () => c.immichResponde(await puertoApi()), (t) => enviar('docker', t));
  c.log('arrancar Docker Desktop:', JSON.stringify(r));
  return r;
});

// La primera copia del iPhone (todo el carrete) tarda horas: el programa recuerda cuántas hay que subir («Total» en la
// app) y avisa con cuántas faltan, y si se ha cortado (media hora sin entrar nada).
const PARADA_MS = 30 * 60 * 1000;
function primeraCopia(fotos) {
  const p = c.leerEstado().primeraCopia;
  if (!p?.total) return null;
  if (p.hecha) return { hecha: true, total: p.total };
  if (fotos == null) return null;
  const ahora = Date.now();
  if (fotos !== p.ultimaCuenta) { p.ultimaCuenta = fotos; p.ultimoCambio = ahora; }
  if (fotos >= p.total) p.hecha = ahora;
  c.guardarEstado({ primeraCopia: p });
  if (p.hecha) return { hecha: true, total: p.total };
  return { total: p.total, subidas: fotos, faltan: p.total - fotos, parada: ahora - (p.ultimoCambio || ahora) > PARADA_MS };
}
// ---------- «Traer mis fotos de iCloud» (camino oficial: iCloud para Windows, o la copia de privacy.apple.com) ----------
// NubeLocal no pide nunca la contraseña de Apple: la pone el usuario en la app de Apple o en la web de Apple.
const icloudOpc = () => ({ puerto: puertoApi, clave: () => c.leerEstado().apiKey, indice: path.join(DATOS, 'icloud-indice.json') });
const icloudActivo = () => { const w = c.leerEstado().icloudWin; return !DEMO && process.platform === 'win32' && !!(w?.vigilar || w?.zip); };
function icloudArrancar() {
  const w = c.leerEstado().icloudWin;
  if (!icloudActivo() || !c.leerEstado().apiKey) return;
  icloudWin.iniciar({ ...icloudOpc(), vigilar: w.vigilar || null, zip: w.zip || null });
}
// Con la nube que ya tenías no hay servicio nuestro al entrar en Windows: si se están trayendo fotos de iCloud, se
// añade (HKCU\…\Run, como en la instalación) para que la importación siga en la bandeja aunque se cierre el panel.
function icloudAlEntrar() {
  if (!existente() || PRUEBA || process.platform !== 'win32') return;
  require('child_process').execFile('reg.exe', ['add', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', c.marca.producto, '/t', 'REG_SZ', '/d', c.comandoPropio('--servicio'), '/f'],
    { windowsHide: true }, (e) => c.log('icloud: arranque al entrar en Windows', e ? `NO: ${e.message}` : 'puesto'));
}
ipcMain.handle('icloudComprobar', async (_e, { paso } = {}) => {
  if (DEMO) return { ok: true, detalle: 'demo' };
  if (paso === 'instalado') {
    const r = await icloudWin.instalado();
    return r.ok ? { ok: true, detalle: `iCloud para Windows ${r.version} instalado` } : { ok: false, detalle: 'Todavía no está instalado.' };
  }
  if (paso === 'sesion') {
    if (!(await icloudWin.instalado()).ok) return { ok: false, detalle: 'Primero instala iCloud para Windows.' };
    return (await icloudWin.enMarcha()) ? { ok: true, detalle: 'iCloud para Windows está abierto' } : { ok: false, detalle: 'Abre iCloud para Windows e inicia sesión.' };
  }
  if (paso === 'carpeta') {
    const carpeta = icloudWin.carpetaFotos();
    if (!carpeta) return { ok: false, detalle: 'Todavía no aparece la carpeta de Fotos en iCloud en este PC.' };
    const l = await icloudWin.listar(carpeta);
    if (!l?.length) return { ok: false, detalle: `Carpeta encontrada (${carpeta}), esperando a que iCloud ponga tus fotos…` };
    const nube = l.filter((x) => x.enNube).length;
    return { ok: true, carpeta, total: l.length, detalle: `${l.length.toLocaleString('es-ES')} fotos y vídeos en ${carpeta}` + (nube ? ` (${nube.toLocaleString('es-ES')} aún solo en iCloud: NubeLocal las baja de una en una)` : '') };
  }
  return { ok: false, error: 'Paso desconocido.' };
});
ipcMain.handle('icloudTienda', () => { shell.openExternal(icloudWin.TIENDA); return { ok: true }; });
ipcMain.handle('icloudAbrir', () => icloudWin.abrirApp());
ipcMain.handle('icloudPrivacidad', () => { shell.openExternal('https://privacy.apple.com/'); return { ok: true }; });
ipcMain.handle('icloudEmpezar', () => {
  if (DEMO) return { ok: false, error: 'En la demo no se importa nada.' };
  const carpeta = icloudWin.carpetaFotos();
  if (!carpeta) return { ok: false, error: 'No encuentro la carpeta de Fotos en iCloud. Activa Fotos en iCloud en la app de Apple.' };
  const e = c.leerEstado();
  c.guardarEstado({ icloudWin: { ...(e.icloudWin || {}), vigilar: carpeta } });
  icloudArrancar(); icloudWin.iniciar.ahora?.(); icloudAlEntrar();
  return { ok: true, carpeta };
});
ipcMain.handle('icloudZips', async () => {
  if (DEMO) return { ok: false, error: 'En la demo no se importa nada.' };
  const r = await dialog.showOpenDialog(ventana, { title: 'Los .zip de tu copia de Apple', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Copia de Apple', extensions: ['zip'] }] });
  if (r.canceled || !r.filePaths.length) return { ok: false, cancelado: true };
  // se descomprimen junto al primer zip (el usuario los bajó donde tiene sitio) y se borran al subir cada foto
  const destino = path.join(path.dirname(r.filePaths[0]), 'NubeLocal-copia-de-Apple');
  const d = await icloudWin.descomprimir(r.filePaths, destino);
  if (!d.ok) return d;
  const e = c.leerEstado();
  c.guardarEstado({ icloudWin: { ...(e.icloudWin || {}), zip: destino } });
  icloudArrancar(); icloudWin.iniciar.ahora?.(); icloudAlEntrar();
  return { ok: true, zips: r.filePaths.length };
});
ipcMain.handle('icloudEstado', () => ({ ...icloudWin.estado(), ...(c.leerEstado().icloudWin || {}) }));
ipcMain.handle('movilTotal', (_e, total) => {
  const n = Math.floor(Number(String(total).replace(/\D/g, '')));
  if (!(n > 0 && n < 10_000_000)) return { ok: false, error: 'Escribe el número que pone en «Total» en la app Immich.' };
  c.guardarEstado({ primeraCopia: { total: n, desde: Date.now(), ultimoCambio: Date.now() } });
  return { ok: true };
});

ipcMain.handle('importarCable', async () => {
  const e = c.leerEstado();
  const motor = DEMO ? motorEquipo : m();
  if (existente()) return { ok: false, error: 'Con una nube que ya tenías, sube las fotos antiguas desde Immich (botón Subir) o deja que el iPhone las copie solo.' };
  if (enServidor() && !DEMO) return { ok: false, error: 'Con tu nube en un servidor, sube las fotos antiguas desde «Abrir mis fotos» (botón Subir) o deja que el iPhone las copie solo.' };
  if (!motor.importarCable) return { ok: false, error: 'En Mac, importa con la app Fotos o Captura de Imagen (pronto, automático).' };
  const destino = path.join(e.carpeta, 'Importado del iPhone');
  const r = await motor.importarCable(destino, (d) => enviar('importar', d));
  if (!r.ok) return r;
  enviar('importar', { mensaje: 'Añadiendo las fotos a tu nube', porcentaje: 95 });
  const s = DEMO ? { ok: true } : await c.escanearImportado(e.puerto, e.apiKey, e.usuarioId);
  enviar('importar', { mensaje: s.ok ? 'Hecho' : s.error, porcentaje: 100 });
  return { ok: s.ok, copiadas: r.carpetas, error: s.error };
});

// «Ver mis fotos»: el visor propio (src/visor.js), tras confirmar que eres tú con la verificación en dos pasos
const verFotos = () => (DEMO ? { ok: false, error: 'El visor de fotos necesita una nube instalada (no funciona en la demo).' }
  : visor.abrir({ puertoApi, verificar: () => ventanaPuerta('panel'), icono: path.join(__dirname, 'ui', 'icono.png') }));
ipcMain.handle('verFotos', verFotos);
ipcMain.handle('fotos:control', (_e, accion) => visor.controles(accion));
ipcMain.handle('abrir', (_e, url) => (/^https?:\/\//.test(url) ? shell.openExternal(url) : null));
ipcMain.handle('copiar', (_e, t) => clipboard.writeText(String(t)));
ipcMain.handle('detalles', () => c.detalles());
ipcMain.handle('minimizar', () => ventana?.minimize());
ipcMain.handle('cerrar', () => {
  // Recién instalado: al cerrar el asistente queda el icono de la bandeja manteniendo la nube encendida
  // (en un servidor no hace falta: allí la nube vive sola, encendida con el servidor)
  // (con una nube existente no: su motor no es nuestro, ni se arranca ni se apaga)
  // (con una nube existente, solo si se están trayendo fotos de iCloud: la importación sigue en la bandeja)
  if (!SERVICIO && !DEMO && !PRUEBA && ((c.leerEstado().instalado && !enServidor() && !existente()) || (existente() && icloudActivo()))) {
    app.releaseSingleInstanceLock();   // antes de lanzar el servicio: si no, el nuevo proceso se cerraría solo
    if (!existente()) motorEquipo.pararRele?.();   // el relé de WireGuard pasa al servicio (suelta el puerto)
    require('child_process').spawn(c.lanzador.exe, [...c.lanzador.args, '--servicio'], { detached: true, stdio: 'ignore' }).unref();
  }
  ventana?.close();
});

// ---------- modo servicio: bandeja + nube encendida ----------
// Nube que ya tenías + fotos de iCloud: solo la bandeja y el importador (el motor de la nube no es nuestro)
function servicioIcloud() {
  icloudArrancar();
  const icono = nativeImage.createFromPath(path.join(__dirname, 'ui', 'icono.png')).resize({ width: 16, height: 16 });
  bandeja = new Tray(icono);
  bandeja.setToolTip(`${c.marca.producto}: trayendo tus fotos de iCloud a tu nube`);
  bandeja.setContextMenu(Menu.buildFromTemplate([
    { label: `Abrir ${c.marca.producto}`, click: () => (ventana ? ventana.show() : crearVentana()) },
    { label: 'Ver mis fotos', click: () => verFotos() },
    { type: 'separator' },
    { label: 'Salir', click: () => app.exit(0) },
  ]));
  bandeja.on('click', () => (ventana ? ventana.show() : crearVentana()));
}
let bandeja = null;
function modoServicio() {
  if (existente() && icloudActivo()) return servicioIcloud();
  if (enServidor() || existente()) return app.quit();   // nube existente: no hay motor nuestro que mantener; por si quedó en el arranque de una instalación anterior en este equipo
  const motor = motorEquipo;
  const vigilar = () => {
    const g = motor.arrancarServicio();
    // En Windows el guardián debe seguir vivo (si muere, WSL apaga la nube): se relanza. En Mac «colima start» acaba solo.
    if (motor.plataforma === 'win') g?.once?.('exit', () => setTimeout(vigilar, 10000));
  };
  vigilar();
  // WireGuard en Windows: relé hacia WSL y puerto del router renovado (reintenta cada minuto si el puerto estaba ocupado)
  motor.mantenerAcceso?.();
  setInterval(() => motor.mantenerAcceso?.(), 60000);
  // vigilante de Immich (solo Windows): cada 2 min, la primera pasada a los 90 s; ver motor/salud.js
  if (motor.plataforma === 'win') {
    let vigilante = null;
    const pasadaSalud = () => {
      const e = c.leerEstado();
      if (!e.instalado || !e.carpeta) return;
      if (e.actualizandoNube || actualizar.ocupado()) return;   // actualización en curso: no se toca nada
      vigilante ||= salud.crearVigilante({ ejecutar: motor.sh, avisar: actualizar.avisar, log: c.log, carpeta: motor.carpetaMotor(), biblioteca: path.join(e.carpeta, 'Fotos'),
        vhdx: path.join(motor.carpetaMotor(), 'Sistema', 'ext4.vhdx'), puerto: e.puerto,
        carpetaLinux: motor.rutaCopias().replace(/\/Sistema\/copias$/, ''), arrancarServicio: () => motor.arrancarServicio() });
      return vigilante.pasada();
    };
    setTimeout(pasadaSalud, 90000);
    setInterval(pasadaSalud, 2 * 60000);
  }
  const icono = nativeImage.createFromPath(path.join(__dirname, 'ui', 'icono.png')).resize({ width: 16, height: 16 });
  bandeja = new Tray(icono);
  bandeja.setToolTip(`${c.marca.producto}: tu nube está encendida`);
  bandeja.setContextMenu(Menu.buildFromTemplate([
    { label: `Abrir ${c.marca.producto}`, click: () => (ventana ? ventana.show() : crearVentana()) },
    { label: 'Ver mis fotos', click: () => verFotos() },
    { type: 'separator' },
    { label: 'Apagar la nube y salir', click: async () => { await motor.pararServicio?.(); app.exit(0); } },
  ]));
  bandeja.on('click', () => (ventana ? ventana.show() : crearVentana()));

  // actualizaciones: la versión nueva confirma que ha arrancado (si no, el vigilante vuelve a la anterior); luego,
  // al minuto y cada 6 h: primero Immich (a la versión fijada de este programa) y después el propio programa
  autoactualizar.marcarArranque();
  const ciclo = async () => {
    await actualizar.revisar(motor);
    const r = await autoactualizar.revisar({ puedeInstalar: () => !ventana?.isVisible() && !actualizar.ocupado() });
    if (r.saliendo) { c.log('se cierra para actualizarse'); app.exit(0); }
  };
  setTimeout(ciclo, Number(process.env.NUBE_ACTUALIZAR_ESPERA) || 60000);
  setInterval(ciclo, 6 * 3600 * 1000);
}

app.on('second-instance', () => { if (ventana) { ventana.show(); ventana.focus(); } else crearVentana(); });
app.whenReady().then(() => {
  if (process.env.NUBE_TEMA) require('electron').nativeTheme.themeSource = process.env.NUBE_TEMA;   // capturas: light/dark
  c.log('inicio', argv.join(' '), DEMO ? '(demo)' : '', PRUEBA ? '(prueba)' : '');
  if (!DEMO) c.migrarSecretos();   // estado.json de antes: sus claves pasan a ir cifradas (sin perder ninguna)
  if (SERVICIO) modoServicio();
  else {
    if (!DEMO && c.leerEstado().instalado && !enServidor() && !existente()) motorEquipo.arrancarServicio?.();
    crearVentana();
    icloudArrancar();   // lo que traiga iCloud (o la copia de Apple) se sigue subiendo solo
  }
});
// En modo servicio, cerrar la ventana no apaga nada: sigue en la bandeja.
app.on('window-all-closed', () => { if (!SERVICIO) app.quit(); });
