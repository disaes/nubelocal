// Publica una versión de NubeLocal: copia el instalador, calcula su huella y escribe ultima.json firmado (Ed25519).
// Uso: node scripts/publicar-version.js --instalador dist\NubeLocal-Instalar-0.2.0.exe --clave <clave.pem> --destino <carpeta> [--notas "texto"] [--mac dist\NubeLocal-0.2.0.dmg]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const raiz = path.join(__dirname, '..');
const fallo = (m) => { console.error(m); process.exit(1); };

// argumentos --nombre valor
const arg = {};
const av = process.argv.slice(2);
for (let i = 0; i < av.length; i += 2) {
  if (!av[i].startsWith('--') || av[i + 1] === undefined) fallo(`Argumento no válido: ${av[i]}`);
  arg[av[i].slice(2)] = av[i + 1];
}
if (!arg.instalador || !arg.clave || !arg.destino) fallo('Uso: node scripts/publicar-version.js --instalador <exe> --clave <pem> --destino <carpeta> [--notas "texto"] [--mac <dmg>]');

const version = require(path.join(raiz, 'package.json')).version;

// 1. versión de Immich fijada en el programa
let immich;
try { immich = require('../src/motor/versiones').immich; } catch (e) { fallo(`No se puede leer src/motor/versiones.js (${e.message}). Debe exportar immich = {version, server, ml}.`); }
if (!immich || !immich.version || !immich.server || !immich.ml) fallo('src/motor/versiones.js: immich debe ser {version, server, ml}.');

// 2. puerta de calidad: Immich validado
let validadas = [];
try { validadas = JSON.parse(fs.readFileSync(path.join(raiz, 'docs', 'immich-validado.json'), 'utf8')).validadas || []; } catch { /* sin validar */ }
const v = validadas.find((x) => x.version === immich.version && x.server === immich.server && x.ml === immich.ml);
if (!v || !v.pruebas || Object.keys(v.pruebas).length === 0 || Object.values(v.pruebas).some((p) => p === false)) {
  fallo(`Immich ${immich.version} no está validado: pasa antes node scripts/validar-immich.js`);
}

// 3. el nombre del instalador lleva la versión
const nombreWin = path.basename(arg.instalador);
if (!nombreWin.includes(version)) fallo(`El instalador "${nombreWin}" no contiene la versión ${version} de package.json.`);
if (!fs.existsSync(arg.instalador)) fallo(`No existe el instalador: ${arg.instalador}`);
if (arg.mac && !fs.existsSync(arg.mac)) fallo(`No existe el .dmg: ${arg.mac}`);

// 4. copiar y calcular huella y tamaño
fs.mkdirSync(arg.destino, { recursive: true });
function publicarArchivo(origen) {
  const archivo = path.basename(origen);
  const dest = path.join(arg.destino, archivo);
  fs.copyFileSync(origen, dest);
  const datos = fs.readFileSync(dest);
  return { archivo, sha256: crypto.createHash('sha256').update(datos).digest('hex'), tamano: datos.length };
}
const win = publicarArchivo(arg.instalador);
const mac = arg.mac ? publicarArchivo(arg.mac) : null;

// 5. JSON firmado: se firma la cadena base64url, no el JSON crudo
const contenido = { producto: 'nubelocal', version, fecha: new Date().toISOString(), immich: immich.version, notas: arg.notas || '', win, mac };
const datos = Buffer.from(JSON.stringify(contenido), 'utf8').toString('base64url');
let privada;
try { privada = crypto.createPrivateKey(fs.readFileSync(arg.clave)); } catch (e) { fallo(`No se puede leer la clave privada: ${e.message}`); }
const firma = crypto.sign(null, Buffer.from(datos, 'utf8'), privada).toString('base64url');

// 6. verificar con la pública derivada y mostrarla
const publica = crypto.createPublicKey(privada);
if (!crypto.verify(null, Buffer.from(datos, 'utf8'), publica, Buffer.from(firma, 'base64url'))) fallo('La firma no se verifica con la clave pública derivada.');
console.log('Clave pública (debe coincidir con la del programa):');
console.log(publica.export({ type: 'spki', format: 'pem' }).toString().trim());

const ultima = path.join(arg.destino, 'ultima.json');
fs.writeFileSync(ultima, JSON.stringify({ datos, firma }, null, 2));

// 7. resumen
console.log(`\nVersión:  ${version}\nImmich:   ${immich.version}\nArchivo:  ${win.archivo}${mac ? ' + ' + mac.archivo : ''}\nsha256:   ${win.sha256}\nultima.json: ${ultima}`);
