// UPnP IGD mínimo (sin dependencias): busca el router de casa, abre un puerto hacia este equipo y dice su IP pública.
// Lo usa el acceso por WireGuard (acceso.js). Si el router no tiene UPnP, se explica el paso a mano.
const dgram = require('dgram');
const http = require('http');
const os = require('os');

const SSDP = { host: '239.255.255.250', port: 1900 };
const SERVICIOS = ['urn:schemas-upnp-org:service:WANIPConnection:2', 'urn:schemas-upnp-org:service:WANIPConnection:1', 'urn:schemas-upnp-org:service:WANPPPConnection:1'];

function pedir(url, { metodo = 'GET', cuerpo, cabeceras = {} } = {}, segundos = 6) {
  return new Promise((resolve) => {
    const u = new URL(url);
    const req = http.request({ host: u.hostname, port: u.port || 80, path: u.pathname + u.search, method: metodo, timeout: segundos * 1000,
      headers: { ...(cuerpo ? { 'Content-Length': Buffer.byteLength(cuerpo) } : {}), ...cabeceras } }, (res) => {
      let t = '';
      res.on('data', (c) => { t += c; if (t.length > 512 * 1024) req.destroy(new Error('respuesta demasiado grande')); });
      res.on('end', () => resolve({ codigo: res.statusCode, texto: t }));
    });
    req.on('error', (e) => resolve({ codigo: 0, texto: e.message }));
    req.on('timeout', () => req.destroy(new Error('sin respuesta')));
    if (cuerpo) req.write(cuerpo);
    req.end();
  });
}

// Direcciones IPv4 de la red de casa de este equipo (sin las internas de WSL/Docker/VPN)
function ipsCasa() {
  const r = [];
  for (const [nombre, lista] of Object.entries(os.networkInterfaces())) {
    if (/vEthernet|WSL|docker|tailscale|wireguard|vmware|virtualbox|hyper-v|hamachi|zerotier|radmin|vpn|loopback/i.test(nombre)) continue;
    for (const i of lista || []) if (i.family === 'IPv4' && !i.internal && !/^169\.254\./.test(i.address)) r.push(i.address);
  }
  return r;
}

// Cualquiera de la red puede contestar al SSDP: solo vale una LOCATION http en una IP privada de casa y, además, la
// misma IP que ha contestado (el router habla por sí mismo). Así nadie nos manda a pedir cosas a otro sitio.
const IP_PRIVADA = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)\d{1,3}\.\d{1,3}(\.\d{1,3})?$/;
function locationValida(location, ipQueContesta) {
  try {
    const u = new URL(location);
    return u.protocol === 'http:' && IP_PRIVADA.test(u.hostname) && u.hostname === String(ipQueContesta || '').replace(/^::ffff:/, '');
  } catch { return false; }
}

// 1) SSDP: el router contesta con la dirección de su descripción (LOCATION)
// Se pregunta por cada tarjeta de red de casa (si no, el aviso puede salir por una VPN como Hamachi).
function buscarRouter(segundos = 3) {
  return new Promise((resolve) => {
    const vistos = new Set();
    const ips = ipsCasa();
    const sockets = (ips.length ? ips : [undefined]).map((ip) => preguntar(ip, vistos));
    setTimeout(() => { for (const s of sockets) try { s.close(); } catch { /* ya cerrado */ } resolve([...vistos]); }, segundos * 1000);
  });
}
function preguntar(ip, vistos) {
    const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    s.on('error', () => {});
    s.on('message', (m, de) => {
      const loc = String(m).match(/^location:\s*(\S+)/im);
      if (loc && locationValida(loc[1], de.address)) vistos.add(loc[1]);
    });
    s.bind(0, ip, () => {
      if (ip) try { s.setMulticastInterface(ip); } catch { /* sin multicast en esa tarjeta */ }
      for (const st of ['urn:schemas-upnp-org:device:InternetGatewayDevice:1', 'urn:schemas-upnp-org:device:InternetGatewayDevice:2', 'urn:schemas-upnp-org:service:WANIPConnection:1']) {
        const msg = Buffer.from(`M-SEARCH * HTTP/1.1\r\nHOST: ${SSDP.host}:${SSDP.port}\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: ${st}\r\n\r\n`);
        s.send(msg, SSDP.port, SSDP.host, () => {});
      }
    });
    return s;
}

// 2) en la descripción, el servicio WANIPConnection/WANPPPConnection y su controlURL
async function servicioDe(location) {
  const r = await pedir(location);
  if (r.codigo !== 200) return null;
  for (const tipo of SERVICIOS) {
    const i = r.texto.indexOf(`<serviceType>${tipo}</serviceType>`);
    if (i < 0) continue;
    const bloque = r.texto.slice(i, r.texto.indexOf('</service>', i));
    const ctrl = (bloque.match(/<controlURL>\s*([^<]+?)\s*<\/controlURL>/) || [])[1];
    if (!ctrl) continue;
    // el control tiene que estar en el mismo equipo que la descripción (el router), no en otra dirección
    let control;
    try { control = new URL(ctrl, location); } catch { continue; }
    if (control.protocol !== 'http:' || control.hostname !== new URL(location).hostname) continue;
    return { tipo, control: control.href, location };
  }
  return null;
}

function soap(svc, accion, args = {}) {
  const cuerpo = `<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:${accion} xmlns:u="${svc.tipo}">${
    Object.entries(args).map(([k, v]) => `<${k}>${v}</${k}>`).join('')}</u:${accion}></s:Body></s:Envelope>`;
  return pedir(svc.control, { metodo: 'POST', cuerpo, cabeceras: { 'Content-Type': 'text/xml; charset="utf-8"', SOAPAction: `"${svc.tipo}#${accion}"` } }, 8);
}
const campo = (xml, nombre) => (String(xml).match(new RegExp(`<(?:\\w+:)?${nombre}>([^<]*)<`)) || [])[1] ?? null;

let svcCache = null;
async function router() {
  if (svcCache) return svcCache;
  for (const loc of await buscarRouter()) {
    const s = await servicioDe(loc);
    if (s) { svcCache = s; return s; }
  }
  return null;
}

// IP que el router tiene hacia internet (si es 100.64-127.x o privada, el operador usa CG-NAT o hay doble router)
async function ipRouter() {
  const s = await router();
  if (!s) return null;
  const r = await soap(s, 'GetExternalIPAddress');
  return campo(r.texto, 'NewExternalIPAddress');
}

// Abre puerto (UDP o TCP) del router hacia ipInterna:puertoInterno. Algunos routers no aceptan concesión 0 (para
// siempre): se reintenta con una semana y el servicio la renueva.
async function abrirPuerto({ puerto, protocolo = 'UDP', ipInterna, puertoInterno = puerto, descripcion = 'NubeLocal' }) {
  const s = await router();
  if (!s) return { ok: false, sinUpnp: true, error: 'Tu router no tiene UPnP activado (o no contesta).' };
  ipInterna = ipInterna || ipsCasa()[0];
  let ultimo = null;
  for (const concesion of [0, 604800]) {
    const r = await soap(s, 'AddPortMapping', { NewRemoteHost: '', NewExternalPort: puerto, NewProtocol: protocolo, NewInternalPort: puertoInterno,
      NewInternalClient: ipInterna, NewEnabled: 1, NewPortMappingDescription: descripcion, NewLeaseDuration: concesion });
    if (r.codigo === 200) return { ok: true, ipInterna, concesion };
    ultimo = `${campo(r.texto, 'errorCode') || r.codigo} ${campo(r.texto, 'errorDescription') || ''}`.trim();
  }
  return { ok: false, error: `El router no deja abrir el puerto (${ultimo}).` };
}

async function cerrarPuerto({ puerto, protocolo = 'UDP' }) {
  const s = await router();
  if (!s) return { ok: false };
  const r = await soap(s, 'DeletePortMapping', { NewRemoteHost: '', NewExternalPort: puerto, NewProtocol: protocolo });
  return { ok: r.codigo === 200 };
}

// ¿Sigue abierto el puerto y apunta a este equipo?
async function puertoAbierto({ puerto, protocolo = 'UDP' }) {
  const s = await router();
  if (!s) return null;
  const r = await soap(s, 'GetSpecificPortMappingEntry', { NewRemoteHost: '', NewExternalPort: puerto, NewProtocol: protocolo });
  if (r.codigo !== 200) return { abierto: false };
  return { abierto: true, ipInterna: campo(r.texto, 'NewInternalClient'), concesion: Number(campo(r.texto, 'NewLeaseDuration')) || 0 };
}

module.exports = { locationValida, buscarRouter, router, ipRouter, abrirPuerto, cerrarPuerto, puertoAbierto, ipsCasa };

// Uso directo (también dentro del servidor Linux, en un contenedor con la red del anfitrión):
//   node upnp.js estado | abrir <puerto> [ip] | cerrar <puerto>   → una línea JSON
if (require.main === module) {
  const [orden, puerto, ip] = process.argv.slice(2);
  (async () => {
    let r;
    if (orden === 'abrir') r = await abrirPuerto({ puerto: Number(puerto), ipInterna: ip });
    else if (orden === 'cerrar') r = await cerrarPuerto({ puerto: Number(puerto) });
    else if (orden === 'mirar') r = await puertoAbierto({ puerto: Number(puerto) });
    else { const s = await router(); r = { router: !!s, ipRouter: s ? await ipRouter() : null, ips: ipsCasa() }; }
    process.stdout.write(JSON.stringify(r) + '\n');
  })();
}
