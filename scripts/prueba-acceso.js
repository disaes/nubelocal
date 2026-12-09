// Prueba real del acceso desde fuera de casa (sin Electron), en un servidor Linux o en este Windows (WSL):
//   node scripts/prueba-acceso.js servidor <host> <puertoSsh> <usuario> <contraseña> [datos]   (tras prueba-servidor.js)
//   node scripts/prueba-acceso.js equipo [datos]                                               (tras prueba-real.js)
// Elige WireGuard de principal y Tailscale de respaldo, crea el primer móvil (su configuración queda en
// <datos>/movil.conf para conectar desde fuera), comprueba que el vigía da WireGuard por bueno y después simula su
// caída (archivo forzar-fallo): el vigía tiene que pasar al respaldo (enciende el enlace de Tailscale) y volver solo.
// NUBE_PRINCIPAL / NUBE_RESPALDO cambian la elección; NUBE_VIGIA_SEGUNDOS=10 acelera el vigía (por defecto, aquí 10).
const fs = require('fs');
const os = require('os');
const path = require('path');
if (process.argv[2] !== 'servidor') process.env.NUBE_DISTRO = process.env.NUBE_DISTRO || 'NubeLocalPrueba';   // la de prueba-real.js
const c = require('../src/motor/comun');
const acceso = require('../src/motor/acceso');

process.env.NUBE_VIGIA_SEGUNDOS = process.env.NUBE_VIGIA_SEGUNDOS || '10';
const [donde, ...resto] = process.argv.slice(2);
const enServidor = donde === 'servidor';
const [host, puertoSsh, usuario, clave, datosSrv] = resto;
const DATOS = (enServidor ? datosSrv : resto[0]) || (enServidor ? path.join(os.tmpdir(), 'nubelocal-prueba-servidor') : process.env.NUBE_DATOS_PRUEBA || path.join(os.tmpdir(), 'nubelocal-prueba'));
c.iniciarRegistro(DATOS);
c.iniciarEstado(DATOS);
const t0 = Date.now();
const paso = (...a) => console.log(`[${Math.round((Date.now() - t0) / 1000)} s]`, ...a);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  let motor;
  if (enServidor) {
    motor = require('../src/motor/servidor');
    motor.usarLlavero((t) => fs.writeFileSync(path.join(DATOS, 'clave-prueba'), t), () => { try { return fs.readFileSync(path.join(DATOS, 'clave-prueba'), 'utf8'); } catch { return null; } });
    await motor._prueba.conectar({ host, puertoSsh, usuario, clave });
  } else {
    const w = require('../src/motor/windows');
    motor = { ...w, abrirPuertoWg: (red, modo) => w.abrirPuertoWg(red, DATOS, modo) };
    // como la app al abrirse (main.js): el guardián mantiene viva la distro con Docker dentro
    w.arrancarServicio();
    const vivo = await c.esperar(async () => (await w.docker(['info'], 30)).codigo === 0, 120, 3000);
    paso('Docker en marcha →', vivo);
  }
  const principal = process.env.NUBE_PRINCIPAL || 'wireguard';
  const respaldo = process.env.NUBE_RESPALDO === 'ninguno' ? null : process.env.NUBE_RESPALDO || (principal === 'wireguard' ? 'tailscale' : 'wireguard');

  // 0) archivos de acceso al día (instalaciones de antes de este cambio)
  acceso.migrar();
  await motor.escribirCompose();
  await acceso.escribirArchivos(motor);

  // 1) elegir y encender
  const r = await acceso.elegir(motor, { principal, respaldo }, (e) => paso('  ·', e.estado, e.detalle || ''));
  paso('elegir →', JSON.stringify({ ...r, movil: r.movil ? { ok: r.movil.ok, movil: r.movil.movil } : null }));
  if (!r.ok) process.exit(2);
  if (r.movil?.conf) { fs.writeFileSync(path.join(DATOS, 'movil.conf'), r.movil.conf); paso('configuración del móvil →', path.join(DATOS, 'movil.conf')); }
  const ps = await motor.docker(['ps', '--format', '{{.Names}} {{.Status}}'], 30);
  paso('contenedores:\n' + ps.salida.trim());
  if (principal === 'wireguard' || respaldo === 'wireguard') {
    const wg = await motor.docker(['exec', `${c.marca.id}_wireguard`, 'wg', 'show'], 30);
    paso('wg show →\n' + wg.salida.trim());
  }

  // 2) el vigía da el principal por bueno
  const leerVigia = async () => { const e = await acceso.estado(motor); return e.vigia; };
  let v = null;
  const fallos = [];
  const okVigia = await c.esperar(async () => { v = await leerVigia(); return !!v && v.principal === principal && v.principalOk; }, 180, 5000);
  paso('vigía: principal funciona →', okVigia, v ? `(${v.detalle})` : '(sin estado)');
  if (!okVigia) fallos.push('el vigía no da el principal por bueno');
  if (process.env.NUBE_ESPERAR_FUERA) {
    // pausa para conectar un cliente de verdad desde fuera con movil.conf
    paso(`esperando ${process.env.NUBE_ESPERAR_FUERA} s para la prueba desde fuera…`);
    await espera(Number(process.env.NUBE_ESPERAR_FUERA) * 1000);
    const wg = await motor.docker(['exec', `${c.marca.id}_wireguard`, 'wg', 'show', 'wg0', 'transfer'], 30);
    paso('wg transfer (recibido/enviado por móvil) →', wg.salida.trim());
  }

  // 3) caída simulada del principal → salta al respaldo
  if (respaldo) {
    await motor.escribir('acceso/vigia/forzar-fallo', 'prueba\n');
    paso('forzar-fallo puesto: el principal se da por caído');
    const salta = await c.esperar(async () => { v = await leerVigia(); return !!v?.enRespaldo; }, 300, 5000);
    paso('vigía: en respaldo →', salta, v ? `(${v.detalle})` : '');
    if (!salta) fallos.push('no salta al respaldo');
    const funnel = await motor.leer('acceso/ts/funnel');
    paso('enlace de Tailscale encendido (acceso/ts/funnel) →', funnel.codigo === 0);
    if (respaldo === 'tailscale') {
      await espera(15000);   // ts-respaldo.sh lo mira cada 10 s
      const st = await motor.docker(['exec', `${c.marca.id}_tailscale`, 'tailscale', 'funnel', 'status'], 30);
      paso('tailscale funnel status →', st.salida.trim().slice(0, 400) || `(código ${st.codigo})`);
    }
    // vuelta: quitar el fallo → 3 aciertos → respaldo apagado
    if (motor.enDistro) await motor.enDistro('rm -f /opt/nubelocal/acceso/vigia/forzar-fallo', 20);
    else await motor.comoRoot('rm -f /opt/nubelocal/acceso/vigia/forzar-fallo', 20);
    const vuelve = await c.esperar(async () => { v = await leerVigia(); return v && !v.enRespaldo && v.principalOk; }, 300, 5000);
    paso('vigía: vuelve al principal →', vuelve);
    if (!vuelve) fallos.push('no vuelve al principal');
    const funnel2 = await motor.leer('acceso/ts/funnel');
    paso('enlace de Tailscale apagado otra vez →', principal === 'tailscale' ? '(es el principal: sigue)' : funnel2.codigo !== 0);
    paso('eventos del vigía:\n' + (v?.eventos || []).map((e) => `   ${e.hora} ${e.t}`).join('\n'));
  }
  if (enServidor) motor.cerrar();
  paso(fallos.length ? `FIN con fallos: ${fallos.join('; ')}` : 'FIN: todo bien');
  process.exit(fallos.length ? 3 : 0);
})().catch((e) => { console.error('ERROR', e.stack || e); process.exit(9); });
