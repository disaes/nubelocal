// El vigía del acceso desde fuera: corre dentro de la nube (contenedor «vigia», node, red del anfitrión) y cada minuto
// mira si el acceso principal responde. Si falla 3 veces seguidas, enciende el respaldo; cuando el principal vuelve a
// ir bien 3 veces seguidas, lo apaga otra vez. Así, con WireGuard de principal, el enlace público de Tailscale solo
// existe mientras WireGuard está caído. El móvil salta solo: la app de Immich prueba sus direcciones por orden.
//   /acceso = acceso/vigia: vigia.json (lo que hay; lo escribe el programa), estado.json (lo que ve, para el panel) y
//             forzar-fallo (pruebas: da el principal por caído)
//   /ts = acceso/ts: funnel (enlace de Tailscale encendido)    /wg = acceso/wg: latido (señal de vida de WireGuard)
const fs = require('fs');
const https = require('https');
const path = require('path');

const DIR = process.env.VIGIA_DIR || '/acceso';
const TS = process.env.VIGIA_TS || '/ts';
const WGD = process.env.VIGIA_WG || '/wg';
let upnp = null;
try { upnp = require(path.join(DIR, 'upnp.js')); } catch { /* sin UPnP */ }

const leer = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const ahora = () => new Date().toISOString();

function pedir(url, segundos = 15) {
  return new Promise((resolve) => {
    const req = https.get(url, { timeout: segundos * 1000 }, (r) => { let t = ''; r.on('data', (d) => { t += d; }); r.on('end', () => resolve({ codigo: r.statusCode, texto: t })); });
    req.on('error', (e) => resolve({ codigo: 0, texto: e.message }));
    req.on('timeout', () => req.destroy(new Error('sin respuesta')));
  });
}
async function ipPublica(cfg) {
  if (cfg.wireguard?.upnp && upnp) { const ip = await upnp.ipRouter().catch(() => null); if (ip) return ip; }
  for (const u of ['https://api.ipify.org', 'https://icanhazip.com']) {
    const r = await pedir(u, 8);
    if (r.codigo === 200 && /^[\d.]+$/.test(r.texto.trim())) return r.texto.trim();
  }
  return null;
}

// ¿Responde este método? {ok, detalle}
async function mirar(metodo, cfg) {
  if (fs.existsSync(path.join(DIR, 'forzar-fallo'))) return { ok: false, detalle: 'Fallo forzado (prueba)' };
  if (metodo === 'tailscale') {
    if (!cfg.tailscale) return { ok: false, detalle: 'Tailscale sin dirección' };
    const r = await pedir(`${cfg.tailscale}/api/server/ping`);
    return /pong/.test(r.texto) ? { ok: true, detalle: 'El enlace de Tailscale responde' } : { ok: false, detalle: `El enlace de Tailscale no responde (${r.codigo || r.texto})` };
  }
  if (metodo === 'wireguard') {
    const w = cfg.wireguard || {};
    // 1) WireGuard vivo: su contenedor deja un latido cada 30 s
    let latido = 0;
    try { latido = fs.statSync(path.join(WGD, 'latido')).mtimeMs; } catch { /* sin latido */ }
    if (Date.now() - latido > 120000) return { ok: false, detalle: 'WireGuard no está en marcha' };
    // 2) el router sigue mandando el puerto a la nube (se vuelve a abrir si se perdió: router reiniciado, etc.)
    if (w.upnp && upnp) {
      const m = await upnp.puertoAbierto({ puerto: w.puerto }).catch(() => null);
      const porCaducar = !!(m?.abierto && m.concesion > 0 && m.concesion < 2 * 86400);
      if (m && (!m.abierto || porCaducar || (w.ipInterna && m.ipInterna !== w.ipInterna))) {
        const a = await upnp.abrirPuerto({ puerto: w.puerto, ipInterna: w.ipInterna }).catch((e) => ({ ok: false, error: e.message }));
        registrar(a.ok ? (porCaducar ? 'La concesión del puerto de WireGuard caducaba: renovada' : 'El router había cerrado la puerta de WireGuard: vuelta a abrir') : `El router no deja abrir la puerta de WireGuard: ${a.error}`);
        if (!a.ok) return { ok: false, detalle: 'El router ya no manda la puerta de WireGuard a la nube' };
      }
    }
    // 3) la dirección de casa no ha cambiado (si cambia, el móvil apunta a la vieja hasta escanear el QR nuevo)
    if (w.ip && !w.ip.includes(':')) {
      const ip = await ipPublica(cfg);
      if (ip && ip !== w.ip) return { ok: false, detalle: `Tu dirección de internet ha cambiado (${w.ip} → ${ip}): vuelve a escanear el QR de WireGuard`, ipNueva: ip };
    }
    return { ok: true, detalle: 'WireGuard en marcha' };
  }
  return { ok: false, detalle: 'Sin método' };
}

let fallos = 0, aciertos = 0, enRespaldo = false;
const previo = leer(path.join(DIR, 'estado.json')) || {};
const eventos = previo.eventos || [];
enRespaldo = !!previo.enRespaldo;
function registrar(t) { eventos.push({ hora: ahora(), t }); while (eventos.length > 20) eventos.shift(); console.log(ahora(), t); }

function funnel(encendido) {
  const f = path.join(TS, 'funnel');
  try { if (encendido) fs.writeFileSync(f, 'on\n'); else fs.rmSync(f, { force: true }); } catch (e) { console.log('funnel:', e.message); }
}

async function vuelta() {
  const cfg = leer(path.join(DIR, 'vigia.json')) || {};
  if (!cfg.principal) { setTimeout(vuelta, 60000); return; }
  const m = await mirar(cfg.principal, cfg);
  if (m.ok) { aciertos++; fallos = 0; } else { fallos++; aciertos = 0; }
  if (!enRespaldo && fallos >= 3 && cfg.respaldo) { enRespaldo = true; registrar(`${cfg.principal} no responde (${m.detalle}): paso al respaldo (${cfg.respaldo})`); }
  if (enRespaldo && aciertos >= 3) { enRespaldo = false; registrar(`${cfg.principal} vuelve a responder: el respaldo (${cfg.respaldo}) se apaga`); }
  if (!cfg.respaldo) enRespaldo = false;
  // Tailscale de principal: su enlace siempre; de respaldo: solo mientras el principal está caído
  funnel(cfg.principal === 'tailscale' || (cfg.respaldo === 'tailscale' && enRespaldo));
  const est = { hora: ahora(), principal: cfg.principal, respaldo: cfg.respaldo, principalOk: m.ok, detalle: m.detalle, fallosSeguidos: fallos, enRespaldo, ipNueva: m.ipNueva || null, eventos };
  try { fs.writeFileSync(path.join(DIR, 'estado.json.nuevo'), JSON.stringify(est, null, 1)); fs.renameSync(path.join(DIR, 'estado.json.nuevo'), path.join(DIR, 'estado.json')); } catch (e) { console.log('estado:', e.message); }
  setTimeout(vuelta, Math.max(5, Number(cfg.intervalo) || 60) * 1000);
}

if (require.main === module) { registrar('vigía en marcha'); vuelta(); }
module.exports = { mirar };
