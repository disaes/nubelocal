// Pantallas de la puerta (marca NubeLocal, de tú). HTML del servidor + /puerta/cliente.js para las llaves de acceso.
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const SIMBOLO = '<svg viewBox="0 0 64 64" width="34" height="34" aria-hidden="true"><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><rect width="64" height="64" fill="#fff"/><path d="M32 30.2 39.6 36.6V43.2H24.4V36.6Z" fill="#000"/></mask><g fill="#2F6BFF" mask="url(#m)"><circle cx="21" cy="37" r="9"/><circle cx="31" cy="29" r="12"/><circle cx="43" cy="37" r="9"/><rect x="21" y="34" width="22" height="12"/></g><circle cx="49" cy="16.5" r="5.2" fill="#FFB547"/></svg>';

function pagina(titulo, cuerpo, { csrf = '', ancho = 440 } = {}) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex"><meta name="csrf" content="${esc(csrf)}">
<title>${esc(titulo)} · NubeLocal</title><link rel="stylesheet" href="/puerta/estilo.css">
<script src="/puerta/cliente.js" defer></script></head>
<body><main class="${ancho > 440 ? 'ancho' : ''}"><div class="marca">${SIMBOLO}<span>NubeLocal</span></div>
${cuerpo}
<p class="pie">Tu nube es privada: solo entra quien confirma que es su dueño.</p></main></body></html>`;
}

const aviso = (t, tipo = 'error') => (t ? `<p class="aviso ${tipo}" role="${tipo === 'error' ? 'alert' : 'status'}">${esc(t)}</p>` : '');
const oculto = (csrf) => `<input type="hidden" name="t" value="${esc(csrf)}">`;
const campoCodigo = (nombre = 'codigo', etiqueta = 'Código de 6 cifras') =>
  `<label class="campo"><span>${etiqueta}</span><input name="${nombre}" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" required placeholder="123 456"></label>`;

function entrar({ csrf, error, email = '' }) {
  return pagina('Entrar', `<h1>Entra en tu <em>nube</em></h1>
<p class="sub">Primero tu correo y tu contraseña. Después, el segundo paso.</p>${aviso(error)}
<form method="post" action="/puerta/entrar" class="tarjeta">${oculto(csrf)}
<label class="campo"><span>Correo</span><input name="email" type="email" autocomplete="username" required value="${esc(email)}"></label>
<label class="campo"><span>Contraseña</span><input name="clave" type="password" autocomplete="current-password" required></label>
<button class="btn primario">Continuar</button></form>`, { csrf });
}

// Segundo paso: los métodos activos, en este orden (de menos a más seguro)
function verificar({ csrf, nombre, metodos, correoTapado, correoEnviado, hayLlave, error, ok }) {
  const bloques = [];
  if (metodos.correo) {
    bloques.push(`<section class="tarjeta metodo"><h2>Código por correo</h2>
${correoEnviado ? `<p class="mini">Te lo hemos enviado a <b>${esc(correoTapado)}</b>. Caduca en 10 minutos.</p>
<form method="post" action="/puerta/verificar">${oculto(csrf)}<input type="hidden" name="tipo" value="correo">${campoCodigo()}
<button class="btn primario">Confirmar</button></form>
<form method="post" action="/puerta/correo/enviar">${oculto(csrf)}<button class="enlace">Enviar otro código</button></form>`
    : `<p class="mini">Te mandamos un código a <b>${esc(correoTapado)}</b>.</p>
<form method="post" action="/puerta/correo/enviar">${oculto(csrf)}<button class="btn">Enviarme el código</button></form>`}</section>`);
  }
  if (metodos.app) {
    bloques.push(`<section class="tarjeta metodo"><h2>App autenticadora</h2><p class="mini">Abre tu app de códigos y escribe el de NubeLocal.</p>
<form method="post" action="/puerta/verificar">${oculto(csrf)}<input type="hidden" name="tipo" value="app">${campoCodigo()}
<button class="btn primario">Confirmar</button></form></section>`);
  }
  if (metodos.llave) {
    bloques.push(`<section class="tarjeta metodo"><h2>Llave de acceso <span class="chapa">La más segura</span></h2>
${hayLlave ? `<p class="mini">Face ID, Touch ID, Windows Hello o tu llave física.</p>
<button class="btn primario" data-llave="entrar">Usar mi llave de acceso</button><p class="aviso error" data-llave-error hidden></p>`
    : '<p class="mini">Tus llaves son de otros dispositivos. Aquí usa otro método; después podrás crear una llave en este.</p>'}</section>`);
  }
  return pagina('Segundo paso', `<h1>Confirma que <em>eres tú</em></h1>
<p class="sub">Hola, ${esc(nombre)}. Elige cómo.</p>${aviso(error)}${aviso(ok, 'ok')}${bloques.join('\n')}
<details class="tarjeta"><summary>No puedo usar ninguno</summary>
<p class="mini">Escribe uno de tus códigos de recuperación (los que guardaste al activar la verificación).</p>
<form method="post" action="/puerta/verificar">${oculto(csrf)}<input type="hidden" name="tipo" value="recuperacion">
<label class="campo"><span>Código de recuperación</span><input name="codigo" autocomplete="off" required placeholder="abcde-12345"></label>
<button class="btn">Entrar con el código</button></form></details>`, { csrf });
}

// Activar métodos (obligatorio la primera vez; también desde Ajustes)
function proteger({ csrf, obligatorio, email, metodos, correoListo, correoEnviado, app, llaves, segura, error, ok, puedeSeguir, faltaPortable, modo }) {
  const activo = '<span class="chapa ok">Activado</span>';
  const correo = `<section class="tarjeta metodo"><div class="cab"><span class="n">1</span><div><h2>Código por correo</h2>
<p class="mini">Te llega un código a ${esc(email)} cada vez que entras.</p></div>${metodos.correo ? activo : '<span class="chapa gris">Básico</span>'}</div>
${metodos.correo ? '' : !correoListo ? '<p class="mini">Esta nube aún no tiene remitente de correo. Usa la app o una llave.</p>'
    : correoEnviado ? `<form method="post" action="/puerta/proteger/correo">${oculto(csrf)}${campoCodigo('codigo', 'Código que te hemos enviado')}
<button class="btn primario">Activar</button></form>`
      : `<form method="post" action="/puerta/proteger/correo/enviar">${oculto(csrf)}<button class="btn">Mandarme un código para activarlo</button></form>`}</section>`;
  const appB = `<section class="tarjeta metodo"><div class="cab"><span class="n">2</span><div><h2>App autenticadora</h2>
<p class="mini">Google Authenticator, Microsoft Authenticator, Authy, 1Password… Gratis y sin conexión.</p></div>${metodos.app ? activo : '<span class="chapa">Segura</span>'}</div>
${metodos.app ? '' : `<ol class="pasos"><li>Abre la app y pulsa <b>+</b> → <b>Escanear QR</b>.</li><li>Escanea este código (o pega la clave).</li><li>Escribe aquí los 6 números que te da.</li></ol>
<div class="qr">${app.qr}</div><p class="clave-app"><code>${esc(app.secreto.replace(/(.{4})/g, '$1 ').trim())}</code>
<button class="enlace" data-copiar="${esc(app.secreto)}">Copiar clave</button> · <a class="enlace" href="${esc(app.uri)}">Abrir en la app</a></p>
<form method="post" action="/puerta/proteger/app">${oculto(csrf)}${campoCodigo()}<button class="btn primario">Activar</button></form>`}</section>`;
  const llaveB = `<section class="tarjeta metodo"><div class="cab"><span class="n">3</span><div><h2>Llave de acceso</h2>
<p class="mini">Entras con Face ID, Touch ID, Windows Hello o una llave física. Sin códigos.</p></div><span class="chapa">La más segura</span></div>
${llaves.length ? `<ul class="llaves">${llaves.map((l) => `<li>${esc(l.nombre)} <span class="mini">· ${esc(l.rpId)}</span></li>`).join('')}</ul>` : ''}
${segura ? `<button class="btn ${metodos.correo || metodos.app ? 'primario' : ''}" data-llave="crear">Crear una llave en este dispositivo</button><p class="aviso error" data-llave-error hidden></p>`
    : '<p class="mini">Las llaves solo funcionan entrando por tu dirección segura (https). Créala desde el iPhone o el navegador cuando entres por ella.</p>'}</section>`;
  const pie = obligatorio
    ? `<form method="post" action="/puerta/proteger/listo">${oculto(csrf)}<button class="btn primario grande" ${puedeSeguir ? '' : 'disabled'}>Continuar</button></form>
<p class="mini centro">${puedeSeguir ? '¡Listo! Ya puedes seguir.' : faltaPortable ? 'Activa también el correo o la app: las llaves solo valen en el dispositivo donde se crean.' : 'Activa al menos uno para seguir.'}</p>`
    : `<p class="centro"><a class="enlace" href="/puerta/ajustes">Volver</a></p>`;
  return pagina(obligatorio ? 'Protege tu acceso' : 'Añadir método', `<h1>Protege tu <em>acceso</em></h1>
<p class="sub">${obligatorio ? 'Obligatorio: activa al menos uno. Puedes activar los tres.' : 'Añade otra forma de confirmar que eres tú.'}</p>
${aviso(error)}${aviso(ok, 'ok')}${correo}${appB}${llaveB}${pie}`, { csrf, ancho: 520 }).replace('<main', `<main data-modo="${esc(modo || '')}"`);
}

// Invitación de la familia: la persona elige su contraseña (luego, su verificación en dos pasos)
function invitacion({ csrf, t, nombre, email, error }) {
  return pagina('Tu invitación', `<h1>Hola${nombre ? `, ${esc(nombre)}` : ''}: tu <em>nube</em> te espera</h1>
<p class="sub">Te han hecho una cuenta para guardar tus fotos en su nube privada. Tus fotos son solo tuyas: nadie más las ve si tú no las compartes.</p>${aviso(error)}
<form method="post" action="/puerta/invitacion?t=${esc(encodeURIComponent(t))}" class="tarjeta">${oculto(csrf)}
<label class="campo"><span>Tu correo</span><input type="email" value="${esc(email)}" autocomplete="username" readonly></label>
<label class="campo"><span>Elige una contraseña (mínimo 10 caracteres)</span><input name="clave" type="password" autocomplete="new-password" minlength="10" required></label>
<label class="campo"><span>Repítela</span><input name="clave2" type="password" autocomplete="new-password" minlength="10" required></label>
<button class="btn primario">Continuar</button></form>
<p class="mini centro">Después, un segundo paso para que solo tú puedas entrar (Face ID, una app de códigos o tu correo).</p>`, { csrf });
}
// Fin de la invitación: cómo entrar desde la app de Immich
function invitacionLista({ direccion }) {
  return pagina('Ya tienes tu cuenta', `<h1>¡Listo! Ahora, la <em>app</em></h1>
<section class="tarjeta"><ol class="pasos">
<li>Instala <b>Immich</b> desde la App Store (iPhone) o Google Play (Android).</li>
<li>Ábrela y, donde pide el servidor, escribe esta dirección:<br><code>${esc(direccion)}</code> <button class="enlace" data-copiar="${esc(direccion)}">Copiar</button></li>
<li>Pulsa <b>Entrar con NubeLocal</b> y entra con tu correo, tu contraseña y tu segundo paso.</li>
<li>En la app, toca la nube de arriba y <b>activa la copia</b>: tus fotos empiezan a subir solas.</li></ol></section>
<p class="aviso ok" role="status"><b>Importante:</b> subir las fotos <b>no libera espacio</b> en tu móvil. Cuando la app diga que todo está subido, usa <b>Liberar espacio</b> en la app de Immich y vacía «Eliminado recientemente» en Fotos.</p>`);
}

function recuperacion({ csrf, codigos }) {
  return pagina('Códigos de recuperación', `<h1>Guarda estos <em>códigos</em></h1>
<p class="sub">Si pierdes el móvil o el correo, cada código te deja entrar una vez. Guárdalos en un sitio seguro: no los volverás a ver.</p>
<section class="tarjeta"><ol class="codigos">${codigos.map((c) => `<li><code>${esc(c)}</code></li>`).join('')}</ol>
<p><button class="btn" data-copiar="${esc(codigos.join('\n'))}">Copiar</button> <button class="btn" data-imprimir>Imprimir</button></p></section>
<form method="post" action="/puerta/recuperacion">${oculto(csrf)}<label class="casilla"><input type="checkbox" required> Los he guardado</label>
<button class="btn primario grande">Terminar</button></form>`, { csrf });
}

function ajustes({ csrf, email, metodos, llaves, quedan, error, ok }) {
  const fila = (nombre, activo, quitar) => `<li><span>${nombre}</span>${activo ? `<form method="post" action="/puerta/ajustes/quitar">${oculto(csrf)}<input type="hidden" name="que" value="${quitar}"><button class="enlace">Quitar</button></form>` : '<span class="mini">No activado</span>'}</li>`;
  return pagina('Seguridad', `<h1>Seguridad de tu <em>acceso</em></h1><p class="sub">${esc(email)}</p>${aviso(error)}${aviso(ok, 'ok')}
<section class="tarjeta"><h2>Verificación en dos pasos</h2><ul class="lista">
${fila('Código por correo', metodos.correo, 'correo')}${fila('App autenticadora', metodos.app, 'app')}
${llaves.map((l) => fila(`Llave: ${esc(l.nombre)} <span class="mini">· ${esc(l.rpId)}</span>`, true, `llave:${l.id}`)).join('')}
</ul><a class="btn" href="/puerta/proteger">Añadir otro método</a></section>
<section class="tarjeta"><h2>Códigos de recuperación</h2><p class="mini">Te quedan ${quedan} sin usar.</p>
<form method="post" action="/puerta/ajustes/recuperacion">${oculto(csrf)}<button class="btn">Crear códigos nuevos</button></form></section>
<p class="centro"><a class="enlace" href="/">Ir a mis fotos</a> · <a class="enlace" href="/puerta/salir">Cerrar sesión</a></p>`, { csrf });
}

const mensaje = (titulo, texto) => pagina(titulo, `<h1>${esc(titulo)}</h1><p class="sub">${esc(texto)}</p>`);

const ESTILO = `:root{--fondo:#F7F5F0;--tarjeta:#fff;--borde:#E8E4DA;--texto:#1D1C22;--texto2:#6B6A73;--acento:#2F6BFF;--acento-h:#1F57E6;--ok:#1FA971;--error:#D64545;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--fondo:#121216;--tarjeta:#1B1B21;--borde:#2C2C34;--texto:#F2F1EE;--texto2:#A5A4AD}}
*{box-sizing:border-box}body{margin:0;background:var(--fondo);color:var(--texto);font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
main{max-width:440px;margin:0 auto;padding:max(28px,env(safe-area-inset-top)) 16px 40px}main.ancho{max-width:520px}
.marca{display:flex;align-items:center;gap:10px;font-weight:700;font-size:19px;letter-spacing:-.02em;margin-bottom:28px}
h1{font-size:30px;line-height:1.1;letter-spacing:-.03em;margin:0 0 8px}h1 em{font-style:italic;color:var(--acento)}
h2{font-size:17px;margin:0 0 4px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sub{color:var(--texto2);margin:0 0 22px}.mini{color:var(--texto2);font-size:14px;margin:4px 0 12px}.centro{text-align:center}
.tarjeta{background:var(--tarjeta);border:1px solid var(--borde);border-radius:16px;padding:18px;margin:0 0 14px}
.campo{display:block;margin:0 0 14px}.campo span{display:block;font-size:14px;font-weight:600;margin-bottom:6px}
input:not([type=checkbox]){width:100%;font:inherit;font-size:17px;padding:12px 14px;border-radius:11px;border:1px solid var(--borde);background:var(--fondo);color:var(--texto)}
input[inputmode=numeric]{letter-spacing:.18em;font-variant-numeric:tabular-nums}
input:focus-visible,button:focus-visible,a:focus-visible,summary:focus-visible{outline:3px solid color-mix(in srgb,var(--acento) 55%,transparent);outline-offset:2px}
.btn{display:inline-block;font:600 16px/1 inherit;font-family:inherit;padding:13px 18px;border-radius:11px;border:1px solid var(--borde);background:var(--tarjeta);color:var(--texto);cursor:pointer;text-decoration:none;text-align:center}
form>.btn,section>.btn{width:100%}.btn.primario{background:var(--acento);border-color:var(--acento);color:#fff}.btn.primario:hover{background:var(--acento-h)}
.btn.grande{padding:16px;font-size:17px;margin-top:6px}.btn[disabled]{opacity:.45;cursor:not-allowed}
.enlace{background:none;border:0;color:var(--acento);font:inherit;font-size:15px;cursor:pointer;padding:4px;text-decoration:underline;text-underline-offset:2px}
.aviso{border-radius:11px;padding:11px 14px;font-size:15px;margin:0 0 14px}.aviso.error{background:color-mix(in srgb,var(--error) 12%,transparent);color:var(--error)}
.aviso.ok{background:color-mix(in srgb,var(--ok) 14%,transparent);color:var(--ok)}
.chapa{font-size:12px;font-weight:600;padding:3px 8px;border-radius:99px;background:color-mix(in srgb,var(--acento) 13%,transparent);color:var(--acento);white-space:nowrap}
.chapa.ok{background:color-mix(in srgb,var(--ok) 15%,transparent);color:var(--ok)}.chapa.gris{background:color-mix(in srgb,var(--texto2) 15%,transparent);color:var(--texto2)}
.cab{display:flex;gap:12px;align-items:flex-start}.cab>div{flex:1}.cab .n{width:28px;height:28px;border-radius:50%;background:var(--acento);color:#fff;font-weight:700;display:grid;place-items:center;flex:none;font-size:14px}
.qr{background:#fff;border-radius:12px;padding:10px;width:200px;margin:6px auto 8px}.qr svg{display:block;width:100%;height:auto}
.clave-app{text-align:center;font-size:14px;margin:0 0 12px}.clave-app code{font-size:14px;letter-spacing:.04em;word-break:break-all}
.pasos{padding-left:20px;font-size:14px;color:var(--texto2);margin:4px 0}
.codigos{columns:2;font-size:17px;padding-left:22px}.codigos code{font-size:17px}
.lista,.llaves{list-style:none;padding:0;margin:8px 0 14px}.lista li{display:flex;justify-content:space-between;align-items:center;padding:9px 0;border-bottom:1px solid var(--borde)}
.lista form{margin:0}.casilla{display:flex;gap:10px;align-items:center;margin:8px 0 12px}
details summary{cursor:pointer;font-weight:600}.pie{color:var(--texto2);font-size:13px;text-align:center;margin-top:28px}
@media print{body *{visibility:hidden}.codigos,.codigos *{visibility:visible}.codigos{position:absolute;top:0;left:0}}`;

module.exports = { pagina, entrar, verificar, proteger, recuperacion, ajustes, mensaje, invitacion, invitacionLista, ESTILO, esc };
