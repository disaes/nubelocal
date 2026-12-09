// Familia: cuentas para otras personas en la misma nube (2026-12-04 01:08: «un paso para abrir una cuenta
// familiar y que el programa te lo haga solo»). Cada persona tiene su propia cuenta en la nube (sus fotos son suyas) y
// entra desde su móvil con la app de Immich.
// - La clave interna del programa no tiene permisos de administración: las cuentas solo las crea el dueño con SU
//   sesión. Con la verificación en dos pasos (puerta), esa sesión se abre por la puerta (main.js: sesionDueno); sin
//   puerta (nube que ya tenías), con su contraseña.
// - Con puerta: la contraseña de la nube es aleatoria y nadie la usa; la persona recibe una invitación (enlace/QR de un
//   solo uso, 7 días) donde elige SU contraseña y su segundo paso. El dueño nunca la sabe.
// - Sin puerta: contraseña inicial segura que se le da a la persona y la nube le obliga a cambiarla al entrar.
// La lista (quién es de la familia) se guarda en estado.json → familia: [{ id, email, nombre, fecha, pareja, cuotaGB }].
const crypto = require('crypto');
const c = require('./comun');

const GB = 2 ** 30;
const correoValido = (t) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(t || '').trim());
const msg = (r) => { const m = r.json?.message; return Array.isArray(m) ? m.join(', ') : m || String(r.texto || '').slice(0, 160); };
// contraseña inicial legible (sin 0/O ni 1/l): 3 grupos de 4, ~70 bits
function claveInicial() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const b = crypto.randomBytes(12);
  return [0, 4, 8].map((i) => Array.from(b.subarray(i, i + 4), (x) => abc[x % abc.length]).join('')).join('-');
}

// Inicio de sesión OAuth del dueño por la puerta (PKCE propio: la nube acepta state y codeChallenge en authorize).
// El Host es «localhost»: la puerta da la dirección de vuelta según lo que ve, y las llaves de acceso del dueño se
// crearon en localhost (en una IP no funcionan).
async function oauthEmpezar(puerto) {
  const verificador = crypto.randomBytes(32).toString('base64url');
  const estado = crypto.randomBytes(16).toString('base64url');
  const redirectUri = `http://localhost:${puerto}/auth/login`;
  const r = await c.peticion(puerto, 'POST', '/api/oauth/authorize', { redirectUri, state: estado,
    codeChallenge: crypto.createHash('sha256').update(verificador).digest('base64url') }, null, { Host: `localhost:${puerto}` });
  if (!r.json?.url) return { ok: false, error: `No se pudo abrir la verificación (${r.codigo}): ${msg(r)}` };
  return { ok: true, url: r.json.url, redirectUri, estado, verificador };
}
async function oauthTerminar(puerto, url, { estado, verificador }) {
  const r = await c.peticion(puerto, 'POST', '/api/oauth/callback', { url, state: estado, codeVerifier: verificador }, null, { Host: `localhost:${puerto}` });
  if (!r.json?.accessToken) return { ok: false, error: `La nube no aceptó la verificación (${r.codigo}): ${msg(r)}` };
  return { ok: true, token: r.json.accessToken, admin: !!r.json.isAdmin };
}
// Sin puerta: entra con la contraseña del dueño (solo para esta operación; luego se cierra la sesión)
async function entrarConClave(puerto, email, clave) {
  const r = await c.peticion(puerto, 'POST', '/api/auth/login', { email, password: clave });
  if (!r.json?.accessToken) return { ok: false, error: r.codigo === 401 ? 'Esa contraseña no es la de tu cuenta.' : `No se pudo entrar (${r.codigo}): ${msg(r)}` };
  return { ok: true, token: r.json.accessToken, admin: !!r.json.isAdmin };
}
const cerrarSesion = (puerto, token) => c.peticion(puerto, 'POST', '/api/auth/logout', {}, token).catch(() => null);

// Crea la cuenta de la persona. token = sesión del dueño (administrador). Devuelve { ok, persona, clave?, invitacion? }.
async function anadir(puerto, token, { nombre, email, cuotaGB = null, pareja = false }, { puerta = null } = {}) {
  nombre = String(nombre || '').trim().slice(0, 60);
  email = String(email || '').trim().toLowerCase();
  if (!nombre) return { ok: false, error: 'Escribe su nombre.' };
  if (!correoValido(email)) return { ok: false, error: 'Ese correo no parece válido.' };
  const cuota = cuotaGB == null || cuotaGB === '' ? null : Number(cuotaGB);
  if (cuota != null && !(cuota >= 1 && cuota <= 100000)) return { ok: false, error: 'El espacio máximo tiene que ser un número de GB (1 o más), o dejarlo vacío.' };
  const yo = await c.peticion(puerto, 'GET', '/api/users/me', null, token);
  if (!yo.json?.isAdmin) return { ok: false, error: 'Solo el dueño de la nube puede añadir a otras personas.' };
  if (String(yo.json.email).toLowerCase() === email) return { ok: false, error: 'Ese correo es el de tu propia cuenta.' };
  const clave = puerta ? crypto.randomBytes(24).toString('base64url') : claveInicial();
  const r = await c.peticion(puerto, 'POST', '/api/admin/users', { email, name: nombre, password: clave,
    shouldChangePassword: !puerta, quotaSizeInBytes: cuota == null ? null : Math.round(cuota * GB), notify: false }, token);
  if (!r.json?.id) {
    return { ok: false, error: [400, 409].includes(r.codigo) && /exist|already|in use|duplicate|taken|not available/i.test(msg(r)) ? 'Ya hay una cuenta con ese correo en tu nube.' : `No se pudo crear la cuenta (${r.codigo}): ${msg(r)}` };
  }
  const persona = { id: r.json.id, email, nombre, fecha: new Date().toISOString().slice(0, 10), pareja: false, cuotaGB: cuota };
  // compartir como pareja: la persona ve las fotos del dueño en su app (lo suyo lo comparte ella desde su app)
  let aviso = null;
  if (pareja) {
    const p = await c.peticion(puerto, 'POST', '/api/partners', { sharedWithId: persona.id }, token);
    if (p.codigo < 300) persona.pareja = true; else aviso = `La cuenta está creada, pero no se pudo compartir tus fotos (${p.codigo}): ${msg(p)}`;
  }
  let invitacion = null;
  if (puerta) {
    const i = await c.puertaApi(puerto, puerta.admin, 'POST', 'invitacion', { email, nombre, id: persona.id });
    if (!i.ruta) {
      await c.peticion(puerto, 'DELETE', `/api/admin/users/${persona.id}`, { force: true }, token);
      return { ok: false, error: `No se pudo preparar su invitación (${i.codigo}): ${i.error || ''}. No se ha creado nada.` };
    }
    invitacion = i.ruta;
  }
  return { ok: true, persona, aviso, ...(puerta ? { invitacion } : { clave }) };
}

// Nueva invitación (la anterior caducó o se perdió): no hace falta la sesión del dueño
async function reinvitar(puerto, puerta, persona) {
  const i = await c.puertaApi(puerto, puerta.admin, 'POST', 'invitacion', { email: persona.email, nombre: persona.nombre, id: persona.id });
  return i.ruta ? { ok: true, invitacion: i.ruta } : { ok: false, error: `No se pudo crear la invitación (${i.codigo}): ${i.error || ''}` };
}

// Quita la cuenta: deja de poder entrar al momento (con puerta, también se borran su contraseña y su verificación) y la
// nube borra la cuenta con sus fotos pasados 7 días. No se ofrece deshacer: para volver, se la añade de nuevo.
async function quitar(puerto, token, persona, { puerta = null, ya = false } = {}) {
  const r = await c.peticion(puerto, 'DELETE', `/api/admin/users/${persona.id}`, ya ? { force: true } : {}, token);
  // ya quitada antes (reintento tras un fallo de la puerta): Immich da 404 o 400 «User not found»
  const yaNoEsta = r.codigo === 404 || (r.codigo === 400 && /not found/i.test(msg(r)));
  if (r.codigo === 0 || (r.codigo >= 300 && !yaNoEsta)) return { ok: false, error: `No se pudo quitar la cuenta (${r.codigo}): ${msg(r)}` };
  if (puerta) {
    const q = await c.puertaApi(puerto, puerta.admin, 'POST', 'quitar', { email: persona.email });
    if (!q.ok && q.codigo !== 400) return { ok: false, error: `La cuenta está quitada de la nube, pero no de la verificación (${q.codigo}): ${q.error || ''}. Vuelve a pulsar «Quitar».` };
  }
  return { ok: true };
}

// Estado de cada persona: con puerta, si ya aceptó la invitación (contraseña + segundo paso); siempre, sus fotos no
async function estados(puerto, puerta, familia) {
  if (!puerta || !familia.length) return familia.map((p) => ({ ...p }));
  const u = await c.puertaApi(puerto, puerta.admin, 'GET', 'usuarios');
  const por = Object.fromEntries((u.usuarios || []).map((x) => [x.email, x]));
  return familia.map((p) => ({ ...p, listo: !!por[p.email]?.listo, invitacionPendiente: !!por[p.email]?.invitacion }));
}

module.exports = { anadir, quitar, reinvitar, estados, oauthEmpezar, oauthTerminar, entrarConClave, cerrarSesion, claveInicial, correoValido };
