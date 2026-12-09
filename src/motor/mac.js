// Mac: Colima (MIT) + Lima (Apache-2.0) con la máquina virtual de Apple (vz) y Docker Engine dentro.
// Sin Docker Desktop. Los binarios viajan en la app (recursos/mac/bin: colima, limactl, docker, docker-compose y
// share/lima); ver docs/MAC.md. SIN PROBAR en un Mac real todavía: este archivo está escrito para la prueba en Mac.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const c = require('./comun');

const { marca } = c;
const PERFIL = marca.perfilColima;
const RAIZ = path.join(os.homedir(), 'Library', 'Application Support', marca.id, 'nube');  // compose, .env, bienvenida
// empaquetado: Contents/Resources/mac/bin; en desarrollo (electron .): recursos/mac/bin del proyecto
const BIN = () => path.join(process.defaultApp || !process.resourcesPath ? path.join(__dirname, '..', '..', 'recursos') : process.resourcesPath, 'mac', 'bin');

function entorno() {
  const bin = BIN();
  return {
    ...process.env,
    PATH: `${bin}:/usr/bin:/bin:/usr/sbin:/sbin`,
    LIMA_SHARE_DIR: path.join(bin, '..', 'share', 'lima'),
    DOCKER_HOST: `unix://${path.join(os.homedir(), '.colima', PERFIL, 'docker.sock')}`,
    DOCKER_CONFIG: path.join(RAIZ, '.docker'),           // compose como plugin: docker-compose del paquete
  };
}

function ejecutar(exe, args, segundos = 120, opciones = {}) {
  return new Promise((resolve) => {
    let salida = '';
    const p = spawn(exe, args, { env: entorno(), ...opciones });
    const t = setTimeout(() => { salida += `\n[sin terminar en ${segundos} s]`; p.kill(); }, segundos * 1000);
    const dato = (d) => { salida += d; opciones.alDato?.(String(d)); };
    p.stdout?.on('data', dato); p.stderr?.on('data', dato);
    p.on('error', (e) => { clearTimeout(t); resolve({ codigo: 127, salida: e.message }); });
    p.on('close', (codigo) => { clearTimeout(t); resolve({ codigo: codigo ?? 1, salida: salida.trim() }); });
  });
}

const colima = (args, s, o) => ejecutar(path.join(BIN(), 'colima'), ['-p', PERFIL, ...args], s, o);
const docker = (args, s = 120, o) => ejecutar(path.join(BIN(), 'docker'), args, s, o);
const compose = (args, s = 600, o) => ejecutar(path.join(BIN(), 'docker-compose'), ['--project-directory', RAIZ, '-f', path.join(RAIZ, 'docker-compose.yml'), ...args], s, o);

async function escribir(relativo, contenido) {
  const destino = path.join(RAIZ, relativo);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  // .env y puerta.env llevan contraseñas (base de datos, puerta, correo): solo para este usuario
  const secreto = path.basename(relativo).endsWith('.env');
  fs.writeFileSync(destino, contenido, secreto ? { mode: 0o600 } : undefined);
  if (secreto) fs.chmodSync(destino, 0o600);   // el modo solo cuenta al crear: si ya existía, se corrige
}

// docker-compose.yml con lo guardado (instalar y actualizar.js)
async function escribirCompose() {
  const { carpeta, puerto, equipo } = c.leerEstado();
  await escribir('docker-compose.yml', c.compose({ fotos: path.join(carpeta, 'Fotos'), importado: path.join(carpeta, 'Importado del iPhone'), puerto, equipo }));
}

function libreGB(ruta) {
  try { const s = fs.statfsSync(ruta); return Math.floor((s.bavail * s.bsize) / 2 ** 30); } catch { return null; }
}

async function comprobar() {
  const items = [];
  const version = (await ejecutar('/usr/bin/sw_vers', ['-productVersion'], 10)).salida;
  const mayor = Number(version.split('.')[0]) || 0;
  items.push({ id: 'macos', titulo: 'Versión de macOS', ok: mayor >= 13, detalle: mayor >= 13 ? `macOS ${version}` : `Hace falta macOS 13 Ventura o posterior (tienes ${version})` });
  const gb = Math.round(os.totalmem() / 2 ** 30);
  items.push({ id: 'memoria', titulo: 'Memoria', ok: gb >= 8, aviso: gb < 16,
    detalle: gb >= 16 ? `${gb} GB` : gb >= 8 ? `${gb} GB: funcionará, pero irá más lento` : `${gb} GB: hacen falta al menos 8 GB` });
  // Apple Silicon: la app es de su procesador; si va por Rosetta (app de Intel en un Mac M) no habría máquina virtual
  const rosetta = (await ejecutar('/usr/sbin/sysctl', ['-n', 'sysctl.proc_translated'], 10)).salida.trim() === '1';
  items.push({ id: 'procesador', titulo: 'Procesador', ok: !rosetta,
    detalle: rosetta ? 'Has instalado la versión para Intel en un Mac con Apple Silicon: descarga la de Apple Silicon' : process.arch === 'arm64' ? 'Apple Silicon' : 'Intel' });
  // la máquina ligera necesita el hipervisor de Apple. Intel: kern.hv_support. Apple Silicon (sin ese dato en algunas
  // versiones): siempre lo tiene, salvo si el propio macOS corre dentro de otra máquina virtual (kern.hv_vmm_present)
  const sysctl = async (n) => (await ejecutar('/usr/sbin/sysctl', ['-n', n], 10)).salida.trim();
  let hv = await sysctl('kern.hv_support');
  if (!/^[01]$/.test(hv) && process.arch === 'arm64') hv = (await sysctl('kern.hv_vmm_present')) === '1' ? '0' : '1';
  items.push({ id: 'virtualizacion', titulo: 'Virtualización', ok: hv !== '0', aviso: hv !== '1',
    detalle: hv === '1' ? 'Disponible' : hv === '0' ? 'Este Mac no permite máquinas virtuales (¿es un Mac virtualizado?)' : 'No he podido comprobarla' });
  const binarios = ['colima', 'lima', 'limactl', 'docker', 'docker-compose'].filter((b) => !fs.existsSync(path.join(BIN(), b)));
  if (binarios.length) items.push({ id: 'paquete', titulo: 'Programa completo', ok: false, detalle: `Faltan piezas del programa (${binarios.join(', ')}): vuelve a descargar NubeLocal` });
  const ubicaciones = [{ ruta: path.join(os.homedir(), 'Pictures', marca.producto), nombre: 'Este Mac', libreGB: libreGB(os.homedir()), recomendada: true }];
  for (const v of fs.existsSync('/Volumes') ? fs.readdirSync('/Volumes') : []) {
    const raiz = path.join('/Volumes', v);
    const libre = libreGB(raiz);
    if (libre && libre >= 5 && !fs.realpathSync(raiz).startsWith('/System') && fs.realpathSync(raiz) !== '/') {
      ubicaciones.push({ ruta: path.join(raiz, marca.producto), nombre: v, libreGB: libre, recomendada: false, externo: true,
        aviso: 'Disco externo: si se desconecta, tu nube deja de ver las fotos hasta que vuelvas a conectarlo.' });
    }
  }
  // la máquina ligera (en ~/.colima), Immich y su base de datos ocupan unos 6 GB en el disco del Mac, aunque las
  // fotos vayan a un disco externo
  const mas = ubicaciones[0].libreGB || 0;
  items.push({ id: 'espacio', titulo: 'Espacio libre', ok: mas >= 10, aviso: mas < 30,
    detalle: mas >= 10 ? `${mas} GB libres en este Mac` : `${mas} GB libres en este Mac: hacen falta al menos 10 GB (aunque las fotos vayan a un disco externo). Libera espacio.` });
  return { ok: items.every((i) => i.ok), items, ubicaciones };
}

async function instalar({ carpeta, emitir }) {
  const pasos = [
    { id: 'motor', titulo: 'Preparando el Mac' },
    { id: 'immich', titulo: 'Descargando tu nube (unos 2 GB)' },
    { id: 'encender', titulo: 'Encendiendo tu nube' },
    { id: 'arranque', titulo: 'Arranque automático' },
  ];
  const est = Object.fromEntries(pasos.map((p) => [p.id, { estado: 'pendiente', detalle: '' }]));
  const avisar = (id, e, detalle = '', porcentaje = 0) => { est[id] = { estado: e, detalle }; emitir({ pasos: pasos.map((p) => ({ ...p, ...est[p.id] })), porcentaje, mensaje: detalle }); };
  const fallo = (id, error, tecnico = '') => { c.log('ERROR', id, tecnico.slice(-800)); avisar(id, 'error', error); return { ok: false, error }; };

  const guardado = c.leerEstado();
  carpeta = carpeta || guardado.carpeta;
  const fotos = path.join(carpeta, 'Fotos');
  const importado = path.join(carpeta, 'Importado del iPhone');
  for (const d of [fotos, importado, RAIZ]) fs.mkdirSync(d, { recursive: true });
  const puerto = guardado.puerto || await c.puertoLibre(marca.puerto);
  c.guardarEstado({ carpeta, puerto });

  avisar('motor', 'activo', 'Creando la máquina ligera (la primera vez, unos minutos)', 5);
  // carpeta de fotos montada en la VM (además de la carpeta personal, que Colima monta por defecto)
  const montajes = carpeta.startsWith(os.homedir()) ? [] : ['--mount', `${carpeta}:w`];
  // memoria de la máquina según el Mac: con 8 GB, 6 para la máquina dejaría al Mac sin aire
  const ramGB = Math.round(os.totalmem() / 2 ** 30);
  const memoria = ramGB >= 16 ? 6 : 4;
  const cpus = Math.max(2, Math.min(4, os.cpus().length - 1));
  let r = await colima(['start', '--vm-type', 'vz', '--mount-type', 'virtiofs', '--cpu', String(cpus), '--memory', String(memoria), '--disk', '60', ...montajes], 1800);
  if (r.codigo) {
    if (/virtualization is not (available|supported)|not supported on this|VZErrorDomain|hypervisor/i.test(r.salida)) {
      return fallo('motor', 'Este Mac no deja crear la máquina ligera (virtualización no disponible).', r.salida);
    }
    return fallo('motor', 'No se pudo preparar el Mac.', r.salida);
  }
  avisar('motor', 'hecho', 'Listo', 20);

  avisar('immich', 'activo', 'Descargando', 22);
  const equipo = guardado.equipo || c.nombreEquipo();
  c.guardarEstado({ equipo });
  c.fijarImmichSiNueva(guardado);   // Immich fijado a la versión que trae este programa (versiones.js)
  await escribirCompose();
  await require('./acceso').escribirArchivos(module.exports);   // el contenedor de Tailscale arranca con acceso/ts/ts-respaldo.sh
  if (!fs.existsSync(path.join(RAIZ, '.env'))) await escribir('.env', c.env(Intl.DateTimeFormat().resolvedOptions().timeZone));
  await escribir('puerta.env', c.puertaEnv());          // la puerta: verificación en dos pasos
  await escribir('puerta/puerta.js', c.programaPuerta());
  let n = 0;
  // un corte de red a mitad (o el registro de imágenes saturado) no para la instalación: se reintenta
  // hasta 3 veces y cada intento sigue donde iba el anterior
  const bajar = () => compose(['pull', 'immich-server', 'immich-machine-learning', 'redis', 'database', 'puerta'], 3600, {
    alDato: (t) => { n += (t.match(/Pulled/g) || []).length; avisar('immich', 'activo', 'Descargando', Math.min(70, 24 + n * 10)); },
  });
  r = await bajar();
  for (let intento = 2; r.codigo && intento <= 3; intento++) {
    c.log('descarga: reintento', intento, r.salida.slice(-300));
    await new Promise((listo) => setTimeout(listo, 10000));
    r = await bajar();
  }
  if (r.codigo) return fallo('immich', 'No se pudo descargar tu nube. ¿Tienes internet?', r.salida);
  avisar('immich', 'hecho', 'Descargado', 72);

  avisar('encender', 'activo', 'La primera vez tarda un par de minutos', 75);
  r = await compose(['up', '-d', '--remove-orphans'], 900);
  if (r.codigo) return fallo('encender', 'No se pudo encender tu nube.', r.salida);
  if (!(await c.esperar(() => c.immichResponde(puerto), 600, 4000))) return fallo('encender', 'Tu nube no responde.');
  avisar('encender', 'hecho', 'En marcha', 92);

  avisar('arranque', 'activo', '', 94);
  const plist = path.join(os.homedir(), 'Library', 'LaunchAgents', `es.assetlab.${marca.id}.plist`);
  fs.mkdirSync(path.dirname(plist), { recursive: true });
  fs.writeFileSync(plist, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>es.assetlab.${marca.id}</string>
<key>ProgramArguments</key><array>${[c.lanzador.exe, ...c.lanzador.args, '--servicio'].map((a) => `<string>${a}</string>`).join('')}</array>
<key>RunAtLoad</key><true/>
</dict></plist>`);
  avisar('arranque', 'hecho', 'Listo', 100);
  c.guardarEstado({ instalado: true, pendienteReinicio: false });
  return { ok: true, puerto };
}

function arrancarServicio() {
  // colima start es idempotente; los contenedores vuelven solos (restart: always)
  return spawn(path.join(BIN(), 'colima'), ['-p', PERFIL, 'start'], { env: entorno(), stdio: 'ignore' });
}
function pararServicio() { spawn(path.join(BIN(), 'colima'), ['-p', PERFIL, 'stop'], { env: entorno(), stdio: 'ignore' }); }

function ipCasa() {
  for (const lista of Object.values(os.networkInterfaces())) {
    for (const i of lista || []) if (i.family === 'IPv4' && !i.internal && /^(192\.168\.|10\.)/.test(i.address)) return i.address;
  }
  return null;
}

module.exports = {
  plataforma: 'mac', comprobar, instalar, docker, compose, escribir, escribirCompose, arrancarServicio, pararServicio, ipCasa,
  sh: (orden, s) => ejecutar('/bin/sh', ['-c', orden], s), raiz: RAIZ, rutaCopias: () => path.join(RAIZ, 'copias'),   // actualizar.js
  reiniciarEquipo: async () => {},
};
