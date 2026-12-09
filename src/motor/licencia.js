// Licencia de NubeLocal: «NL1-<datos>.<firma>», firmada con Ed25519 por la tienda (D:\NubeLocal-web\tienda).
// Aquí solo va la clave pública: se comprueba sin conexión y nadie puede fabricar una licencia sin la privada.
// Vale igual la comprada que la de un código de beta (2026-12-02).
const crypto = require('crypto');

const PUBLICA = crypto.createPublicKey(`-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAdRp9MzAa67qIqxkHfrPIffcPFvjfUU5ZcH5BIF+BX3A=
-----END PUBLIC KEY-----`);

function comprobar(clave) {
  const m = /^NL1-([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(String(clave || '').replace(/\s+/g, ''));
  if (!m) return { ok: false, error: 'Esa clave no tiene el formato de una licencia de NubeLocal (empieza por NL1-).' };
  // la firma tiene que venir en su forma canónica (sin bits de relleno cambiados): una licencia, un solo texto válido
  if (Buffer.from(m[2], 'base64url').toString('base64url') !== m[2]) return { ok: false, error: 'Esa clave de licencia no es válida. Cópiala entera, tal cual te llegó.' };
  let bien = false;
  try { bien = crypto.verify(null, Buffer.from(m[1]), PUBLICA, Buffer.from(m[2], 'base64url')); } catch { /* firma rota */ }
  if (!bien) return { ok: false, error: 'Esa clave de licencia no es válida. Cópiala entera, tal cual te llegó.' };
  try {
    const d = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
    return { ok: true, clave: `NL1-${m[1]}.${m[2]}`, correo: d.correo, id: d.id, origen: d.origen };
  } catch { return { ok: false, error: 'Esa clave de licencia no es válida.' }; }
}

module.exports = { comprobar };
