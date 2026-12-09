// Recorre el asistente «Traer mis fotos de iCloud» (las dos ramas: iCloud para Windows y copia de Apple) con Electron
// de verdad y captura cada pantalla. No pulsa los botones de acción (no abre la Store, ni iCloud, ni importa nada):
// los pasos comprobados se esperan hasta 20 s y, si este PC no los cumple, se sigue a mano para ver el resto.
//   node scripts/prueba-icloud-ui.js <estado.json a copiar> <datos> <carpetaPlaywright> <capturas>
const fs = require('fs');
const path = require('path');

const [ORIGEN, DATOS, PW, OUT] = process.argv.slice(2);
const { _electron: electron } = require(path.join(PW, 'node_modules', 'playwright'));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const res = { pasos: [] }, errores = [];
const nombre = (n, t) => `${OUT}/${n}-${t.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase().slice(0, 40)}.png`;

async function recorrer(w, prefijo) {
  for (let n = 1; n <= 10; n++) {
    await espera(1200);
    const final = await w.$('.mv-h1') === null;
    const titulo = final ? 'todo-a-salvo' : (await w.textContent('.mv-h1')).trim();
    const listo = final || await w.waitForFunction(() => { const b = document.querySelector('#pie .der .primario'); return b && !b.disabled; }, null, { timeout: 20000 }).then(() => true).catch(() => false);
    await espera(300);
    const estado = final ? '' : (await w.textContent('.mv-estado').catch(() => '')).trim();
    await w.screenshot({ path: nombre(`${prefijo}${String(n).padStart(2, '0')}`, titulo) });
    res.pasos.push({ rama: prefijo, n, titulo, estado, comprobado: listo });
    if (final) return;
    if (!listo) await w.evaluate(() => { document.querySelector('#pie .der .primario').disabled = false; });
    await w.click('#pie .der .primario');
  }
}

(async () => {
  fs.rmSync(DATOS, { recursive: true, force: true });
  fs.mkdirSync(DATOS, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });
  const e = JSON.parse(fs.readFileSync(ORIGEN, 'utf8').replace(/^﻿/, ''));
  delete e.icloudWin;   // que la prueba no arranque ningún importador
  fs.writeFileSync(path.join(DATOS, 'estado.json'), JSON.stringify(e));
  const app = await electron.launch({ executablePath: require('electron'), args: [path.join(__dirname, '..')], env: { ...process.env, NUBE_DATOS: DATOS, NUBE_PRUEBA: '1' } });
  const w = await app.firstWindow();
  w.on('pageerror', (x) => errores.push(`pantalla: ${x.message}`));
  w.on('console', (m) => { if (m.type() === 'error') errores.push(`consola: ${m.text()}`); });
  try {
    await w.waitForSelector('button:has-text("Traer mis fotos de iCloud")', { timeout: 30000 });
    await espera(2000);
    await w.screenshot({ path: `${OUT}/00-panel.png` });
    await w.click('button:has-text("Traer mis fotos de iCloud")');
    await w.waitForSelector('.mv-cab', { timeout: 20000 });
    await recorrer(w, 'a');
    // la otra rama: «pedir una copia a Apple», desde el primer paso
    await w.click('button:has-text("Ir al panel")');
    await w.click('button:has-text("Traer mis fotos de iCloud")');
    await w.waitForSelector('text=Prefiero no instalar nada', { timeout: 20000 });
    await w.click('text=Prefiero no instalar nada');
    await w.waitForSelector('.mv-cab', { timeout: 20000 });
    await recorrer(w, 'b');
  } catch (x) { errores.push(`recorrido: ${x.message}`); await w.screenshot({ path: `${OUT}/zz-error.png` }).catch(() => {}); }
  await app.close();
  res.errores = errores;
  console.log(JSON.stringify(res, null, 1));
  process.exit(errores.length ? 1 : 0);
})();
