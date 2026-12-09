// Subida de Immich a prueba de fallos (2026-12-03: «por si alguna versión de Immich rompe el programa»).
// Immich NUNCA se actualiza solo: va fijado por versión y huella (versiones.js) y el compose pinta la versión
// INSTALADA (estado.immich). Solo cuando un NubeLocal nuevo trae otra versión fijada, esto la sube así:
//   1. baja las imágenes nuevas con la nube encendida (si no hay internet, no se toca nada)
//   2. para el servidor y el reconocimiento de caras y hace la COPIA: base de datos entera (pg_dumpall, comprobada),
//      compose, .env y datos de la puerta, en <carpeta>/Sistema/copias/<fecha> (junto a las fotos; se guardan 3)
//   3. enciende la versión nueva y la COMPRUEBA: responde, versión exacta, la clave del programa vale, mismas fotos que
//      antes, el inicio de sesión con la puerta funciona y el reconocimiento de caras está encendido
//   4. si algo falla: VUELTA ATRÁS (versión anterior + base de datos de la copia) y se comprueba otra vez
// Nunca baja de versión. Si el equipo se apaga a mitad, al volver sigue donde iba (estado.actualizandoNube).
// Las fotos no se copian: Immich no las cambia al actualizarse (solo la base de datos), y son demasiados GB.
const c = require('./comun');
const versiones = require('./versiones');

const { marca } = c;
const CONT = { server: `${marca.id}_server`, ml: `${marca.id}_ml`, db: `${marca.id}_postgres` };
const COPIAS_GUARDADAS = 3;
const REINTENTO_TRAS_FALLO = 3 * 24 * 3600 * 1000;   // una versión que falló no se reintenta hasta pasados 3 días…
const INTENTOS_MAX = 3;                               // …ni más de 3 veces con el mismo programa
const comillas = (t) => `'${String(t).replace(/'/g, `'\\''`)}'`;

// ---------- aviso para el panel y la bandeja ----------
let enCurso = null;                 // { texto } mientras dura
const oyentes = new Set();
function alCambiar(fn) { oyentes.add(fn); return () => oyentes.delete(fn); }
function estadoActualizacion() { return { aviso: c.leerEstado().avisoActualizacion || null, enCurso }; }
function emitir() { const e = estadoActualizacion(); for (const fn of oyentes) { try { fn(e); } catch { /* un oyente roto no para nada */ } } }
function progreso(texto) { enCurso = texto ? { texto } : null; c.log('actualizar:', texto || 'fin'); emitir(); }
function avisar(tipo, texto) {
  c.guardarEstado({ avisoActualizacion: { tipo, texto, cuando: new Date().toISOString() } });
  c.log('actualizar: aviso', tipo, texto);
  emitir();
}
function avisoVisto() { c.guardarEstado({ avisoActualizacion: null }); emitir(); }
const ocupado = () => !!enCurso;

// ---------- lo que hay en marcha ----------
async function versionEnMarcha(puerto) {
  const r = await c.peticion(puerto, 'GET', '/api/server/version');
  const j = r.json;
  return j && Number.isInteger(j.major) ? `v${j.major}.${j.minor}.${j.patch}` : null;
}

// Referencia exacta de la imagen con la que corre un contenedor (repo@sha256), para poder volver a ella.
// Si la imagen no tiene huella de registro (cargada a mano), se le pone una etiqueta local que no se borra.
async function refContenedor(motor, contenedor, version) {
  const id = (await motor.docker(['inspect', '--format', '{{.Image}}', contenedor], 30)).salida.trim();
  if (!/^sha256:[0-9a-f]{64}$/.test(id)) return null;
  const rd = (await motor.docker(['image', 'inspect', '--format', '{{join .RepoDigests " "}}', id], 30)).salida.trim().split(/\s+/).filter(Boolean);
  const buena = rd.find((x) => /^ghcr\.io\/immich-app\//.test(x)) || rd[0];
  if (buena) {
    const [repo, huella] = buena.split('@');
    return `${repo}:${version}@${huella}`;
  }
  const etiqueta = `${marca.id}/${contenedor.replace(`${marca.id}_`, 'immich-')}:${version}-anterior`;
  const t = await motor.docker(['tag', id, etiqueta], 30);
  return t.codigo ? null : etiqueta;
}

const huellaDe = (ref) => String(ref || '').split('@')[1] || null;
const mismaImagen = (a, b) => !!a && !!b && (huellaDe(a) ? huellaDe(a) === huellaDe(b) : a === b);

// ---------- comprobación tras cambiar de versión ----------
async function comprobar(motor, esperada, { fotos } = {}) {
  const e = c.leerEstado();
  const puerto = e.puerto;
  const fallos = [];
  // la primera vez tras subir, Immich migra la base de datos: puede tardar varios minutos
  const responde = await c.esperar(() => c.immichResponde(puerto), 15 * 60, 5000);
  if (!responde) return { ok: false, fallos: ['la nube no responde'] };
  const v = await versionEnMarcha(puerto);
  if (v !== esperada.version) fallos.push(`responde la versión ${v || 'desconocida'} y debía ser ${esperada.version}`);
  if (e.apiKey) {
    const yo = await c.peticion(puerto, 'GET', '/api/users/me', null, `key:${e.apiKey}`);
    if (yo.codigo !== 200) fallos.push(`la clave del programa no vale (${yo.codigo})`);
    if (fotos != null) {
      // el recuento puede tardar unos segundos en estar listo tras arrancar; puede haber más (el móvil sube mientras tanto)
      let ahora = null;
      await c.esperar(async () => { ahora = await c.contarFotos(puerto, e.apiKey); return ahora >= fotos; }, 90, 5000);
      if (!(ahora >= fotos)) fallos.push(`había ${fotos} fotos y vídeos y ahora salen ${ahora ?? 'ninguno'}`);
    }
  }
  if (e.puertaActiva) {
    // inicio de sesión: Immich pide a la puerta su configuración y devuelve la dirección para entrar
    const a = await c.peticion(puerto, 'POST', '/api/oauth/authorize', { redirectUri: 'app.immich:///oauth-callback' });
    if (!(a.codigo < 300 && /\/puerta\//.test(String(a.json?.url || '')))) fallos.push(`el inicio de sesión con la verificación no responde (${a.codigo}: ${String(a.json?.message || a.texto).slice(0, 120)})`);
  }
  const ml = await c.esperar(async () => (await motor.docker(['inspect', '--format', '{{.State.Running}}', CONT.ml], 20)).salida.trim() === 'true', 120, 5000);
  if (!ml) fallos.push('el reconocimiento de caras no arranca');
  if (process.env.NUBE_PRUEBA_FALLO === '1' && esperada.version === versiones.immich.version) fallos.push('fallo forzado (prueba)');
  return { ok: fallos.length === 0, fallos };
}

// ---------- copia ----------
async function hacerCopia(motor, dir, info) {
  const d = comillas(dir);
  const sql = `${dir}/base-de-datos.sql.gz`;
  // espacio: al menos lo que ocupa la base de datos (la copia comprimida ocupa bastante menos)
  const tam = Number((await motor.docker(['exec', CONT.db, 'psql', '-U', 'postgres', '-tAc', 'select sum(pg_database_size(datname)) from pg_database'], 60)).salida.trim()) || 0;
  let r = await motor.sh(`mkdir -p ${d} && df -Pk ${d} | tail -n 1 | awk '{print $4}'`, 30);
  const libre = Number(r.salida.trim().split(/\s+/).pop()) * 1024;
  if (r.codigo || !libre) return { ok: false, error: `no se puede preparar la carpeta de la copia (${r.salida.slice(-200)})` };
  if (libre < tam + 512 * 2 ** 20) return { ok: false, error: `no hay espacio para la copia (libres ${Math.round(libre / 2 ** 20)} MB, hacen falta ${Math.round((tam + 512 * 2 ** 20) / 2 ** 20)} MB)` };
  r = await motor.sh(`docker exec ${CONT.db} pg_dumpall --clean --if-exists --username=postgres | gzip > ${comillas(sql)}`, 3600);
  const ok = await motor.sh(`gzip -t ${comillas(sql)} && gzip -dc ${comillas(sql)} | tail -n 5 | grep -q 'PostgreSQL database cluster dump complete'`, 1800);
  if (r.codigo || ok.codigo) return { ok: false, error: `la copia de la base de datos no está completa (${r.salida.slice(-200)})` };
  const raiz = comillas(motor.raiz);
  r = await motor.sh(`cd ${raiz} && cp docker-compose.yml .env puerta.env ${d}/`, 60);
  if (r.codigo) return { ok: false, error: `no se pudo copiar la configuración (${r.salida.slice(-200)})` };
  // datos de la puerta (verificación en dos pasos): pequeños, con la imagen de la puerta que ya está bajada
  r = await motor.docker(['run', '--rm', '-v', `${marca.id}_puerta-datos:/d:ro`, '-v', `${dir}:/c`, c.IMAGEN_NODE, 'tar', 'czf', '/c/puerta-datos.tgz', '-C', '/d', '.'], 300);
  if (r.codigo) c.log('actualizar: copia de la puerta sin hacer (no la toca la actualización):', r.salida.slice(-200));
  await motor.sh(`printf '%s' ${comillas(JSON.stringify(info, null, 1))} > ${d}/info.json`, 30);
  return { ok: true, tam };
}

// Restaura la base de datos de la copia (como dice la guía de Immich, con el search_path corregido)
async function restaurarBase(motor, dir) {
  const sql = comillas(`${dir}/base-de-datos.sql.gz`);
  await motor.compose(['stop', 'immich-server', 'immich-machine-learning'], 300);
  // nadie más conectado a la base de datos de Immich mientras se borra y se vuelve a crear
  await motor.docker(['exec', CONT.db, 'psql', '-U', 'postgres', '-tAc', "select pg_terminate_backend(pid) from pg_stat_activity where datname = 'immich' and pid <> pg_backend_pid()"], 60);
  const r = await motor.sh(`gzip -dc ${sql} | sed "s/SELECT pg_catalog.set_config('search_path', '', false);/SELECT pg_catalog.set_config('search_path', 'public, pg_catalog', true);/g" | docker exec -i ${CONT.db} psql --dbname=postgres --username=postgres -q > ${comillas(`${dir}/restaurar.log`)} 2>&1; echo fin`, 3600);
  // los errores esperables (p. ej. «no se puede borrar el usuario actual») no paran nada: lo que vale es la comprobación
  const n = await motor.docker(['exec', CONT.db, 'psql', '-U', 'postgres', '-d', 'immich', '-tAc', 'select 1'], 60);
  // los demás errores quedan en el registro; si falta algo, lo detecta la comprobación (mismo número de fotos que antes)
  const errores = await motor.sh(`grep -E '^(ERROR|psql:.*ERROR)' ${comillas(`${dir}/restaurar.log`)} | grep -vE 'current user cannot be dropped|already exists' | head -n 5`, 30);
  if (errores.salida.trim()) c.log('actualizar: errores al restaurar:', errores.salida.trim().slice(0, 600));
  return { ok: n.salida.trim() === '1', detalle: r.salida.slice(-200) };
}

async function limpiarCopias(motor) {
  const raiz = motor.rutaCopias();
  const r = await motor.sh(`ls -1 ${comillas(raiz)} 2>/dev/null`, 30);
  const dirs = r.salida.split(/\r?\n/).map((x) => x.trim()).filter((x) => /^\d{8}-\d{6}-[\w.]+-a-[\w.]+$/.test(x)).sort();
  for (const x of dirs.slice(0, Math.max(0, dirs.length - COPIAS_GUARDADAS))) await motor.sh(`rm -rf ${comillas(`${raiz}/${x}`)}`, 120);
}

const sello = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const legible = (v) => String(v).replace(/^v/, '');

// ---------- el cambio de versión ----------
async function encender(motor, immich) {
  c.guardarEstado({ immich });
  await motor.escribirCompose();
  return motor.compose(['up', '-d', 'immich-server', 'immich-machine-learning'], 1800);
}

async function vueltaAtras(motor, plan, motivo) {
  progreso(`Volviendo a la versión de antes (${motivo})`);
  c.guardarEstado({ actualizandoNube: { ...plan, paso: 'vuelta', motivo } });
  const base = await restaurarBase(motor, plan.copia);
  if (!base.ok) c.log('actualizar: la base de datos no se ha podido restaurar:', base.detalle);
  const r = await encender(motor, plan.de);
  const comp = r.codigo ? { ok: false, fallos: [`no enciende (${r.salida.slice(-200)})`] } : await comprobar(motor, plan.de, { fotos: plan.fotos });
  const previo = c.leerEstado().immichFallida;
  const intentos = previo?.version === plan.a.version && previo?.programa === plan.programa ? (previo.intentos || 0) + 1 : 1;
  c.guardarEstado({ immichFallida: { version: plan.a.version, programa: plan.programa, cuando: Date.now(), intentos, motivo } });
  if (base.ok && comp.ok) {
    c.guardarEstado({ actualizandoNube: null });
    progreso(null);
    avisar('vuelta-atras', `No se pudo actualizar tu nube a Immich ${legible(plan.a.version)} (${motivo}). Ha vuelto sola a la versión de antes y está todo como estaba.`);
    return { ok: false, vueltaAtras: true, motivo };
  }
  c.guardarEstado({ actualizandoNube: { ...plan, paso: 'error', motivo: `${motivo}; tras volver: ${comp.fallos.join(', ')}` } });
  progreso(null);
  avisar('error', `Tu nube no ha arrancado bien tras actualizar. Tus fotos no se han tocado y la copia está en ${plan.copia}. Pulsa «Copiar detalles» y escríbenos.`);
  return { ok: false, error: comp.fallos.join(', ') };
}

async function subir(motor, actual) {
  const objetivo = versiones.immich;
  const e = c.leerEstado();
  const programa = c.versionPrograma?.() || null;
  const de = { version: actual, server: await refContenedor(motor, CONT.server, actual), ml: await refContenedor(motor, CONT.ml, actual) };
  if (!de.server || !de.ml) { c.log('actualizar: no sé con qué imagen corre la nube; no se toca'); return { ok: false, error: 'imagen actual desconocida' }; }

  // 1) bajar lo nuevo con la nube encendida
  progreso(`Descargando la versión nueva de tu nube (Immich ${legible(objetivo.version)})`);
  for (const ref of [objetivo.server, objetivo.ml]) {
    const r = await motor.docker(['pull', ref], 3600);
    if (r.codigo) { progreso(null); c.log('actualizar: sin descargar', ref, r.salida.slice(-300)); return { ok: false, error: 'sin descargar (se reintenta luego)' }; }
  }

  // 2) copia
  const fotos = e.apiKey ? await c.contarFotos(e.puerto, e.apiKey) : null;
  const copia = `${motor.rutaCopias()}/${sello()}-${actual}-a-${objetivo.version}`;
  const plan = { de, a: { ...objetivo }, copia, fotos, programa, inicio: new Date().toISOString(), paso: 'copia' };
  c.guardarEstado({ actualizandoNube: plan });
  progreso('Haciendo una copia de tu nube antes de actualizar');
  await motor.compose(['stop', 'immich-server', 'immich-machine-learning'], 300);
  const cp = await hacerCopia(motor, copia, { de, a: objetivo, fotos, fecha: plan.inicio });
  if (!cp.ok) {
    await motor.compose(['up', '-d', 'immich-server', 'immich-machine-learning'], 900);
    c.guardarEstado({ actualizandoNube: null });
    progreso(null);
    avisar('error', `No se ha actualizado tu nube: ${cp.error}. Sigue en la versión de siempre, sin cambios.`);
    return { ok: false, error: cp.error };
  }

  // 3) versión nueva y comprobación
  c.guardarEstado({ actualizandoNube: { ...plan, paso: 'cambio' } });
  progreso(`Actualizando tu nube a Immich ${legible(objetivo.version)} (puede tardar unos minutos)`);
  const r = await encender(motor, objetivo);
  const comp = r.codigo ? { ok: false, fallos: [`no enciende (${r.salida.slice(-200)})`] } : await comprobar(motor, objetivo, { fotos });
  if (!comp.ok) return vueltaAtras(motor, plan, comp.fallos.join(', '));
  return terminar(motor, plan);
}

async function terminar(motor, plan) {
  c.guardarEstado({ actualizandoNube: null, immichFallida: null });
  await limpiarCopias(motor).catch((er) => c.log('actualizar: limpiar copias:', er.message));
  progreso(null);
  const fotos = plan.fotos != null ? `tus ${plan.fotos.toLocaleString('es-ES')} fotos y vídeos` : 'tus fotos y vídeos';
  avisar('ok', `Tu nube se ha actualizado a Immich ${legible(plan.a.version)}. Todo comprobado: ${fotos} siguen ahí y se entra igual.`);
  return { ok: true, version: plan.a.version };
}

// El equipo se apagó a mitad: se sigue donde iba
async function reanudar(motor, plan) {
  c.log('actualizar: reanudando', plan.paso, plan.de?.version, '→', plan.a?.version);
  if (plan.paso === 'copia') {   // aún con la versión de antes: se enciende tal cual y se reintentará
    await encender(motor, plan.de);
    c.guardarEstado({ actualizandoNube: null });
    return { ok: false, error: 'copia interrumpida' };
  }
  if (plan.paso === 'cambio') {
    progreso(`Comprobando la actualización a Immich ${legible(plan.a.version)}`);
    await encender(motor, plan.a);
    const comp = await comprobar(motor, plan.a, { fotos: plan.fotos });
    return comp.ok ? terminar(motor, plan) : vueltaAtras(motor, plan, comp.fallos.join(', '));
  }
  if (plan.paso === 'vuelta') return vueltaAtras(motor, plan, plan.motivo || 'interrumpida');
  // «error»: la vuelta atrás no salió bien; se vuelve a mirar por si ya responde (p. ej. tras reiniciar)
  const comp = await comprobar(motor, plan.de, { fotos: plan.fotos });
  if (comp.ok) { c.guardarEstado({ actualizandoNube: null }); avisar('vuelta-atras', `Tu nube vuelve a funcionar con la versión de antes (Immich ${legible(plan.de.version)}).`); }
  return { ok: comp.ok };
}

// ---------- entrada: mira si toca subir Immich y lo hace ----------
// Lo llama el modo servicio al arrancar y cada pocas horas. Nunca con una nube que no es nuestra (existente).
async function revisar(motor) {
  if (ocupado()) return { ok: false, error: 'ya en marcha' };
  const e = c.leerEstado();
  if (!e.instalado || e.existente || !motor.sh || !motor.escribirCompose) return { ok: true, nada: true };
  const objetivo = versiones.immich;
  try {
    if (e.actualizandoNube) return await reanudar(motor, e.actualizandoNube);
    // tras arrancar el equipo la nube tarda en responder: se espera hasta 10 min; si no, no se toca nada
    if (!(await c.esperar(() => c.immichResponde(e.puerto), 600, 10000))) return { ok: false, error: 'la nube no responde' };
    const actual = await versionEnMarcha(e.puerto);
    if (!actual) return { ok: false, error: 'versión desconocida' };
    if (actual === objetivo.version && e.immich?.version === objetivo.version) return { ok: true, nada: true };
    if (versiones.comparar(actual, objetivo.version) > 0) {
      // nunca hacia atrás: se fija la que hay
      if (e.immich?.version !== actual) {
        c.guardarEstado({ immich: { version: actual, server: await refContenedor(motor, CONT.server, actual), ml: await refContenedor(motor, CONT.ml, actual) } });
        await motor.escribirCompose();
        c.log('actualizar: la nube ya va en', actual, '(más nueva que', objetivo.version, '): se fija esa');
      }
      return { ok: true, nada: true };
    }
    if (actual === objetivo.version) {
      // instalación de antes del fijado que ya corre la versión buena: solo se fija (sin reiniciar nada)
      const server = await refContenedor(motor, CONT.server, actual);
      const ml = await refContenedor(motor, CONT.ml, actual);
      if (mismaImagen(server, objetivo.server) && mismaImagen(ml, objetivo.ml)) {
        c.guardarEstado({ immich: { ...objetivo } });
        await motor.escribirCompose();
        c.log('actualizar: nube de antes del fijado, ya en', actual, ': fijada');
        return { ok: true, nada: true };
      }
    }
    const f = e.immichFallida;
    if (f?.version === objetivo.version && f?.programa === (c.versionPrograma?.() || null)
      && (f.intentos >= INTENTOS_MAX || Date.now() - f.cuando < REINTENTO_TRAS_FALLO)) {
      return { ok: false, error: `Immich ${objetivo.version} falló hace poco; no se reintenta aún` };
    }
    return await subir(motor, actual);
  } catch (er) {
    c.log('actualizar: ERROR', er.stack || er.message);
    progreso(null);
    return { ok: false, error: er.message };
  }
}

module.exports = { revisar, estadoActualizacion, avisoVisto, alCambiar, avisar, ocupado, _prueba: { comprobar, hacerCopia, restaurarBase, versionEnMarcha, refContenedor } };
