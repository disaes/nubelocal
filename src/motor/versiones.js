// Versión de Immich que trae ESTE NubeLocal, fijada por etiqueta y huella (nunca una etiqueta que se mueva sola como
// «v3» o «release»). Solo se cambia aquí, al preparar una versión nueva de NubeLocal, y después de pasar
// scripts/validar-immich.js con ella (subida como la app del iPhone, visor e inicio de sesión con la puerta):
// scripts/publicar-version.js no publica si esta versión no está en docs/immich-validado.json.
// En cada equipo, el actualizador (actualizar.js) sube su Immich a esta versión con copia y vuelta atrás.
// Huellas: «docker buildx imagetools inspect ghcr.io/immich-app/immich-server:<versión>» (la del índice multiplataforma).
const immich = {
  version: 'v3.4.2',
  server: 'ghcr.io/immich-app/immich-server:v3.4.2@sha256:fc880c1bf665b4aab1e74c15e56ab871225989cd546536e6b77e771869af06bd',
  ml: 'ghcr.io/immich-app/immich-machine-learning:v3.4.2@sha256:739405742a79bd7447227c553bb62ed5491aa36acf00bc667af7f9c93b6fae91',
};

// Solo para pruebas (scripts/prueba-actualizar.js): otra versión como si la trajera el programa
if (process.env.NUBE_IMMICH_PRUEBA) Object.assign(immich, JSON.parse(process.env.NUBE_IMMICH_PRUEBA));

// «v3.4.2» → [3, 4, 2]; compara dos versiones (-1, 0, 1)
const partes = (v) => String(v || '').replace(/^v/, '').split('.').map((n) => Number(n) || 0);
function comparar(a, b) {
  const x = partes(a); const y = partes(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) ? 1 : -1;
  return 0;
}

module.exports = { immich, comparar };
