// Prueba real de «Tu servidor privado» contra un servidor Linux de verdad (sin Electron):
//   node scripts/prueba-servidor.js <host> <puertoSsh> <usuario> <contraseña> [carpeta] [datos]
// Comprueba → instala (Docker + Immich + arranque) → crea la cuenta → sube una foto por la API (como la app del
// iPhone) → la cuenta. Con NUBE_REINICIAR=1, además reinicia el servidor y mira que la nube vuelve sola.
const fs = require('fs');
const os = require('os');
const path = require('path');
const c = require('../src/motor/comun');
const servidor = require('../src/motor/servidor');

const [host, puertoSsh, usuario, clave, carpetaArg, datosArg] = process.argv.slice(2);
const DATOS = datosArg || path.join(os.tmpdir(), 'nubelocal-prueba-servidor');
fs.mkdirSync(DATOS, { recursive: true });
c.iniciarRegistro(DATOS);
c.iniciarEstado(DATOS);
const t0 = Date.now();
const paso = (...a) => console.log(`[${Math.round((Date.now() - t0) / 1000)} s]`, ...a);
// llavero de prueba: en el programa real lo cifra safeStorage
servidor.usarLlavero((t) => fs.writeFileSync(path.join(DATOS, 'clave-prueba'), t), () => { try { return fs.readFileSync(path.join(DATOS, 'clave-prueba'), 'utf8'); } catch { return null; } });

(async () => {
  c.guardarEstado({ destino: 'servidor' });
  const d = { host, puertoSsh, usuario, clave };
  const r = await servidor.comprobar(d);
  for (const it of r.items) paso(it.ok ? (it.aviso ? '!' : '✓') : '✕', it.titulo, '·', it.detalle);
  paso('ubicaciones:', JSON.stringify(r.ubicaciones), 'público:', r.publico);
  if (!r.ok) process.exit(1);
  c.guardarEstado({ publico: !!r.publico });

  let ultimo = '';
  const ins = await servidor.instalar({ carpeta: carpetaArg || r.ubicaciones[0].ruta, emitir: (e) => {
    const a = (e.pasos || []).find((p) => p.estado === 'activo' || p.estado === 'error');
    const linea = `${e.porcentaje}% ${a ? `${a.titulo}: ${a.detalle}` : e.mensaje}`;
    if (linea !== ultimo) { ultimo = linea; paso(linea); }
  } });
  paso('instalar →', JSON.stringify(ins));
  if (!ins.ok) { console.log(c.detalles().slice(-3000)); process.exit(2); }

  const cuenta = await servidor.crearCuenta({ nombre: 'Prueba', email: 'prueba@nubelocal.test', clave: 'PruebaCuenta2026!' });
  paso('crearCuenta →', cuenta.ok ? 'ok' : cuenta.error);
  if (!cuenta.ok) process.exit(3);
  c.guardarEstado({ cuenta: 'prueba@nubelocal.test', apiKey: cuenta.apiKey, usuarioId: cuenta.usuarioId });

  // subir una foto por la API, igual que hace la app del iPhone
  const api = await servidor.apiLocal();
  const jpg = fs.readFileSync(process.env.NUBE_FOTO || 'D:/NubeLocal-web/img/foto-perro.jpg');
  const limite = '----nubelocal' + Date.now();
  const campos = { deviceAssetId: `prueba-${Date.now()}`, deviceId: 'prueba-servidor', fileCreatedAt: new Date().toISOString(), fileModifiedAt: new Date().toISOString() };
  const partes = Object.entries(campos).map(([k, v]) => `--${limite}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`).join('');
  const cuerpo = Buffer.concat([Buffer.from(`${partes}--${limite}\r\nContent-Disposition: form-data; name="assetData"; filename="prueba.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`), jpg, Buffer.from(`\r\n--${limite}--\r\n`)]);
  const subida = await new Promise((res) => {
    const req = require('http').request({ host: '127.0.0.1', port: api, path: '/api/assets', method: 'POST', headers: { 'x-api-key': cuenta.apiKey, 'Content-Type': `multipart/form-data; boundary=${limite}`, 'Content-Length': cuerpo.length } },
      (rr) => { let t = ''; rr.on('data', (x) => { t += x; }); rr.on('end', () => res({ codigo: rr.statusCode, t })); });
    req.on('error', (e) => res({ codigo: 0, t: e.message }));
    req.end(cuerpo);
  });
  paso('subir foto →', subida.codigo, subida.t.slice(0, 200));
  await new Promise((r2) => setTimeout(r2, 5000));
  paso('fotos en la nube →', await c.contarFotos(api, cuenta.apiKey));
  const ls = await servidor._prueba.comoRoot(`find ${JSON.stringify((c.leerEstado().carpeta || '') + '/Fotos')} -type f -name '*.jpg' | head -3`, 30);
  paso('archivo en el disco del servidor →', ls.salida.trim() || '(nada)');

  // reconexión del panel con la clave propia, sin contraseña
  servidor.cerrar();
  servidor._prueba.reconectar && paso('panel reconecta con su clave →', await servidor._prueba.reconectar());
  paso('panel: responde →', await c.immichResponde(await servidor.apiLocal()), '· libre GB →', await servidor.libreGB());

  if (process.env.NUBE_REINICIAR === '1') {
    servidor.cerrar();
    const { conectar, comoRoot } = servidor._prueba;
    await conectar(d);
    paso('reiniciando el servidor…');
    await comoRoot('(sleep 2; reboot) >/dev/null 2>&1 &', 20);
    servidor.cerrar();
    await new Promise((r2) => setTimeout(r2, 60000));
    const vuelve = await c.esperar(async () => {
      try { if (!(await servidor._prueba.reconectar())) return false; const p = await servidor.apiLocal(); return p && await c.immichResponde(p); } catch { servidor.cerrar(); return false; }
    }, 1800, 15000);
    paso('tras reiniciar, la nube vuelve sola →', vuelve);
    if (vuelve) paso('fotos tras reiniciar →', await c.contarFotos(await servidor.apiLocal(), cuenta.apiKey));
  }
  servidor.cerrar();
  paso('FIN');
  process.exit(0);
})().catch((e) => { console.error('ERROR', e.stack || e); process.exit(9); });
