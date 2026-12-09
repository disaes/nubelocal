// Prueba sin WSL del vigilante (motor/salud.js) con un «ejecutar» falso y un reloj falso.
// Uso: node scripts/prueba-salud.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { crearVigilante } = require('../src/motor/salud');
const c = require('../src/motor/comun');

const id = c.marca.id;
const N = { server: `${id}_server`, ml: `${id}_ml`, db: `${id}_postgres`, redis: `${id}_redis`, puerta: `${id}_puerta` };
const MIN = 60000;
let fallos = 0, pasan = 0;
const ok = (cond, texto) => { console.log(`${cond ? 'OK   ' : 'FALLA'} ${texto}`); if (!cond) fallos++; else pasan++; };

// escenario: contenedores [nombre, estado, detalle], y respuesta de la API
function montar() {
  const m = { reloj: Date.UTC(2026, 11, 3, 10, 0), llamadas: [], api: true, docker: true, arranques: 0, tamDump: 50000, disco: { bibliotecaOk: true, libreSistema: 100, libreDatos: 100, vhdxGB: 10 }, montaje: true, falloUp: false,
    conts: Object.values(N).map((n) => [n, 'running', 'Up 2 hours (healthy)']) };
  m.carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'salud-'));
  const ejecutar = async (orden) => {
    m.llamadas.push(orden);
    if (orden === 'docker info') return { codigo: m.docker ? 0 : 1, salida: '' };
    if (orden.startsWith('docker ps')) return { codigo: 0, salida: m.conts.map((x) => x.join('\t')).join('\n') };
    if (orden.includes('sh -c')) return { codigo: m.montaje ? 0 : 1, salida: '' };
    if (orden.includes('compose') && m.falloUp) return { codigo: 1, salida: 'fallo simulado' };
    if (orden.includes('pg_dump')) return { codigo: 0, salida: '' };
    if (orden.startsWith('stat -c')) return { codigo: 0, salida: String(m.tamDump) };
    return { codigo: 0, salida: '' };
  };
  m.v = crearVigilante({ ejecutar, avisar: (t, x) => m.llamadas.push(`AVISO ${t} ${x}`), log: () => {}, carpeta: m.carpeta, puerto: 1,
    inspeccionar: async () => m.disco, arrancarServicio: () => { m.arranques++; }, immichResponde: async () => m.api, ahora: () => m.reloj });
  m.cuantas = (txt) => m.llamadas.filter((l) => l.includes(txt)).length;
  m.pasar = async (min = 2) => { m.reloj += min * MIN; await m.v.pasada(); };
  return m;
}

(async () => {
  // (a) contenedor parado → compose up
  let m = montar();
  m.conts[1] = [N.ml, 'exited', 'Exited (1) 3 minutes ago'];
  await m.pasar();
  ok(m.cuantas('docker compose -f /opt/nubelocal/docker-compose.yml up -d') === 1, '(a) contenedor parado → compose up -d');

  // (b) 3 pasadas unhealthy → restart (no antes)
  m = montar();
  m.conts[0] = [N.server, 'running', 'Up 1 hour (unhealthy)'];
  await m.pasar(); await m.pasar();
  ok(m.cuantas(`docker restart ${N.server}`) === 0, '(b) 2 pasadas unhealthy: aún no reinicia');
  await m.pasar();
  ok(m.cuantas(`docker restart ${N.server}`) === 1, '(b) 3 pasadas unhealthy → docker restart');

  // (c) 2 fallos de API → restart y no repite en 10 min
  m = montar();
  m.api = false;
  await m.pasar();
  ok(m.cuantas('docker restart') === 0, '(c) 1 fallo de API: no reinicia');
  await m.pasar();
  ok(m.cuantas(`docker restart ${N.server}`) === 1, '(c) 2 fallos de API → restart de immich_server');
  await m.pasar(); await m.pasar(); await m.pasar(); await m.pasar();   // +8 min
  ok(m.cuantas(`docker restart ${N.server}`) === 1, '(c) no repite durante los 10 min de margen');
  await m.pasar(); await m.pasar();                                     // +12 min en total
  ok(m.cuantas(`docker restart ${N.server}`) === 2, '(c) pasado el margen vuelve a reiniciar si sigue sin responder');
  ok(m.cuantas('AVISO error') === 1, '(c) aviso visible tras >10 min sin responder (una vez)');

  // (d) paused → no hace nada
  m = montar();
  m.conts[2] = [N.db, 'paused', 'Up 1 hour (Paused)'];
  m.api = false;
  await m.pasar(); await m.pasar(); await m.pasar();
  ok(!m.llamadas.some((l) => /restart|compose|pg_dump/.test(l)), '(d) paused → no toca nada');

  // (e) copia de la base de datos: una vez, y no se repite en 23 h
  m = montar();
  await m.pasar();
  ok(m.cuantas('pg_dump -U postgres -Fc immich') === 1, '(e) primera pasada: pg_dump una vez');
  ok(/immich-20261203-\d{4}\.dump/.test(m.llamadas.find((l) => l.includes('pg_dump')) || ''), '(e) nombre immich-AAAAMMDD-HHMM.dump');
  for (let i = 0; i < 10; i++) await m.pasar(120);   // +20 h
  ok(m.cuantas('pg_dump') === 1, '(e) no se repite en 20 h');
  await m.pasar(180);                                 // +23 h
  ok(m.cuantas('pg_dump') === 2, '(e) a las 23 h hace otra');
  const json = JSON.parse(fs.readFileSync(path.join(m.carpeta, 'Sistema', 'salud.json'), 'utf8'));
  ok(json.comprobado && json.resumen && Array.isArray(json.acciones) && json.acciones.length <= 50, '(e) salud.json con comprobado, resumen y acciones');

  // copia demasiado pequeña → se borra y se apunta como fallo
  m = montar();
  m.tamDump = 500;
  await m.pasar();
  ok(m.cuantas('rm -f') >= 1 && m.v.estado().acciones.some((a) => /FALLIDA/.test(a.texto)), '(e) volcado < 10 KB → se borra y queda como fallo');

  // Docker no contesta → arrancarServicio como mucho cada 15 min
  m = montar();
  m.docker = false;
  await m.pasar(); await m.pasar(); await m.pasar();
  ok(m.arranques === 1, 'Docker caído: arrancarServicio una vez en 6 min');
  for (let i = 0; i < 7; i++) await m.pasar();
  ok(m.arranques === 2, 'Docker caído: de nuevo pasados 15 min');

  // (f) servidor en restarting → no «Todo en marcha»; a la 2.ª pasada seguida, restart + aviso
  m = montar();
  m.conts[0] = [N.server, 'restarting', 'Restarting (1) 5 seconds ago'];
  await m.pasar();
  ok(!/Todo en marcha/.test(m.v.estado().resumen), '(f) servidor restarting → no «Todo en marcha»');
  ok(m.cuantas(`docker restart ${N.server}`) === 0, '(f) 1 pasada en restarting: aún no actúa');
  await m.pasar();
  ok(m.cuantas(`docker restart ${N.server}`) === 1 && m.cuantas('AVISO error') >= 1, '(f) 2 pasadas en restarting → restart + aviso');

  // (g) puerta parada → compose up, sin restart del servidor
  m = montar();
  m.conts[4] = [N.puerta, 'exited', 'Exited (1) 3 minutes ago'];
  m.api = false;
  await m.pasar(); await m.pasar(); await m.pasar();
  ok(m.cuantas('docker compose -f /opt/nubelocal/docker-compose.yml up -d') >= 1, '(g) puerta parada → compose up -d');
  ok(m.cuantas(`docker restart ${N.server}`) === 0, '(g) puerta parada → no reinicia el servidor');

  // Disco ausente: ni un compose up, incluso si hay otros contenedores parados.
  m = montar();
  m.disco.bibliotecaOk = false;
  m.conts[4][1] = 'exited';
  await m.pasar();
  ok(m.cuantas(`docker update --restart=no ${N.server} ${N.ml}`) === 1, 'disco ausente: desactiva los reinicios automáticos');
  ok(m.cuantas(`docker stop -t 20 ${N.server} ${N.ml}`) === 1, 'disco ausente: para servidor y ML');
  ok(!m.llamadas.some((l) => l.startsWith('docker stop') && l.includes(N.db)), 'disco ausente: no para la BD');
  ok(m.cuantas('compose') === 0, 'disco ausente: no ejecuta compose up');
  ok(m.cuantas('pg_dump') === 1, 'disco ausente: mantiene las copias de la BD');
  m.disco.bibliotecaOk = true;
  await m.pasar();
  ok(m.v.estado().pausaDisco && m.cuantas('compose') === 0, 'primera vuelta del disco: sigue en pausa');
  await m.pasar();
  ok(!m.v.estado().pausaDisco && m.cuantas('--restart=always') === 1 && m.cuantas('compose') === 1, 'segunda vuelta del disco: restaura restart y levanta');
  m.disco.bibliotecaOk = false; await m.pasar();
  m.disco.bibliotecaOk = true; await m.pasar();
  m.disco.bibliotecaOk = false; await m.pasar();
  m.disco.bibliotecaOk = true; await m.pasar();
  ok(m.v.estado().pausaDisco && m.cuantas('compose') === 1, 'disco intermitente: las dos comprobaciones deben ser consecutivas');
  m.falloUp = true; await m.pasar();
  ok(m.v.estado().pausaDisco && m.llamadas.some((l) => l.includes('--restart=no')), 'fallo al reanudar: conserva la pausa');

  m = montar(); m.montaje = false; await m.pasar();
  ok(m.cuantas(`docker restart ${N.server}`) === 1, 'montaje muerto: reinicia el servidor');
  ok(['upload', 'library', 'thumbs', 'encoded-video', 'profile', 'backups'].every((d) => m.llamadas.some((l) => l.includes(`/data/${d}/.immich`))), 'comprueba las seis marcas dentro del contenedor');

  m = montar(); m.disco.libreSistema = 29; m.disco.libreDatos = 29; m.disco.vhdxGB = 41;
  await m.pasar(); await m.pasar();
  ok(m.cuantas('AVISO error Quedan 29.0 GB libres en el disco de sistema') === 1, 'sistema <30 GB: aviso sin repetir cada pasada');
  ok(m.cuantas('AVISO error Quedan 29.0 GB libres en el disco de datos') === 1, 'datos <30 GB: aviso');
  ok(m.cuantas('AVISO error El disco virtual') === 1, 'vhdx >40 GB: aviso');
  m = montar(); m.disco.libreSistema = 30; m.disco.libreDatos = 30; m.disco.vhdxGB = 40; await m.pasar();
  ok(m.cuantas('AVISO') === 0, '30 GB libres y vhdx de 40 GB: sin aviso');

  m = montar(); m.disco.bibliotecaOk = false; await m.pasar();
  const llamadas = [];
  const recuperado = crearVigilante({ carpeta: m.carpeta, inspeccionar: async () => ({ bibliotecaOk: true }),
    ejecutar: async (orden) => { llamadas.push(orden); return { codigo: 0, salida: orden.startsWith('docker ps') ? m.conts.map((x) => x.join('\t')).join('\n') : '' }; } });
  await recuperado.pasada();
  ok(recuperado.estado().pausaDisco && !llamadas.some((l) => l.includes('compose')), 'reinicio del vigilante: conserva la pausa guardada');
  await recuperado.pasada();
  ok(!recuperado.estado().pausaDisco && llamadas.some((l) => l.includes('--restart=always')), 'reinicio del vigilante: reanuda tras dos comprobaciones');
  // (h) montaje rancio (F: se fue y volvió): compose up falla con el error de Docker → remonta F:, reinicia dockerd,
  // compose up y comprueba; no repite antes de 15 min; sin el disco no toca nada
  const rancio = (opc = {}) => {
    const r = { llamadas: [], reloj: Date.UTC(2026, 11, 4, 0, 40), arreglado: false, disco: { bibliotecaOk: true }, avisos: 0 };
    const ERROR = "Error response from daemon: error while creating mount source path '/mnt/f/Fotos': mkdir /mnt/f: file exists";
    r.v = crearVigilante({ carpeta: fs.mkdtempSync(path.join(os.tmpdir(), 'salud-rancio-')), biblioteca: 'F:\\Fotos', puerto: 1,
      inspeccionar: async () => r.disco, immichResponde: async () => r.arreglado, ahora: () => r.reloj, avisar: () => { r.avisos++; },
      ejecutar: async (orden) => {
        r.llamadas.push(orden);
        if (orden.startsWith('docker ps')) return { codigo: 0, salida: Object.values(N).map((n) => [n, n === N.server && !r.arreglado ? 'exited' : 'running', 'Up']).map((x) => x.join('\t')).join('\n') };
        if (orden.includes('nohup dockerd')) { if (!opc.nunca) r.arreglado = true; return { codigo: 0, salida: '' }; }
        if (orden.includes('compose') && !r.arreglado) return { codigo: 1, salida: ERROR };
        if (orden.includes('sh -c')) return { codigo: r.arreglado ? 0 : 1, salida: '' };
        return { codigo: 0, salida: '' };
      } });
    r.cuantas = (txt) => r.llamadas.filter((l) => l.includes(txt)).length;
    return r;
  };
  let rr = rancio();
  await rr.v.pasada();
  ok(rr.cuantas('mount -t drvfs F: /mnt/f') === 1 && rr.cuantas('nohup dockerd') === 1, '(h) montaje rancio → vuelve a montar F: y reinicia dockerd');
  ok(rr.v.estado().acciones.some((a) => /Montaje arreglado/.test(a.texto)) && rr.avisos === 0, '(h) comprueba que el servidor ve la biblioteca y no avisa');
  rr = rancio({ nunca: true });
  await rr.v.pasada();
  ok(rr.cuantas('nohup dockerd') === 1 && rr.avisos === 1, '(h) si no se arregla: un aviso claro');
  rr.reloj += 6 * MIN; await rr.v.pasada();
  ok(rr.cuantas('nohup dockerd') === 1, '(h) no repite antes de 15 min');
  rr.reloj += 12 * MIN; await rr.v.pasada();
  ok(rr.cuantas('nohup dockerd') === 2, '(h) pasados 15 min lo intenta otra vez');
  rr = rancio(); rr.disco = { bibliotecaOk: false };
  await rr.v.pasada();
  ok(rr.cuantas('nohup dockerd') === 0 && rr.cuantas('drvfs') === 0, '(h) sin el disco no remonta ni reinicia nada');

  const w = require('../src/motor/windows');
  ok(path.parse(w.carpetaMotor()).root.toLowerCase() === `${process.env.SystemDrive}\\`.toLowerCase(), 'Windows: motor en el disco del sistema');
  ok(w.rutaCopias().startsWith(w.aLinux(w.carpetaMotor())), 'Windows: copias de BD junto al motor');

  const { inspeccionarDiscos, MARCAS } = require('../src/motor/salud-disco');
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'salud-marcas-'));
  for (const d of MARCAS) { fs.mkdirSync(path.join(raiz, d)); fs.writeFileSync(path.join(raiz, d, '.immich'), 'immich'); }
  let lectura = await inspeccionarDiscos({ biblioteca: raiz, sistema: raiz, vhdx: path.join(raiz, 'no-existe') });
  ok(lectura.bibliotecaOk && typeof lectura.libreSistema === 'number', 'host: lee las seis marcas y el espacio');
  fs.unlinkSync(path.join(raiz, 'backups', '.immich'));
  lectura = await inspeccionarDiscos({ biblioteca: raiz, sistema: raiz });
  ok(!lectura.bibliotecaOk && lectura.motivo.includes('ENOENT'), 'host: una marca ausente impide arrancar');
  lectura = await inspeccionarDiscos({ biblioteca: raiz, sistema: raiz }, 0);
  ok(!lectura.bibliotecaOk && lectura.motivo.includes('no contesta'), 'host: tiempo límite de lectura');

  console.log(`\n${pasan} pasan / ${fallos} fallan`);
  console.log(fallos ? `\n${fallos} FALLOS` : '\nTODO OK');
  process.exit(fallos ? 1 : 0);
})();
