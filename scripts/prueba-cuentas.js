// Prueba de que el panel y el visor cuentan lo mismo y de que el visor se actualiza solo mientras entran fotos.
// Con una copia del estado del programa en otra carpeta (no toca el abierto) y SOLO leyendo de la nube.
//   node scripts/prueba-cuentas.js <estado.json a copiar | real> <datos> <carpetaPlaywright> <capturas>
// Con «real» abre el programa con sus datos de verdad (con el llavero, una copia de estado.json ya no se descifra en
// otra carpeta): ciérralo antes.
const fs = require('fs');
const path = require('path');

const [ORIGEN, DATOS, PW, OUT] = process.argv.slice(2);
const { _electron: electron } = require(path.join(PW, 'node_modules', 'playwright'));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const numero = (t) => Number(String(t).replace(/\D/g, '')) || 0;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const env = { ...process.env };
  if (ORIGEN !== 'real') {
    fs.rmSync(DATOS, { recursive: true, force: true });
    fs.mkdirSync(DATOS, { recursive: true });
    fs.copyFileSync(ORIGEN, path.join(DATOS, 'estado.json'));
    Object.assign(env, { NUBE_DATOS: DATOS, NUBE_PRUEBA: '1' });
  }
  const app = await electron.launch({ executablePath: require('electron'), args: [path.join(__dirname, '..')], env });
  const errores = [];
  let codigo = 0;
  try {
    const w = await app.firstWindow();
    w.on('pageerror', (e) => errores.push(`panel: ${e.message}`));
    await w.waitForSelector('button:has-text("Ver mis fotos")', { timeout: 30000 });
    await w.waitForFunction(() => /\d/.test(document.querySelector('.stats strong')?.textContent || ''), null, { timeout: 30000 });
    const otra = app.waitForEvent('window', { timeout: 60000 });
    await w.click('button:has-text("Ver mis fotos")');
    const f = await otra;
    f.on('pageerror', (e) => errores.push(`visor: ${e.message}`));
    await f.waitForFunction(() => /\d/.test(document.querySelector('#cuentaTotal')?.textContent || ''), null, { timeout: 60000 });
    const leer = async () => {
      const panel = numero(await w.textContent('.stats strong'));
      const [fo, vi] = (await f.$$eval('#cuentaTotal b', (b) => b.map((x) => x.textContent)));
      return { panel, visor: numero(fo) + numero(vi), fotos: fo, videos: vi };
    };
    const a = await leer();
    console.log('al abrir', JSON.stringify(a));
    await f.screenshot({ path: `${OUT}/visor-al-abrir.png` });
    await w.screenshot({ path: `${OUT}/panel-al-abrir.png` });
    // el panel se refresca cada 30 s y el visor cada 20 s: tras 65 s los dos tienen que ir con la nube
    await espera(65000);
    const b = await leer();
    console.log('tras 65 s', JSON.stringify(b));
    await f.screenshot({ path: `${OUT}/visor-tras-65s.png` });
    await w.screenshot({ path: `${OUT}/panel-tras-65s.png` });
    if (Math.abs(b.panel - b.visor) > 3) { console.log('FALLO: no cuadran'); codigo = 1; }
    if (b.visor === 0) { console.log('FALLO: el visor sigue en 0'); codigo = 1; }
  } catch (e) { console.log('FALLO', e.message); codigo = 1; }
  if (errores.length) { console.log('errores', errores); codigo = 1; }
  await app.close();
  process.exit(codigo);
})();
