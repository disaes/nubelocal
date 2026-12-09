// Vigilante de la nube: cada pasada mira que Docker e Immich estén vivos y arregla lo que pueda (arrancar lo parado,
// reiniciar lo que no responde) y una vez al día guarda una copia de la base de datos.
// Todo lo que toca el sistema entra por parámetros (ejecutar, avisar, log…) para poder probarlo sin WSL.
// El estado queda en <carpeta>/Sistema/salud.json: { comprobado, resumen, acciones: [últimas 50], ultimaCopia… }.
const fs = require('fs');
const path = require('path');
const c = require('./comun');
const { MARCAS, inspeccionarDiscos } = require('./salud-disco');

const MIN = 60 * 1000;
const COPIA_CADA = 23 * 60 * MIN;     // una copia de la base de datos cada 23 h
const COPIAS_GUARDADAS = 14;
const COPIA_MIN_BYTES = 10 * 1024;    // un volcado de menos de 10 KB no vale
const REINTENTO_COPIA = 60 * MIN;     // si la copia falla, se reintenta pasada una hora
const COMPOSE = '/opt/nubelocal/docker-compose.yml';
const comillas = (t) => `'${String(t).replace(/'/g, `'\\''`)}'`;
const dos = (n) => String(n).padStart(2, '0');
// La unidad de la biblioteca se fue y volvió y Docker se quedó con el montaje viejo (2026-12-04 00:36, con
// Docker Desktop: «error while creating mount source path '/run/desktop/mnt/host/f/…': mkdir …: file exists»; en la
// distro, /mnt/f muerto). Ni compose up ni reiniciar el contenedor lo arreglan: hay que volver a montar y reiniciar el motor.
const montajeRancio = (salida) => /error while creating mount source path/i.test(salida)
  || (/mount/i.test(salida) && /transport endpoint is not connected|stale file handle|no such device/i.test(salida));
const REPARAR_MONTAJE_CADA = 15 * MIN;

// ejecutar(orden, segundos) → { codigo, salida }: orden de shell DENTRO de la distro (windows.js: enDistro)
// carpeta/carpetaLinux: raíz del motor en el disco del sistema (host / vista desde la distro).
// biblioteca: carpeta Fotos elegida por el usuario, independiente de la BD y sus copias.
function crearVigilante({ ejecutar, avisar = () => {}, log = () => {}, carpeta, carpetaLinux = carpeta, biblioteca = path.join(carpeta, 'Fotos'), vhdx, puerto,
  inspeccionar = () => inspeccionarDiscos({ biblioteca, sistema: carpeta, vhdx }),
  arrancarServicio = () => {}, immichResponde = (p) => c.immichResponde(p), ahora = () => Date.now() }) {
  const id = c.marca.id;
  const NOMBRES = { server: `${id}_server`, ml: `${id}_ml`, db: `${id}_postgres`, redis: `${id}_redis`, puerta: `${id}_puerta` };
  const necesarios = Object.values(NOMBRES);
  const rutaJson = path.join(carpeta, 'Sistema', 'salud.json');
  const dirCopias = `${carpetaLinux}/Sistema/copias-bd`;

  let estado = { comprobado: null, resumen: '', acciones: [] };
  try { estado = { ...estado, ...JSON.parse(fs.readFileSync(rutaJson, 'utf8')) }; } catch { /* aún no hay */ }
  const reiniciando = {};        // contenedor → pasadas seguidas en restarting
  const unhealthy = {};          // contenedor → pasadas seguidas en (unhealthy)
  let fallosApi = 0;
  let ultimoReinicioServer = 0;
  let ultimoArranqueDocker = 0;
  let sinRespuestaDesde = null;
  let avisado = false;
  let enMarcha = false;
  let ultimaReparacionMontaje = -Infinity;

  const accion = (texto) => {
    log('salud:', texto);
    estado.acciones.push({ cuando: new Date(ahora()).toISOString(), texto });
    estado.acciones = estado.acciones.slice(-50);
  };
  const guardar = () => {
    try {
      fs.mkdirSync(path.dirname(rutaJson), { recursive: true });
      fs.writeFileSync(rutaJson, JSON.stringify(estado, null, 1));
    } catch (e) { log('salud: no se pudo guardar salud.json:', e.message); }
  };

  // ¿la nube no responde desde hace más de 10 min? → un aviso visible (una vez por caída)
  const vigilarSilencio = (responde) => {
    const t = ahora();
    if (responde) { sinRespuestaDesde = null; avisado = false; return; }
    if (sinRespuestaDesde === null) sinRespuestaDesde = t;
    if (!avisado && t - sinRespuestaDesde > 10 * MIN) {
      avisado = true;
      avisar('error', 'Tu nube lleva más de 10 minutos sin responder y el vigilante no ha podido arreglarlo. Si usas un disco externo, comprueba que está conectado.');
    }
  };

  async function copiaBd() {
    const t = ahora();
    if (estado.ultimaCopia && t - Date.parse(estado.ultimaCopia) < COPIA_CADA) return;
    if (estado.ultimoIntentoCopia && t - Date.parse(estado.ultimoIntentoCopia) < REINTENTO_COPIA) return;
    estado.ultimoIntentoCopia = new Date(t).toISOString();
    const d = new Date(t);
    const nombre = `immich-${d.getFullYear()}${dos(d.getMonth() + 1)}${dos(d.getDate())}-${dos(d.getHours())}${dos(d.getMinutes())}.dump`;
    const archivo = `${dirCopias}/${nombre}`;
    const r = await ejecutar(`mkdir -p ${comillas(dirCopias)} && docker exec ${NOMBRES.db} pg_dump -U postgres -Fc immich > ${comillas(archivo)}`, 3600);
    const tam = Number((await ejecutar(`stat -c %s ${comillas(archivo)}`, 30)).salida.trim()) || 0;
    if (r.codigo || tam <= COPIA_MIN_BYTES) {
      await ejecutar(`rm -f ${comillas(archivo)}`, 30);
      accion(`copia de la base de datos FALLIDA (${tam} bytes${r.codigo ? `, código ${r.codigo}` : ''}): ${String(r.salida).slice(-150)}`);
      return;
    }
    estado.ultimaCopia = new Date(t).toISOString();
    accion(`copia de la base de datos hecha: ${nombre} (${Math.round(tam / 1024)} KB)`);
    await ejecutar(`cd ${comillas(dirCopias)} && ls -1t immich-*.dump | tail -n +${COPIAS_GUARDADAS + 1} | while IFS= read -r f; do rm -f -- "$f"; done`, 60);
  }

  // Montaje rancio: se vuelve a montar la unidad en la distro, se reinicia dockerd (los contenedores vuelven con
  // restart: always), compose up y se comprueba que el servidor ve la biblioteca. Como mucho cada 15 min y solo con
  // la biblioteca legible desde Windows (sin el disco, reiniciar no sirve: la pausa por disco se encarga).
  async function repararMontaje(salida, disco) {
    if (!montajeRancio(String(salida || ''))) return false;
    const t = ahora();
    if (!disco.bibliotecaOk || t - ultimaReparacionMontaje < REPARAR_MONTAJE_CADA) return false;
    ultimaReparacionMontaje = t;
    const letra = /^[a-z]:/i.test(biblioteca) ? biblioteca[0].toLowerCase() : null;
    accion(`Docker se quedó con el montaje viejo de la biblioteca${letra ? ` (${letra.toUpperCase()}:)` : ''}: se vuelve a montar y se reinicia el motor`);
    // C: nunca se va; desmontarla dejaría la distro sin su disco
    if (letra && letra !== 'c') await ejecutar(`umount -l /mnt/${letra} 2>/dev/null; mkdir -p /mnt/${letra} && mount -t drvfs ${letra.toUpperCase()}: /mnt/${letra} -o metadata`, 60);
    await ejecutar('pkill dockerd; for i in $(seq 30); do pidof dockerd >/dev/null || break; sleep 1; done; rm -f /var/run/docker.pid; (nohup dockerd >/var/log/dockerd.log 2>&1 &)', 90);
    let vivo = false;
    for (let i = 0; i < 24 && !vivo; i++) vivo = !(await ejecutar('sleep 5; docker info', 30)).codigo;
    const up = vivo ? await ejecutar(`docker compose -f ${COMPOSE} up -d`, 600) : { codigo: 1, salida: 'el motor no vuelve' };
    const pruebas = MARCAS.map((m) => `test -r /data/${m}/.immich`).join(' && ');
    let ve = false;
    for (let i = 0; i < 18 && !up.codigo && !ve; i++) ve = !(await ejecutar(`sleep 10; docker exec ${NOMBRES.server} sh -c ${comillas(pruebas)}`, 40)).codigo;
    if (ve) { accion('Montaje arreglado: el servidor vuelve a ver la biblioteca'); return true; }
    accion(`No se pudo arreglar el montaje: ${String(up.salida).slice(-150)}`);
    avisar('error', 'El disco de tus fotos se desconectó y volvió, y tu nube no consigue volver a usarlo. Reinicia el ordenador para que lo monte de nuevo.');
    return false;
  }

  async function revisar() {
    const t = ahora();
    const disco = await inspeccionar();
    Object.assign(estado, disco);
    estado.avisosDisco ||= {};
    const aviso = (clave, texto) => {
      if (estado.avisosDisco[clave] === undefined || t - estado.avisosDisco[clave] >= 60 * MIN) {
        estado.avisosDisco[clave] = t;
        avisar('error', texto);
      }
    };
    for (const [clave, valor, nombre] of [['sistema', disco.libreSistema, 'sistema'], ['datos', disco.libreDatos, 'datos']]) {
      if (typeof valor === 'number' && valor < 30) aviso(clave, `Quedan ${valor.toFixed(1)} GB libres en el disco de ${nombre}; el mínimo es 30 GB.`);
      else if (valor > 35) delete estado.avisosDisco[clave];
    }
    if (disco.vhdxGB > 40) aviso('vhdx', `El disco virtual de Docker ocupa ${disco.vhdxGB.toFixed(1)} GB (tope: 40 GB). Comprueba si se están guardando fotos dentro de Docker.`);
    else delete estado.avisosDisco.vhdx;
    if (!disco.bibliotecaOk) {
      estado.pausaDisco = true;
      estado.discoOkSeguidas = 0;
      aviso('biblioteca', `Biblioteca no disponible: ${disco.motivo || biblioteca}. Immich queda en pausa hasta que el disco vuelva.`);
    }
    // Docker no contesta (se cayó el disco o la distro): se vuelve a arrancar, como mucho cada 15 min
    const info = await ejecutar('docker info', 30);
    if (info.codigo) {
      if (t - ultimoArranqueDocker >= 15 * MIN) {
        ultimoArranqueDocker = t;
        accion('Docker no contesta: se vuelve a arrancar');
        try { arrancarServicio(); } catch (e) { accion(`no se pudo arrancar Docker: ${e.message}`); }
      }
      estado.resumen = 'Docker no contesta';
      vigilarSilencio(false);
      return;
    }
    const ps = await ejecutar("docker ps -a --format '{{.Names}}\\t{{.State}}\\t{{.Status}}'", 60);
    const cont = {};
    for (const l of ps.salida.split(/\r?\n/)) {
      const [nombre, est, detalle] = l.split('\t');
      if (nombre) cont[nombre] = { estado: est, detalle: detalle || '' };
    }
    // en pausa: alguien lo ha parado a propósito (p. ej. una actualización); no se toca nada
    if (necesarios.some((n) => cont[n]?.estado === 'paused')) { estado.resumen = 'En pausa: no se toca nada'; return; }

    const conBiblioteca = `${NOMBRES.server} ${NOMBRES.ml}`;
    if (estado.pausaDisco) {
      if (disco.bibliotecaOk) estado.discoOkSeguidas = (estado.discoOkSeguidas || 0) + 1;
      if (disco.bibliotecaOk && estado.discoOkSeguidas >= 2) {
        const politica = await ejecutar(`docker update --restart=always ${conBiblioteca}`, 60);
        const up = politica.codigo ? politica : await ejecutar(`docker compose -f ${COMPOSE} up -d`, 600);
        if (!up.codigo) {
          estado.pausaDisco = false;
          delete estado.avisosDisco.biblioteca;
          accion('Biblioteca disponible durante 2 pasadas: Immich levantado');
          estado.resumen = 'Biblioteca recuperada: Immich arrancando';
          return;
        }
        accion(`No se pudo reanudar Immich: ${up.salida}`);
        if (await repararMontaje(up.salida, disco)) { estado.pausaDisco = false; delete estado.avisosDisco.biblioteca; estado.resumen = 'Biblioteca recuperada: montaje rehecho'; return; }
      }
      // También se repite al arrancar el vigilante: Docker no debe levantar estos contenedores solo.
      await ejecutar(`docker update --restart=no ${conBiblioteca}`, 60);
      const vivos = [NOMBRES.server, NOMBRES.ml].filter((n) => cont[n] && !['exited', 'dead', 'created'].includes(cont[n].estado));
      if (vivos.length) await ejecutar(`docker stop -t 20 ${vivos.join(' ')}`, 120);
      estado.resumen = disco.bibliotecaOk ? 'En pausa: el disco ha vuelto, esperando otra comprobación' : 'En pausa: biblioteca no disponible';
      if (cont[NOMBRES.db]?.estado === 'running') await copiaBd();
      return; // Nunca compose up mientras falta la biblioteca, aunque falte otro contenedor.
    }
    if (cont[NOMBRES.server]?.estado === 'running') {
      const pruebas = MARCAS.map((m) => `test -r /data/${m}/.immich`).join(' && ');
      const montaje = await ejecutar(`docker exec ${NOMBRES.server} sh -c ${comillas(pruebas)}`, 30);
      if (montaje.codigo) {
        accion('Montaje de la biblioteca perdido: se reinicia el servidor');
        const r = await ejecutar(`docker restart ${NOMBRES.server}`, 180);
        await repararMontaje(r.salida, disco);
        estado.resumen = 'Reiniciando el servidor: montaje perdido';
        return;
      }
    }

    const noCorren = necesarios.filter((n) => cont[n]?.estado !== 'running');   // restarting, dead, created, exited o ausente
    const faltan = noCorren.filter((n) => cont[n]?.estado !== 'restarting');
    let composeHecho = false;
    if (faltan.length) {
      accion(`falta o está parado: ${faltan.join(', ')}; se ejecuta compose up -d`);
      composeHecho = true;
      const r = await ejecutar(`docker compose -f ${COMPOSE} up -d`, 600);
      if (r.codigo) { accion(`compose up -d falló (${r.codigo}): ${String(r.salida).slice(-150)}`); await repararMontaje(r.salida, disco); }
    }
    const reiniciados = [];
    for (const n of necesarios) {
      if (cont[n]?.estado === 'restarting') {
        reiniciando[n] = (reiniciando[n] || 0) + 1;
        if (reiniciando[n] >= 2) {
          reiniciando[n] = 0;
          accion(`${n} lleva 2 pasadas en restarting: docker restart`);
          avisar('error', `${n} no deja de reiniciarse; el vigilante lo está reiniciando.`);
          await ejecutar(`docker restart ${n}`, 300);
          reiniciados.push(n);
        }
      } else reiniciando[n] = 0;
      if (cont[n] && /\(unhealthy\)/.test(cont[n].detalle)) {
        unhealthy[n] = (unhealthy[n] || 0) + 1;
        if (unhealthy[n] >= 3) {
          unhealthy[n] = 0;
          accion(`${n} lleva 3 pasadas (unhealthy): docker restart`);
          await ejecutar(`docker restart ${n}`, 300);
          reiniciados.push(n);
        }
      } else unhealthy[n] = 0;
    }
    // la API local de Immich: con el servidor en marcha, 2 pasadas sin responder → reinicio (y 10 min de margen)
    let responde = true;
    if (cont[NOMBRES.server]?.estado === 'running') {
      responde = await immichResponde(puerto);
      fallosApi = responde ? 0 : fallosApi + 1;
      if (!responde && cont[NOMBRES.puerta]?.estado !== 'running') {
        // la puerta está caída: se levanta con compose, sin tocar el servidor de Immich
        if (!composeHecho) {
          accion(`${NOMBRES.puerta} no está en marcha y la API no responde; se ejecuta compose up -d`);
          const r = await ejecutar(`docker compose -f ${COMPOSE} up -d`, 600);
          if (r.codigo) { accion(`compose up -d falló (${r.codigo}): ${String(r.salida).slice(-150)}`); await repararMontaje(r.salida, disco); }
        }
        fallosApi = 0;
      } else if (fallosApi >= 2 && t - ultimoReinicioServer >= 10 * MIN) {
        fallosApi = 0;
        ultimoReinicioServer = t;
        accion(`${NOMBRES.server} no responde: docker restart`);
        await ejecutar(`docker restart ${NOMBRES.server}`, 300);
      }
    } else responde = false;
    vigilarSilencio(responde);
    const malSanos = necesarios.filter((n) => cont[n]?.estado === 'running' && /\((unhealthy|health: starting)\)/.test(cont[n].detalle) && !reiniciados.includes(n));
    const problemas = [...noCorren.map((n) => `${n} ${cont[n]?.estado === 'restarting' ? 'reiniciándose' : 'parado'}`), ...malSanos.map((n) => `${n} no está sano`), ...reiniciados.map((n) => `${n} reiniciado`), ...(responde ? [] : ['la API no responde'])];
    estado.resumen = problemas.length ? `Arreglando: ${problemas.join(', ')}` : 'Todo en marcha';
    if (responde && cont[NOMBRES.db]?.estado === 'running') await copiaBd();
  }

  async function pasada() {
    if (enMarcha) return;
    enMarcha = true;
    try { await revisar(); } catch (e) { accion(`error en la pasada: ${e.message}`); estado.resumen = `Error: ${e.message}`; }
    finally { estado.comprobado = new Date(ahora()).toISOString(); guardar(); enMarcha = false; }
  }

  return { pasada, estado: () => estado };
}

module.exports = { crearVigilante };
