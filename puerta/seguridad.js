// Piezas de seguridad de la puerta, sin dependencias: contraseñas (scrypt), códigos de la app autenticadora (TOTP,
// RFC 6238) y llaves de acceso (WebAuthn: Face ID, Windows Hello, llaves físicas).
const crypto = require('crypto');

const b64u = (b) => Buffer.from(b).toString('base64url');
const deB64u = (s) => Buffer.from(String(s || ''), 'base64url');
const sha256 = (b) => crypto.createHash('sha256').update(b).digest();
const aleatorio = (n = 32) => crypto.randomBytes(n).toString('base64url');
function iguales(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// ---------- contraseñas ----------
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
function hashClave(clave) {
  const sal = crypto.randomBytes(16);
  const h = crypto.scryptSync(String(clave), sal, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${b64u(sal)}$${b64u(h)}`;
}
function comprobarClave(clave, guardado) {
  const [tipo, n, sal, h] = String(guardado || '').split('$');
  if (tipo !== 'scrypt') return false;
  const calc = crypto.scryptSync(String(clave), deB64u(sal), 32, { ...SCRYPT, N: Number(n) });
  return crypto.timingSafeEqual(calc, deB64u(h));
}

// ---------- app autenticadora (TOTP, 6 cifras cada 30 s, SHA-1: lo que leen todas las apps) ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(buf) {
  let bits = 0, val = 0, out = '';
  for (const b of buf) {
    val = (val << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
function deBase32(s) {
  let bits = 0, val = 0;
  const out = [];
  for (const ch of String(s).replace(/=+$/, '').toUpperCase()) {
    const i = B32.indexOf(ch);
    if (i < 0) continue;
    val = (val << 5) | i; bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
function codigoTotp(secretoB32, paso) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(paso));
  const h = crypto.createHmac('sha1', deBase32(secretoB32)).update(buf).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
// Devuelve el paso usado (para no aceptar dos veces el mismo código) o null. Tolera ±30 s de reloj.
function comprobarTotp(secretoB32, codigo, ultimoPaso = 0) {
  const c = String(codigo || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const ahora = Math.floor(Date.now() / 30000);
  for (const p of [ahora - 1, ahora, ahora + 1]) {
    if (p <= ultimoPaso) continue;
    if (iguales(codigoTotp(secretoB32, p), c)) return p;
  }
  return null;
}
const nuevoSecretoTotp = () => base32(crypto.randomBytes(20));
const uriTotp = (secreto, cuenta, emisor) =>
  `otpauth://totp/${encodeURIComponent(emisor)}:${encodeURIComponent(cuenta)}?secret=${secreto}&issuer=${encodeURIComponent(emisor)}&algorithm=SHA1&digits=6&period=30`;

// ---------- códigos de recuperación (10, de un solo uso; se guardan solo sus hashes) ----------
function nuevosCodigosRecuperacion() {
  const codigos = Array.from({ length: 10 }, () => {
    const t = base32(crypto.randomBytes(7)).slice(0, 10).toLowerCase();
    return `${t.slice(0, 5)}-${t.slice(5)}`;
  });
  return { codigos, hashes: codigos.map((c) => b64u(sha256(c))) };
}
const hashRecuperacion = (c) => b64u(sha256(String(c || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^(.{5})/, '$1-')));

// ---------- WebAuthn (llaves de acceso) ----------
// CBOR mínimo (lo que usan attestationObject y las claves COSE). Devuelve [valor, siguiente posición].
function cbor(buf, pos = 0) {
  const ini = buf[pos++];
  const tipo = ini >> 5;
  let info = ini & 31, n;
  if (info < 24) n = info;
  else if (info === 24) n = buf[pos++];
  else if (info === 25) { n = buf.readUInt16BE(pos); pos += 2; }
  else if (info === 26) { n = buf.readUInt32BE(pos); pos += 4; }
  else if (info === 27) { n = Number(buf.readBigUInt64BE(pos)); pos += 8; }
  else throw new Error('CBOR no admitido');
  switch (tipo) {
    case 0: return [n, pos];
    case 1: return [-1 - n, pos];
    case 2: return [buf.subarray(pos, pos + n), pos + n];
    case 3: return [buf.subarray(pos, pos + n).toString('utf8'), pos + n];
    case 4: { const a = []; for (let i = 0; i < n; i++) { const [v, p] = cbor(buf, pos); a.push(v); pos = p; } return [a, pos]; }
    case 5: { const m = new Map(); for (let i = 0; i < n; i++) { const [k, p1] = cbor(buf, pos); const [v, p2] = cbor(buf, p1); m.set(k, v); pos = p2; } return [m, pos]; }
    case 7: return [info === 20 ? false : info === 21 ? true : null, pos];
    default: throw new Error('CBOR no admitido');
  }
}

// Clave COSE → JWK de Node. ES256 (Face ID, Windows Hello, la mayoría de llaves), RS256 (Windows Hello antiguo), EdDSA.
function coseAJwk(m) {
  const kty = m.get(1), alg = m.get(3);
  if (kty === 2 && m.get(-1) === 1) return { alg: alg ?? -7, jwk: { kty: 'EC', crv: 'P-256', x: b64u(m.get(-2)), y: b64u(m.get(-3)) } };
  if (kty === 3) return { alg: alg ?? -257, jwk: { kty: 'RSA', n: b64u(m.get(-1)), e: b64u(m.get(-2)) } };
  if (kty === 1 && m.get(-1) === 6) return { alg: alg ?? -8, jwk: { kty: 'OKP', crv: 'Ed25519', x: b64u(m.get(-2)) } };
  throw new Error('Tipo de llave no admitido');
}

function leerAuthData(ad) {
  const r = { rpIdHash: ad.subarray(0, 32), flags: ad[32], contador: ad.readUInt32BE(33) };
  r.up = !!(r.flags & 1); r.uv = !!(r.flags & 4); r.at = !!(r.flags & 64);
  if (r.at) {
    const largo = ad.readUInt16BE(53);
    r.credId = ad.subarray(55, 55 + largo);
    [r.cose] = cbor(ad, 55 + largo);
  }
  return r;
}

function comprobarClientData(cdBuf, tipo, reto, origen) {
  const cd = JSON.parse(cdBuf.toString('utf8'));
  if (cd.type !== tipo) throw new Error('Tipo de respuesta incorrecto');
  if (!iguales(cd.challenge, reto)) throw new Error('El reto no coincide');
  if (cd.origin !== origen) throw new Error(`Origen incorrecto (${cd.origin})`);
  return cd;
}

// Alta de una llave. resp = PublicKeyCredential en JSON (base64url). Devuelve lo que se guarda.
function verificarRegistro(resp, { reto, origen, rpId }) {
  comprobarClientData(deB64u(resp.response?.clientDataJSON), 'webauthn.create', reto, origen);
  const [att] = cbor(deB64u(resp.response?.attestationObject));
  const ad = leerAuthData(att.get('authData'));
  if (!iguales(b64u(ad.rpIdHash), b64u(sha256(rpId)))) throw new Error('La llave es de otro sitio');
  if (!ad.up || !ad.uv) throw new Error('Falta confirmar con Face ID, huella o PIN');
  if (!ad.at || !ad.credId) throw new Error('La llave no ha enviado su clave');
  const { alg, jwk } = coseAJwk(ad.cose);
  crypto.createPublicKey({ key: jwk, format: 'jwk' });   // que sea una clave válida
  return { id: b64u(ad.credId), alg, jwk, contador: ad.contador, rpId, transportes: resp.response?.transports || [] };
}

// Entrada con una llave guardada. Devuelve el contador nuevo.
function verificarEntrada(resp, llave, { reto, origen, rpId }) {
  const cdBuf = deB64u(resp.response?.clientDataJSON);
  comprobarClientData(cdBuf, 'webauthn.get', reto, origen);
  const adBuf = deB64u(resp.response?.authenticatorData);
  const ad = leerAuthData(adBuf);
  if (!iguales(b64u(ad.rpIdHash), b64u(sha256(rpId)))) throw new Error('La llave es de otro sitio');
  if (!ad.up || !ad.uv) throw new Error('Falta confirmar con Face ID, huella o PIN');
  const clave = crypto.createPublicKey({ key: llave.jwk, format: 'jwk' });
  const datos = Buffer.concat([adBuf, sha256(cdBuf)]);
  const firma = deB64u(resp.response?.signature);
  const ok = llave.alg === -8 ? crypto.verify(null, datos, clave, firma) : crypto.verify('sha256', datos, clave, firma);
  if (!ok) throw new Error('Firma no válida');
  // contador: si la llave lo lleva y no sube, puede ser una copia (las de Apple siempre dan 0)
  if (ad.contador !== 0 || llave.contador !== 0) {
    if (ad.contador <= llave.contador) throw new Error('Contador de la llave incorrecto');
  }
  return ad.contador;
}

module.exports = {
  b64u, deB64u, sha256, aleatorio, iguales, hashClave, comprobarClave,
  nuevoSecretoTotp, uriTotp, comprobarTotp, codigoTotp, nuevosCodigosRecuperacion, hashRecuperacion,
  verificarRegistro, verificarEntrada, cbor,
};
