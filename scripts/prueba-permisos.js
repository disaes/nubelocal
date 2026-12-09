// Comprueba contra una nube Immich real que la clave reducida del programa (c.PERMISOS_CLAVE) sirve para todo lo que
// usan el panel, el visor y el importador de iCloud. Crea la clave con una clave de administrador, prueba cada ruta y
// la borra con ella misma (como «cerrar sesión»).   node scripts/prueba-permisos.js <puerto> <clave admin>
const c = require('../src/motor/comun');
const [PUERTO, ADMIN] = process.argv.slice(2);
const api = async (clave, metodo, ruta, cuerpo) => {
  const r = await fetch(`http://127.0.0.1:${PUERTO}/api/${ruta}`, { method: metodo, headers: { 'x-api-key': clave, 'content-type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const t = Buffer.from(await r.arrayBuffer());
  let j = null; try { j = JSON.parse(t.toString()); } catch {}
  return { codigo: r.status, j, bytes: t.length };
};
(async () => {
  let fallo = 0;
  const k = await api(ADMIN, 'POST', 'api-keys', { name: 'NubeLocal prueba de permisos', permissions: c.PERMISOS_CLAVE });
  if (!k.j?.secret) { console.log('no se pudo crear la clave', k.codigo, JSON.stringify(k.j)); process.exit(1); }
  const K = k.j.secret;
  const foto = (await api(K, 'POST', 'search/metadata', { type: 'IMAGE', size: 1 })).j?.assets?.items?.[0];
  const video = (await api(K, 'POST', 'search/metadata', { type: 'VIDEO', size: 1 })).j?.assets?.items?.[0];
  const personas = (await api(K, 'GET', 'people?withHidden=false&size=500')).j?.people || [];
  const buckets = (await api(K, 'GET', 'timeline/buckets')).j || [];
  const casos = [
    ['GET', 'users/me'], ['GET', 'server/storage'], ['GET', 'server/about'], ['GET', 'sessions'],
    ['POST', 'search/statistics', { type: 'IMAGE' }], ['POST', 'search/statistics', { type: 'VIDEO' }],
    ['POST', 'search/metadata', { size: 5 }], ['POST', 'search/random', { size: 5 }], ['GET', 'search/cities'],
    ['POST', 'search/smart', { query: 'playa', size: 5 }],
    ['GET', 'albums'], ['GET', 'timeline/buckets'],
    buckets[0] && ['GET', `timeline/bucket?timeBucket=${encodeURIComponent(buckets[0].timeBucket)}`],
    foto && ['GET', `assets/${foto.id}`], foto && ['GET', `albums?assetId=${foto.id}`],
    foto && ['GET', `assets/${foto.id}/thumbnail?size=preview`], foto && ['GET', `assets/${foto.id}/original`],
    video && ['GET', `assets/${video.id}/video/playback`],
    ['GET', 'people?withHidden=false&size=500'],
    personas[0] && ['GET', `people/${personas[0].id}/thumbnail`],
    personas[0] && ['PUT', `people/${personas[0].id}`, { name: personas[0].name }],   // mismo nombre: no cambia nada
    ['POST', 'assets/bulk-upload-check', { assets: [{ id: 'x', checksum: '0000000000000000000000000000000000000000' }] }],
  ].filter(Boolean);
  for (const [m, r, b] of casos) {
    const x = await api(K, m, r, b);
    const ok = x.codigo < 300;
    if (!ok) fallo = 1;
    console.log(ok ? 'OK  ' : 'FALLO', x.codigo, m, r.replace(/[0-9a-f-]{36}/g, ':id'), ok ? '' : JSON.stringify(x.j));
  }
  const borrar = await api(K, 'DELETE', `api-keys/${k.j.apiKey.id}`);
  console.log(borrar.codigo < 300 ? 'OK  ' : 'FALLO', borrar.codigo, 'DELETE api-keys/:id (con la propia clave)');
  if (borrar.codigo >= 300) { fallo = 1; await api(ADMIN, 'DELETE', `api-keys/${k.j.apiKey.id}`); }
  console.log(fallo ? 'RESULTADO: FALLO' : 'RESULTADO: OK');
  process.exit(fallo);
})();
