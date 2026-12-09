// Lo que verá el cliente en «Vamos a ver si tu ordenador está listo», sin instalar nada:
//   node scripts/prueba-requisitos.js        → lista cada requisito y escribe docs/prueba-requisitos-<sistema>.json
// Sale con 0 aunque el equipo no cumpla: lo que se prueba es que la comprobación responda y lo explique.
const fs = require('fs');
const os = require('os');
const path = require('path');
const c = require('../src/motor/comun');

const motor = process.platform === 'darwin' ? require('../src/motor/mac') : require('../src/motor/windows');
const datos = path.join(os.tmpdir(), 'nubelocal-prueba-requisitos');
c.iniciarRegistro(datos);
c.iniciarEstado(datos);

(async () => {
  const t0 = Date.now();
  const r = await motor.comprobar();
  const res = { sistema: `${process.platform} ${os.release()} ${process.arch}`, segundos: (Date.now() - t0) / 1000, ok: r.ok, items: r.items, ubicaciones: r.ubicaciones };
  for (const i of r.items) console.log(i.ok ? (i.aviso ? ' ! ' : ' ✓ ') : ' ✕ ', `${i.titulo}: ${i.detalle}`);
  console.log(r.ok ? 'Equipo listo para instalar' : 'El equipo no cumple algo (el asistente lo explica)', `· ${res.segundos} s`);
  fs.writeFileSync(path.join(__dirname, '..', 'docs', `prueba-requisitos-${process.platform}.json`), JSON.stringify(res, null, 1));
  const malos = r.items.filter((i) => !i.titulo || !i.detalle);
  process.exit(malos.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
