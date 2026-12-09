// Lo que es igual en Windows y en Mac: el compose de Immich + Tailscale, la API de Immich, el acceso remoto y el
// estado guardado. Cada plataforma (windows.js / mac.js) solo pone "un Docker que funcione" y ejecuta comandos en él.
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const marca = require('../marca');

// ---------- registro técnico (para «Copiar detalles») ----------
let rutaRegistro = null;
const lineas = [];
function iniciarRegistro(carpetaDatos) {
  fs.mkdirSync(carpetaDatos, { recursive: true });
  rutaRegistro = path.join(carpetaDatos, 'registro.log');
}
function log(...partes) {
  const linea = `${new Date().toISOString()} ${partes.join(' ')}`;
  lineas.push(linea);
  if (lineas.length > 400) lineas.shift();
  try { if (rutaRegistro) fs.appendFileSync(rutaRegistro, linea + '\n'); } catch { /* sin registro no se para nada */ }
}
const detalles = () => lineas.slice(-120).join('\n');

// ---------- secretos del estado ----------
// Las claves (API de la nube, puerta, WireGuard de la nube y de cada móvil, contraseña del correo) se guardan cifradas
// con el llavero del sistema (safeStorage, lo pone main.js) como «llavero:<base64>». Lo que esté en claro
// (instalaciones anteriores) se lee igual y se cifra al guardar. Sin llavero (pruebas con node) se queda como está.
const PREFIJO_LLAVERO = 'llavero:';
let llavero = null;   // { disponible() → bool, cifrar(texto) → Buffer, descifrar(Buffer) → texto }
function usarLlavero(l) { llavero = l; }
// el cifrado del sistema no da siempre el mismo resultado: se recuerda el par para no reescribirlo en cada guardado
const descifrados = new Map(), cifrados = new Map();
function cifrarValor(v) {
  if (typeof v !== 'string' || !v || v.startsWith(PREFIJO_LLAVERO) || !llavero?.disponible()) return v;
  if (cifrados.has(v)) return cifrados.get(v);
  try {
    const x = PREFIJO_LLAVERO + llavero.cifrar(v).toString('base64');
    cifrados.set(v, x); descifrados.set(x, v);
    return x;
  } catch (e) { log('llavero: no se pudo cifrar', e.message); return v; }
}
function descifrarValor(v) {
  if (typeof v !== 'string' || !v.startsWith(PREFIJO_LLAVERO)) return v;
  if (descifrados.has(v)) return descifrados.get(v);
  if (!llavero?.disponible()) return v;
  try {
    const t = llavero.descifrar(Buffer.from(v.slice(PREFIJO_LLAVERO.length), 'base64'));
    descifrados.set(v, t); cifrados.set(t, v);
    return t;
  } catch (e) { log('llavero: no se pudo descifrar', e.message); return v; }   // se deja tal cual: nunca se pierde
}
// Aplica f a cada secreto del estado (sin tocar lo demás)
function secretos(e, f) {
  const o = { ...e };
  if (o.apiKey) o.apiKey = f(o.apiKey);
  if (o.puerta) o.puerta = { ...o.puerta, admin: f(o.puerta.admin), secreto: f(o.puerta.secreto) };
  if (o.correo) o.correo = { ...o.correo, clave: f(o.correo.clave) };
  const wg = o.acceso?.wireguard;
  if (wg) {
    o.acceso = { ...o.acceso, wireguard: { ...wg, privada: f(wg.privada),
      ...(Array.isArray(wg.moviles) ? { moviles: wg.moviles.map((m) => ({ ...m, psk: f(m.psk) })) } : {}) } };
  }
  return o;
}
const enClaro = (e) => { let hay = false; secretos(e, (v) => { if (typeof v === 'string' && v && !v.startsWith(PREFIJO_LLAVERO)) hay = true; return v; }); return hay; };

// ---------- estado guardado (carpeta elegida, puerto, cuenta, acceso remoto) ----------
let rutaEstado = null;
function iniciarEstado(carpetaDatos) { rutaEstado = path.join(carpetaDatos, 'estado.json'); }
const leerCrudo = () => { try { return JSON.parse(fs.readFileSync(rutaEstado, 'utf8')); } catch { return {}; } };
function leerEstado() { return secretos(leerCrudo(), descifrarValor); }
function escribirCrudo(e) {
  const texto = JSON.stringify(e, null, 1);
  // a un temporal y luego se cambia: un corte a medias no deja el estado (ni la clave de la nube) roto
  const tmp = `${rutaEstado}.tmp`;
  try { fs.writeFileSync(tmp, texto, { mode: 0o600 }); fs.renameSync(tmp, rutaEstado); } catch { fs.writeFileSync(rutaEstado, texto, { mode: 0o600 }); }
}
function guardarEstado(cambios) {
  const e = { ...leerEstado(), ...cambios };
  escribirCrudo(secretos(e, cifrarValor));
  return e;
}
// Al arrancar (con el llavero ya listo): cifra lo que siga en claro. Se relee y se compara antes de darlo por bueno;
// si algo no cuadra se vuelve al archivo de antes (la clave de la nube no se puede perder).
function migrarSecretos() {
  if (!llavero?.disponible()) return false;
  const crudo = leerCrudo();
  if (!enClaro(crudo)) return false;
  const claro = secretos(crudo, descifrarValor);
  escribirCrudo(secretos(claro, cifrarValor));
  descifrados.clear(); cifrados.clear();   // la comprobación descifra de verdad, no de memoria
  if (JSON.stringify(leerEstado()) !== JSON.stringify(claro)) {
    escribirCrudo(crudo);
    log('llavero: la migración no cuadra, se deja el estado como estaba');
    return false;
  }
  log('llavero: secretos del estado cifrados');
  return true;
}

// ---------- compose ----------
// Immich fijado por versión y huella: el compose pinta la versión INSTALADA (estado.immich), no la que trae el programa,
// así que reescribirlo (p. ej. al cambiar el acceso en Ajustes) nunca sube Immich. La subida la hace solo actualizar.js,
// con copia y vuelta atrás. Instalaciones de antes del fijado (sin estado.immich): la versión de su .env (IMMICH_VERSION)
// hasta que actualizar.js las fija. Node y Tailscale también van por versión y huella (sha256 del índice
// multiarquitectura, comprobada en el registro el 2026-12-03): un «latest» o «stable» que cambie no entra solo.
const IMAGEN_NODE = 'docker.io/library/node:22.23.5-alpine3.24@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a';
const IMAGEN_TAILSCALE = 'docker.io/tailscale/tailscale:v1.104.7@sha256:72c1e19e0aedca96b8533bbb0b4368564410ff20b17e53b804eb6c1f04a31be4';

// soloLocal: Immich solo escucha dentro de la máquina (VPS con IP pública: se entra por túnel o Tailscale).
// cpus: tope del reconocimiento de caras (un VPS pequeño puede tener 1 solo núcleo).
// Acceso desde fuera (acceso.js): Tailscale (perfil «remoto»), WireGuard (perfil «wireguard») y el vigía que salta al
// respaldo (perfil «vigia»). La puerta tiene una dirección fija en la red «acceso»: el túnel de WireGuard solo llega ahí.
function compose({ fotos, importado, puerto, equipo, soloLocal = false, cpus = 2, discoGiratorio = false, immich = leerEstado().immich }) {
  const { WG } = require('./acceso');
  const imagen = (clave, nombre) => immich?.[clave] || `ghcr.io/immich-app/${nombre}:\${IMMICH_VERSION:-${require('./versiones').immich.version}}`;
  return `# ${marca.producto}: generado por el instalador. Immich (AGPL-3.0, ${marca.codigoImmich}) sin modificar.
name: ${marca.id}

services:
  immich-server:
    container_name: ${marca.id}_server
    image: ${imagen('server', 'immich-server')}
    volumes:
      - ${fotos}:/data
      - ${importado}:/importado:ro
    env_file: [.env]
    healthcheck:
      disable: false
    depends_on: [redis, database]
    restart: always

  # La puerta: se entra a la nube solo por aquí (verificación en dos pasos obligatoria). Ver puerta/puerta.js.
  # Va como usuario sin privilegios, sin capacidades, con el sistema de archivos de solo lectura (salvo /datos y /tmp)
  # y con memoria limitada: es lo único que da a internet.
  puerta:
    container_name: ${marca.id}_puerta
    image: ${IMAGEN_NODE}
    command: ['node', '/puerta/puerta.js']
    user: node
    cap_drop: [ALL]
    security_opt: ['no-new-privileges:true']
    read_only: true
    tmpfs: ['/tmp:size=16m,mode=1777']
    mem_limit: 256m
    pids_limit: 128
    volumes:
      - ./puerta:/puerta:ro
      - puerta-datos:/datos
    env_file: [puerta.env]
    ports: ['${soloLocal ? '127.0.0.1:' : ''}${puerto}:8080']
    networks:
      default: {}
      acceso: { ipv4_address: ${WG.ipPuerta} }
    depends_on:
      immich-server: { condition: service_started }
      puerta-permisos: { condition: service_completed_successfully }
    restart: always

  # Los datos de la puerta pasan a su usuario (node, 1000): las instalaciones anteriores los tenían como root.
  # Solo cambia el dueño y termina; sin red y sin más capacidad que la de cambiar dueños.
  puerta-permisos:
    container_name: ${marca.id}_puerta_permisos
    image: ${IMAGEN_NODE}
    command: ['chown', '-R', '1000:1000', '/datos']
    user: root
    network_mode: none
    cap_drop: [ALL]
    cap_add: [CHOWN]
    security_opt: ['no-new-privileges:true']
    volumes: ['puerta-datos:/datos']
    restart: 'no'

  immich-machine-learning:
    container_name: ${marca.id}_ml
    image: ${imagen('ml', 'immich-machine-learning')}
    volumes: [model-cache:/cache]
    env_file: [.env]
    healthcheck:
      disable: false
    environment:
      MACHINE_LEARNING_MODEL_REVISION: v2
      MACHINE_LEARNING_WORKERS: 1
      MACHINE_LEARNING_MODEL_INTRA_OP_THREADS: 2
    cpus: ${cpus}
    restart: always

  redis:
    container_name: ${marca.id}_redis
    image: docker.io/valkey/valkey:9@sha256:418652cfb58ef879d4978c33553735d7147016032d5aefaa14c828e611eb9dfd
    healthcheck:
      test: redis-cli ping | grep -q PONG || exit 1
    restart: always

  database:
    container_name: ${marca.id}_postgres
    image: ghcr.io/immich-app/postgres:14-vectorchord0.4.3-pgvectors0.2.0@sha256:bcf63357191b76a916ae5eb93464d65c07511da41e3bf7a8416db519b40b1c23
    environment:
      POSTGRES_PASSWORD: \${DB_PASSWORD}
      POSTGRES_USER: \${DB_USERNAME}
      POSTGRES_DB: \${DB_DATABASE_NAME}
      POSTGRES_INITDB_ARGS: '--data-checksums'
${discoGiratorio ? "      DB_STORAGE_TYPE: 'HDD'\n" : ''}    healthcheck:
      disable: false
    volumes: [db:/var/lib/postgresql/data]
    shm_size: 128mb
    restart: always

  # Acceso desde fuera de casa (Tailscale). Solo arranca cuando el cliente lo conecta (perfil «remoto»).
  # Su enlace público (Funnel) se enciende o apaga según exista acceso/ts/funnel (acceso/ts/ts-respaldo.sh).
  tailscale:
    container_name: ${marca.id}_tailscale
    image: ${IMAGEN_TAILSCALE}
    hostname: ${equipo}
    profiles: [remoto]
    entrypoint: ['/bin/sh', '/acceso/ts-respaldo.sh']
    environment:
      TS_STATE_DIR: /var/lib/tailscale
      TS_USERSPACE: 'false'
    volumes:
      - ts-estado:/var/lib/tailscale
      - ./bienvenida:/bienvenida:ro
      - ./acceso/ts:/acceso:ro
    devices: ['/dev/net/tun:/dev/net/tun']
    cap_add: [net_admin]
    restart: always

  # Acceso desde fuera con WireGuard (software libre, sin terceros): solo entra quien tiene su llave.
  wireguard:
    container_name: ${marca.id}_wireguard
    image: ${WG.imagen}
    profiles: [wireguard]
    cap_add: [net_admin]
    sysctls: ['net.ipv4.ip_forward=1', 'net.ipv4.conf.all.src_valid_mark=1']
    volumes: ['./acceso/wg:/config/wg_confs']
    ports: ['${WG.puerto}:${WG.puerto}/udp']
    networks: [acceso]
    restart: always

  # El vigía: si el acceso principal deja de responder, enciende el de respaldo (y lo apaga al volver).
  vigia:
    container_name: ${marca.id}_vigia
    image: ${IMAGEN_NODE}
    command: ['node', '/acceso/vigia.js']
    profiles: [vigia]
    network_mode: host
    volumes: ['./acceso/vigia:/acceso', './acceso/ts:/ts', './acceso/wg:/wg:ro']
    restart: always

networks:
  acceso:
    ipam:
      config: [{ subnet: ${WG.subredAcceso} }]

volumes:
  model-cache:
  db:
  ts-estado:
  puerta-datos:
`;
}

// Claves de la puerta: se crean una vez y se guardan en el estado (el programa usa la de administración).
// El correo de los códigos sale por el SMTP que haya en estado.correo ({host, puerto, usuario, clave, remitente, tls}).
const EMISOR_PUERTA = 'http://puerta:8080/puerta';
function puertaEnv() {
  let { puerta, correo } = leerEstado();
  if (!puerta) puerta = guardarEstado({ puerta: { admin: crypto.randomBytes(24).toString('base64url'), secreto: crypto.randomBytes(24).toString('base64url') } }).puerta;
  const v = { PUERTA_ADMIN: puerta.admin, PUERTA_SECRETO: puerta.secreto, PUERTA_CLIENTE: marca.id, PUERTA_EMISOR: EMISOR_PUERTA };
  if (correo?.host) Object.assign(v, { SMTP_HOST: correo.host, SMTP_PUERTO: correo.puerto || 587, SMTP_USUARIO: correo.usuario || '', SMTP_CLAVE: correo.clave || '', SMTP_REMITENTE: correo.remitente, SMTP_NOMBRE: marca.producto, ...(correo.tls !== undefined ? { SMTP_TLS: correo.tls ? 1 : 0 } : {}) });
  return Object.entries(v).map(([k, x]) => `${k}=${x}`).join('\n') + '\n';
}
// El programa de la puerta, empaquetado en un archivo (scripts/empaquetar-puerta.js)
const programaPuerta = () => fs.readFileSync(path.join(__dirname, 'puerta.bundle.js'), 'utf8');

function env(zonaHoraria) {
  const clave = crypto.randomBytes(18).toString('base64url');
  return [
    `# ${marca.producto}`,
    // /data es el montaje de la biblioteca elegida; la BD usa el volumen Docker db (ext4).
    'UPLOAD_LOCATION=/data',
    `TZ=${zonaHoraria}`,
    `IMMICH_VERSION=${require('./versiones').immich.version}`,   // informativo: las imágenes van fijadas en el compose
    `DB_PASSWORD=${clave}`,
    'DB_USERNAME=postgres',
    'DB_DATABASE_NAME=immich',
    '',
  ].join('\n');
}

// Instalación nueva: se fija la versión de Immich que trae este programa (una reinstalación sobre una nube que ya
// existía no: su base de datos va con la versión que tenga, y la subida es cosa del actualizador, con copia).
function fijarImmichSiNueva(guardado) {
  if (guardado.immich || guardado.instalado) return;
  guardarEstado({ immich: { ...require('./versiones').immich } });
}

// Nombre del equipo en Tailscale: «fotos-<algo>» (va en la dirección https://fotos-xxxx.<tailnet>.ts.net)
function nombreEquipo() {
  return `fotos-${crypto.randomBytes(2).toString('hex')}`;
}

// Página que abre el iPhone al escanear el QR: enlace a la app y la dirección para copiar.
function paginaBienvenida(direccion) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${marca.producto}</title>
<style>
:root{--f:#F7F5F0;--t:#1D1C22;--s:#6B6A73;--a:#2F6BFF;--b:#E8E4DA}
@media (prefers-color-scheme:dark){:root{--f:#16161A;--t:#F2F1EE;--s:#A5A4AD;--b:#2C2C34}}
body{margin:0;background:var(--f);color:var(--t);font:17px/1.45 -apple-system,system-ui,sans-serif;padding:28px 20px}
h1{font-size:28px;margin:0 0 6px}p{color:var(--s);margin:0 0 22px}
ol{padding:0;list-style:none;counter-reset:p}li{counter-increment:p;background:#fff1;border:1px solid var(--b);
border-radius:14px;padding:16px 16px 16px 56px;margin:0 0 12px;position:relative}
li:before{content:counter(p);position:absolute;left:16px;top:14px;width:28px;height:28px;border-radius:50%;
background:var(--a);color:#fff;font-weight:600;display:grid;place-items:center}
a.b,button{display:block;width:100%;margin-top:10px;padding:13px;border-radius:10px;border:0;background:var(--a);
color:#fff;font:600 17px -apple-system,system-ui;text-align:center;text-decoration:none}
code{display:block;margin-top:8px;padding:10px;border-radius:8px;background:#0001;word-break:break-all;font-size:15px}
</style></head><body>
<h1>Tu nube de fotos</h1><p>Tres pasos y tu iPhone empezará a guardar las fotos en tu ordenador.</p>
<ol>
<li><b>Instala la app gratuita Immich</b><a class="b" href="${marca.appStoreImmich}">Abrir en el App Store</a></li>
<li><b>Copia la dirección de tu nube</b><code id="d">${direccion}</code>
<button onclick="navigator.clipboard.writeText('${direccion}');this.textContent='Copiada'">Copiar dirección</button></li>
<li><b>En la app</b>, pega la dirección, entra con tu correo y contraseña, confirma que eres tú (código o llave de acceso) y activa <b>Copia de seguridad</b>.</li>
</ol></body></html>`;
}

// ---------- API de Immich (solo en local, desde el propio ordenador) ----------
function peticion(puerto, metodo, ruta, cuerpo, token, extra = {}) {
  return new Promise((resolve) => {
    const datos = cuerpo ? JSON.stringify(cuerpo) : null;
    const req = http.request({
      host: '127.0.0.1', port: puerto, path: ruta, method: metodo, timeout: 15000,
      headers: {
        ...(datos ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(datos) } : {}),
        ...(token ? (token.startsWith('key:') ? { 'x-api-key': token.slice(4) } : { Authorization: `Bearer ${token}` }) : {}),
        ...extra,
      },
    }, (res) => {
      let t = '';
      res.on('data', (c) => { t += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(t); } catch { /* respuesta sin JSON */ }
        resolve({ codigo: res.statusCode, json, texto: t });
      });
    });
    req.on('error', (e) => resolve({ codigo: 0, json: null, texto: e.message }));
    req.on('timeout', () => { req.destroy(new Error('sin respuesta')); });
    if (datos) req.write(datos);
    req.end();
  });
}

async function immichResponde(puerto) {
  const r = await peticion(puerto, 'GET', '/api/server/ping');
  return r.json?.res === 'pong';
}

async function esperar(prueba, segundos, paso = 5000) {
  const fin = Date.now() + segundos * 1000;
  while (Date.now() < fin) {
    if (await prueba()) return true;
    await new Promise((r) => setTimeout(r, paso));
  }
  return prueba();
}

// Crea la cuenta de administrador (la primera del servidor) y una clave de API para el propio programa (importar).
async function crearCuenta(puerto, { nombre, email, clave }) {
  const alta = await peticion(puerto, 'POST', '/api/auth/admin-sign-up', { name: nombre, email, password: clave });
  const yaExiste = alta.codigo === 400 && /already|not available/i.test(String(alta.json?.message)); // la nube ya tiene su cuenta (un reintento)
  if (!yaExiste && (alta.codigo === 0 || alta.codigo >= 300)) {
    const msg = alta.json?.message;
    return { ok: false, error: alta.codigo === 0 ? `Tu nube no responde (${alta.texto}). Espera un minuto y vuelve a intentarlo.`
      : `No se pudo crear la cuenta (${alta.codigo}): ${Array.isArray(msg) ? msg.join(', ') : msg || alta.texto}` };
  }
  // Clave de API para el propio programa (estadísticas e importación). Si la cuenta ya existía (un reintento),
  // se entra con los mismos datos y se crea la clave.
  const login = await peticion(puerto, 'POST', '/api/auth/login', { email, password: clave });
  const token = login.json?.accessToken;
  if (!token) {
    return { ok: false, error: yaExiste ? 'Ya hay una cuenta en esta nube y estos datos no coinciden. Escribe el correo y la contraseña de esa cuenta.'
      : `Cuenta creada, pero no se pudo entrar (${login.codigo}). Pulsa otra vez «Crear cuenta».` };
  }
  // clave temporal con todos los permisos: preparar la puerta toca la configuración del servidor (solo administrador).
  // En cuanto la puerta queda activa se cambia por una reducida (cambiarAClaveReducida).
  const k = await peticion(puerto, 'POST', '/api/api-keys', { name: `${marca.producto} (instalación)`, permissions: ['all'] }, token);
  const apiKey = k.json?.secret;
  if (!apiKey) return { ok: false, error: `Cuenta creada, pero falta la clave interna (${k.codigo}). Pulsa otra vez «Crear cuenta».` };
  log('cuenta lista', email, yaExiste ? '(ya existía)' : '(nueva)');
  return { ok: true, apiKey, apiKeyId: k.json?.apiKey?.id || null, usuarioId: alta.json?.id || login.json?.userId };
}

// Permisos de la clave del programa (nombres de Immich 3.x). Cada uno sale de una ruta que el programa llama:
// panel (estadísticas, espacio, sesiones de móviles), visor (src/visor.js: línea de tiempo, fotos, vídeos, álbumes,
// personas y ponerles nombre) y cerrar sesión (borrar su propia clave). Subir queda para la primera copia.
const PERMISOS_CLAVE = ['asset.read', 'asset.view', 'asset.download', 'asset.upload', 'asset.statistics', 'album.read',
  'person.read', 'person.update', 'timeline.read', 'session.read', 'server.about', 'server.storage', 'user.read', 'apiKey.delete'];
// la nube instalada por NubeLocal, además, importa por cable (biblioteca externa: rutas de administrador)
const PERMISOS_INSTALADA = [...PERMISOS_CLAVE, 'library.read', 'library.create', 'library.update'];

// Cambia la clave temporal (todos los permisos) por una nueva con solo PERMISOS_INSTALADA y borra la temporal.
// Si algo falla se sigue con la que había (funciona igual) y se apunta en el registro.
async function cambiarAClaveReducida(puerto) {
  const { apiKey, apiKeyId, claveReducida } = leerEstado();
  if (!apiKey || claveReducida) return { ok: true };
  const k = await peticion(puerto, 'POST', '/api/api-keys', { name: marca.producto, permissions: PERMISOS_INSTALADA }, `key:${apiKey}`);
  if (!k.json?.secret) { log('clave reducida: no se pudo crear', k.codigo, k.texto.slice(0, 200)); return { ok: false }; }
  guardarEstado({ apiKey: k.json.secret, apiKeyId: k.json.apiKey?.id || null, claveReducida: true });
  if (apiKeyId) {
    const b = await peticion(puerto, 'DELETE', `/api/api-keys/${encodeURIComponent(apiKeyId)}`, null, `key:${k.json.secret}`);
    if (b.codigo === 0 || b.codigo >= 300) log('clave reducida: no se pudo borrar la temporal', b.codigo, b.texto.slice(0, 200));
  }
  log('clave reducida: el programa sigue con permisos mínimos');
  return { ok: true };
}

// ---------- verificación en dos pasos (la puerta, puerta/puerta.js) ----------
// La nube solo deja entrar por la puerta: inicio de sesión externo automático y sin contraseña directa.
async function activarPuerta(puerto, apiKey, { cliente, secreto, emisor }) {
  const k = `key:${apiKey}`;
  const cfg = await peticion(puerto, 'GET', '/api/system-config', null, k);
  if (!cfg.json?.oauth) return { ok: false, error: `Tu nube no deja ver su configuración (${cfg.codigo}).` };
  const nueva = {
    ...cfg.json,
    oauth: {
      ...cfg.json.oauth, enabled: true, autoLaunch: true, autoRegister: false, issuerUrl: emisor, clientId: cliente,
      clientSecret: secreto, tokenEndpointAuthMethod: 'client_secret_post', allowInsecureRequests: emisor.startsWith('http:'),
      buttonText: `Entrar con ${marca.producto}`, signingAlgorithm: 'RS256', profileSigningAlgorithm: 'none',
      mobileOverrideEnabled: false, mobileRedirectUri: '',
    },
    passwordLogin: { enabled: false },
  };
  const r = await peticion(puerto, 'PUT', '/api/system-config', nueva, k);
  if (r.codigo >= 300 || r.codigo === 0) return { ok: false, error: `No se pudo activar la verificación en la nube (${r.codigo}): ${r.texto.slice(0, 200)}` };
  log('puerta: nube configurada para entrar solo con verificación');
  return { ok: true };
}

// Tras crear la cuenta: la da de alta en la puerta y la nube deja de aceptar la contraseña sola
async function prepararPuerta(puerto, { nombre, email, clave }, apiKey) {
  const { puerta } = leerEstado();
  if (!puerta?.admin) return { ok: false, error: 'Falta la verificación en dos pasos en esta instalación. Cierra y vuelve a abrir NubeLocal para completarla.' };
  const yo = await peticion(puerto, 'GET', '/api/users/me', null, `key:${apiKey}`);
  if (!yo.json?.id) return { ok: false, error: `Cuenta creada, pero no se pudo leer (${yo.codigo}). Pulsa otra vez «Crear cuenta».` };
  // si la cuenta quedó vinculada a una puerta anterior (reinstalación), se suelta: la nube la vuelve a unir al entrar
  if (yo.json.oauthId) await peticion(puerto, 'POST', '/api/oauth/unlink', {}, `key:${apiKey}`);
  const u = await puertaApi(puerto, puerta.admin, 'POST', 'usuario', { email, nombre, clave, id: yo.json.id });
  if (!u.ok) return { ok: false, error: `Cuenta creada, pero no se pudo preparar la verificación (${u.codigo}): ${u.error || ''}. Pulsa otra vez «Crear cuenta».` };
  const a = await activarPuerta(puerto, apiKey, { cliente: marca.id, secreto: puerta.secreto, emisor: EMISOR_PUERTA });
  if (a.ok) guardarEstado({ puertaActiva: true });
  return a;
}

// Llamadas a la API de administración de la puerta (con su clave, que solo tiene el programa)
function puertaApi(puerto, admin, metodo, ruta, cuerpo) {
  return new Promise((resolve) => {
    const datos = cuerpo ? JSON.stringify(cuerpo) : null;
    const req = http.request({
      host: '127.0.0.1', port: puerto, path: `/puerta/api/${ruta}`, method: metodo, timeout: 15000,
      headers: { Authorization: `Bearer ${admin}`, ...(datos ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(datos) } : {}) },
    }, (res) => {
      let t = '';
      res.on('data', (c) => { t += c; });
      res.on('end', () => { try { resolve({ codigo: res.statusCode, ...JSON.parse(t) }); } catch { resolve({ codigo: res.statusCode, error: t.slice(0, 200) }); } });
    });
    req.on('error', (e) => resolve({ codigo: 0, error: e.message }));
    req.on('timeout', () => req.destroy(new Error('sin respuesta')));
    if (datos) req.write(datos);
    req.end();
  });
}

async function contarFotos(puerto, apiKey) {
  if (!apiKey) return null;
  // las mismas cuentas que el visor (fotos + vídeos de la cuenta de la clave), para que el panel y el visor cuadren;
  // /api/server/statistics suma todos los usuarios del servidor
  const [f, v] = await Promise.all(['IMAGE', 'VIDEO'].map((type) => peticion(puerto, 'POST', '/api/search/statistics', { type }, `key:${apiKey}`)));
  return typeof f.json?.total === 'number' && typeof v.json?.total === 'number' ? f.json.total + v.json.total : null;
}

// Importación por cable: las fotos copiadas a la carpeta «importado» entran como biblioteca externa y se escanean.
async function escanearImportado(puerto, apiKey, usuarioId) {
  const k = `key:${apiKey}`;
  const libs = await peticion(puerto, 'GET', '/api/libraries', null, k);
  if (!Array.isArray(libs.json)) return { ok: false, error: `Tu nube no deja ver las bibliotecas (${libs.codigo}): ${libs.texto.slice(0, 200)}` };
  let lib = libs.json.find((l) => (l.importPaths || []).includes('/importado'));
  if (!lib) {
    const r = await peticion(puerto, 'POST', '/api/libraries', { ownerId: usuarioId, name: 'Importado por cable', importPaths: ['/importado'] }, k);
    lib = r.json;
    if (!lib?.id) return { ok: false, error: `No se pudo crear la biblioteca: ${r.texto.slice(0, 200)}` };
  }
  const s = await peticion(puerto, 'POST', `/api/libraries/${lib.id}/scan`, {}, k);
  return s.codigo > 0 && s.codigo < 300 ? { ok: true } : { ok: false, error: `No se pudo escanear: ${s.texto.slice(0, 200)}` };
}

// ---------- acceso remoto con Tailscale (contenedor «tailscale» del compose) ----------
// docker(args, opciones) lo da la plataforma. Devuelve {ok, direccion} o {ok:false, error}.
// publico=false (WireGuard es el principal): el Funnel se activa una vez en la red de Tailscale (para que el vigía
// pueda usarlo de respaldo) y se apaga en cuanto queda activado; la nube no se queda abierta a internet.
async function conectarRemoto({ docker, compose: ejecutarCompose, abrir, emitir, puerto, publico = true }) {
  const ts = `${marca.id}_tailscale`;
  emitir({ estado: 'preparando' });
  const up = await ejecutarCompose(['--profile', 'remoto', 'up', '-d', 'tailscale'], 20 * 60);
  if (up.codigo) return { ok: false, error: `No arranca la conexión: ${up.salida.slice(-300)}` };

  const status = async () => {
    const r = await docker(['exec', ts, 'tailscale', 'status', '--json'], 30);
    try { return JSON.parse(r.salida); } catch { return null; }
  };
  // 1) iniciar sesión (una vez): el contenedor sin clave queda en «NeedsLogin» con un enlace AuthURL
  let urlAbierta = null;
  const conectado = await esperar(async () => {
    const s = await status();
    if (s?.BackendState === 'Running') return true;
    let url = s?.AuthURL;
    if (!url) {
      const l = await docker(['logs', '--tail', '50', ts], 20);
      url = (l.salida.match(/https:\/\/login\.tailscale\.com\/a\/[\w-]+/) || [])[0];
    }
    if (url && url !== urlAbierta) {
      urlAbierta = url;
      abrir(url);
      emitir({ estado: 'esperando-login', url });
    }
    return false;
  }, 15 * 60, 3000);
  if (!conectado) return { ok: false, error: 'No se completó el inicio de sesión en 15 minutos.' };

  // 2) Funnel: publica Immich con HTTPS en https://<equipo>.<red>.ts.net (la primera vez hay que activarlo)
  emitir({ estado: 'activando' });
  let urlFunnel = null;
  const activo = await esperar(async () => {
    const r = await docker(['exec', ts, 'tailscale', 'funnel', '--bg', '--yes', 'http://puerta:8080'], 40);
    const enlace = (r.salida.match(/https:\/\/login\.tailscale\.com\/f\/\S+/) || [])[0];
    if (r.codigo === 0 && !enlace) return true;
    if (enlace && enlace !== urlFunnel) {
      urlFunnel = enlace;
      abrir(enlace);
      emitir({ estado: 'esperando-login', url: enlace, detalle: 'Pulsa «Enable» para activar el enlace seguro.' });
    }
    log('funnel:', r.codigo, r.salida.slice(-200));
    return false;
  }, 15 * 60, 6000);
  if (!activo) return { ok: false, error: 'No se pudo activar el enlace seguro (Funnel).' };
  if (publico) await docker(['exec', ts, 'tailscale', 'funnel', '--bg', '--yes', '--set-path', '/empezar', '/bienvenida'], 40);
  else {
    const off = await docker(['exec', ts, 'tailscale', 'funnel', 'reset'], 40);
    log('funnel: apagado (WireGuard es el principal)', off.codigo, off.salida.slice(-200));
  }

  const s = await status();
  const dns = (s?.Self?.DNSName || '').replace(/\.$/, '');
  if (!dns) return { ok: false, error: 'Conectado, pero Tailscale no ha dado la dirección del equipo.' };
  const direccion = `https://${dns}`;
  log('remoto listo', direccion, 'puerto local', puerto);
  emitir({ estado: 'listo' });
  return { ok: true, direccion };
}

// Primer puerto libre desde «desde» (si el de siempre lo usa otro programa)
function puertoLibre(desde) {
  const net = require('net');
  const escuchar = (p) => new Promise((res) => {
    const srv = net.createServer().once('error', () => res(false)).once('listening', () => srv.close(() => res(true)));
    srv.listen(p, '0.0.0.0');
  });
  // Docker Desktop publica sus puertos de forma que el listen de arriba a veces SÍ sale bien aunque el puerto esté
  // cogido (2026-12-07: eligió 2283 con el Immich de Docker Desktop en él → «address already in use» al encender):
  // si algo contesta en 127.0.0.1, está ocupado
  const contesta = (p) => new Promise((res) => {
    const s = net.connect({ host: '127.0.0.1', port: p, timeout: 1500 });
    s.once('connect', () => { s.destroy(); res(true); });
    s.once('timeout', () => { s.destroy(); res(false); });
    s.once('error', () => res(false));
  });
  const probar = async (p) => await escuchar(p) && !(await contesta(p));
  return (async () => { for (let p = desde; p < desde + 50; p++) if (await probar(p)) return p; return desde; })();
}

// Cómo volver a lanzar este mismo programa (empaquetado: el .exe; en desarrollo: electron + carpeta de la app).
// Lo rellena main.js.
const lanzador = { exe: process.execPath, args: [] };
const comandoPropio = (...extra) => [lanzador.exe, ...lanzador.args, ...extra].map((p) => `"${p}"`).join(' ');

module.exports = {
  marca, log, detalles, iniciarRegistro, iniciarEstado, leerEstado, guardarEstado, usarLlavero, migrarSecretos,
  PERMISOS_CLAVE, PERMISOS_INSTALADA, cambiarAClaveReducida,
  compose, env, fijarImmichSiNueva, nombreEquipo, paginaBienvenida, immichResponde, esperar, crearCuenta, contarFotos,
  escanearImportado, conectarRemoto, peticion, puertoLibre, lanzador, comandoPropio, activarPuerta, prepararPuerta, puertaApi, puertaEnv, programaPuerta, EMISOR_PUERTA, IMAGEN_NODE,
};
