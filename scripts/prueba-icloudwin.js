// Prueba real del importador de «Traer mis fotos de iCloud» (src/motor/icloudwin.js) contra una nube Immich:
// una carpeta que hace de «Fotos en iCloud» con fotos que la nube ya tiene (tienen que salir «ya estaban») y una foto
// de prueba única (tiene que subir). Al final borra de la nube la foto de prueba y comprueba que la cuenta vuelve.
//   node scripts/prueba-icloudwin.js <puerto> <apiKey> <carpeta de prueba> <foto 1 que ya está> [<foto 2 que ya está>…]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const iw = require('../src/motor/icloudwin');

const [PUERTO, CLAVE, CARPETA, ...YA] = process.argv.slice(2);
const LIMPIA = process.env.CLAVE_LIMPIAR || CLAVE;   // borrar la foto de prueba pide asset.delete (la clave del programa no lo tiene)
const api = async (ruta, o = {}, clave = CLAVE) => {
  const r = await fetch(`http://127.0.0.1:${PUERTO}/api${ruta}`, { ...o, headers: { 'x-api-key': clave, 'content-type': 'application/json', ...(o.headers || {}) } });
  const t = await r.text(); try { return JSON.parse(t); } catch { return t; }
};
const cuenta = async () => (await api('/search/statistics', { method: 'POST', body: '{"type":"IMAGE"}' })).total + (await api('/search/statistics', { method: 'POST', body: '{"type":"VIDEO"}' })).total;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  let fallo = 0;
  fs.rmSync(CARPETA, { recursive: true, force: true });
  fs.mkdirSync(path.join(CARPETA, 'Photos'), { recursive: true });
  for (const f of YA) fs.copyFileSync(f, path.join(CARPETA, 'Photos', path.basename(f)));
  // foto única: una ya existente con bytes al final (los visores los ignoran; cambia la huella)
  const unica = path.join(CARPETA, 'Photos', `NUBELOCAL-PRUEBA-${Date.now()}.jpg`);
  fs.writeFileSync(unica, Buffer.concat([fs.readFileSync(YA.find((f) => /\.jpe?g$/i.test(f)) || YA[0]), crypto.randomBytes(64)]));
  const suma = crypto.createHash('sha1').update(fs.readFileSync(unica)).digest('hex');
  const antes = await cuenta();
  console.log('antes', antes);
  const indice = path.join(os.tmpdir(), `icloud-indice-${Date.now()}.json`);
  iw.iniciar({ puerto: async () => PUERTO, clave: () => CLAVE, indice, vigilar: path.join(CARPETA, 'Photos') });
  for (let i = 0; i < 60 && iw.estado().fase !== 'al-dia'; i++) await espera(1000);
  const e = iw.estado();
  console.log('importador', JSON.stringify({ fase: e.fase, total: e.total, subidas: e.subidas, repetidas: e.repetidas, fallos: e.fallos, error: e.ultimoError }));
  if (e.subidas !== 1 || e.repetidas !== YA.length || e.fallos) { console.log('FALLO: se esperaba 1 subida y', YA.length, 'ya estaban'); fallo = 1; }
  // segunda vuelta: nada nuevo (el índice evita releer)
  await iw._vuelta();
  const e2 = iw.estado();
  if (e2.subidas !== 1 || e2.pendientes !== 0) { console.log('FALLO: la segunda vuelta repitió trabajo', JSON.stringify(e2)); fallo = 1; }
  const despues = await cuenta();
  console.log('después', despues);
  if (despues !== antes + 1) { console.log('FALLO: la cuenta no subió en 1'); fallo = 1; }
  if (!fs.existsSync(unica)) { console.log('FALLO: borró la foto de la carpeta de iCloud'); fallo = 1; }
  // limpiar: borrar de la nube la foto de prueba (y solo esa, por su huella)
  const r = await api('/assets/bulk-upload-check', { method: 'POST', body: JSON.stringify({ assets: [{ id: 'x', checksum: suma }] }) });
  const id = r.results?.[0]?.assetId;
  if (id) await api('/assets', { method: 'DELETE', body: JSON.stringify({ ids: [id], force: true }) }, LIMPIA);
  await espera(2000);
  const final = await cuenta();
  console.log('tras limpiar', final, id ? `(borrada ${id})` : '(no encontrada)');
  if (final !== antes) { console.log('FALLO: la cuenta no volvió a la de antes'); fallo = 1; }
  fs.rmSync(CARPETA, { recursive: true, force: true }); fs.rmSync(indice, { force: true });
  console.log(fallo ? 'RESULTADO: FALLO' : 'RESULTADO: OK');
  process.exit(fallo);
})();
