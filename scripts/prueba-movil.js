// Prueba del asistente «Conecta tu iPhone» con Electron de verdad, contra la nube real de este ordenador y SOLO leyendo
// (sesiones, estadísticas, tailscale status). Usa una copia del estado del programa en otra carpeta: no toca el abierto.
//   node scripts/prueba-movil.js <estado.json a copiar> <datos> <carpetaPlaywright> <capturas>
// Recorre todos los pasos con captura de cada pantalla. Los pasos que dependen del iPhone se dan por buenos si el
// ordenador los ve (Tailscale del móvil, sesión de la app); el de progreso se fuerza solo si aún no ha entrado nada.
const fs = require('fs');
const path = require('path');

const [ORIGEN, DATOS, PW, OUT] = process.argv.slice(2);
const { _electron: electron } = require(path.join(PW, 'node_modules', 'playwright'));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const res = { pasos: [] }, errores = [];

(async () => {
  fs.rmSync(DATOS, { recursive: true, force: true });
  fs.mkdirSync(DATOS, { recursive: true });
  fs.mkdirSync(OUT, { recursive: true });
  fs.copyFileSync(ORIGEN, path.join(DATOS, 'estado.json'));
  const app = await electron.launch({ executablePath: require('electron'), args: [path.join(__dirname, '..')], env: { ...process.env, NUBE_DATOS: DATOS, NUBE_PRUEBA: '1' } });
  const w = await app.firstWindow();
  w.on('pageerror', (e) => errores.push(`pantalla: ${e.message}`));
  w.on('console', (m) => { if (m.type() === 'error') errores.push(`consola: ${m.text()}`); });
  try {
    await w.waitForSelector('button:has-text("Conectar mi iPhone")', { timeout: 30000 });
    await espera(2500);
    await w.screenshot({ path: `${OUT}/00-panel.png` });
    await w.click('button:has-text("Conectar mi iPhone")');
    await w.waitForSelector('.mv-cab', { timeout: 60000 });
    for (let n = 1; n <= 20; n++) {
      await espera(1200);
      const cab = (await w.textContent('.mv-cab span')).trim();
      const titulo = (await w.textContent('.mv-h1')).trim();
      const sig = w.locator('#pie .der .primario');
      // pasos comprobados: esperar a que el ordenador lo vea (hasta 40 s)
      const comprobado = await w.waitForFunction(() => {
        const b = document.querySelector('#pie .der .primario');
        return b && !b.disabled;
      }, null, { timeout: 40000 }).then(() => true).catch(() => false);
      await espera(400);
      const estado = (await w.textContent('.mv-estado').catch(() => '')).trim();
      const paso = { n, cab, titulo, estado, siguienteActivo: comprobado };
      await w.screenshot({ path: `${OUT}/${String(n).padStart(2, '0')}-${titulo.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase().slice(0, 40)}.png` });
      res.pasos.push(paso);
      if (titulo.startsWith('Cuando acabe')) {
        await w.check('#mv-cero');
        await w.click('#pie .der .primario');
        await w.waitForSelector('text=Todo a salvo', { timeout: 10000 });
        await espera(2500);
        await w.screenshot({ path: `${OUT}/${String(n + 1).padStart(2, '0')}-todo-a-salvo.png` });
        res.final = (await w.textContent('#vista')).trim().slice(0, 200);
        break;
      }
      if (!comprobado) {
        paso.forzado = true;   // sin fotos todavía (o sin el móvil a la vista): se sigue a mano para ver el resto
        await w.evaluate(() => { document.querySelector('#pie .der .primario').disabled = false; });
      }
      await sig.click();
    }
  } catch (e) { errores.push(`recorrido: ${e.message}`); await w.screenshot({ path: `${OUT}/zz-error.png` }).catch(() => {}); }
  await app.close();
  res.errores = errores;
  console.log(JSON.stringify(res, null, 1));
})();
