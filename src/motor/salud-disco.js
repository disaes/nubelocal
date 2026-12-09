// Las lecturas del host van en un hilo: un disco sin corriente puede bloquear incluso stat/read.
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const fs = require('fs');
const path = require('path');
const MARCAS = ['upload', 'library', 'thumbs', 'encoded-video', 'profile', 'backups'];

if (!isMainThread) {
  const { biblioteca, sistema, vhdx } = workerData;
  const r = { bibliotecaOk: false };
  const libre = (ruta) => { try { const s = fs.statfsSync(ruta); return s.bavail * s.bsize / 2 ** 30; } catch { return null; } };
  r.libreSistema = libre(sistema);
  try { r.vhdxGB = fs.statSync(vhdx).size / 2 ** 30; } catch { r.vhdxGB = null; }
  parentPort.postMessage({ ...r, parcial: true });
  try {
    for (const marca of MARCAS) {
      const fd = fs.openSync(path.join(biblioteca, marca, '.immich'), 'r');
      try { fs.readSync(fd, Buffer.alloc(64), 0, 64, 0); } finally { fs.closeSync(fd); }
    }
    r.bibliotecaOk = true;
    r.libreDatos = libre(biblioteca);
  } catch (e) { r.motivo = e.message; }
  parentPort.postMessage(r);
} else {
  module.exports = { MARCAS, inspeccionarDiscos: (rutas, limite = 20000) => new Promise((resolve) => {
    const worker = new Worker(__filename, { workerData: rutas });
    let parcial = {};
    const terminar = (r) => { clearTimeout(timer); worker.removeAllListeners(); worker.on('error', () => {}); worker.unref(); void worker.terminate(); resolve(r); };
    const timer = setTimeout(() => terminar({ ...parcial, bibliotecaOk: false, motivo: `el disco no contesta en ${limite / 1000} s` }), limite);
    worker.on('message', (r) => { if (r.parcial) parcial = r; else terminar(r); });
    worker.on('error', (e) => terminar({ ...parcial, bibliotecaOk: false, motivo: e.message }));
  }) };
}
