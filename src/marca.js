// Todo lo que cambia si el producto cambia de nombre está aquí (el nombre comercial aún está por decidir).
module.exports = {
  producto: 'NubeLocal',
  id: 'nubelocal',             // carpetas, contenedores y claves de registro
  distro: 'NubeLocal',         // nombre de la distribución de WSL en Windows
  perfilColima: 'nubelocal',   // perfil de Colima en Mac
  puerto: 2283,                // si está ocupado se usa el siguiente libre
  // servidor de versiones (la web, ruta /actualizaciones/). Vacío = el programa no busca versiones nuevas.
  // [pendiente del dominio]: cuando la web esté publicada, 'https://<dominio>/actualizaciones/'.
  actualizaciones: '',
  appStoreImmich: 'https://apps.apple.com/app/immich/id1613945652',
  codigoImmich: 'https://github.com/immich-app/immich',
};
