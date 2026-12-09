// Modo «nube que ya tenías»: Immich corre en Docker Desktop (Windows). Si Docker Desktop se cae (pasó en pruebas el
// 2026-12-03 17:29: el motor WSL murió con «exited with status 135» y Immich dejó de responder), el panel lo dice y
// ofrece arrancarlo de nuevo. Primero un reinicio normal; si el motor no vuelve (17:34-17:38 se quedó en «unable to
// start … starting WSL engine» con «/dev/sdd: device or resource busy»), el reinicio completo que lo arregló: parar
// Docker Desktop, apagar WSL (wsl --shutdown) y arrancarlo otra vez. Los contenedores vuelven solos (restart: always).
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const BASE = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Docker', 'Docker');
const EXE = path.join(BASE, 'Docker Desktop.exe');
const CLI = path.join(BASE, 'resources', 'bin', 'docker.exe');
const correr = (exe, args, ms = 120e3) => new Promise((ok) => execFile(exe, args, { windowsHide: true, timeout: ms },
  (e, salida, err) => ok({ ok: !e, salida: String(salida || '').trim(), error: String(err || e?.message || '').trim() })));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

const instalado = () => process.platform === 'win32' && fs.existsSync(EXE);
async function enMarcha() {
  const r = await correr('tasklist.exe', ['/FI', 'IMAGENAME eq Docker Desktop.exe', '/FO', 'CSV', '/NH'], 15e3);
  return r.ok && /Docker Desktop\.exe/i.test(r.salida);
}
async function motorResponde() { return (await correr(CLI, ['info', '--format', '{{.ServerVersion}}'], 20e3)).ok; }

// Contenedores de la nube (el proyecto de compose de immich_server) y por qué no arranca el servidor.
async function servidor() {
  const id = (await correr(CLI, ['ps', '-aq', '--filter', 'label=com.docker.compose.service=immich-server'], 20e3)).salida.split(/\s+/)[0]
    || (await correr(CLI, ['ps', '-aq', '--filter', 'name=^immich_server$'], 20e3)).salida.split(/\s+/)[0];
  if (!id) return null;
  const r = await correr(CLI, ['inspect', '-f', '{{.State.Running}}|{{index .Config.Labels "com.docker.compose.project"}}|{{.State.Error}}', id], 20e3);
  const [enMarcha, proyecto, ...error] = r.salida.split('|');
  return { id, enMarcha: enMarcha === 'true', proyecto, error: error.join('|') };
}
// El disco de las fotos se fue y volvió y Docker Desktop se quedó con el montaje viejo (2026-12-04 00:36:
// «error while creating mount source path '/run/desktop/mnt/host/f/…': mkdir /run/desktop/mnt/host/f: file exists»).
// Solo lo arregla reiniciar Docker Desktop con el disco ya presente.
const montajeRancio = (error) => /error while creating mount source path/i.test(error) && /\/run\/desktop\/mnt\/host\//.test(error);
// Tras reiniciar, los contenedores que no arrancaron (el servidor con el montaje roto) se arrancan a mano.
async function arrancarContenedores() {
  const s = await servidor();
  if (!s) return;
  const ids = s.proyecto ? (await correr(CLI, ['ps', '-aq', '--filter', `label=com.docker.compose.project=${s.proyecto}`], 20e3)).salida.split(/\s+/).filter(Boolean) : [s.id];
  if (ids.length) await correr(CLI, ['start', ...ids], 180e3);
}

// ¿Por qué no responde la nube? Para que el panel diga algo útil en vez de solo «apagada».
async function diagnostico() {
  if (!instalado()) return { docker: 'sin-instalar' };
  if (!(await enMarcha())) return { docker: 'cerrado' };
  if (!(await motorResponde())) return { docker: 'motor-parado' };
  const s = await servidor();
  return { docker: s && !s.enMarcha && montajeRancio(s.error) ? 'montaje-rancio' : 'ok' };
}

let enCurso = null;
// Arranca Docker Desktop (o lo reinicia) y espera a que la nube responda; avisa de cada paso por «avisar».
function arrancar(nubeResponde, avisar = () => {}) {
  if (enCurso) return enCurso;
  enCurso = (async () => {
    const esperarNube = async (ms) => {
      for (const fin = Date.now() + ms; Date.now() < fin; await espera(5000)) if (await nubeResponde()) return true;
      return false;
    };
    if (!instalado()) return { ok: false, error: 'No encuentro Docker Desktop en este ordenador.' };
    if (!(await enMarcha())) {
      avisar('Abriendo Docker Desktop…');
      execFile(EXE, [], { windowsHide: true, detached: true }).unref?.();
    } else {
      avisar('Reiniciando Docker Desktop…');
      await correr(CLI, ['desktop', 'restart'], 180e3);
    }
    avisar('Esperando a que tu nube arranque (hasta 4 minutos)…');
    for (const fin = Date.now() + 180e3; Date.now() < fin && !(await motorResponde()); await espera(5000));
    await arrancarContenedores();
    if (await esperarNube(240e3)) return { ok: true };
    avisar('No ha vuelto: reinicio completo (Docker Desktop y el subsistema de Linux)…');
    await correr(CLI, ['desktop', 'stop'], 180e3);
    await correr('wsl.exe', ['--shutdown'], 120e3);
    await espera(5000);
    execFile(EXE, [], { windowsHide: true, detached: true }).unref?.();
    avisar('Esperando a que tu nube arranque (hasta 5 minutos)…');
    for (const fin = Date.now() + 180e3; Date.now() < fin && !(await motorResponde()); await espera(5000));
    await arrancarContenedores();
    if (await esperarNube(300e3)) return { ok: true };
    const d = await diagnostico();
    return { ok: false, error: d.docker === 'ok' ? 'Docker Desktop ya funciona, pero tu nube no responde: abre Docker Desktop y mira si los contenedores de Immich están en marcha.' : 'Docker Desktop no consigue arrancar. Reinicia el ordenador y vuelve a abrir NubeLocal.' };
  })().finally(() => { enCurso = null; });
  return enCurso;
}

module.exports = { instalado, enMarcha, diagnostico, arrancar, montajeRancio };
