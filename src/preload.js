const { contextBridge, ipcRenderer } = require('electron');

const llamar = (canal) => (...args) => ipcRenderer.invoke(canal, ...args);
const escuchar = (canal) => (cb) => {
  const f = (_e, datos) => cb(datos);
  ipcRenderer.on(canal, f);
  return () => ipcRenderer.removeListener(canal, f);
};

contextBridge.exposeInMainWorld('nube', {
  info: llamar('info'),
  comprobar: llamar('comprobar'),
  destino: llamar('destino'),
  comprobarServidor: llamar('comprobarServidor'),
  elegirClave: llamar('elegirClave'),
  elegirCarpeta: llamar('elegirCarpeta'),
  instalar: llamar('instalar'),
  onProgreso: escuchar('progreso'),
  reiniciar: llamar('reiniciar'),
  crearCuenta: llamar('crearCuenta'),
  // nube que ya existe en este ordenador: entrar con su cuenta / cerrar sesión
  entrarExistente: llamar('entrarExistente'),
  salirExistente: llamar('salirExistente'),
  proteger: llamar('proteger'),
  verificar: llamar('verificar'),
  conectarRemoto: llamar('conectarRemoto'),
  onRemoto: escuchar('remoto'),
  // acceso desde fuera de casa: Tailscale o WireGuard, con el otro de respaldo
  accesoEstado: llamar('accesoEstado'),
  accesoElegir: llamar('accesoElegir'),
  accesoNuevoMovil: llamar('accesoNuevoMovil'),
  accesoQuitarMovil: llamar('accesoQuitarMovil'),
  accesoAdministrar: llamar('accesoAdministrar'),
  onAcceso: escuchar('acceso'),
  onDocker: escuchar('docker'),
  final: llamar('final'),
  // asistente «Conecta tu iPhone»
  movilPreparar: llamar('movilPreparar'),
  familiaLista: llamar('familiaLista'),
  familiaAnadir: llamar('familiaAnadir'),
  familiaInvitar: llamar('familiaInvitar'),
  familiaQuitar: llamar('familiaQuitar'),
  movilComprobar: llamar('movilComprobar'),
  movilTotal: llamar('movilTotal'),
  // «Traer mis fotos de iCloud»
  icloudComprobar: llamar('icloudComprobar'),
  icloudTienda: llamar('icloudTienda'),
  icloudAbrir: llamar('icloudAbrir'),
  icloudPrivacidad: llamar('icloudPrivacidad'),
  icloudEmpezar: llamar('icloudEmpezar'),
  icloudZips: llamar('icloudZips'),
  icloudEstado: llamar('icloudEstado'),
  arrancarDocker: llamar('arrancarDocker'),
  abrir: llamar('abrir'),
  copiar: llamar('copiar'),
  estado: llamar('estado'),
  licencia: llamar('licencia'),
  verFotos: llamar('verFotos'),
  importarCable: llamar('importarCable'),
  onImportar: escuchar('importar'),
  // actualizaciones: { aviso: {tipo, texto, cuando} | null, enCurso: {texto} | null }; actualizacionVista() quita el aviso
  actualizacion: llamar('actualizacion'),
  actualizacionVista: llamar('actualizacionVista'),
  onActualizacion: escuchar('actualizacion'),
  detalles: llamar('detalles'),
  minimizar: llamar('minimizar'),
  cerrar: llamar('cerrar'),
});
