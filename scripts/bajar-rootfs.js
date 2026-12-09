// Baja el Alpine minirootfs oficial y lo deja como recursos/linux/alpine.tar (wsl --import lo quiere sin comprimir).
// Se ejecuta una vez antes de empaquetar: npm run rootfs
const https = require('https');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const VERSION = '3.21.3';
const URL = `https://dl-cdn.alpinelinux.org/alpine/v3.21/releases/x86_64/alpine-minirootfs-${VERSION}-x86_64.tar.gz`;
const destino = path.join(__dirname, '..', 'recursos', 'linux', 'alpine.tar');

function bajar(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (r) => {
      if (r.statusCode >= 300 && r.headers.location) return resolve(bajar(r.headers.location));
      if (r.statusCode !== 200) return reject(new Error(`${url}: HTTP ${r.statusCode}`));
      const partes = [];
      r.on('data', (d) => partes.push(d));
      r.on('end', () => resolve(Buffer.concat(partes)));
    }).on('error', reject);
  });
}

(async () => {
  const gz = await bajar(URL);
  const sha = (await bajar(`${URL}.sha256`)).toString().split(/\s+/)[0];
  const real = crypto.createHash('sha256').update(gz).digest('hex');
  if (sha !== real) throw new Error(`sha256 no coincide: ${real} != ${sha}`);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(destino, zlib.gunzipSync(gz));
  console.log(`OK ${destino} (${(fs.statSync(destino).size / 2 ** 20).toFixed(1)} MB, sha256 comprobado)`);
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
