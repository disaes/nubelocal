// Prueba real del visor «Ver mis fotos» con Electron de verdad sobre una nube ya instalada (con puerta y fotos):
//   node scripts/prueba-visor.js <datos> <correo> <clave> <archivoSecretoTotp> <carpetaPlaywright> <capturas>
// Abre el programa, confirma que eres tú (contraseña + app autenticadora) y recorre el visor: línea de tiempo, años,
// fotos/vídeos, ir a un día, búsqueda por fecha, lugar, persona y contenido («playa»), álbumes, personas, lugares,
// categorías, la ficha de una foto y un vídeo reproduciéndose. Saca una captura de cada paso y lista los errores.
const fs = require('fs');
const path = require('path');
const S = require('../puerta/seguridad');

const [DATOS, EMAIL, CLAVE, TOTP, PW, OUT] = process.argv.slice(2);
const { _electron: electron } = require(path.join(PW, 'node_modules', 'playwright'));
fs.mkdirSync(OUT, { recursive: true });
const t0 = Date.now();
const paso = (...a) => console.log(`[${Math.round((Date.now() - t0) / 1000)} s]`, ...a);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const res = {}, errores = [];
let app = null;

(async () => {
  app = await electron.launch({
    executablePath: require('electron'), args: [path.join(__dirname, '..')],
    env: { ...process.env, NUBE_DATOS: DATOS, NUBE_PRUEBA: '1' },
  });
  const vigilar = (pg, nombre) => {
    pg.on('pageerror', (e) => errores.push(`${nombre}: ${e.message}`));
    pg.on('console', (m) => { if (m.type() === 'error') errores.push(`${nombre} consola: ${m.text()}`); });
  };
  const panel = await app.firstWindow();
  vigilar(panel, 'panel');
  await panel.waitForSelector('text=Confirma que', { timeout: 30000 });
  await panel.screenshot({ path: `${OUT}/01-bloqueo.png` });

  // confirmar que eres tú: la ventana de la puerta (contraseña + código de la app autenticadora)
  const confirmar = async (disparar) => {
    const [pv] = await Promise.all([app.waitForEvent('window', { timeout: 60000 }), disparar()]);
    vigilar(pv, 'puerta');
    pv.on('framenavigated', (fr) => { if (fr === pv.mainFrame()) paso('puerta →', fr.url().replace(/ticket=[\w-]+/, 'ticket=…')); });
    await pv.waitForSelector('input[name=email]', { timeout: 60000 });
    await pv.fill('input[name=email]', EMAIL);
    await pv.fill('input[name=clave]', CLAVE);
    await pv.click('button:has-text("Continuar")');
    await pv.waitForURL(/\/puerta\/verificar/, { timeout: 60000 });
    const secreto = fs.readFileSync(TOTP, 'utf8').trim();
    await pv.fill('form:has(input[value=app]) input[name=codigo]', S.codigoTotp(secreto, Math.floor(Date.now() / 30000)));
    await pv.screenshot({ path: `${OUT}/02-puerta.png` });
    await pv.click('form:has(input[value=app]) button');
  };
  await confirmar(() => panel.click('button:has-text("Confirmar")'));
  await espera(4000);
  paso('panel tras confirmar →', (await panel.textContent('body')).replace(/\s+/g, ' ').slice(150, 600));
  await panel.waitForSelector('button:has-text("Ver mis fotos")', { timeout: 60000 });
  await panel.waitForSelector('text=Tu nube está encendida', { timeout: 90000 }).catch(() => {});
  await panel.screenshot({ path: `${OUT}/03-panel.png` });
  res.panel = true;

  // «Ver mis fotos»: con el panel ya confirmado, no vuelve a pedir la verificación
  const [fv] = await Promise.all([app.waitForEvent('window', { timeout: 30000 }), panel.click('button:has-text("Ver mis fotos")')]);
  vigilar(fv, 'visor');
  res.sinSegundaVerificacion = !/puerta/.test(fv.url());
  // sin setViewportSize: fija la vista y deja de seguir a la ventana (2026-12-03 14:35: maximizada se quedaba en 1280x820)
  await fv.waitForSelector('.mes .celda img.lista', { timeout: 120000 });
  await espera(2500);
  await fv.screenshot({ path: `${OUT}/04-biblioteca.png` });

  // la vista sigue a la ventana: maximizar en cada monitor, pantalla completa y restaurar
  const fijar = (accion, monitor) => app.evaluate(({ BrowserWindow, screen }, [accion, monitor]) => {
    const w = BrowserWindow.getAllWindows().find((x) => /Mis fotos/.test(x.getTitle()));
    if (!w) return null;
    if (accion === 'mover') { if (w.isFullScreen()) w.setFullScreen(false); if (w.isMaximized()) w.unmaximize(); const d = screen.getAllDisplays()[monitor].workArea; w.setBounds({ x: d.x + 40, y: d.y + 40, width: 1100, height: 700 }); }
    if (accion === 'maximizar') w.maximize();
    if (accion === 'completa') w.setFullScreen(true);
    if (accion === 'restaurar') { w.setFullScreen(false); w.unmaximize(); }
    const d = screen.getDisplayMatching(w.getBounds());
    return { contenido: w.getContentBounds(), escala: d.scaleFactor, monitor: d.id, monitores: screen.getAllDisplays().length };
  }, [accion, monitor]);
  const medir = async (nombre, accion, monitor = 0) => {
    const v = await fijar(accion, monitor);
    await espera(1200);
    const vista = await fv.evaluate(() => ({ w: innerWidth, h: innerHeight, cuerpo: document.querySelector('.cuerpo').getBoundingClientRect().width }));
    const b = await fijar('nada', monitor);
    const ok = Math.abs(vista.w - b.contenido.width) <= 2 && Math.abs(vista.h - b.contenido.height) <= 2 && vista.cuerpo >= vista.w - 2;
    await fv.screenshot({ path: `${OUT}/04-${nombre}.png` });
    if (process.env.NUBE_CAPTURA_ESCRITORIO && accion !== 'restaurar') {   // en el PC de pruebas: captura real de la pantalla
      try { const r = require('child_process').execSync(process.env.NUBE_CAPTURA_ESCRITORIO, { encoding: 'utf8' }).trim().split(String.fromCharCode(10)).pop().trim(); fs.copyFileSync(r, `${OUT}/04-${nombre}-escritorio.png`); } catch (e) { paso('captura escritorio:', e.message); }
    }
    paso(`tamaño ${nombre} →`, ok, JSON.stringify({ ventana: b.contenido, vista, escala: b.escala }));
    return ok && !!v;
  };
  const nMon = (await fijar('nada', 0)).monitores;
  res.tamanos = {};
  for (let m = 0; m < nMon; m++) {
    await fijar('mover', m); await espera(800);
    res.tamanos[`monitor${m + 1}-maximizada`] = await medir(`monitor${m + 1}-maximizada`, 'maximizar', m);
    res.tamanos[`monitor${m + 1}-completa`] = await medir(`monitor${m + 1}-completa`, 'completa', m);
    res.tamanos[`monitor${m + 1}-restaurada`] = await medir(`monitor${m + 1}-restaurada`, 'restaurar', m);
  }
  res.sigueLaVentana = Object.values(res.tamanos).every(Boolean);
  await fijar('mover', 0); await espera(800);
  res.miniatura = await fv.evaluate(async () => { const i = document.querySelector('.celda img'); const r = await fetch(i.src); return `${r.status} ${r.headers.get('content-type')} ${(await r.blob()).size} ${i.naturalWidth}`; });
  paso('miniatura →', res.miniatura);
  const anios = await fv.$$eval('#anios button', (b) => b.map((x) => x.textContent));
  res.anios = anios;
  paso('años en la línea de tiempo →', anios.join(' '));

  // saltar a un año (el más antiguo)
  const viejo = anios[anios.length - 1];
  await fv.click(`#anios button[data-anio="${viejo}"]`);
  await espera(2500);
  res.saltoAnio = await fv.$eval(`#anios button[data-anio="${viejo}"]`, (b) => b.getAttribute('aria-current') === 'true');
  await fv.screenshot({ path: `${OUT}/05-anio-${viejo}.png` });

  // ir a un día concreto
  await fv.fill('#dia', '2023-08-14');
  await fv.dispatchEvent('#dia', 'change');
  await espera(2500);
  await fv.screenshot({ path: `${OUT}/06-dia-2023-08-14.png` });
  res.irADia = await fv.$eval('.dia[data-dia="2023-08-14"]', (d) => { const r = d.getBoundingClientRect(); return r.top > 0 && r.top < innerHeight; }).catch(() => false);

  // solo vídeos / solo fotos
  await fv.click('.tipos button[data-tipo="videos"]');
  await fv.waitForSelector('.mes .celda', { timeout: 60000 });
  await espera(1500);
  res.soloVideos = await fv.$$eval('.mes .celda', (c) => c.length > 0 && c.every((x) => x.querySelector('.dur')));
  await fv.screenshot({ path: `${OUT}/07-videos.png` });
  await fv.click('.tipos button[data-tipo="fotos"]');
  await fv.waitForSelector('.mes .celda', { timeout: 60000 });
  await espera(1500);
  res.soloFotos = await fv.$$eval('.mes .celda', (c) => c.length > 0 && c.every((x) => !x.querySelector('.dur')));
  await fv.screenshot({ path: `${OUT}/08-fotos.png` });
  await fv.click('.tipos button[data-tipo="todo"]');

  const buscar = async (texto, n, nombre) => {
    await fv.fill('#busca', '');
    await fv.type('#busca', texto, { delay: 30 });
    await fv.waitForSelector('#sugerencias .sug', { timeout: 30000 });
    await espera(400);
    await fv.screenshot({ path: `${OUT}/${nombre}-sugerencias.png` });
    const opciones = await fv.$$eval('#sugerencias .sug', (s) => s.map((x) => x.textContent));
    await fv.click(`#sugerencias .sug >> nth=${n < 0 ? opciones.length + n : n}`);   // n < 0: contando desde el final
    await fv.waitForSelector('.mes .celda, .vacio-msg', { timeout: 300000 });
    await espera(2500);
    await fv.screenshot({ path: `${OUT}/${nombre}.png` });
    return { opciones, celdas: await fv.$$eval('.mes .celda', (c) => c.length), titulo: await fv.$eval('.cabeza h1', (x) => x.textContent) };
  };
  // un bloque que falla se apunta (con su captura) y la prueba sigue con el resto
  const bloque = async (nombre, fn) => {
    try { await fn(); } catch (e) {
      res[`fallo_${nombre}`] = e.message.split('\n')[0];
      paso(`FALLO en ${nombre}:`, res[`fallo_${nombre}`]);
      await fv.screenshot({ path: `${OUT}/fallo-${nombre}.png` }).catch(() => {});
      await fv.keyboard.press('Escape').catch(() => {});
    }
  };
  res.buscaFecha = await buscar('agosto 2023', 0, '09-busca-agosto-2023');
  res.buscaLugar = await buscar('Madrid', 0, '10-busca-madrid');
  await bloque('playa', async () => { res.buscaPlaya = await buscar('playa', -1, '11-busca-playa'); });   // la última: «por lo que sale en la foto»
  paso('búsquedas →', JSON.stringify({ fecha: res.buscaFecha.celdas, lugar: res.buscaLugar.celdas, playa: res.buscaPlaya?.celdas }));

  // personas: poner nombre a la primera cara y buscarla por su nombre
  await bloque('personas', async () => {
  await fv.click('.sec[data-vista="personas"]');
  await fv.waitForSelector('.cara, .vacio-msg', { timeout: 60000 });
  await espera(1500);
  res.personas = await fv.$$eval('.cara', (c) => c.length);
  if (res.personas) {
    await fv.click('.cara .nombrar >> nth=0');
    await fv.fill('.cara input', 'Ana');
    await fv.press('.cara input', 'Enter');
    await espera(1500);
  }
  await fv.screenshot({ path: `${OUT}/12-personas.png` });
  if (res.personas) res.buscaPersona = await buscar('Ana', 0, '13-busca-ana');
  });

  // álbumes, lugares, categorías
  await fv.click('.sec[data-vista="albumes"]');
  await fv.waitForSelector('.tarjeta, .vacio-msg', { timeout: 60000 });
  await espera(2000);
  await fv.screenshot({ path: `${OUT}/14-albumes.png` });
  res.albumes = await fv.$$eval('.tarjeta', (c) => c.length);
  if (res.albumes) {
    await fv.click('.tarjeta >> nth=0');
    await fv.waitForSelector('.mes .celda', { timeout: 60000 });
    await espera(2500);
    await fv.screenshot({ path: `${OUT}/15-album.png` });
  }
  await fv.click('.sec[data-vista="lugares"]');
  await fv.waitForSelector('.tarjeta, .vacio-msg', { timeout: 60000 });
  await espera(2500);
  res.lugares = await fv.$$eval('.tarjeta b', (c) => c.map((x) => x.textContent));
  await fv.screenshot({ path: `${OUT}/16-lugares.png` });
  await bloque('categorias', async () => {
  await fv.click('.sec[data-vista="categorias"]');
  await fv.waitForSelector('.tarjeta img.lista', { timeout: 180000 }).catch(() => {});
  await espera(8000);
  await fv.screenshot({ path: `${OUT}/17-categorias.png` });
  await fv.click('.tarjeta:has-text("Playa")');
  await fv.waitForSelector('.mes .celda, .vacio-msg', { timeout: 300000 });
  await espera(2500);
  await fv.screenshot({ path: `${OUT}/18-categoria-playa.png` });
  });

  // ficha de una foto y un vídeo reproduciéndose
  await fv.click('.sec[data-vista="biblioteca"]');
  await fv.waitForSelector('.mes .celda img.lista', { timeout: 60000 });
  await fv.click('.mes .celda:not(:has(.dur)):has(img.lista) >> nth=0');
  await fv.waitForSelector('#ficha dl', { timeout: 60000 });
  await espera(1800);
  await fv.screenshot({ path: `${OUT}/19-foto.png` });
  await fv.keyboard.press('ArrowRight');
  await espera(1500);
  await fv.keyboard.press('Escape');
  await fv.click('.tipos button[data-tipo="videos"]');
  await fv.waitForSelector('.mes .celda', { timeout: 60000 });
  await fv.click('.mes .celda >> nth=0');
  await fv.waitForSelector('#visorEscena video', { timeout: 30000 });
  res.video = await fv.waitForFunction(() => { const v = document.querySelector('#visorEscena video'); return v && v.currentTime > 1.5 && v.videoWidth > 0 ? { t: v.currentTime, w: v.videoWidth, h: v.videoHeight } : false; }, null, { timeout: 120000 }).then((x) => x.jsonValue()).catch((e) => ({ error: e.message }));
  await fv.screenshot({ path: `${OUT}/20-video.png` });
  paso('vídeo →', JSON.stringify(res.video));

  // seguridad: la ventana no puede borrar nada (solo lectura) ni ve la clave de la API
  const antes = errores.length;
  res.borrarBloqueado = await fv.evaluate(async () => (await fetch('/api/assets', { method: 'DELETE', body: '{}' })).status === 403);
  await espera(500);
  errores.splice(antes).filter((e) => !/status of 403/.test(e)).forEach((e) => errores.push(e));   // ese 403 es el esperado
  const { apiKey } = JSON.parse(fs.readFileSync(path.join(DATOS, 'estado.json'), 'utf8'));
  res.sinClaveEnLaVentana = !(await fv.evaluate(() => document.documentElement.outerHTML + JSON.stringify(Object.keys(window)))).includes(apiKey);
  await app.close();
  res.errores = errores;
  paso('RESULTADO', JSON.stringify(res, null, 1));
  fs.writeFileSync(path.join(OUT, 'resultado.json'), JSON.stringify(res, null, 1));
  const malos = Object.entries(res).filter(([k, v]) => v === false || (v && typeof v === 'object' && !Array.isArray(v) && v.error)).map(([k]) => k);
  if (errores.length || malos.length) { paso('FIN con fallos:', [...malos, ...errores].join(' | ')); process.exit(3); }
  paso('FIN: todo bien');
})().catch(async (e) => {
  paso('FALLO', e.stack || e.message, 'errores:', errores);
  // captura de cada ventana abierta, para ver dónde se quedó
  for (const [i, w] of (app?.windows() || []).entries()) await w.screenshot({ path: path.join(OUT, `fallo-${i}.png`) }).catch(() => {});
  await app?.close().catch(() => {});
  process.exit(1);
});
