const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ventanaFotos', {
  control: (accion) => ipcRenderer.invoke('fotos:control', accion),
  onMax: (cb) => ipcRenderer.on('fotos:max', (_e, max) => cb(max)),
});
