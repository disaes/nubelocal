// Prueba de arranque automático tras reiniciar el servidor (tras prueba-servidor.js, con sus mismos datos):
//   node scripts/prueba-reinicio.js <host> <puertoSsh> <usuario> <contraseña> <datos>
// El panel vuelve a entrar con su clave propia, reinicia el servidor y espera a que la nube responda sola.
const fs = require('fs');
const path = require('path');
const c = require('../src/motor/comun');
const servidor = require('../src/motor/servidor');
const [host, puertoSsh, usuario, clave, DATOS] = process.argv.slice(2);
c.iniciarRegistro(DATOS); c.iniciarEstado(DATOS);
const t0 = Date.now();
const paso = (...a) => console.log(`[${Math.round((Date.now() - t0) / 1000)} s]`, ...a);
servidor.usarLlavero((t) => fs.writeFileSync(path.join(DATOS, 'clave-prueba'), t), () => { try { return fs.readFileSync(path.join(DATOS, 'clave-prueba'), 'utf8'); } catch { return null; } });
const responde = async () => { const p = await servidor.apiLocal(); return !!p && await c.immichResponde(p); };
(async () => {
  paso('antes de reiniciar, responde →', await responde(), '· fotos →', await c.contarFotos(await servidor.apiLocal(), c.leerEstado().apiKey));
  await servidor._prueba.conectar({ host, puertoSsh, usuario, clave });
  await servidor._prueba.comoRoot('(sleep 2; reboot) >/dev/null 2>&1 &', 20);
  paso('reiniciando el servidor…');
  servidor.cerrar();
  await new Promise((r) => setTimeout(r, 45000));
  paso('con el servidor reiniciándose, el panel dice responde →', await responde().catch((e) => 'error: ' + e.message));
  const vuelve = await c.esperar(() => responde().catch(() => false), 1800, 15000);
  paso('tras reiniciar, la nube vuelve sola →', vuelve);
  if (vuelve) paso('fotos tras reiniciar →', await c.contarFotos(await servidor.apiLocal(), c.leerEstado().apiKey));
  servidor.cerrar(); paso('FIN'); process.exit(0);
})().catch((e) => { console.error('ERROR', e.stack || e); process.exit(9); });
