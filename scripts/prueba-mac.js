// Prueba REAL del motor de Mac sin ventanas (la usa la prueba de compatibilidad en GitHub Actions, o un Mac a mano):
//   node scripts/prueba-mac.js [carpeta] [--solo-comprobar]
// Comprueba el Mac → instala (Colima + Immich) → responde → crea la cuenta → sube una foto por la API → la cuenta.
// Escribe docs/prueba-mac.json con cada paso. Necesita recursos/mac (sh scripts/bajar-mac.sh).
// Borrar después: recursos/mac/bin/colima -p nubelocal delete -f  (y la carpeta)
const path = require('path');
const fs = require('fs');
const os = require('os');
const c = require('../src/motor/comun');
const m = require('../src/motor/mac');

const args = process.argv.slice(2);
const soloComprobar = args.includes('--solo-comprobar');
const carpeta = args.find((a) => !a.startsWith('--')) || path.join(os.homedir(), 'Pictures', 'NubeLocalPrueba');
const datos = path.join(os.tmpdir(), 'nubelocal-prueba-mac');
const salida = path.join(__dirname, '..', 'docs', 'prueba-mac.json');
c.iniciarRegistro(datos);
c.iniciarEstado(datos);

const resultado = { inicio: new Date().toISOString(), arch: process.arch, macos: os.release(), carpeta, pasos: [] };
const apuntar = (paso, ok, detalle) => {
  resultado.pasos.push({ paso, ok, detalle, hora: new Date().toISOString() });
  console.log(ok ? 'OK ' : 'MAL', paso, detalle ?? '');
  fs.writeFileSync(salida, JSON.stringify(resultado, null, 1));
};
const fin = (codigo) => { resultado.fin = new Date().toISOString(); resultado.ok = codigo === 0; fs.writeFileSync(salida, JSON.stringify(resultado, null, 1)); process.exit(codigo); };

(async () => {
  const comp = await m.comprobar();
  apuntar('comprobar', comp.ok, comp.items.map((i) => `${i.ok ? (i.aviso ? '!' : '✓') : '✕'} ${i.titulo}: ${i.detalle}`).join(' | '));
  if (soloComprobar) fin(comp.ok ? 0 : 1);

  let ultimo = '';
  const inst = await m.instalar({ carpeta, emitir: (d) => {
    const linea = `${d.porcentaje}% ${d.mensaje}`;
    if (linea !== ultimo) { ultimo = linea; console.log('   ', linea); }
  } });
  apuntar('instalar', !!inst.ok, JSON.stringify(inst));
  if (!inst.ok) { console.log(c.detalles().slice(-4000)); fin(2); }

  const { puerto } = c.leerEstado();
  apuntar('responde en local', await c.immichResponde(puerto), `http://localhost:${puerto}`);
  const cuenta = await c.crearCuenta(puerto, { nombre: 'Prueba', email: 'prueba@nubelocal.test', clave: 'PruebaCuenta2026!' });   // fija: al repetir, la cuenta ya existe
  apuntar('crear cuenta + clave de API', cuenta.ok && !!cuenta.apiKey, cuenta.error || 'cuenta y clave creadas');
  if (!cuenta.ok) fin(3);

  // subir una foto por la API, igual que la app del iPhone
  const jpg = fs.readFileSync(process.env.NUBE_FOTO);
  const limite = '----nubelocal' + Date.now();
  const campos = { deviceAssetId: `prueba-${Date.now()}`, deviceId: 'prueba-mac', fileCreatedAt: new Date().toISOString(), fileModifiedAt: new Date().toISOString() };
  const partes = Object.entries(campos).map(([k, v]) => `--${limite}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`).join('');
  const cuerpo = Buffer.concat([Buffer.from(`${partes}--${limite}\r\nContent-Disposition: form-data; name="assetData"; filename="prueba.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`), jpg, Buffer.from(`\r\n--${limite}--\r\n`)]);
  const subida = await new Promise((res) => {
    const req = require('http').request({ host: '127.0.0.1', port: puerto, path: '/api/assets', method: 'POST', headers: { 'x-api-key': cuenta.apiKey, 'Content-Type': `multipart/form-data; boundary=${limite}`, 'Content-Length': cuerpo.length } },
      (rr) => { let t = ''; rr.on('data', (x) => { t += x; }); rr.on('end', () => res({ codigo: rr.statusCode, t })); });
    req.on('error', (e) => res({ codigo: 0, t: e.message }));
    req.end(cuerpo);
  });
  apuntar('subir una foto', subida.codigo === 201 || subida.codigo === 200, `${subida.codigo} ${subida.t.slice(0, 150)}`);
  await new Promise((r) => setTimeout(r, 5000));
  const n = await c.contarFotos(puerto, cuenta.apiKey);
  apuntar('la foto está en la nube', n >= 1, `fotos+vídeos: ${n}`);
  // la foto tiene que acabar en la carpeta del Mac (montada en la máquina ligera), no dentro de la máquina
  const enDisco = [];
  const buscar = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) buscar(p); else if (/\.jpe?g$/i.test(e.name)) enDisco.push(p); } };
  try { buscar(path.join(carpeta, 'Fotos')); } catch { /* se apunta abajo */ }
  apuntar('la foto está en la carpeta del Mac', enDisco.length >= 1, enDisco.slice(0, 2).join(', ') || 'ninguna');
  const ps = await m.docker(['ps', '--format', '{{.Names}} {{.Status}}'], 30);
  apuntar('contenedores', ps.codigo === 0, ps.salida.replace(/\n/g, ' | '));
  fin(resultado.pasos.every((p) => p.ok) ? 0 : 4);
})().catch((e) => { apuntar('excepción', false, e.stack); fin(1); });
