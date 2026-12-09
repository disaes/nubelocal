// Acceso desde fuera de casa: el cliente elige el servicio y puede dejar el otro de respaldo.
//   · Tailscale (recomendado): enlace seguro https://fotos-xxxx.<red>.ts.net con Funnel. Nada que abrir en el router.
//   · WireGuard (máxima seguridad, sin terceros): software libre; la nube no se ve desde internet, solo entra el móvil
//     con su llave. El router manda el puerto UDP 51820 a la nube (UPnP o a mano). Con CG-NAT y sin IPv6 no hay entrada.
// Salto automático: el móvil tiene las dos direcciones en la app de Immich (red externa, por orden) y el vigía
// (acceso/vigia.js, un contenedor) enciende el enlace de Tailscale solo cuando WireGuard deja de responder.
// La verificación en dos pasos (la puerta) va delante con los dos métodos: los dos llegan a la puerta, nunca a Immich.
const fs = require('fs');
const path = require('path');
const https = require('https');
const os = require('os');
const crypto = require('crypto');
const c = require('./comun');
const upnp = require('./upnp');

const WG = {
  puerto: 51820,
  red: '10.77.214',            // túnel: la nube es .1, cada móvil .2, .3…
  subredAcceso: '10.213.251.0/24',
  ipPuerta: '10.213.251.10',   // la puerta en la red «acceso» del compose (el túnel solo llega aquí)
  imagen: 'docker.io/linuxserver/wireguard:1.0.20260223@sha256:30fcd4e2d5793935e3e3d913e3e874ecee27bc2bf01b2cb824a5cb01e02a1043',   // versión y huella fijas
};
const direccionWg = () => `http://${WG.red}.1`;   // lo que se pone en la app de Immich con WireGuard
const NOMBRES = { tailscale: 'Tailscale', wireguard: 'WireGuard' };

// ---------- llaves (X25519, el formato de WireGuard) ----------
function claves() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('x25519');
  return {
    privada: privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32).toString('base64'),
    publica: publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64'),
  };
}
const compartida = () => crypto.randomBytes(32).toString('base64');

// ---------- archivos ----------
// El túnel solo deja pasar al puerto 80 de la nube (.1), que va a la puerta; nada más de la casa es alcanzable.
function confServidor(wg) {
  const p = WG.ipPuerta;
  const reglas = (a) => [
    `iptables -t nat -${a} PREROUTING -i %i -d ${WG.red}.1 -p tcp --dport 80 -j DNAT --to-destination ${p}:8080`,
    `iptables -t nat -${a} POSTROUTING -o eth+ -d ${p} -j MASQUERADE`,
    `iptables -${a} FORWARD -i %i -d ${p} -p tcp --dport 8080 -j ACCEPT`,
    `iptables -${a} FORWARD -o %i -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT`,
    `iptables -${a} FORWARD -i %i -j DROP`,
  ].join('; ');
  // latido para el vigía: si WireGuard se para, deja de actualizarse
  const latido = '(while :; do wg show %i latest-handshakes > /tmp/latido && mv -f /tmp/latido /config/wg_confs/latido; sleep 30; done) &';
  return `# ${c.marca.producto}: acceso desde fuera con WireGuard (lo genera el programa; no lo edites)
[Interface]
Address = ${WG.red}.1/24
ListenPort = ${WG.puerto}
PrivateKey = ${wg.privada}
PostUp = ${reglas('A')}; ${latido}
PostDown = ${reglas('D')}
${(wg.moviles || []).map((m) => `
# ${m.nombre} (${m.fecha})
[Peer]
PublicKey = ${m.publica}
PresharedKey = ${m.psk}
AllowedIPs = ${m.ip}/32
`).join('')}`;
}

// La configuración del móvil (va en el QR, una vez). Solo la nube va por el túnel: el resto del móvil, como siempre.
function confMovil(wg, movil, privadaMovil) {
  return `[Interface]
PrivateKey = ${privadaMovil}
Address = ${movil.ip}/32

[Peer]
PublicKey = ${wg.publica}
PresharedKey = ${movil.psk}
Endpoint = ${wg.endpoint}
AllowedIPs = ${WG.red}.1/32
PersistentKeepalive = 25
`;
}

// Enciende/apaga el enlace público de Tailscale según exista /acceso/funnel (lo decide el vigía o el programa).
// Va dentro del contenedor de Tailscale, delante de su arranque normal (containerboot).
const SCRIPT_TS = `#!/bin/sh
# ${c.marca.producto}: enlace de Tailscale (Funnel) encendido solo si existe /acceso/funnel (= acceso/ts/funnel)
/usr/local/bin/containerboot &
B=$!
ant=""
while kill -0 $B 2>/dev/null; do
  sleep 10
  if [ -f /acceso/funnel ]; then q=on; else q=off; fi
  [ "$q" = "$ant" ] && continue
  if [ "$q" = on ]; then
    tailscale funnel --bg --yes http://puerta:8080 >/dev/null 2>&1 && tailscale funnel --bg --yes --set-path /empezar /bienvenida >/dev/null 2>&1 && ant=on
  else
    tailscale funnel reset >/dev/null 2>&1 && ant=off
  fi
done
`;

// ---------- red de casa: UPnP, IP pública, CG-NAT, IPv6 ----------
function ipPublicaEco() {
  const una = (url) => new Promise((resolve) => {
    https.get(url, { timeout: 8000 }, (r) => { let t = ''; r.on('data', (d) => { t += d; }); r.on('end', () => resolve(/^[\d.]+$/.test(t.trim()) ? t.trim() : null)); })
      .on('error', () => resolve(null)).on('timeout', function () { this.destroy(); resolve(null); });
  });
  return una('https://api.ipify.org').then((ip) => ip || una('https://icanhazip.com'));
}
const privadaOCgnat = (ip) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip || '');
// IPv6 global de verdad (sin Teredo 2001:0::/32 ni túneles de VPN como Hamachi)
function ipv6Global() {
  for (const [nombre, lista] of Object.entries(os.networkInterfaces())) {
    if (/teredo|hamachi|zerotier|tailscale|isatap|vethernet|wsl/i.test(nombre)) continue;
    for (const i of lista || []) if (i.family === 'IPv6' && !i.internal && /^[23]/.test(i.address) && !/^2001:0?:/.test(i.address)) return i.address;
  }
  return null;
}

// Diagnóstico desde este ordenador (Windows/Mac: la nube está aquí). En un servidor lo hace diagnosticarServidor.
async function diagnosticar() {
  const r = await upnp.router();
  const ipRouter = r ? await upnp.ipRouter() : null;
  const ipPublica = await ipPublicaEco() || (ipRouter && !privadaOCgnat(ipRouter) ? ipRouter : null);
  const cgnat = !!ipRouter && (privadaOCgnat(ipRouter) || (ipPublica && ipRouter !== ipPublica));
  return { upnp: !!r, ipRouter, ipPublica, cgnat, ipv6: ipv6Global(), ipCasa: upnp.ipsCasa()[0] || null };
}

// ---------- compose: lo que se añade al de comun.js ----------
// acceso: { principal, respaldo } → servicios y perfiles que deben estar encendidos
function perfiles(acceso) {
  const usa = (m) => acceso?.principal === m || acceso?.respaldo === m;
  return [...(usa('tailscale') ? ['remoto'] : []), ...(usa('wireguard') ? ['wireguard'] : []), ...(acceso?.principal ? ['vigia'] : [])];
}

// ---------- vigía (contenedor con node, red del anfitrión) ----------
function configVigia(e, { upnpDesdeVigia }) {
  const a = e.acceso || {};
  return {
    principal: a.principal || null, respaldo: a.respaldo || null,
    tailscale: a.tailscale?.direccion || e.remoto || null,
    wireguard: a.wireguard ? { ip: a.wireguard.ipEsperada || null, puerto: WG.puerto, upnp: upnpDesdeVigia && a.wireguard.modo === 'upnp', ipInterna: a.wireguard.ipInterna || null } : null,
    intervalo: Number(process.env.NUBE_VIGIA_SEGUNDOS) || 60,   // pruebas: más rápido
  };
}

// ---------- activar / cambiar ----------
// motor: el de la plataforma (docker, compose, escribir) + extras: { plataforma, abrirPuertoWg, diagnosticar, reles }.
// Escribe los archivos de acceso, regenera el compose (lo hace quien llama con c.compose) y enciende lo que toque.
async function escribirArchivos(motor) {
  const e = c.leerEstado();
  const wg = e.acceso?.wireguard;
  if (wg?.privada) await motor.escribir('acceso/wg/wg0.conf', confServidor(wg));
  await motor.escribir('acceso/ts/ts-respaldo.sh', SCRIPT_TS);
  await motor.escribir('acceso/vigia/upnp.js', fs.readFileSync(path.join(__dirname, 'upnp.js'), 'utf8'));
  await motor.escribir('acceso/vigia/vigia.js', fs.readFileSync(path.join(__dirname, 'vigia.js'), 'utf8'));
  await motor.escribir('acceso/vigia/vigia.json', JSON.stringify(configVigia(e, { upnpDesdeVigia: motor.plataforma === 'servidor' }), null, 1));
  // el enlace público de Tailscale: siempre si es el principal; si es el respaldo, lo enciende el vigía cuando haga falta
  await interruptorFunnel(motor, e.acceso?.principal === 'tailscale');
}

async function interruptorFunnel(motor, encendido) {
  if (encendido) await motor.escribir('acceso/ts/funnel', 'on\n');
  else if (motor.enDistro) await motor.enDistro('rm -f /opt/nubelocal/acceso/ts/funnel', 20);
  else if (motor.comoRoot) await motor.comoRoot('rm -f /opt/nubelocal/acceso/ts/funnel', 20);
}

// Prepara WireGuard (llaves de la nube, puerto del router) sin tocar el principal. Devuelve {ok, red, aviso, modo}.
async function prepararWireguard(motor, emitir = () => {}) {
  emitir({ estado: 'red', detalle: 'Mirando tu conexión a internet' });
  const red = await motor.diagnosticar();
  c.log('acceso: red', JSON.stringify(red));
  const e = c.leerEstado();
  const wg = { ...(e.acceso?.wireguard || {}) };
  if (!wg.privada) Object.assign(wg, claves(), { moviles: [] });
  // dónde la encontrará el móvil
  let modo, aviso = null, endpointIp = null;
  if (red.directo && red.ipPublica) { modo = 'directo'; endpointIp = red.ipPublica; }       // servidor con IP pública (VPS)
  else if (!red.directo && !red.cgnat && red.ipPublica) { endpointIp = red.ipPublica; modo = 'upnp'; }
  else if (red.ipv6) { endpointIp = red.ipv6; modo = 'ipv6'; aviso = 'Tu operador comparte tu IP con otros clientes (CG-NAT). Usaremos IPv6: funcionará si tu router deja entrar conexiones IPv6 y tu móvil tiene IPv6.'; }
  else {
    return { ok: false, red, cgnat: true, error: 'Tu operador comparte tu dirección de internet con otros clientes (CG-NAT) y no tienes IPv6: WireGuard solo funcionaría dentro de casa. Pide a tu operador «una IP pública» o «salir del CG-NAT» (suele ser gratis), o usa Tailscale, que funciona igual.' };
  }
  wg.ipEsperada = endpointIp;
  wg.endpoint = endpointIp.includes(':') ? `[${endpointIp}]:${WG.puerto}` : `${endpointIp}:${WG.puerto}`;
  // cortafuegos y reenvío (en todos los modos) y, si hace falta, el puerto del router; solo con IPv4 tras router su fallo cuenta
  emitir({ estado: 'router', detalle: 'Abriendo la puerta de WireGuard' });
  const p = await motor.abrirPuertoWg(red, modo);
  if (modo === 'upnp') {
    if (p.ok) wg.ipInterna = p.ipInterna;
    else {
      modo = 'manual';
      wg.ipInterna = p.ipInterna || red.ipCasa;
      aviso = `${p.error} Ábrelo tú una vez en tu router: «reenvío de puertos» → puerto ${WG.puerto}, protocolo UDP, hacia ${wg.ipInterna || 'este equipo'}.`;
    }
  } else if (!p.ok) {
    // IPv6 o servidor con IP pública: no hay router que abrir, así que si falla es el cortafuegos o el reenvío local
    return { ok: false, red, error: `No se pudo abrir la entrada de WireGuard en este equipo: ${p.error || 'error desconocido'}` };
  }
  wg.modo = modo;
  c.guardarEstado({ acceso: { ...(c.leerEstado().acceso || {}), wireguard: wg, red } });
  return { ok: true, red, modo, aviso, endpoint: wg.endpoint };
}

// Un móvil nuevo: llaves propias, entra en la lista de la nube y devuelve la configuración para el QR (una vez:
// su llave privada no se guarda; si se pierde, se crea otro y el anterior se quita).
async function nuevoMovil(motor, nombre = 'iPhone', { sustituir = false } = {}) {
  const e = c.leerEstado();
  const wg = e.acceso?.wireguard;
  if (!wg?.privada) return { ok: false, error: 'WireGuard aún no está preparado.' };
  let moviles = (wg.moviles || []).filter((m) => !(sustituir && m.nombre === nombre));
  const usadas = new Set(moviles.map((m) => m.ip));
  let n = 2;
  while (usadas.has(`${WG.red}.${n}`) && n <= 250) n++;
  if (n > 250) return { ok: false, error: 'Ya hay demasiados móviles. Quita alguno que no uses para añadir otro.' };
  const k = claves();
  const movil = { nombre, publica: k.publica, psk: compartida(), ip: `${WG.red}.${n}`, fecha: new Date().toISOString().slice(0, 10) };
  moviles = [...moviles, movil];
  const nuevo = { ...wg, moviles };
  c.guardarEstado({ acceso: { ...e.acceso, wireguard: nuevo } });
  await motor.escribir('acceso/wg/wg0.conf', confServidor(nuevo));
  await recargarWireguard(motor);
  return { ok: true, conf: confMovil(nuevo, movil, k.privada), movil: { nombre, ip: movil.ip } };
}

async function quitarMovil(motor, ip) {
  const e = c.leerEstado();
  const wg = e.acceso?.wireguard;
  if (!wg) return { ok: false };
  const nuevo = { ...wg, moviles: (wg.moviles || []).filter((m) => m.ip !== ip) };
  c.guardarEstado({ acceso: { ...e.acceso, wireguard: nuevo } });
  await motor.escribir('acceso/wg/wg0.conf', confServidor(nuevo));
  await recargarWireguard(motor);
  return { ok: true };
}

// Recoge los cambios de móviles sin cortar a los demás (si el contenedor ya está encendido)
async function recargarWireguard(motor) {
  const r = await motor.docker(['exec', `${c.marca.id}_wireguard`, 'sh', '-c', 'wg-quick strip /config/wg_confs/wg0.conf > /tmp/wg0 && wg syncconf wg0 /tmp/wg0'], 40);
  if (r.codigo) await motor.docker(['restart', `${c.marca.id}_wireguard`], 60);
}

// Enciende lo elegido: { principal, respaldo } ya guardado en estado.acceso. El compose lo regenera quien llama.
async function encender(motor) {
  const e = c.leerEstado();
  await escribirArchivos(motor);
  const args = perfiles(e.acceso).flatMap((p) => ['--profile', p]);
  const servicios = ['puerta', ...(perfiles(e.acceso).includes('wireguard') ? ['wireguard'] : []), ...(perfiles(e.acceso).includes('vigia') ? ['vigia'] : []),
    ...(perfiles(e.acceso).includes('remoto') ? ['tailscale'] : [])];
  const r = await motor.compose([...args, 'up', '-d', ...servicios], 20 * 60);
  if (r.codigo) return { ok: false, error: `No arranca el acceso desde fuera: ${r.salida.slice(-300)}` };
  // lo que ya no se usa se apaga (p. ej. WireGuard al quitarlo)
  const sobran = [...(perfiles(e.acceso).includes('wireguard') ? [] : ['wireguard']), ...(perfiles(e.acceso).includes('remoto') ? [] : ['tailscale']),
    ...(perfiles(e.acceso).includes('vigia') ? [] : ['vigia'])].map((s) => `${c.marca.id}_${s}`);
  for (const s of sobran) await motor.docker(['rm', '-f', s], 60);
  return { ok: true };
}

// Elige principal y respaldo (null = sin respaldo): prepara WireGuard si hace falta (llaves, router), regenera el
// compose y enciende lo elegido. Si se usa WireGuard y no hay móviles, crea el primero (su configuración va en el QR).
// Tailscale sin conectar todavía → necesitaTailscale (la pantalla sigue con «conectarRemoto»).
async function elegir(motor, { principal, respaldo = null }, emitir = () => {}) {
  const usa = (x) => principal === x || respaldo === x;
  if (usa('wireguard') && !motor.abrirPuertoWg) return { ok: false, error: 'WireGuard aún no está disponible en Mac. Usa Tailscale.' };
  const previo = c.leerEstado().acceso || {};
  let aviso = null, modo = null;
  if (usa('wireguard')) {
    const w = await prepararWireguard(motor, emitir);
    if (!w.ok) return { ...w, ok: false };
    aviso = w.aviso; modo = w.modo;
  }
  c.guardarEstado({ acceso: { ...c.leerEstado().acceso, principal, respaldo } });
  emitir({ estado: 'encendiendo', detalle: 'Encendiendo el acceso desde fuera' });
  // en Mac (solo Tailscale) el compose es el de siempre: el enlace lo enciende conectarRemoto como antes
  let r = { ok: true };
  if (motor.escribirCompose) { await motor.escribirCompose(); r = await encender(motor); }
  if (!r.ok) {
    c.guardarEstado({ acceso: { ...c.leerEstado().acceso, principal: previo.principal || null, respaldo: previo.respaldo || null } });
    return r;
  }
  motor.mantenerAcceso?.();
  const wg = c.leerEstado().acceso?.wireguard;
  const movil = usa('wireguard') && !(wg?.moviles || []).length ? await nuevoMovil(motor, 'iPhone') : null;
  c.log('acceso elegido', principal, respaldo || '(sin respaldo)', modo || '');
  return { ok: true, aviso, modo, necesitaTailscale: usa('tailscale') && !c.leerEstado().acceso?.tailscale?.direccion, movil,
    direcciones: direccionesApp(), endpoint: c.leerEstado().acceso?.wireguard?.endpoint };
}

// Estado para el panel: qué hay, qué está en marcha y qué dice el vigía
async function estado(motor) {
  const e = c.leerEstado();
  const a = e.acceso || (e.remoto ? { principal: 'tailscale' } : {});
  let vigia = null;
  try {
    const r = await motor.leer('acceso/vigia/estado.json');
    if (!r.codigo) vigia = JSON.parse(r.salida);
  } catch { /* sin vigía todavía */ }
  return {
    principal: a.principal || null, respaldo: a.respaldo || null,
    tailscale: a.tailscale?.direccion || e.remoto || null,
    wireguard: a.wireguard?.privada ? { endpoint: a.wireguard.endpoint, modo: a.wireguard.modo, moviles: (a.wireguard.moviles || []).map((m) => ({ nombre: m.nombre, ip: m.ip, fecha: m.fecha })) } : null,
    red: a.red || null, vigia, enRespaldo: !!vigia?.enRespaldo,
  };
}

// Instalaciones anteriores (solo Tailscale, sin elegir): pasan a «Tailscale principal» sin tocar nada más
function migrar() {
  const e = c.leerEstado();
  if (!e.acceso && e.remoto) c.guardarEstado({ acceso: { principal: 'tailscale', respaldo: null, tailscale: { direccion: e.remoto } } });
}

// Direcciones para la app de Immich (red externa, por orden): primero el principal y luego el respaldo
function direccionesApp() {
  const e = c.leerEstado();
  const a = e.acceso || {};
  const de = (m) => (m === 'tailscale' ? a.tailscale?.direccion || e.remoto : m === 'wireguard' && a.wireguard?.privada ? direccionWg() : null);
  return [de(a.principal), de(a.respaldo)].filter(Boolean);
}

module.exports = {
  WG, NOMBRES, claves, confServidor, confMovil, diagnosticar, ipPublicaEco, privadaOCgnat, perfiles, configVigia,
  escribirArchivos, interruptorFunnel, prepararWireguard, elegir, nuevoMovil, quitarMovil, encender, estado, migrar,
  direccionesApp, direccionWg, SCRIPT_TS,
};
