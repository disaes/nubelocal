// Motor simulado (npm run demo): recorre todas las pantallas con tiempos falsos, sin tocar nada del equipo.
const c = require('./comun');

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

async function comprobar() {
  await pausa(400);
  return {
    ok: true,
    items: [
      { id: 'windows', titulo: 'Versión de Windows', ok: true, detalle: 'Windows 11 (compilación 22631)' },
      { id: 'virtualizacion', titulo: 'Virtualización', ok: true, detalle: 'Activada' },
      { id: 'memoria', titulo: 'Memoria', ok: true, detalle: '16 GB' },
      { id: 'arquitectura', titulo: 'Procesador', ok: true, detalle: '64 bits' },
      { id: 'espacio', titulo: 'Espacio libre', ok: true, aviso: false, detalle: '812 GB libres en el disco con más espacio' },
    ],
    ubicaciones: [
      { ruta: 'D:\\NubeLocal', nombre: 'Disco D:', libreGB: 812, recomendada: true },
      { ruta: 'C:\\Users\\Ana\\Pictures\\NubeLocal', nombre: 'Este equipo (disco del sistema)', libreGB: 96, recomendada: false },
    ],
  };
}

async function instalar({ carpeta, emitir }) {
  c.guardarEstado({ carpeta: carpeta || 'D:\\NubeLocal', puerto: 2283 });
  const pasos = ['Preparando Windows', 'Creando tu espacio privado', 'Instalando el motor', 'Descargando tu nube (unos 2 GB)',
    'Encendiendo tu nube', 'Arranque automático con Windows'].map((titulo, i) => ({ id: `p${i}`, titulo, estado: 'pendiente', detalle: '' }));
  for (let i = 0; i < pasos.length; i++) {
    pasos[i].estado = 'activo';
    for (let k = 0; k < 5; k++) {
      pasos[i].detalle = k < 4 ? 'Trabajando…' : 'Listo';
      emitir({ pasos, porcentaje: Math.round(((i + k / 5) / pasos.length) * 100), mensaje: pasos[i].titulo });
      await pausa(350);
    }
    pasos[i].estado = 'hecho';
  }
  emitir({ pasos, porcentaje: 100, mensaje: 'Instalación terminada' });
  c.guardarEstado({ instalado: true });
  return { ok: true };
}

async function crearCuenta() { await pausa(600); return { ok: true, apiKey: null }; }

async function conectarRemoto(emitir) {
  emitir({ estado: 'preparando' }); await pausa(1000);
  emitir({ estado: 'esperando-login', url: 'https://login.tailscale.com/' }); await pausa(2500);
  emitir({ estado: 'activando' }); await pausa(1000);
  emitir({ estado: 'listo' });
  return { ok: true, direccion: 'https://fotos-1a2b.tail1234.ts.net' };
}

async function importarCable(_destino, emitir) {
  for (let i = 1; i <= 4; i++) { emitir({ mensaje: `Copiando 10${i}APPLE`, porcentaje: i * 22 }); await pausa(500); }
  return { ok: true, carpetas: 4 };
}

// ---------- acceso desde fuera de casa (simulado, en memoria) ----------
const accesoDemo = { principal: null, respaldo: null, moviles: [] };
const DIR_ACCESO = { tailscale: 'https://mi-nube.tail1234.ts.net', wireguard: 'http://10.77.214.1' };
const direccionesDemo = () => [accesoDemo.principal, accesoDemo.respaldo].filter(Boolean).map((k) => DIR_ACCESO[k]);
const usaWg = () => accesoDemo.principal === 'wireguard' || accesoDemo.respaldo === 'wireguard';

async function accesoEstado() {
  await pausa(300);
  const hay = !!accesoDemo.principal;
  return {
    principal: accesoDemo.principal, respaldo: accesoDemo.respaldo,
    tailscale: accesoDemo.principal === 'tailscale' || accesoDemo.respaldo === 'tailscale',
    wireguard: usaWg() ? { endpoint: '88.0.0.1:51820', modo: 'upnp', moviles: accesoDemo.moviles } : null,
    red: null,
    vigia: hay ? { hora: new Date().toISOString(), principalOk: true, detalle: 'WireGuard en marcha', enRespaldo: false,
      eventos: [{ hora: new Date().toISOString(), t: 'vigía en marcha' }] } : null,
    enRespaldo: false,
    direcciones: direccionesDemo(),
    direccionWg: 'http://10.77.214.1',
    plataforma: 'win',
    wireguardDisponible: true,
  };
}

async function accesoNuevoMovil(nombre) {
  await pausa(400);
  const movil = { nombre, ip: '10.77.214.' + (2 + accesoDemo.moviles.length), fecha: new Date().toISOString() };
  accesoDemo.moviles.push(movil);
  return { ok: true, conf: '[Interface]\nPrivateKey = (demo)\n…', movil: { nombre, ip: movil.ip } };
}

async function accesoElegir({ principal, respaldo }, emitir) {
  emitir?.({ estado: 'red', detalle: 'Comprobando tu red…' }); await pausa(700);
  emitir?.({ estado: 'router', detalle: 'Abriendo el puerto de tu router…' }); await pausa(700);
  emitir?.({ estado: 'encendiendo', detalle: 'Encendiendo el acceso…' }); await pausa(700);
  accesoDemo.principal = principal; accesoDemo.respaldo = respaldo || null;
  return {
    ok: true,
    necesitaTailscale: principal === 'tailscale' || respaldo === 'tailscale',
    movil: usaWg() && !accesoDemo.moviles.length ? await accesoNuevoMovil('iPhone') : null,
    direcciones: direccionesDemo(), aviso: null, modo: 'upnp', endpoint: '88.0.0.1:51820',
  };
}

module.exports = {
  plataforma: 'win', comprobar, instalar, crearCuenta, conectarRemoto, importarCable,
  accesoDemo, accesoEstado, accesoElegir, accesoNuevoMovil,
  escribir: async () => {}, reiniciarEquipo: async () => {}, ipCasa: () => '192.168.1.40', arrancarServicio: () => null,
};
