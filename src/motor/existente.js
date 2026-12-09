// Nube que ya existía en este ordenador (modo «existente»): el acceso desde fuera es el Tailscale del propio equipo
// (no un contenedor nuestro) y los móviles vinculados son las sesiones de la app Immich en esa nube.
// Solo se lee; lo único que se cambia, y solo al pulsar «Activar», es publicar la nube DENTRO de la red privada de
// Tailscale (tailscale serve, sin Funnel: nada abierto a internet). Nunca se tocan sus contenedores ni sus datos.
const fs = require('fs');
const http = require('http');
const { execFile } = require('child_process');
const c = require('./comun');

const EXES = ['C:\\Program Files\\Tailscale\\tailscale.exe', '/Applications/Tailscale.app/Contents/MacOS/Tailscale'];
const exe = () => EXES.find((r) => { try { return fs.existsSync(r); } catch { return false; } }) || 'tailscale';

const tailscale = (args, seg = 15) => new Promise((resolve) => {
  execFile(exe(), args, { timeout: seg * 1000, windowsHide: true }, (err, salida, errores) => {
    resolve({ codigo: err ? (typeof err.code === 'number' ? err.code : 1) : 0, salida: String(salida || ''), error: String(errores || err?.message || '') });
  });
});
const json = (t) => { try { return JSON.parse(t); } catch { return null; } };

// La dirección https://<equipo>.ts.net[:puerto] que lleva a la nube (127.0.0.1:<puerto>), si ya está publicada
async function leerTailscale(puerto) {
  const st = await tailscale(['status', '--json']);
  const s = json(st.salida);
  if (!s) return { instalado: false, error: st.codigo === 0 ? 'Tailscale no responde.' : 'Tailscale no está instalado en este ordenador.' };
  const dns = String(s.Self?.DNSName || '').replace(/\.$/, '');
  if (s.BackendState !== 'Running' || !dns) return { instalado: true, conectado: false, error: 'Tailscale está instalado pero no conectado en este ordenador.' };
  const sv = json((await tailscale(['serve', 'status', '--json'])).salida) || {};
  let direccion = null;
  for (const [host, w] of Object.entries(sv.Web || {})) {
    // solo si la nube está en la raíz de esa dirección (la app Immich no admite rutas tipo /fotos/)
    const p = new RegExp(`//(127\\.0\\.0\\.1|localhost):${puerto}/?$`).test(String(w?.Handlers?.['/']?.Proxy || ''));
    if (!p || !host.startsWith(`${dns}:`)) continue;
    const pt = host.slice(dns.length + 1);
    direccion = `https://${dns}${pt === '443' ? '' : `:${pt}`}`;
    break;
  }
  return { instalado: true, conectado: true, dns, direccion, ocupados: Object.keys(sv.TCP || {}), ip: (s.Self?.TailscaleIPs || []).find((x) => !x.includes(':')) || null };
}

// Móviles con la app Immich dentro de esta cuenta (las sesiones de iOS y Android)
async function moviles(puerto, apiKey) {
  const r = await c.peticion(puerto, 'GET', '/api/sessions', null, `key:${apiKey}`);
  if (r.codigo !== 200 || !Array.isArray(r.json)) return [];
  // solo la app (no el navegador del móvil: «Mobile Safari», «Chrome»…)
  return r.json.filter((s) => /ios|android/i.test(String(s.deviceOS || '')) && !/safari|chrome|firefox|edge|opera|samsung/i.test(String(s.deviceType || '')))
    .map((s) => ({ nombre: s.deviceType || s.deviceOS, sistema: s.deviceOS, ultima: s.updatedAt || s.createdAt, creada: s.createdAt }));
}

// Móviles en la red de Tailscale de este ordenador (para el asistente: ¿el iPhone ya tiene Tailscale encendido?)
async function movilesTailscale() {
  const s = json((await tailscale(['status', '--json'])).salida);
  if (!s) return { ok: false, error: 'Tailscale no responde en este ordenador.' };
  const lista = Object.values(s.Peer || {}).filter((p) => /^(ios|android)$/i.test(String(p.OS || '')))
    .map((p) => ({ nombre: String(p.DNSName || '').split('.')[0] || p.HostName || p.OS, sistema: p.OS, enLinea: !!p.Online }));
  return { ok: true, moviles: lista };
}

// Lo que rompía la conexión del móvil en una nube ya montada (PC de pruebas, 2026-12-04/05), una vez por arranque:
// - Tailscale sin modo desatendido (Windows): tras reiniciar, el móvil no llega hasta que alguien abre la app.
// - el móvil apuntando a http://100.x:<puerto> (lo que suele poner quien la montó a mano) entra directo a Docker
//   Desktop y las subidas se cortan («Socket error: Parse Error»); por el túnel de Tailscale (serve --tcp) van bien.
// Nunca publica nada nuevo: solo con el acceso por Tailscale ya activado (modo desatendido) y, si lo que contesta
// en la IP de Tailscale :puerto es la nube, el túnel hacia ella.
const abiertoEn = (ip, puerto) => new Promise((resolve) => {
  const tope = setTimeout(() => { q.destroy(); resolve(false); }, 5000);
  const fin = (v) => { clearTimeout(tope); resolve(v); };
  const q = http.get({ host: ip, port: puerto, path: '/api/server/ping', timeout: 3000 }, (r) => {
    let t = '';
    r.on('data', (d) => { t += d; });
    r.on('end', () => fin(r.statusCode === 200 && /pong/.test(t)));
    r.on('error', () => fin(false));
    r.on('aborted', () => fin(false));
  });
  q.once('timeout', () => { q.destroy(); fin(false); });
  q.once('error', () => fin(false));
});
let blindado = false, ultimoIntento = 0;
async function blindar(puerto, tunel) {
  if (blindado || Date.now() - ultimoIntento < 5 * 60000) return;   // si falla, se reintenta a los 5 min
  ultimoIntento = Date.now();
  let ok = true;
  if (process.platform === 'win32') {
    const p = json((await tailscale(['debug', 'prefs'])).salida);
    if (!p) ok = false;
    else if (!p.ForceDaemon) {
      const r = await tailscale(['set', '--unattended'], 30);
      c.log('existente: Tailscale en modo desatendido', r.codigo === 0 ? 'OK' : (r.error || r.salida).trim().slice(0, 200));
      ok = ok && r.codigo === 0;
    }
  }
  const sv = tunel ? json((await tailscale(['serve', 'status', '--json'])).salida) : {};
  if (!sv) ok = false;
  else if (tunel && !Object.keys(sv.TCP || {}).includes(String(puerto))) {
    const r = await tailscale(['serve', '--bg', `--tcp=${puerto}`, `tcp://127.0.0.1:${puerto}`], 30);
    c.log(`existente: la IP de Tailscale :${puerto} por el túnel`, r.codigo === 0 ? 'OK' : (r.error || r.salida).trim().slice(0, 200));
    ok = ok && r.codigo === 0;
  }
  blindado = ok && tunel;   // sin túnel (Immich aún arrancando o puerto solo local) se vuelve a mirar a los 5 min
}

async function estado(puerto, apiKey) {
  const [t, m] = await Promise.all([leerTailscale(puerto), moviles(puerto, apiKey)]);
  if (t.conectado && !blindado) {
    // con el acceso activado la nube ya la ve la red de Tailscale: el túnel no suma a nadie, solo cambia el camino
    const tunel = !!t.direccion && !!t.ip && await abiertoEn(t.ip, puerto);
    if (tunel || t.direccion) blindar(puerto, tunel).catch((e) => c.log('existente: blindar', e.message));
  }
  return {
    existente: true, principal: t.direccion ? 'tailscale' : null, respaldo: null,
    direcciones: t.direccion ? [t.direccion] : [], wireguardDisponible: false,
    tailscale: { instalado: !!t.instalado, conectado: !!t.conectado, direccion: t.direccion || null }, error: t.error || null, moviles: m,
  };
}

// «Activar»: publica la nube solo dentro de la red de Tailscale (los móviles con Tailscale encendido la ven)
async function activar(puerto) {
  const t = await leerTailscale(puerto);
  if (!t.conectado) return { ok: false, error: t.error };
  if (t.direccion) return { ok: true, direccion: t.direccion };
  const libre = [2284, 2285, 2286, 8443].find((p) => !t.ocupados.includes(String(p)));
  if (!libre) return { ok: false, error: 'No hay ningún puerto libre en Tailscale para publicar tu nube.' };
  const r = await tailscale(['serve', '--bg', `--https=${libre}`, `http://127.0.0.1:${puerto}`], 30);
  if (r.codigo !== 0) return { ok: false, error: `Tailscale no ha podido publicar tu nube: ${(r.error || r.salida).trim().slice(0, 200)}` };
  const d = await leerTailscale(puerto);
  c.log('existente: nube publicada en Tailscale', d.direccion);
  return d.direccion ? { ok: true, direccion: d.direccion } : { ok: false, error: 'Tailscale no muestra la dirección tras publicarla.' };
}

module.exports = { estado, activar, leerTailscale, moviles, movilesTailscale };
