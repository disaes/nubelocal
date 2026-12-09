// Prueba del modo «nube que ya existe» con Electron de verdad, sin credenciales reales (no crea nada en la nube):
//   node scripts/prueba-existente.js <datos> <carpetaPlaywright> <capturas>
// 1) sin estado y con un Immich en 127.0.0.1:2283: sale «Ya tienes tu nube…» con los campos vacíos; un correo y una
//    contraseña falsos dan «Correo o contraseña incorrectos» y no se guarda nada; «Instalar una nube nueva» lleva al
//    asistente y su enlace vuelve. 2) con un estado «existente» de mentira (clave falsa): panel, Ajustes y «Cerrar sesión».
const fs = require('fs');
const path = require('path');

const [DATOS, PW, OUT] = process.argv.slice(2);
const { _electron: electron } = require(path.join(PW, 'node_modules', 'playwright'));
fs.mkdirSync(OUT, { recursive: true });
const rutaEstado = path.join(DATOS, 'estado.json');
const estado = () => { try { return JSON.parse(fs.readFileSync(rutaEstado, 'utf8')); } catch { return {}; } };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const res = {}, errores = [];

async function abrir() {
  const app = await electron.launch({ executablePath: require('electron'), args: [path.join(__dirname, '..')], env: { ...process.env, NUBE_DATOS: DATOS, NUBE_PRUEBA: '1' } });
  const w = await app.firstWindow();
  w.on('pageerror', (e) => errores.push(`pantalla: ${e.message}`));
  w.on('console', (m) => { if (m.type() === 'error') errores.push(`consola: ${m.text()}`); });
  return { app, w };
}

(async () => {
  fs.rmSync(DATOS, { recursive: true, force: true });
  fs.mkdirSync(DATOS, { recursive: true });

  // 1) primera vez
  let { app, w } = await abrir();
  try {
    await w.waitForSelector('text=Ya tienes tu nube', { timeout: 30000 });
    await espera(800);
    res.camposVacios = (await w.inputValue('#e-email')) === '' && (await w.inputValue('#e-clave')) === '';
    await w.screenshot({ path: `${OUT}/01-entrar.png` });
    await w.fill('#e-email', 'prueba-falsa@ejemplo.invalid');
    await w.fill('#e-clave', 'no-es-esta-1234');
    await w.click('button:has-text("Entrar")');
    await w.waitForSelector('.msg.error:not([hidden])', { timeout: 30000 });
    res.errorLiteral = (await w.textContent('.msg.error:not([hidden])')).trim();
    res.claveBorrada = (await w.inputValue('#e-clave')) === '';
    await w.screenshot({ path: `${OUT}/02-incorrectos.png` });
    res.sinGuardarNada = !estado().existente && !estado().apiKey;
    await w.click('button:has-text("Instalar una nube nueva")');
    await w.waitForSelector('text=Tus fotos, en', { timeout: 10000 });
    await espera(600);
    await w.screenshot({ path: `${OUT}/03-instalar-nueva.png` });
    await w.click('button:has-text("Ya tengo mi nube en este ordenador")');
    await w.waitForSelector('#e-email', { timeout: 10000 });
    res.vuelveAEntrar = true;
  } catch (e) { errores.push(`bloque 1: ${e.message}`); }
  await app.close();

  // 2) estado «existente» de mentira: el panel no toca nada y «Cerrar sesión» vuelve a entrar
  fs.writeFileSync(rutaEstado, JSON.stringify({ instalado: true, existente: true, destino: 'equipo', puerto: 2283, apiKey: 'clave-falsa-de-prueba', apiKeyId: null, cuenta: { email: 'prueba@ejemplo.invalid', nombre: 'Prueba' }, puertaActiva: false }));
  ({ app, w } = await abrir());
  try {
    await w.waitForSelector('button:has-text("Ver mis fotos")', { timeout: 30000 });
    await w.waitForSelector('text=Tu nube está encendida', { timeout: 30000 });
    await espera(1500);
    res.panelSinImportar = !(await w.$('button:has-text("Importar por cable")'));
    res.lineaAcceso = (await w.textContent('.fila.tarjeta:not([hidden])').catch(() => '')).trim();
    await w.screenshot({ path: `${OUT}/04-panel.png` });
    await w.click('button:has-text("Ajustes")');
    await w.waitForSelector('text=Tu cuenta', { timeout: 10000 });
    await espera(600);
    await w.screenshot({ path: `${OUT}/05-ajustes.png` });
    await w.click('.cont button:has-text("Cerrar sesión")');
    await w.waitForSelector('#modalCaja button.primario:has-text("Cerrar sesión")', { timeout: 5000 });
    await espera(600);
    await w.screenshot({ path: `${OUT}/06-confirmar-salir.png` });
    await w.click('#modalCaja button.primario:has-text("Cerrar sesión")');
    await w.waitForSelector('#e-email', { timeout: 15000 });
    await espera(600);
    await w.screenshot({ path: `${OUT}/07-tras-salir.png` });
    const e = estado();
    res.estadoLimpio = !e.existente && !e.apiKey && !e.instalado && !e.cuenta;
  } catch (e) { errores.push(`bloque 2: ${e.message}`); }
  await app.close();

  // nada de WSL, compose ni motor en el registro
  const reg = fs.readFileSync(path.join(DATOS, 'registro.log'), 'utf8');
  res.registroSinMotor = !/wsl|compose|guardián|docker/i.test(reg);
  console.log(JSON.stringify({ res, errores }, null, 1));
  process.exit(errores.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
