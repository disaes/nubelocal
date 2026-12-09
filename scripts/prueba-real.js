// Prueba REAL del motor de Windows sin ventanas, aislada del resto del equipo:
//   · distro de WSL propia «NubeLocalPrueba» (no toca Ubuntu ni docker-desktop)
//   · Docker Engine dentro de esa distro (no toca Docker Desktop ni el Immich de F:\Immich)
//   · puerto libre a partir de 2290, datos en la carpeta que se pase (por defecto F:\NubeLocalPrueba)
//   · sin ventana de administrador ni arranque con Windows (NUBE_PRUEBA)
// Uso: node scripts/prueba-real.js [carpeta]      → escribe docs/prueba-real.json con el resultado de cada paso
// Borrar la prueba después: wsl --unregister NubeLocalPrueba  (y la carpeta)
process.env.NUBE_DISTRO = process.env.NUBE_DISTRO || 'NubeLocalPrueba';
const path = require('path');
const fs = require('fs');
const os = require('os');
const c = require('../src/motor/comun');
c.marca.puerto = 2290;
const w = require('../src/motor/windows');

const carpeta = process.argv[2] || 'F:\\NubeLocalPrueba';
const datos = process.env.NUBE_DATOS_PRUEBA || path.join(os.tmpdir(), 'nubelocal-prueba');   // la carpeta temporal la puede vaciar otro programa
const salida = path.join(__dirname, '..', 'docs', 'prueba-real.json');
c.iniciarRegistro(datos);
c.iniciarEstado(datos);

const resultado = { inicio: new Date().toISOString(), distro: w.DISTRO, carpeta, pasos: [] };
const apuntar = (paso, ok, detalle) => {
  resultado.pasos.push({ paso, ok, detalle, hora: new Date().toISOString() });
  console.log(ok ? 'OK ' : 'MAL', paso, detalle ?? '');
  fs.writeFileSync(salida, JSON.stringify(resultado, null, 1));
};

(async () => {
  const comp = await w.comprobar();
  apuntar('comprobar', comp.ok, comp.items.map((i) => `${i.titulo}: ${i.detalle}`).join(' | '));

  let ultimo = '';
  const inst = await w.instalar({
    carpeta, carpetaDatos: datos, recursos: path.join(__dirname, '..', 'recursos'),
    opciones: { sinAdministrador: true, sinArranque: true },
    emitir: (d) => {
      const linea = `${d.porcentaje}% ${d.mensaje}`;
      if (linea !== ultimo) { ultimo = linea; console.log('   ', linea); }
    },
  });
  apuntar('instalar', !!inst.ok, JSON.stringify(inst));
  if (!inst.ok) { resultado.fin = new Date().toISOString(); fs.writeFileSync(salida, JSON.stringify(resultado, null, 1)); w.detener?.(); process.exit(1); }

  const { puerto } = c.leerEstado();
  apuntar('responde en local', await c.immichResponde(puerto), `http://localhost:${puerto}`);

  const cuenta = await c.crearCuenta(puerto, { nombre: 'Prueba', email: 'prueba@nubelocal.test', clave: `Prueba-${Date.now()}` });
  apuntar('crear cuenta + clave de API', cuenta.ok && !!cuenta.apiKey, cuenta.error || 'cuenta y clave creadas');
  if (cuenta.ok) {
    c.guardarEstado({ apiKey: cuenta.apiKey, usuarioId: cuenta.usuarioId });
    const n = await c.contarFotos(puerto, cuenta.apiKey);
    apuntar('leer estadísticas', n !== null, `fotos+vídeos: ${n}`);
    const imp = await c.escanearImportado(puerto, cuenta.apiKey, cuenta.usuarioId);
    apuntar('biblioteca «Importado del iPhone»', imp.ok, imp.error || 'creada y escaneada');
  }
  const ps = await w.docker(['ps', '--format', '{{.Names}} {{.Status}}'], 30);
  apuntar('contenedores', ps.codigo === 0, ps.salida.replace(/\n/g, ' | '));
  resultado.fin = new Date().toISOString();
  fs.writeFileSync(salida, JSON.stringify(resultado, null, 1));
  process.exit(0);
})().catch((e) => { apuntar('excepción', false, e.stack); process.exit(1); });
