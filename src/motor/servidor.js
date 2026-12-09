// Motor «Tu servidor privado»: instala la nube en un servidor Linux del cliente (en casa o un VPS) por SSH, desde
// este ordenador. El cliente solo pone dirección, usuario y contraseña (o su archivo de clave): el programa instala
// Docker si falta, Immich, el arranque automático y, si quiere, el acceso desde fuera con Tailscale.
// Mismo contrato que windows.js / mac.js (docker, compose, escribir…), así comun.js y las pantallas no cambian.
// Pendiente (próximamente): Windows Server y NAS (Synology, UGREEN, QNAP): se detectan y se avisa, no se instala.
const net = require('net');
const crypto = require('crypto');
const { Client, utils } = require('ssh2');
const c = require('./comun');
const acceso = require('./acceso');

const { marca } = c;
const RAIZ = '/opt/nubelocal';                                      // compose, .env y bienvenida en el servidor
const comillas = (t) => `'${String(t).replace(/'/g, `'\\''`)}'`;
// Distros que sabe instalar el script oficial de Docker (get.docker.com)
const DISTROS_DOCKER = ['ubuntu', 'debian', 'raspbian', 'centos', 'fedora', 'rhel', 'rocky', 'almalinux', 'sles', 'opensuse-leap'];

// ---------- conexión ----------
// datos: { host, puertoSsh, usuario, clave?, archivoClave?(texto de la clave privada), frase? }
let cliente = null, datosConexion = null, prefijoRoot = null, tunel = null;

function mensajeError(e, d) {
  const t = String(e?.message || e);
  if (/ENOTFOUND|EAI_AGAIN/.test(t)) return `No encuentro el servidor «${d.host}». Revisa la dirección.`;
  if (/ECONNREFUSED/.test(t)) return `El servidor no acepta conexiones en el puerto ${d.puertoSsh || 22}. ¿Es el puerto SSH correcto?`;
  if (/ETIMEDOUT|Timed out|EHOSTUNREACH|ENETUNREACH/.test(t)) return 'El servidor no responde. Comprueba la dirección y que esté encendido.';
  if (/authentication methods failed/i.test(t)) return 'El usuario o la contraseña (o la clave) no son correctos.';
  if (/huella|host key/i.test(t)) return t;
  if (/passphrase|Encrypted private/i.test(t)) return 'El archivo de clave tiene contraseña: escríbela en «Contraseña».';
  if (/Cannot parse privateKey|Unsupported key/i.test(t)) return 'Ese archivo no parece una clave SSH privada.';
  return `No se pudo conectar con el servidor: ${t}`;
}

function conectar(d) {
  return new Promise((resolve, reject) => {
    const cl = new Client();
    const guardada = c.leerEstado().servidor;
    let huella = null;
    cl.once('ready', () => resolve({ cl, huella }))
      // «on» y no «once»: ssh2 puede emitir otro error después (p. ej. al reiniciarse el servidor) y sin oyente
      // tumbaría el programa. La conexión caída se olvida para que la siguiente orden reconecte
      .on('error', (e) => { reject(new Error(mensajeError(e, d))); if (cliente === cl) cliente = null; })
      .on('close', () => { if (cliente === cl) cliente = null; })
      .connect({
        host: d.host.trim(), port: Number(d.puertoSsh) || 22, username: d.usuario.trim(),
        ...(d.archivoClave ? { privateKey: d.archivoClave, passphrase: d.frase || d.clave || undefined } : {}),
        ...(d.clave ? { password: d.clave } : {}),
        tryKeyboard: true, readyTimeout: 25000, keepaliveInterval: 15000, keepaliveCountMax: 6,
        // Primera vez: se apunta la huella del servidor; después, si cambia, no se conecta (posible suplantación)
        hostVerifier: (clave) => {
          huella = crypto.createHash('sha256').update(clave).digest('base64');
          const conocida = guardada?.host === d.host.trim() && guardada?.huella;
          if (conocida && conocida !== huella) {
            setImmediate(() => reject(new Error('La huella del servidor ha cambiado desde la última vez. Por seguridad no seguimos: si has reinstalado el servidor, vuelve a instalar desde el principio.')));
            return false;
          }
          return true;
        },
      });
    // servidores que piden la contraseña como «keyboard-interactive» (muy habitual en VPS)
    cl.on('keyboard-interactive', (_n, _i, _l, preguntas, fin) => fin(preguntas.map(() => d.clave || '')));
  });
}

async function asegurarConexion(d) {
  if (cliente && datosConexion === d) return cliente;
  cerrar();
  const { cl, huella } = await conectar(d);
  cliente = cl; datosConexion = d; prefijoRoot = null;
  cl.once('close', () => { if (cliente === cl) { cliente = null; tunel?.close(); tunel = null; } });
  if (huella) c.guardarEstado({ servidor: { ...(c.leerEstado().servidor || {}), host: d.host.trim(), huella } });
  return cl;
}

function cerrar() {
  tunel?.close(); tunel = null;
  try { cliente?.end(); } catch { /* ya cerrado */ }
  cliente = null;
}

// Ejecuta una orden en el servidor. Devuelve {codigo, salida} como ejecutar() en windows.js.
function remoto(orden, segundos = 120, { entrada, alDato } = {}) {
  return new Promise((resolve) => {
    if (!cliente) return resolve({ codigo: -1, salida: 'Sin conexión con el servidor' });
    cliente.exec(orden, (err, flujo) => {
      if (err) return resolve({ codigo: -1, salida: err.message });
      let salida = '';
      const reloj = setTimeout(() => { salida += '\n(tiempo agotado)'; try { flujo.close(); } catch { /* */ } }, segundos * 1000);
      const dato = (b) => { const t = b.toString('utf8'); salida += t; if (salida.length > 200000) salida = salida.slice(-100000); alDato?.(t); };
      flujo.on('data', dato); flujo.stderr.on('data', dato);
      flujo.on('close', (codigo) => { clearTimeout(reloj); resolve({ codigo: codigo ?? -1, salida }); });
      if (entrada != null) flujo.end(entrada); else flujo.end();
    });
  });
}

// Como root: root directo, sudo sin contraseña, o sudo con la contraseña del usuario por la entrada (nunca en la orden)
async function comoRoot(orden, segundos = 120, o = {}) {
  if (prefijoRoot === null) {
    if ((await remoto('id -u', 20)).salida.trim() === '0') prefijoRoot = '';
    else if ((await remoto('sudo -n true', 20)).codigo === 0) prefijoRoot = 'sudo -n ';
    else if (datosConexion?.clave && (await remoto("sudo -S -p '' true", 20, { entrada: `${datosConexion.clave}\n` })).codigo === 0) prefijoRoot = 'sudo -S -p \'\' ';
    else return { codigo: -2, salida: 'Este usuario no puede hacerse administrador (sudo).' };
  }
  const entrada = prefijoRoot.startsWith('sudo -S') ? `${datosConexion.clave}\n` : undefined;
  return remoto(`${prefijoRoot}sh -c ${comillas(orden)}`, segundos, { ...o, entrada });
}

// (si la conexión se cortó entre pasos, por ejemplo mientras el cliente inicia sesión en Tailscale, se reabre)
const docker = async (args, s = 120, o) => {
  if (!cliente && datosConexion) await asegurarConexion(datosConexion).catch((e) => c.log('servidor: reconectar', e.message));
  return comoRoot(['docker', ...args].map(comillas).join(' '), s, o);
};
const compose = (args, s = 600, o) => docker(['compose', '--project-directory', RAIZ, '-f', `${RAIZ}/docker-compose.yml`, ...args], s, o);

async function escribirRuta(destino, contenido) {
  const b64 = Buffer.from(contenido, 'utf8').toString('base64');
  const d = comillas(destino);
  // por trozos: una línea de órdenes no admite más de unos pocos KB (el programa de la puerta ocupa ~200 KB)
  const trozos = b64.match(/.{1,16000}/g) || [''];
  for (let i = 0; i < trozos.length; i++) {
    const r = await comoRoot(`${i ? '' : `mkdir -p "$(dirname ${d})" && `}echo ${trozos[i]} | base64 -d ${i ? '>>' : '>'} ${d}.nuevo`, 30);
    if (r.codigo) throw new Error(`No se pudo escribir ${destino}: ${r.salida}`);
  }
  const r = await comoRoot(`mv -f ${d}.nuevo ${d}`, 30);
  if (r.codigo) throw new Error(`No se pudo escribir ${destino}: ${r.salida}`);
}
const escribir = (relativo, contenido) => escribirRuta(`${RAIZ}/${relativo}`, contenido);

// Túnel cifrado: un puerto local de este ordenador que lleva a la nube del servidor (para crear la cuenta, ver el
// estado y abrir las fotos sin dejar Immich abierto a internet).
async function puertoApi() {
  const { puerto } = c.leerEstado();
  if (tunel && tunel.remoto === puerto && cliente) return tunel.local;
  tunel?.close(); tunel = null;
  // conexión caída (servidor reiniciado, red cortada): se vuelve a entrar con la clave propia; si no, «apagado»
  if (!cliente && !(await reconectar().catch(() => false))) return null;
  const cl = cliente;
  const srv = net.createServer((sock) => {
    cl.forwardOut('127.0.0.1', 0, '127.0.0.1', puerto, (err, flujo) => {
      if (err) return sock.destroy();
      sock.pipe(flujo).pipe(sock);
      sock.on('error', () => flujo.destroy()); flujo.on('error', () => sock.destroy());
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  tunel = { local: srv.address().port, remoto: puerto, close: () => srv.close() };
  return tunel.local;
}

// IP de red privada (casa): el iPhone puede entrar directo en el wifi. Pública (VPS): solo por el túnel o Tailscale.
const esPrivada = (h) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(h) || /\.(local|lan|home)$/i.test(h);

// ¿El servidor tiene alguna dirección pública? (IPv4 fuera de rangos privados o IPv6 global 2000::/3). Si la tiene,
// Immich solo escucha dentro del servidor aunque se haya conectado por la IP de casa
async function tienePublica() {
  const r = await remoto("ip -o addr show scope global 2>/dev/null | awk '{print $4}'", 20);
  return r.salida.split(/\s+/).map((x) => x.split('/')[0]).filter(Boolean)
    .some((a) => (a.includes(':') ? /^[23]/.test(a) : !esPrivada(a) && !a.startsWith('127.') && !a.startsWith('169.254.')));
}
const expuesto = async (host) => !esPrivada(host.trim()) || await tienePublica();

// ---------- comprobar ----------
async function comprobar(d) {
  const items = [];
  const item = (id, titulo, ok, detalle, aviso = false) => items.push({ id, titulo, ok, detalle, aviso });
  try {
    await asegurarConexion(d);
  } catch (e) {
    c.log('servidor: conexión', e.message);
    return { ok: false, items: [{ id: 'conexion', titulo: 'Conexión', ok: false, detalle: e.message }], ubicaciones: [] };
  }
  item('conexion', 'Conexión', true, `Conectado a ${d.host.trim()}`);

  // sistema: Linux sí; Windows Server y NAS, próximamente
  const un = await remoto('uname -sm', 20);
  if (un.codigo || !/^Linux/.test(un.salida.trim())) {
    const win = /Windows|no se reconoce|not recognized/i.test(un.salida) || (await remoto('ver', 20)).salida.includes('Windows');
    item('sistema', 'Sistema', false, win ? 'Es un servidor Windows: la instalación en Windows Server llega pronto.' : `Sistema no compatible: ${un.salida.trim().slice(0, 120)}`);
    return { ok: false, items, ubicaciones: [] };
  }
  const arq = un.salida.trim().split(/\s+/)[1];
  const osr = (await remoto('cat /etc/os-release 2>/dev/null', 20)).salida;
  const campo = (k) => (osr.match(new RegExp(`^${k}="?([^"\\n]*)`, 'm')) || [])[1] || '';
  const id = campo('ID').toLowerCase(), parecido = campo('ID_LIKE').toLowerCase(), nombre = campo('PRETTY_NAME') || id || 'Linux';
  const nas = (await remoto('test -f /etc/synoinfo.conf -o -f /etc/config/qpkg.conf -o -d /ugreen && echo nas', 20)).salida.includes('nas') || /synology|qnap|ugos|ugreen/i.test(osr);
  if (nas) {
    item('sistema', 'Sistema', false, `${nombre}: es un NAS. La instalación en NAS (Synology, UGREEN, QNAP) llega pronto.`);
    return { ok: false, items, ubicaciones: [] };
  }
  if (!/x86_64|aarch64|arm64/.test(arq)) {
    item('sistema', 'Sistema', false, `${nombre} (${arq}): procesador no compatible. Hace falta 64 bits (x86_64 o ARM64).`);
    return { ok: false, items, ubicaciones: [] };
  }
  item('sistema', 'Sistema', true, `${nombre} · ${arq}`);

  // administrador
  const root = await comoRoot('true', 30);
  if (root.codigo) {
    item('admin', 'Permisos de administrador', false, d.archivoClave && !d.clave
      ? 'Este usuario necesita su contraseña para hacerse administrador (sudo): escríbela también.'
      : 'Este usuario no puede hacerse administrador (sudo). Usa root u otro usuario con sudo.');
    return { ok: false, items, ubicaciones: [] };
  }
  item('admin', 'Permisos de administrador', true, prefijoRoot ? 'Con sudo' : 'Usuario root');

  // motor (Docker): si falta se instala, pero hace falta una distro conocida y systemd para el arranque automático
  const dk = await comoRoot('docker version --format "{{.Server.Version}}" 2>/dev/null; docker compose version --short 2>/dev/null', 40);
  const [verDocker, verCompose] = dk.salida.trim().split(/\r?\n/);
  const systemd = (await remoto('test -d /run/systemd/system && echo si', 20)).salida.includes('si');
  const conocida = DISTROS_DOCKER.includes(id) || DISTROS_DOCKER.some((x) => parecido.split(' ').includes(x));
  if (dk.codigo === 0 && verDocker && /^\d/.test(verDocker)) {
    item('motor', 'Motor (Docker)', true, `Ya instalado (${verDocker}${verCompose ? `, compose ${verCompose}` : ', falta compose: se añadirá'})${systemd ? '' : '. Sin systemd: comprobaremos que Docker arranca solo'}`, !systemd);
  } else if (!conocida) {
    item('motor', 'Motor (Docker)', false, `No sé instalar Docker en ${nombre}. Instálalo tú (docs.docker.com) y vuelve a comprobar.`);
    return { ok: false, items, ubicaciones: [] };
  } else if (!systemd) {
    item('motor', 'Motor (Docker)', false, 'Este servidor no usa systemd: no se puede dejar el arranque automático. Instala Docker tú y vuelve a comprobar.');
    return { ok: false, items, ubicaciones: [] };
  } else {
    item('motor', 'Motor (Docker)', true, 'No está: lo instalaremos nosotros', true);
  }

  // memoria y procesador
  const mem = await remoto("awk '/MemTotal/{print int($2/1024)}' /proc/meminfo; nproc", 20);
  const [mb, cpus] = mem.salida.trim().split(/\s+/).map(Number);
  if (mb < 1800) { item('memoria', 'Memoria', false, `${mb} MB: hacen falta al menos 2 GB (mejor 4 GB).`); return { ok: false, items, ubicaciones: [] }; }
  item('memoria', 'Memoria', true, `${(mb / 1024).toFixed(1).replace('.', ',')} GB · ${cpus} núcleos${mb < 3800 ? ' (justo: el reconocimiento de caras irá lento)' : ''}`, mb < 3800);
  c.guardarEstado({ servidorCpus: cpus });

  // discos: cada sistema de archivos real con su espacio libre (un VPS de varios TB suele montarlo aparte)
  const df = await remoto('df -Pk -x tmpfs -x devtmpfs -x overlay -x squashfs -x efivarfs 2>/dev/null', 20);
  const ubicaciones = [];
  for (const l of df.salida.split(/\r?\n/).slice(1)) {
    const p = l.trim().split(/\s+/);
    if (p.length < 6) continue;
    const punto = p.slice(5).join(' '), libreGB = Math.floor(Number(p[3]) / 2 ** 20);
    if (/^\/(boot|snap|run|dev|sys|proc|var\/lib\/docker)/.test(punto) || libreGB < 5) continue;
    if (ubicaciones.some((u) => u.punto === punto)) continue;
    ubicaciones.push({ punto, ruta: punto === '/' ? '/srv/nubelocal' : `${punto.replace(/\/$/, '')}/nubelocal`, nombre: punto === '/' ? 'Disco principal' : `Disco ${punto}`, libreGB });
  }
  ubicaciones.sort((a, b) => b.libreGB - a.libreGB);
  if (ubicaciones[0]) ubicaciones[0].recomendada = true;
  const mas = ubicaciones[0]?.libreGB || 0;
  if (mas < 10) { item('espacio', 'Espacio libre', false, `${mas} GB libres: hacen falta al menos 10 GB.`); return { ok: false, items, ubicaciones }; }
  item('espacio', 'Espacio libre', true, `${mas.toLocaleString('es-ES')} GB libres en el disco con más espacio`, mas < 50);

  return { ok: true, items, ubicaciones, publico: await expuesto(d.host) };
}

// ---------- instalar ----------
// Script de Docker que no depende de nada: la versión oficial (get.docker.com) con curl o wget. Se baja a una carpeta
// propia (mktemp -d, 700) y no a un nombre fijo de /tmp, que otro usuario del servidor podría preparar antes.
const INSTALAR_DOCKER = `set -e
d=$(mktemp -d /tmp/nubelocal-docker.XXXXXXXX); chmod 700 "$d"; trap 'rm -rf "$d"' EXIT
if command -v dpkg >/dev/null 2>&1; then
  # Debian/Ubuntu recién encendidos: las actualizaciones automáticas tienen apt ocupado (hasta 5 min de espera) y,
  # tras un apagón a mitad de una instalación, dpkg queda a medias y apt falla («¿Tiene internet?» sin serlo)
  for i in $(seq 60); do fuser /var/lib/dpkg/lock-frontend /var/lib/dpkg/lock >/dev/null 2>&1 || break; sleep 5; done
  DEBIAN_FRONTEND=noninteractive dpkg --configure -a || true
fi
if command -v curl >/dev/null 2>&1; then curl -fsSL https://get.docker.com -o "$d/docker.sh"
elif command -v wget >/dev/null 2>&1; then wget -qO "$d/docker.sh" https://get.docker.com
elif command -v apt-get >/dev/null 2>&1; then apt-get update -qq && apt-get install -y -qq curl ca-certificates && curl -fsSL https://get.docker.com -o "$d/docker.sh"
else echo "Falta curl o wget"; exit 3; fi
sh "$d/docker.sh"`;

// Si hay Docker pero sin «docker compose» (paquetes de la distro): el plugin del repositorio y, si no hay, el oficial
// de GitHub en una versión fija y comprobado con su sha256 (de checksums.txt de esa release): nada de «latest».
const COMPOSE = {
  version: 'v5.8.1',
  sha256: {
    x86_64: 'cf2713394ca63900da5d00e0be12045634cea93a504e1ab2f2ae24eed7f2d359',
    aarch64: 'e169103deb35aa6633a78eca0a2a0658275d573dd689a33c839c71badfa00cce',
  },
};
const INSTALAR_COMPOSE = `docker compose version >/dev/null 2>&1 && exit 0
(apt-get install -y -qq docker-compose-plugin || apt-get install -y -qq docker-compose-v2 || dnf install -y docker-compose-plugin) >/dev/null 2>&1 && docker compose version >/dev/null 2>&1 && exit 0
a=$(uname -m); [ "$a" = arm64 ] && a=aarch64
case "$a" in
  x86_64) h=${COMPOSE.sha256.x86_64} ;;
  aarch64) h=${COMPOSE.sha256.aarch64} ;;
  *) echo "No hay docker compose para $a"; exit 4 ;;
esac
d=$(mktemp -d /tmp/nubelocal-compose.XXXXXXXX); chmod 700 "$d"; trap 'rm -rf "$d"' EXIT
u="https://github.com/docker/compose/releases/download/${COMPOSE.version}/docker-compose-linux-$a"
(curl -fsSL -o "$d/compose" "$u" || wget -qO "$d/compose" "$u") || exit 5
echo "$h  $d/compose" | sha256sum -c - >/dev/null 2>&1 || { echo "El plugin compose descargado no es el oficial (sha256 distinto)"; exit 6; }
mkdir -p /usr/local/lib/docker/cli-plugins
install -m 755 "$d/compose" /usr/local/lib/docker/cli-plugins/docker-compose
docker compose version`;

async function instalar({ carpeta, emitir }) {
  const pasos = [
    { id: 'conectar', titulo: 'Conectando con tu servidor' },
    { id: 'contenedores', titulo: 'Instalando el motor' },
    { id: 'espacio', titulo: 'Preparando la carpeta de tus fotos' },
    { id: 'immich', titulo: 'Descargando tu nube (unos 2 GB)' },
    { id: 'encender', titulo: 'Encendiendo tu nube' },
    { id: 'arranque', titulo: 'Arranque automático del servidor' },
  ];
  const estado = Object.fromEntries(pasos.map((p) => [p.id, { estado: 'pendiente', detalle: '' }]));
  let porcentaje = 0;
  const avisar = (id, est, detalle = '', pct, mensaje) => {
    if (id) estado[id] = { estado: est, detalle };
    if (pct !== undefined) porcentaje = pct;
    emitir({ pasos: pasos.map((p) => ({ ...p, ...estado[p.id] })), porcentaje, mensaje: mensaje || detalle });
  };
  const fallo = (id, error, tecnico = '') => { c.log('ERROR servidor', id, error, String(tecnico).slice(-1500)); avisar(id, 'error', error); return { ok: false, error }; };

  // 1) conexión (la de «Comprobar» sigue abierta; si se cortó, se reconecta con los mismos datos)
  avisar('conectar', 'activo', '', 2);
  if (!datosConexion) return fallo('conectar', 'Faltan los datos del servidor: vuelve atrás y conéctate otra vez.');
  try { await asegurarConexion(datosConexion); } catch (e) { return fallo('conectar', e.message); }
  const guardado = c.leerEstado();
  carpeta = carpeta || guardado.carpeta;
  if (!carpeta || !carpeta.startsWith('/')) return fallo('conectar', 'La carpeta del servidor tiene que empezar por «/».');
  avisar('conectar', 'hecho', datosConexion.host, 6);

  // 2) Docker + compose + arranque con el sistema
  avisar('contenedores', 'activo', 'Comprobando', 8);
  let r = await comoRoot('docker version --format "{{.Server.Version}}"', 40);
  if (r.codigo || !/^\d/.test(r.salida.trim())) {
    avisar('contenedores', 'activo', 'Instalando Docker (unos minutos)', 10);
    r = await comoRoot(INSTALAR_DOCKER, 1800, { alDato: () => avisar('contenedores', 'activo', 'Instalando Docker (unos minutos)', 12) });
    if (r.codigo) return fallo('contenedores', 'No se pudo instalar el motor en el servidor. ¿Tiene internet?', r.salida);
  }
  r = await comoRoot(INSTALAR_COMPOSE, 600);
  if (r.codigo) return fallo('contenedores', 'No se pudo instalar «docker compose» en el servidor.', r.salida);
  await comoRoot('command -v systemctl >/dev/null && systemctl enable --now docker containerd >/dev/null 2>&1; true', 120);
  const vivo = await c.esperar(async () => (await docker(['info', '--format', '{{.ServerVersion}}'], 20)).codigo === 0, 120, 3000);
  if (!vivo) return fallo('contenedores', 'El motor no arranca en el servidor.', (await comoRoot('journalctl -u docker --no-pager -n 30 2>&1 || true', 20)).salida);
  avisar('contenedores', 'hecho', 'Listo', 25);

  // 3) carpetas y puerto libre en el servidor
  avisar('espacio', 'activo', carpeta, 26);
  const fotos = `${carpeta}/Fotos`, importado = `${carpeta}/Importado`;
  r = await comoRoot(`mkdir -p ${comillas(fotos)} ${comillas(importado)} ${RAIZ}/bienvenida`, 30);
  if (r.codigo) return fallo('espacio', `No se pudo crear la carpeta ${carpeta}.`, r.salida);
  let puerto = guardado.destino === 'servidor' && guardado.puerto ? guardado.puerto : null;
  if (!puerto) {
    const ocupados = (await comoRoot("if command -v ss >/dev/null 2>&1; then ss -ltnH | awk '{print $4}'; else netstat -ltn 2>/dev/null | awk '{print $4}'; fi", 20)).salida;
    puerto = marca.puerto;
    while (new RegExp(`:${puerto}\\b`).test(ocupados) && puerto < marca.puerto + 50) puerto++;
  }
  const publico = await expuesto(datosConexion.host);
  c.guardarEstado({ carpeta, puerto, publico });
  avisar('espacio', 'hecho', carpeta, 28);

  // 4) Immich: compose + .env, y descarga
  avisar('immich', 'activo', 'Preparando', 30);
  const equipo = guardado.equipo || c.nombreEquipo();
  c.guardarEstado({ equipo });
  // VPS con IP pública: Immich solo escucha dentro del servidor (se entra por el túnel, Tailscale o WireGuard)
  c.fijarImmichSiNueva(guardado);   // Immich fijado a la versión que trae este programa (versiones.js)
  await escribirCompose();
  acceso.migrar();
  await acceso.escribirArchivos(module.exports);   // acceso desde fuera: scripts del vigía y de Tailscale
  if ((await comoRoot(`test -f ${RAIZ}/.env`, 20)).codigo !== 0) {
    const zona = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid';
    await escribir('.env', c.env(zona));
    await comoRoot(`chmod 600 ${RAIZ}/.env`, 20);
  }
  await escribir('puerta.env', c.puertaEnv());          // la puerta: verificación en dos pasos
  await comoRoot(`chmod 600 ${RAIZ}/puerta.env`, 20);
  await escribir('puerta/puerta.js', c.programaPuerta());
  let bajadas = 0;
  // un corte de red a mitad (o el registro de imágenes saturado) no para la instalación: se reintenta
  // hasta 3 veces y cada intento sigue donde iba el anterior
  const bajar = () => compose(['pull', 'immich-server', 'immich-machine-learning', 'redis', 'database', 'puerta'], 3600, {
    alDato: (t) => { bajadas += (t.match(/Pulled/g) || []).length; avisar('immich', 'activo', 'Descargando', Math.min(70, 32 + bajadas * 9)); },
  });
  r = await bajar();
  for (let intento = 2; r.codigo && intento <= 3; intento++) {
    c.log('descarga: reintento', intento, r.salida.slice(-300));
    await new Promise((listo) => setTimeout(listo, 10000));
    r = await bajar();
  }
  if (r.codigo) return fallo('immich', 'No se pudo descargar tu nube en el servidor. Pulsa «Reintentar»: sigue donde lo dejó.', r.salida);
  avisar('immich', 'hecho', 'Descargado', 72);

  // 5) encender y esperar a que responda (por el túnel, desde este ordenador)
  avisar('encender', 'activo', 'La primera vez tarda un par de minutos', 74);
  r = await compose(['up', '-d', '--remove-orphans'], 900);
  if (r.codigo) return fallo('encender', 'No se pudo encender tu nube en el servidor.', r.salida);
  const local = await puertoApi();
  const responde = await c.esperar(() => c.immichResponde(local), 900, 5000);
  if (!responde) return fallo('encender', 'Tu nube no responde en el servidor.', (await docker(['ps', '-a'], 30)).salida + (await docker(['logs', '--tail', '40', `${marca.id}_server`], 30)).salida);
  avisar('encender', 'hecho', `En marcha en el puerto ${puerto} del servidor`, 92);

  // 6) arranque automático: Docker con el sistema + «restart: always» en cada contenedor. Se comprueba de verdad.
  avisar('arranque', 'activo', '', 94);
  const habil = await comoRoot('systemctl is-enabled docker 2>/dev/null || (rc-update show default 2>/dev/null | grep -qw docker && echo enabled) || echo sin-arranque', 20);
  if (!/enabled/.test(habil.salida)) return fallo('arranque', 'Docker no quedó activado al arrancar el servidor.', habil.salida);
  // Clave propia de NubeLocal: el panel vuelve a entrar sin guardar la contraseña del servidor
  try { await instalarClavePropia(); } catch (e) {
    c.log('servidor: clave propia', e.message);
    return fallo('arranque', 'No se pudo dejar la llave de NubeLocal en el servidor (para que el panel vuelva a entrar sin tu contraseña). Pulsa «Reintentar».', e.message);
  }
  avisar('arranque', 'hecho', 'Se enciende sola al reiniciar el servidor', 100, 'Instalación terminada');
  c.guardarEstado({ instalado: true, pendienteReinicio: false, version: 1 });
  return { ok: true, puerto };
}

// docker-compose.yml con lo guardado (instalar, y al cambiar el acceso desde fuera en los Ajustes)
async function escribirCompose() {
  const { carpeta, puerto, equipo, publico } = c.leerEstado();
  const cpus = Math.max(1, Math.min(2, Number(c.leerEstado().servidorCpus) || 2));
  await escribir('docker-compose.yml', c.compose({ fotos: `${carpeta}/Fotos`, importado: `${carpeta}/Importado`, puerto, equipo, soloLocal: publico, cpus }));
}
// leer un archivo de la nube (estado del vigía): no hace falta ser administrador
const leer = async (relativo) => { await reconectar(); return remoto(`cat ${RAIZ}/${relativo}`, 20); };

// ---------- acceso desde fuera con WireGuard ----------
// UPnP desde el propio servidor (está en la red de casa): un contenedor de node con la red del anfitrión ejecuta
// acceso/vigia/upnp.js (el mismo código que usa el vigía).
const upnpEnServidor = async (...args) => {
  const r = await docker(['run', '--rm', '--network', 'host', '-v', `${RAIZ}/acceso/vigia:/a:ro`, c.IMAGEN_NODE, 'node', '/a/upnp.js', ...args.map(String)], 90);
  try { return JSON.parse(r.salida.trim().split('\n').pop()); } catch { c.log('upnp servidor:', r.salida.slice(-300)); return null; }
};
async function diagnosticar() {
  await reconectar();
  const eco = await comoRoot("(curl -fsS --max-time 8 https://api.ipify.org || wget -qO- -T 8 https://api.ipify.org || curl -fsS --max-time 8 https://icanhazip.com) 2>/dev/null", 30);
  const ipPublica = /^[\d.]+$/.test(eco.salida.trim()) ? eco.salida.trim() : null;
  const v6 = await remoto("ip -6 -o addr show scope global 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | grep -E '^[23]' | head -1", 20);
  const ipv6 = v6.salida.trim() || null;
  // directo solo si la IPv4 pública está en el propio servidor (un VPS); «publico» también sale con IPv6 o un dominio
  const propia = ipPublica && (await remoto(`ip -4 -o addr show 2>/dev/null | grep -qw '${ipPublica}' && echo si`, 20)).salida.includes('si');
  if (propia) return { directo: true, upnp: false, ipPublica, ipRouter: null, cgnat: false, ipv6, ipCasa: null };
  const u = await upnpEnServidor('estado');
  const ipRouter = u?.ipRouter || null;
  const cgnat = !!ipRouter && (acceso.privadaOCgnat(ipRouter) || (!!ipPublica && ipRouter !== ipPublica));
  return { directo: false, upnp: !!u?.router, ipPublica, ipRouter, cgnat, ipv6, ipCasa: u?.ips?.[0] || c.leerEstado().servidor?.host || null };
}
// el cortafuegos del servidor (ufw o firewalld, si están activos) y el puerto del router (UPnP, si hay)
async function abrirPuertoWg(red, modo) {
  const p = acceso.WG.puerto;
  await comoRoot(`(command -v ufw >/dev/null && ufw status | grep -q 'Status: active' && ufw allow ${p}/udp) ; (command -v firewall-cmd >/dev/null && firewall-cmd --state >/dev/null 2>&1 && firewall-cmd --permanent --add-port=${p}/udp && firewall-cmd --reload) ; true`, 60);
  // con IPv6 o IP pública no hay router que abrir: basta el cortafuegos
  if (modo === 'ipv6' || modo === 'directo') return { ok: true, ipInterna: red.ipCasa };
  if (!red.upnp) return { ok: false, sinUpnp: true, error: 'Tu router no tiene UPnP activado (o no contesta).', ipInterna: red.ipCasa };
  const r = await upnpEnServidor('abrir', p, red.ipCasa || '');
  return r?.ok ? { ok: true, ipInterna: r.ipInterna } : { ok: false, error: r?.error || 'El router no contesta.', ipInterna: red.ipCasa };
}
// Los Ajustes del panel necesitan ser administrador en el servidor (docker). Si el usuario no es root y su sudo pide
// contraseña, la pantalla la pide y se usa solo en esta sesión (no se guarda).
async function puedeAdministrar() {
  if (!(await reconectar())) return { ok: false, error: 'No llegamos a tu servidor. Comprueba que está encendido.' };
  const r = await comoRoot('true', 20);
  return r.codigo === -2 ? { ok: false, necesitaClave: true } : { ok: r.codigo === 0, error: r.codigo ? r.salida : undefined };
}
function usarClave(clave) { if (datosConexion) { datosConexion = { ...datosConexion, clave }; prefijoRoot = null; } }

// ---------- clave propia (para el panel) ----------
// Se genera una clave ed25519, su parte pública va a ~/.ssh/authorized_keys del usuario y la privada se guarda
// cifrada con el llavero del sistema (safeStorage de Electron). La contraseña del cliente no se guarda nunca.
let guardarSecreto = null, leerSecreto = null;   // los pone main.js (safeStorage)
function usarLlavero(guardar, leer) { guardarSecreto = guardar; leerSecreto = leer; }

async function instalarClavePropia() {
  if (!guardarSecreto) return;
  const par = utils.generateKeyPairSync('ed25519', { comment: `${marca.id}@${require('os').hostname()}` });
  const pub = par.public.trim();
  const r = await remoto(`umask 077; mkdir -p ~/.ssh && touch ~/.ssh/authorized_keys && (grep -qF ${comillas(pub)} ~/.ssh/authorized_keys || echo ${comillas(pub)} >> ~/.ssh/authorized_keys)`, 30);
  if (r.codigo) throw new Error(r.salida);
  guardarSecreto(par.private);
  const { host, puertoSsh, usuario } = datosConexion;
  c.guardarEstado({ servidor: { ...(c.leerEstado().servidor || {}), host: host.trim(), puertoSsh: Number(puertoSsh) || 22, usuario: usuario.trim(), clavePropia: true } });
}

// Reconexión del panel con la clave propia (sin contraseña). La sudo solo hace falta para docker: el panel no lo usa.
async function reconectar() {
  if (cliente) return true;
  const s = c.leerEstado().servidor;
  const privada = s?.clavePropia && leerSecreto?.();
  if (!privada) return false;
  try { await asegurarConexion({ host: s.host, puertoSsh: s.puertoSsh, usuario: s.usuario, archivoClave: privada }); return true; } catch (e) { c.log('servidor: reconectar', e.message); return false; }
}

// ---------- lo que piden main.js y las pantallas ----------
async function crearCuenta(datos) {
  if (!(await reconectar())) return { ok: false, error: 'Se ha perdido la conexión con el servidor.' };
  return c.crearCuenta(await puertoApi(), datos);
}

async function apiLocal() { return (await reconectar()) ? puertoApi() : null; }

// Dirección para el iPhone sin Tailscale: solo en un servidor de casa (red privada)
function ipCasa() {
  const e = c.leerEstado();
  return !e.publico && e.servidor?.host ? e.servidor.host : null;
}

async function libreGB() {
  if (!(await reconectar())) return null;
  const r = await remoto(`df -Pk ${comillas(c.leerEstado().carpeta || '/')} 2>/dev/null | awk 'NR==2{print int($4/1048576)}'`, 20);
  const n = Number(r.salida.trim());
  return r.codigo === 0 && Number.isFinite(n) ? n : null;
}

function preparar(d) { datosConexion = null; cerrar(); return comprobar(d).then((r) => { if (r.ok) datosConexion = d; return r; }); }

module.exports = {
  _scripts: { INSTALAR_DOCKER, INSTALAR_COMPOSE },
  plataforma: 'servidor', comprobar: preparar, instalar, docker, compose, escribir, escribirCompose, leer, comoRoot, crearCuenta, ipCasa, apiLocal, libreGB,
  usarLlavero, cerrar, esPrivada, diagnosticar, abrirPuertoWg, puedeAdministrar, usarClave,
  importarCable: null, arrancarServicio: () => null,
  sh: comoRoot, raiz: RAIZ, rutaCopias: () => `${RAIZ}/copias`,   // actualizar.js
  _prueba: { remoto, comoRoot, conectar: asegurarConexion, puertoApi, reconectar },
};
