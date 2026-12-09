// Prueba REAL de la subida de Immich con copia y vuelta atrás (motor/actualizar.js), en Windows y aislada:
//   · distro de WSL propia «NubeLocalActualizar» (no toca NubeLocal, NubeLocalPrueba, Ubuntu ni docker-desktop)
//   · nube y estado en F:\NubeActualizarPrueba (lo pesado, fuera de E:), puerto 2295
// Pasos: instala con Immich v3.4.1, cuenta + verificación en dos pasos, sube 5 fotos como la app del iPhone →
//   1) subida a la versión de este programa con un FALLO forzado tras migrar → vuelta atrás: 3.4.1, 5 fotos, se entra
//   2) subida buena → versión nueva, 5 fotos, se entra, y se sube otra foto (6)
//   3) otra revisión no hace nada; reescribir el compose (Ajustes) no cambia la versión
//   4) instalación de antes del fijado (sin estado.immich) que ya corre la versión buena → solo se fija, sin reiniciar
// Uso: node scripts/prueba-actualizar.js   → docs/prueba-actualizar.json
// Con un servidor Linux de prueba (motor «servidor», por SSH) en vez de WSL:
//   NUBE_PRUEBA_SSH=host:puertoSsh:usuario:contraseña  y el puerto 2295 del servidor reenviado a 127.0.0.1:2295
//   (VM QEMU con hostfwd). NUBE_PRUEBA_VM_DESECHABLE=1 borra antes la nube que hubiera en ese servidor.
//   La puerta solo escucha en 127.0.0.1 del servidor (el programa entra por el túnel SSH), así que en la VM hace falta
//   un relé para el hostfwd: sysctl -w net.ipv4.conf.all.route_localnet=1 &&
//   iptables -t nat -I PREROUTING -p tcp --dport 2295 -j DNAT --to-destination 127.0.0.1:2295
//   OJO: nunca en la VM de WSL de Docker Desktop mientras corre el Immich que ya había en el equipo (memoria compartida).
// Borrar después: wsl --unregister NubeLocalActualizar  y la carpeta F:\NubeActualizarPrueba
process.env.NUBE_DISTRO = process.env.NUBE_DISTRO || 'NubeLocalActualizar';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const http = require('http');
const c = require('../src/motor/comun');
c.marca.puerto = 2295;
const versiones = require('../src/motor/versiones');
const SSH = process.env.NUBE_PRUEBA_SSH ? process.env.NUBE_PRUEBA_SSH.split(':') : null;
const w = SSH ? require('../src/motor/servidor') : require('../src/motor/windows');
const actualizar = require('../src/motor/actualizar');

const RAIZ = process.env.NUBE_PRUEBA_RAIZ || 'F:\\NubeActualizarPrueba';
const carpeta = path.join(RAIZ, 'nube');
const datos = path.join(RAIZ, 'datos');
const salida = path.join(__dirname, '..', 'docs', 'prueba-actualizar.json');
c.iniciarRegistro(datos);
c.iniciarEstado(datos);
fs.mkdirSync(datos, { recursive: true });
// llavero de prueba (en el programa real lo cifra safeStorage), como scripts/prueba-servidor.js
if (SSH) w.usarLlavero((t) => fs.writeFileSync(path.join(datos, 'clave-prueba'), t), () => { try { return fs.readFileSync(path.join(datos, 'clave-prueba'), 'utf8'); } catch { return null; } });

const NUEVA = { ...versiones.immich };   // la que trae este programa (v3.4.2)
const VIEJA = {
  version: 'v3.4.1',
  server: 'ghcr.io/immich-app/immich-server:v3.4.1@sha256:7c489add298fc2f92cda4c777de6462aa206877e04087b815f62c7664af0b53b',
  ml: 'ghcr.io/immich-app/immich-machine-learning:v3.4.1@sha256:8adebf414256f6e4f837bfbb66fa94f14f4da7260e3a1d65cbba49e4e35d8764',
};

const resultado = { inicio: new Date().toISOString(), motor: w.plataforma, distro: w.DISTRO, ssh: SSH ? `${SSH[0]}:${SSH[1]}` : null, carpeta, de: VIEJA.version, a: NUEVA.version, pasos: [] };
let fallos = 0;
const apuntar = (paso, ok, detalle) => {
  if (!ok) fallos++;
  resultado.pasos.push({ paso, ok, detalle, hora: new Date().toISOString() });
  console.log(ok ? 'OK ' : 'MAL', paso, detalle ?? '');
  fs.writeFileSync(salida, JSON.stringify(resultado, null, 1));
};

// Subida como la app del iPhone (POST /api/assets); cada foto con bytes distintos para que no se tome por repetida
const FOTOS = ['abuela', 'desayuno', 'perro', 'playa', 'tarta'].map((n) => `D:/NubeLocal-web/img/foto-${n}.jpg`);
function subirFoto(puerto, apiKey, i) {
  const jpg = Buffer.concat([fs.readFileSync(FOTOS[i % FOTOS.length]), crypto.randomBytes(16)]);
  const limite = `----nube${crypto.randomBytes(8).toString('hex')}`;
  const fecha = new Date(Date.UTC(2020 + (i % 6), i % 12, 1 + i)).toISOString();
  const campos = { deviceAssetId: `prueba-act-${i}-${Date.now()}`, deviceId: 'iphone-prueba', fileCreatedAt: fecha, fileModifiedAt: fecha };
  const partes = Object.entries(campos).map(([k, v]) => `--${limite}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`).join('');
  const cuerpo = Buffer.concat([Buffer.from(`${partes}--${limite}\r\nContent-Disposition: form-data; name="assetData"; filename="IMG_${1000 + i}.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`), jpg, Buffer.from(`\r\n--${limite}--\r\n`)]);
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port: puerto, path: '/api/assets', method: 'POST', headers: { 'x-api-key': apiKey, 'Content-Type': `multipart/form-data; boundary=${limite}`, 'Content-Length': cuerpo.length } },
      (res) => { let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => resolve({ codigo: res.statusCode, texto: t })); });
    req.on('error', (e) => resolve({ codigo: 0, texto: e.message }));
    req.end(cuerpo);
  });
}

async function foto(puerto, apiKey) { return (await c.peticion(puerto, 'GET', '/api/users/me', null, `key:${apiKey}`)).codigo; }
const leerCompose = async () => (await w.leer('docker-compose.yml')).salida;
const inicioContenedor = async () => (await w.docker(['inspect', '--format', '{{.State.StartedAt}}', 'nubelocal_server'], 30)).salida.trim();
const copias = async () => (await w.sh(`ls -1 ${w.rutaCopias()} 2>/dev/null`, 30)).salida.split(/\r?\n/).filter(Boolean);
async function entrar(puerto) {
  const a = await c.peticion(puerto, 'POST', '/api/oauth/authorize', { redirectUri: 'app.immich:///oauth-callback' });
  return a.codigo < 300 && /\/puerta\//.test(String(a.json?.url || ''));
}

(async () => {
  // ---------- 0) instalación con la versión vieja ----------
  let e = c.leerEstado();
  if (!e.instalado) {
    Object.assign(versiones.immich, VIEJA);
    let ultimo = '';
    const emitir = (d) => { const l = `${d.porcentaje}% ${d.mensaje}`; if (l !== ultimo) { ultimo = l; console.log('   ', l); } };
    let inst;
    if (SSH) {
      const [host, puertoSsh, usuario, clave] = SSH;
      c.guardarEstado({ destino: 'servidor' });
      const r = await w.comprobar({ host, puertoSsh, usuario, clave });
      if (!r.ok) throw new Error(`servidor: ${JSON.stringify(r.items.filter((x) => !x.ok))}`);
      c.guardarEstado({ publico: !!r.publico });
      if (process.env.NUBE_PRUEBA_VM_DESECHABLE === '1') {
        const b = await w.sh(`cd ${w.raiz} 2>/dev/null && docker compose down -v --remove-orphans; rm -rf ${w.raiz} /srv/nubeactualizar; docker image prune -af >/dev/null; echo limpio`, 600);
        apuntar('servidor de prueba vaciado', /limpio/.test(b.salida), b.salida.slice(-200));
      }
      inst = await w.instalar({ carpeta: '/srv/nubeactualizar', emitir });   // carpeta propia de la prueba
    } else {
      inst = await w.instalar({ carpeta, carpetaDatos: datos, recursos: path.join(__dirname, '..', 'recursos'), opciones: { sinAdministrador: true, sinArranque: true }, emitir });
    }
    apuntar('instalar con Immich 3.4.1', !!inst.ok, inst.error || `puerto ${inst.puerto}`);
    if (!inst.ok) throw new Error('sin instalación');
    const { puerto } = c.leerEstado();
    const datosCuenta = { nombre: 'Prueba', email: 'prueba@nubelocal.test', clave: `Prueba-${crypto.randomBytes(6).toString('hex')}-A1!` };
    const cuenta = await c.crearCuenta(puerto, datosCuenta);
    apuntar('cuenta + clave del programa', cuenta.ok, cuenta.error);
    fs.writeFileSync(path.join(RAIZ, 'cuenta.json'), JSON.stringify({ email: datosCuenta.email, clave: datosCuenta.clave }));
    c.guardarEstado({ cuenta: datosCuenta.email, apiKey: cuenta.apiKey, usuarioId: cuenta.usuarioId });
    const p = await c.prepararPuerta(puerto, datosCuenta, cuenta.apiKey);
    apuntar('verificación en dos pasos activada', p.ok, p.error);
    for (let i = 0; i < 5; i++) {
      const r = await subirFoto(puerto, cuenta.apiKey, i);
      if (r.codigo >= 300) apuntar(`subir foto ${i + 1}`, false, `${r.codigo} ${r.texto.slice(0, 200)}`);
    }
    Object.assign(versiones.immich, NUEVA);
  }
  e = c.leerEstado();
  const { puerto, apiKey } = e;
  await c.esperar(() => c.immichResponde(puerto), 300, 5000);
  const fotosAntes = await c.contarFotos(puerto, apiKey);
  const vAntes = await actualizar._prueba.versionEnMarcha(puerto);
  apuntar('punto de partida: 3.4.1 con 5 fotos', vAntes === VIEJA.version && fotosAntes === 5, `versión ${vAntes}, ${fotosAntes} fotos y vídeos`);
  apuntar('compose fijado a 3.4.1 (sin etiquetas que se muevan)', (await leerCompose()).includes(VIEJA.server) && !/:v3\s|\$\{IMMICH_VERSION/.test(await leerCompose()), 'imagen con versión y huella');

  // ---------- 1) fallo forzado tras migrar → vuelta atrás ----------
  process.env.NUBE_PRUEBA_FALLO = '1';
  let t = Date.now();
  let r = await actualizar.revisar(w);
  apuntar('1. subida con fallo forzado → vuelta atrás', r.vueltaAtras === true, `${JSON.stringify(r)} en ${Math.round((Date.now() - t) / 1000)} s`);
  e = c.leerEstado();
  apuntar('1. sigue en 3.4.1', await actualizar._prueba.versionEnMarcha(puerto) === VIEJA.version && e.immich?.version === VIEJA.version, `estado.immich ${e.immich?.version}`);
  apuntar('1. mismas fotos', await c.contarFotos(puerto, apiKey) === 5, `${await c.contarFotos(puerto, apiKey)} fotos`);
  apuntar('1. se entra (clave del programa y puerta)', await foto(puerto, apiKey) === 200 && await entrar(puerto), '');
  apuntar('1. aviso «vuelta atrás»', e.avisoActualizacion?.tipo === 'vuelta-atras', e.avisoActualizacion?.texto);
  const cps = await copias();
  const ultima = cps[cps.length - 1];
  const tam = (await w.sh(`ls -l ${w.rutaCopias()}/${ultima}`, 30)).salida;
  apuntar('1. copia hecha (base de datos, compose, .env, puerta)', /base-de-datos\.sql\.gz/.test(tam) && /puerta-datos\.tgz/.test(tam) && /\.env|docker-compose\.yml/.test(tam), `${ultima}: ${tam.replace(/\n/g, ' | ').slice(0, 400)}`);
  apuntar('1. no reintenta enseguida la versión que falló', (await actualizar.revisar(w)).error?.includes('no se reintenta') === true, '');

  // ---------- 2) subida buena ----------
  process.env.NUBE_PRUEBA_FALLO = '0';
  c.guardarEstado({ immichFallida: null });
  t = Date.now();
  r = await actualizar.revisar(w);
  apuntar('2. subida a la versión del programa', r.ok === true && r.version === NUEVA.version, `${JSON.stringify(r)} en ${Math.round((Date.now() - t) / 1000)} s`);
  e = c.leerEstado();
  apuntar('2. responde la versión nueva', await actualizar._prueba.versionEnMarcha(puerto) === NUEVA.version && e.immich?.version === NUEVA.version, '');
  apuntar('2. mismas fotos', await c.contarFotos(puerto, apiKey) === 5, '');
  apuntar('2. se entra (clave del programa y puerta)', await foto(puerto, apiKey) === 200 && await entrar(puerto), '');
  const s = await subirFoto(puerto, apiKey, 5);
  apuntar('2. subida de una foto como el iPhone tras actualizar', s.codigo < 300 && await c.esperar(async () => (await c.contarFotos(puerto, apiKey)) === 6, 60, 3000), `${s.codigo}`);
  apuntar('2. aviso «actualizado»', e.avisoActualizacion?.tipo === 'ok', e.avisoActualizacion?.texto);

  // ---------- 3) nada más que hacer; el compose sigue fijado ----------
  const arranque = await inicioContenedor();
  r = await actualizar.revisar(w);
  await w.escribirCompose();   // lo que hace cambiar el acceso desde fuera en Ajustes
  apuntar('3. otra revisión no toca nada', r.nada === true && await inicioContenedor() === arranque, JSON.stringify(r));
  apuntar('3. el compose reescrito sigue en la versión instalada', (await leerCompose()).includes(NUEVA.server), '');

  // ---------- 4) instalación de antes del fijado ----------
  c.guardarEstado({ immich: null });
  await w.escribirCompose();
  apuntar('4. compose de antes (etiqueta)', /\$\{IMMICH_VERSION:-/.test(await leerCompose()), '');
  r = await actualizar.revisar(w);
  apuntar('4. se fija sin reiniciar nada', r.nada === true && c.leerEstado().immich?.version === NUEVA.version && (await leerCompose()).includes(NUEVA.server) && await inicioContenedor() === arranque, JSON.stringify(r));

  resultado.fin = new Date().toISOString();
  resultado.fallos = fallos;
  fs.writeFileSync(salida, JSON.stringify(resultado, null, 1));
  console.log(fallos ? `\n${fallos} FALLOS` : '\nTODO BIEN');
  process.exit(fallos ? 1 : 0);
})().catch((er) => { apuntar('excepción', false, er.stack); process.exit(1); });
