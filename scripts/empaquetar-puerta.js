// Junta la puerta (puerta/*.js + qrcode) en un solo archivo que el instalador copia junto al compose.
// Uso: node scripts/empaquetar-puerta.js  → src/motor/puerta.bundle.js
const path = require('path');
require('esbuild').buildSync({
  entryPoints: [path.join(__dirname, '..', 'puerta', 'puerta.js')],
  outfile: path.join(__dirname, '..', 'src', 'motor', 'puerta.bundle.js'),
  bundle: true, platform: 'node', target: 'node22', minify: false, legalComments: 'inline',
  define: { PUERTA_CLIENTE_JS: JSON.stringify(require('fs').readFileSync(path.join(__dirname, '..', 'puerta', 'cliente.js'), 'utf8')) },
  banner: { js: '// NubeLocal · la puerta (verificación en dos pasos). Generado por scripts/empaquetar-puerta.js: no lo edites a mano.' },
});
console.log('puerta empaquetada');
