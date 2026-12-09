'use strict';
// ---------- utilidades ----------
const $ = (s, r = document) => r.querySelector(s);
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const reducir = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const NS = 'http://www.w3.org/2000/svg';

function h(tag, attrs, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v; // solo para SVG/HTML estatico propio
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of hijos.flat()) if (c != null && c !== false) el.append(c);
  return el;
}
const btn = (texto, cls, onclick, extra = {}) => h('button', { type: 'button', class: 'btn ' + (cls || ''), onclick, ...extra }, texto);
const svg = (d, w = 20) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONOS = {
  moneda: svg('<circle cx="12" cy="12" r="9"/><path d="M8 8l8 8M16 8l-8 8"/>'),
  casa: svg('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>'),
  movil: svg('<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>'),
  disco: svg('<rect x="3" y="6" width="18" height="12" rx="3"/><path d="M7 14h.01M11 14h6"/>', 24),
  carpeta: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>', 24),
  servidor: svg('<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>', 24),
  ordenador: svg('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>', 24),
  nas: svg('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h6M9 11h6M12 17h.01"/>', 24),
  nube: svg('<path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 9.5 4.25 4.25 0 0 0 7 18z"/>', 24),
  copiar: svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>', 16),
};
const iconoEl = (k) => h('div', { class: 'icono', html: ICONOS[k] });
const spinner = () => h('div', { class: 'spin', role: 'status', 'aria-label': 'Cargando' });
function marca(sel, txt) { document.querySelectorAll(sel).forEach((e) => (e.textContent = txt)); }

// ---------- estado ----------
let info = { producto: 'NubeLocal', version: '', plataforma: 'win', demo: false, modo: 'instalar' };
if (new URLSearchParams(location.search).get('so') === 'mac') document.documentElement.classList.add('mac');   // semáforos de Mac
let carpeta = null;
let destino = 'equipo';   // 'equipo' (este ordenador) o 'servidor' (tu servidor privado por SSH)
let srvPublico = false;   // servidor con IP pública (VPS): sin acceso desde fuera no hay forma segura de entrar
let srvDatos = { host: '', puertoSsh: '22', usuario: 'root', clave: '', archivoClave: null };
let ubicaciones = [];
let cbProgreso = null, cbRemoto = null, cbImportar = null;
let cbAcceso = null, cbDocker = null;
let temporizador = null;
let ticket = 0; // invalida tareas asincronas de pantallas abandonadas

const ETAPAS = ['Bienvenida', 'Comprobación', 'Ubicación', 'Instalación', 'Tu cuenta', 'Acceso desde fuera', '¡Listo!'];
const vista = () => $('#vista');
const pie = () => $('#pie');

function pintarLateral(n) {
  const ol = $('#etapas');
  ol.replaceChildren(...ETAPAS.map((t, i) => {
    const num = h('div', { class: 'num' }, h('span', {}, String(i + 1)));
    const chk = document.createElementNS(NS, 'svg');
    chk.setAttribute('width', '14'); chk.setAttribute('height', '14'); chk.setAttribute('viewBox', '0 0 14 14');
    chk.innerHTML = '<path d="M3 7.5l2.8 2.8L11 4.5" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
    num.append(chk);
    return h('li', { class: 'etapa' + (i < n ? ' hecha' : i === n ? ' actual' : ''), 'aria-current': i === n ? 'step' : null }, num, h('span', {}, t));
  }));
}

const PANTALLAS = {};

// n: 0-6 pasos, '4b' reinicio, 'panel'
async function ir(n, extra) {
  const mio = ++ticket;
  clearInterval(temporizador); temporizador = null;
  cbProgreso = cbRemoto = cbAcceso = null;
  if ($('#avisoActualizacion')) $('#avisoActualizacion').hidden = true;
  const v = vista();
  if (!reducir()) { v.classList.add('sale'); await dormir(220); }
  if (mio !== ticket) return;
  const sinLateral = ['panel', 'bloqueo', 'ajustes', 'entrar', 'movil', 'icloud'].includes(n);
  document.body.classList.toggle('sin-lateral', sinLateral);
  if (!sinLateral) pintarLateral(n === '4b' ? 3 : n === 'donde' || n === 'srv' ? 1 : n);
  v.replaceChildren(); pie().replaceChildren();
  v.className = 'vista sale';
  PANTALLAS[n](v, pie(), mio, extra);
  marca('[data-producto]', info.producto);
  requestAnimationFrame(() => requestAnimationFrame(() => v.classList.remove('sale')));
  const foco = v.querySelector('input:not([type=checkbox])') || pie().querySelector('.primario:not(:disabled)');
  if (foco) setTimeout(() => foco.focus({ preventScroll: true }), 60);
}

function cabecera(titulo, sub) {
  return [h('h1', { html: titulo }), sub ? h('p', { class: 'sub' }, sub) : null].filter(Boolean);
}

// ---------- modal ----------
function modal(contenido, acciones) {
  const m = $('#modal'), caja = $('#modalCaja');
  const prev = document.activeElement;
  const tecla = (e) => { if (e.key === 'Escape') cerrar(); };
  const cerrar = () => { m.hidden = true; caja.replaceChildren(); document.removeEventListener('keydown', tecla); prev?.focus?.(); };
  document.addEventListener('keydown', tecla);
  caja.replaceChildren(...contenido, h('div', { class: 'acciones' }, ...acciones(cerrar)));
  m.hidden = false;
  (caja.querySelector('.primario') || caja.querySelector('button'))?.focus();
}

function modalLicencias() {
  modal([
    h('h2', {}, 'Condiciones y licencias'),
    h('p', {}, `${info.producto} incluye Immich, software libre con licencia AGPL-3.0.`),
    h('p', {}, 'Puedes ver su código fuente aquí: ', h('button', { type: 'button', class: 'enlace', onclick: () => nube.abrir('https://github.com/immich-app/immich') }, 'https://github.com/immich-app/immich')),
    h('p', { class: 'pequeno' }, `«Immich» es una marca de sus dueños. ${info.producto} no está afiliado a ellos.`),
  ], (c) => [btn('Entendido', 'primario', c)]);
}

function modalImportar() {
  const barra = h('i'), msg = h('p', { class: 'pequeno' }, '');
  const wrap = h('div', { class: 'barra-prog', hidden: true }, barra);
  let ocupado = false;
  const bImp = btn('Importar', 'primario', async () => {
    if (ocupado) return;
    ocupado = true; bImp.disabled = true; wrap.hidden = false; msg.style.color = '';
    cbImportar = (e) => { barra.style.width = (e.porcentaje || 0) + '%'; msg.textContent = e.mensaje || ''; };
    let r;
    try { r = await nube.importarCable(); } catch (e) { r = { ok: false, error: e.message }; }
    cbImportar = null; ocupado = false; bImp.disabled = false;
    if (r.ok) { barra.style.width = '100%'; msg.textContent = `Listo: se han copiado ${r.copiadas ?? 0} fotos.`; }
    else { msg.textContent = r.error || 'No hemos podido importar. Comprueba el cable y vuelve a probar.'; msg.style.color = 'var(--error)'; }
  });
  modal([
    h('h2', {}, 'Importar desde el iPhone'),
    h('p', {}, 'Conecta el iPhone con el cable, desbloquéalo y pulsa Confiar.'),
    wrap, msg,
  ], (c) => [btn('Cerrar', '', c), bImp]);
}

// ---------- pantallas ----------
PANTALLAS[0] = (v, p) => {
  const ok = h('input', { type: 'checkbox', id: 'acepto' });
  // Sin licencia guardada se pide la clave (comprada o de un código de beta) antes de empezar
  const pedir = !info.licencia;
  const lic = h('input', { id: 'licencia', type: 'text', spellcheck: 'false', autocomplete: 'off', placeholder: 'NL1-…' });
  const errLic = h('div', { class: 'msg error', hidden: true, role: 'alert' });
  const empezar = btn('Empezar', 'primario', async () => {
    if (pedir) {
      empezar.disabled = true;
      let r;
      try { r = await nube.licencia(lic.value); } catch (e) { r = { ok: false, error: e.message }; }
      empezar.disabled = false;
      if (!r.ok) { lic.classList.add('mal'); errLic.textContent = r.error; errLic.hidden = false; lic.focus(); return; }
      info.licencia = true;
    }
    ir('donde');
  }, { disabled: true });
  const listo = () => (empezar.disabled = !ok.checked || (pedir && !lic.value.trim()));
  ok.addEventListener('change', listo);
  lic.addEventListener('input', () => { lic.classList.remove('mal'); errLic.hidden = true; listo(); });
  const vent = (ic, t) => h('div', { class: 'ventaja' }, iconoEl(ic), h('span', {}, t));
  v.append(
    h('img', { src: 'logo.svg', class: 'logo-grande', alt: '' }),
    ...cabecera('Tus fotos, en <em>tu</em> casa.', 'Una nube privada para las fotos de tu iPhone, en este ordenador o en tu servidor. Sin cuotas ni suscripciones.'),
    h('div', { class: 'ventajas' },
      vent('moneda', 'Sin pagar almacenamiento cada mes'),
      vent('casa', 'Tus fotos no salen de tu casa'),
      vent('movil', 'Se copian solas desde el iPhone, estés donde estés')),
    ...(pedir ? [h('div', { class: 'campo licencia' }, h('label', { for: 'licencia' }, 'Tu clave de licencia'), lic, errLic)] : []),
    h('label', { class: 'casilla' }, ok, h('span', {}, 'Acepto ', h('button', { type: 'button', class: 'enlace', onclick: (e) => { e.preventDefault(); modalLicencias(); } }, 'las condiciones y las licencias'))),
  );
  if (info.nubeExistente) p.append(h('button', { type: 'button', class: 'enlace', onclick: () => ir('entrar') }, 'Ya tengo mi nube en este ordenador'));
  p.append(h('div', { class: 'der' }, empezar));
};

// Ya hay un Immich en este ordenador: se entra con su cuenta en vez de instalar otra nube
PANTALLAS.entrar = (v, p, mio) => {
  const campo = (id, etq, tipo) => {
    const i = h('input', { id, type: tipo, autocomplete: 'off', spellcheck: 'false', required: true });
    return { i, el: h('div', { class: 'campo' }, h('label', { for: id }, etq), i) };
  };
  const email = campo('e-email', 'Correo', 'email');
  const clave = campo('e-clave', 'Contraseña', 'password');
  const error = h('div', { class: 'msg error', hidden: true, role: 'alert' });
  const mostrar = (t) => { error.textContent = t; error.hidden = !t; };
  const entrar = btn('Entrar', 'primario', async () => {
    [email, clave].forEach((c) => c.i.classList.remove('mal'));
    const fallo = (c, t) => { c.i.classList.add('mal'); mostrar(t); c.i.focus(); };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.i.value.trim())) return fallo(email, 'Escribe tu correo, por ejemplo nombre@correo.com.');
    if (!clave.i.value) return fallo(clave, 'Escribe tu contraseña.');
    mostrar(''); entrar.disabled = true; entrar.textContent = 'Entrando…'; nueva.disabled = true;   // ni otro login ni irse a medias
    let r;
    try { r = await nube.entrarExistente({ email: email.i.value.trim(), clave: clave.i.value }); } catch (e) { r = { ok: false, error: e.message }; }
    clave.i.value = '';   // la contraseña no se queda ni en la pantalla
    nueva.disabled = false;
    if (mio !== ticket) return;   // ya se cambió de pantalla
    if (r.ok) {
      try { info = await nube.info(); } catch { /* sigue con lo de antes */ }
      return ir('panel');
    }
    entrar.disabled = false; entrar.textContent = 'Entrar';
    mostrar(r.error || 'No hemos podido entrar. Inténtalo de nuevo.');
    clave.i.focus();
  });
  v.append(
    h('img', { src: 'logo.svg', class: 'logo-grande', alt: '' }),
    ...cabecera('Ya tienes tu nube en <em>este ordenador</em>', 'Entra con tu cuenta.'),
    h('div', { class: 'cont', style: 'gap:12px;max-width:440px' },
      email.el, clave.el, error,
      h('p', { class: 'pequeno' }, `${info.producto} se conecta a tu nube tal cual, sin instalar ni cambiar nada. Tu contraseña no se guarda.`)));
  const nueva = h('button', { type: 'button', class: 'enlace', onclick: () => ir(0) }, 'Instalar una nube nueva');
  p.append(nueva, h('div', { class: 'der' }, entrar));
};

PANTALLAS[1] = (v, p, mio) => {
  const lista = h('div', { class: 'cont' });
  v.append(...cabecera('Vamos a ver si tu ordenador está listo', 'Solo será un momento.'), lista);
  const der = h('div', { class: 'der' });
  p.append(der);
  (async function comprobar() {
    lista.replaceChildren(h('div', { class: 'fila tarjeta' }, spinner(), h('div', { class: 't' }, 'Comprobando…')));
    der.replaceChildren(btn('Siguiente', 'primario', () => {}, { disabled: true }));
    let r;
    try { r = await nube.comprobar(); } catch (e) { r = { ok: false, items: [{ titulo: 'No hemos podido comprobar', ok: false, detalle: e.message }], ubicaciones: [] }; }
    if (mio !== ticket) return;
    lista.replaceChildren();
    for (const it of r.items) {
      const ic = h('div', {}, spinner());
      lista.append(h('div', { class: 'fila tarjeta' }, ic, h('div', {}, h('div', { class: 't' }, it.titulo), h('div', { class: 'd' }, it.detalle || ''))));
      await dormir(200);
      if (mio !== ticket) return;
      const clase = !it.ok ? 'error' : it.aviso ? 'aviso' : 'ok';
      ic.replaceChildren(h('div', { class: 'estado ' + clase }, clase === 'ok' ? '✓' : clase === 'aviso' ? '!' : '✕'));
    }
    if (r.ok) {
      ubicaciones = r.ubicaciones || [];
      der.replaceChildren(btn('Siguiente', 'primario', () => ir(2)));
    } else {
      lista.append(h('div', { class: 'msg error' }, 'Tu ordenador aún no cumple algo de lo necesario. Mira lo marcado en rojo, arréglalo y vuelve a comprobar.'));
      der.replaceChildren(btn('Volver a comprobar', 'primario', comprobar));
    }
    der.firstChild.focus();
  })();
};

// ¿Dónde vive la nube? Este ordenador, o un servidor Linux del cliente (en casa o un VPS) que se instala por SSH
PANTALLAS.donde = (v, p) => {
  const opcion = (id, ic, titulo, texto, extra) => h('button', { type: 'button', class: 'ubi', 'data-ruta': id, 'aria-pressed': String(destino === id), onclick: () => elegir(id) },
    iconoEl(ic), h('div', { class: 'info' }, h('div', { class: 'n' }, titulo, extra || null), h('div', { class: 'r', style: 'white-space:normal' }, texto)));
  const pronto = (ic, titulo, texto) => h('div', { class: 'ubi pronto', 'aria-disabled': 'true' },
    iconoEl(ic), h('div', { class: 'info' }, h('div', { class: 'n' }, titulo, h('span', { class: 'etiqueta gris' }, 'Próximamente')), h('div', { class: 'r', style: 'white-space:normal' }, texto)));
  const seguir = btn('Siguiente', 'primario', async () => {
    destino = await nube.destino(destino);
    ir(destino === 'servidor' ? 'srv' : 1);
  });
  const lista = h('div', { class: 'cont scroll' },
    opcion('equipo', 'ordenador', 'Este ordenador', 'Las fotos se guardan en un disco de este ordenador. Arranca solo al encenderlo.', h('span', { class: 'etiqueta' }, 'Recomendado')),
    opcion('servidor', 'servidor', 'Tu servidor privado', 'Un servidor Linux en casa o un VPS (Ubuntu, Debian…). Lo instalamos allí desde aquí, sin terminal. Encendido siempre: tus fotos se guardan aunque este ordenador esté apagado.'),
    pronto('nas', 'NAS y Windows Server', 'NAS de casa (Synology, UGREEN, QNAP) y servidores con Windows.'),
    pronto('nube', 'Almacenamiento en la nube (S3)', 'Guardar las fotos en un almacenamiento compatible con S3.'));
  function elegir(id) {
    destino = id;
    lista.querySelectorAll('.ubi[data-ruta]').forEach((b) => { b.classList.toggle('sel', b.dataset.ruta === id); b.setAttribute('aria-pressed', String(b.dataset.ruta === id)); });
  }
  v.append(...cabecera('¿Dónde quieres tu nube?', 'Tus fotos siguen siendo tuyas. Tú eliges dónde se guardan.'), lista);
  elegir(destino);
  p.append(btn('Atrás', '', () => ir(0)), h('div', { class: 'der' }, seguir));
};

// Datos del servidor y comprobación (conexión, sistema, sudo, Docker, memoria, discos)
PANTALLAS.srv = (v, p, mio) => {
  const campo = (id, etq, tipo, valor, extra = {}) => {
    const i = h('input', { id, type: tipo, value: valor, spellcheck: 'false', ...extra });
    return { i, el: h('div', { class: 'campo' }, h('label', { for: id }, etq), i) };
  };
  const host = campo('s-host', 'Dirección del servidor (IP o nombre)', 'text', srvDatos.host, { placeholder: '203.0.113.10', autocomplete: 'off' });
  const puerto = campo('s-puerto', 'Puerto SSH', 'number', srvDatos.puertoSsh, { min: 1, max: 65535 });
  const usuario = campo('s-usuario', 'Usuario', 'text', srvDatos.usuario, { autocomplete: 'off' });
  const clave = campo('s-clave', 'Contraseña', 'password', srvDatos.clave, { autocomplete: 'off' });
  const nombreClave = h('span', { class: 'pequeno' }, srvDatos.archivoClave ? srvDatos.archivoClave.split(/[\\/]/).pop() : '');
  const quitarClave = h('button', { type: 'button', class: 'enlace', hidden: !srvDatos.archivoClave, onclick: () => { srvDatos.archivoClave = null; nombreClave.textContent = ''; quitarClave.hidden = true; } }, 'Quitar');
  const usarClave = h('button', { type: 'button', class: 'enlace', onclick: async () => {
    const r = await nube.elegirClave();
    if (!r) return;
    srvDatos.archivoClave = r; nombreClave.textContent = r.split(/[\\/]/).pop(); quitarClave.hidden = false;
  } }, 'Usar un archivo de clave SSH');
  const lista = h('div', { class: 'cont', style: 'gap:8px' });
  const error = h('div', { class: 'msg error', hidden: true, role: 'alert' });
  const der = h('div', { class: 'der' });
  const leer = () => {
    srvDatos = { ...srvDatos, host: host.i.value.trim(), puertoSsh: puerto.i.value.trim() || '22', usuario: usuario.i.value.trim(), clave: clave.i.value };
  };
  async function conectar() {
    leer();
    error.hidden = true;
    if (!srvDatos.host) { error.textContent = 'Escribe la dirección del servidor.'; error.hidden = false; return host.i.focus(); }
    if (!srvDatos.usuario) { error.textContent = 'Escribe el usuario.'; error.hidden = false; return usuario.i.focus(); }
    if (!srvDatos.clave && !srvDatos.archivoClave) { error.textContent = 'Escribe la contraseña o elige un archivo de clave.'; error.hidden = false; return clave.i.focus(); }
    form.hidden = true;
    lista.replaceChildren(h('div', { class: 'fila tarjeta' }, spinner(), h('div', { class: 't' }, `Conectando con ${srvDatos.host}…`)));
    der.replaceChildren(btn('Siguiente', 'primario', () => {}, { disabled: true }));
    let r;
    try { r = await nube.comprobarServidor(srvDatos); } catch (e) { r = { ok: false, items: [{ titulo: 'No hemos podido comprobar', ok: false, detalle: e.message }], ubicaciones: [] }; }
    if (mio !== ticket) return;
    lista.replaceChildren();
    for (const it of r.items) {
      const clase = !it.ok ? 'error' : it.aviso ? 'aviso' : 'ok';
      lista.append(h('div', { class: 'fila tarjeta' }, h('div', { class: 'estado ' + clase }, clase === 'ok' ? '✓' : clase === 'aviso' ? '!' : '✕'),
        h('div', {}, h('div', { class: 't' }, it.titulo), h('div', { class: 'd' }, it.detalle || ''))));
      await dormir(150);
      if (mio !== ticket) return;
    }
    if (r.ok) {
      ubicaciones = r.ubicaciones || []; srvPublico = !!r.publico; carpeta = null;
      der.replaceChildren(btn('Siguiente', 'primario', () => ir(2)));
    } else {
      lista.append(h('div', { class: 'msg error' }, 'Revisa lo marcado en rojo y vuelve a probar.'));
      form.hidden = false;
      der.replaceChildren(btn('Volver a probar', 'primario', conectar));
    }
    der.firstChild.focus();
  }
  const form = h('div', { class: 'cont', style: 'gap:10px' },
    h('div', { class: 'rejilla' }, host.el, puerto.el, usuario.el, clave.el),
    h('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' }, usarClave, nombreClave, quitarClave),
    error,
    h('p', { class: 'pequeno' }, 'Los datos de acceso te los da tu proveedor o los pusiste al montar el servidor. Solo se usan para instalar: la contraseña no se guarda.'));
  v.append(...cabecera('Tu servidor privado', 'Pon cómo se entra a tu servidor y lo instalamos todo allí. Linux (Ubuntu, Debian y similares).'), form, lista);
  der.append(btn('Conectar', 'primario', conectar));
  p.append(btn('Atrás', '', () => ir('donde')), der);
};

PANTALLAS[2] = (v, p) => {
  const lista = h('div', { class: 'cont scroll' });
  const instalar = btn('Instalar', 'primario', () => ir(3), { disabled: true });
  const marcar = () => {
    lista.querySelectorAll('.ubi[data-ruta]').forEach((b) => {
      b.classList.toggle('sel', b.dataset.ruta === carpeta);
      b.setAttribute('aria-pressed', String(b.dataset.ruta === carpeta));
    });
    instalar.disabled = !carpeta;
  };
  const tarjeta = (u) => {
    const max = Math.max(1, ...ubicaciones.map((x) => x.libreGB || 0), u.libreGB || 0);
    return h('button', { type: 'button', class: 'ubi', 'data-ruta': u.ruta, onclick: () => { carpeta = u.ruta; marcar(); } },
      iconoEl('disco'),
      h('div', { class: 'info' },
        h('div', { class: 'n' }, u.nombre, u.recomendada ? h('span', { class: 'etiqueta' }, 'Recomendado') : null),
        u.inestable ? h('div', { class: 'r', style: 'color:var(--error)' }, u.motivo) : null,
        h('div', { class: 'r' }, u.ruta),
        u.aviso ? h('div', { class: 'r', style: 'opacity:1;font-weight:600' }, u.aviso) : null,
        h('div', { class: 'espacio' }, h('i', { style: `width:${Math.min(100, Math.round(((u.libreGB || 0) / max) * 100))}%` }))),
      h('div', { class: 'libre' }, `${Math.round(u.libreGB || 0)} GB libres`));
  };
  ubicaciones.forEach((u) => lista.append(tarjeta(u)));
  const otra = h('button', { type: 'button', class: 'ubi', onclick: async () => {
    const r = await nube.elegirCarpeta();
    if (!r) return;
    lista.querySelector('.ubi[data-extra]')?.remove();
    const t = tarjeta({ ruta: r.ruta, nombre: 'Carpeta elegida', libreGB: r.libreGB, recomendada: false });
    t.dataset.extra = '1';
    lista.insertBefore(t, otra);
    carpeta = r.ruta; marcar();
  } }, iconoEl('carpeta'), h('div', { class: 'info' }, h('div', { class: 'n' }, 'Elegir otra carpeta…')));
  if (destino === 'servidor') {
    // en el servidor no hay explorador: se escribe la ruta (p. ej. el disco grande de un VPS montado en /mnt/…)
    const ruta = h('input', { id: 'srv-ruta', type: 'text', placeholder: '/mnt/datos/nubelocal', spellcheck: 'false', 'aria-label': 'Otra carpeta del servidor' });
    ruta.addEventListener('input', () => { const t = ruta.value.trim(); carpeta = t.startsWith('/') ? t : null; marcar(); });
    lista.append(h('div', { class: 'ubi' }, iconoEl('carpeta'), h('div', { class: 'info' }, h('div', { class: 'n' }, 'Otra carpeta del servidor'), ruta)));
  } else lista.append(otra);
  const rec = ubicaciones.find((u) => u.recomendada) || ubicaciones[0];
  if (!carpeta || !ubicaciones.some((u) => u.ruta === carpeta)) carpeta = rec ? rec.ruta : null;
  v.append(...cabecera(destino === 'servidor' ? '¿En qué disco del servidor guardamos tus fotos?' : '¿Dónde guardamos tus fotos?', null), lista, h('p', { class: 'pequeno' }, 'Aquí se guardan tus fotos y vídeos; el motor va en el disco del sistema. Cuenta con 1 GB por cada 300 fotos, más o menos.'));
  marcar();
  p.append(btn('Atrás', '', () => ir(destino === 'servidor' ? 'srv' : 1)), h('div', { class: 'der' }, instalar));
};

PANTALLAS[3] = (v, p, mio, extra) => {
  const barra = h('i'), msg = h('p', { class: 'sub', style: 'margin-top:0' }, 'Preparando…');
  const pasos = h('div', { class: 'pasos' });
  const cuerpo = h('div', { class: 'cont' },
    h('div', { class: 'barra-prog', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100 }, barra), msg, pasos,
    h('p', { class: 'pequeno' }, destino === 'servidor' ? 'Lo hacemos todo nosotros en tu servidor: no toques nada allí. Suele tardar entre 10 y 30 minutos.' : 'Puedes seguir usando el ordenador. La primera vez tarda entre 10 y 30 minutos.'));
  const err = h('div', { class: 'cont', hidden: true });
  v.append(...cabecera(destino === 'servidor' ? 'Instalando tu nube en tu servidor' : 'Instalando tu nube', 'Aquí vamos paso a paso.'), cuerpo, err);
  const icono = (e) => e === 'activo' ? spinner() : e === 'hecho' ? h('div', { class: 'estado ok' }, '✓') : e === 'error' ? h('div', { class: 'estado error' }, '✕') : h('div', { class: 'estado vacio' });
  cbProgreso = (d) => {
    if (mio !== ticket) return;
    barra.style.width = (d.porcentaje || 0) + '%';
    barra.parentNode.setAttribute('aria-valuenow', Math.round(d.porcentaje || 0));
    msg.textContent = d.mensaje || '';
    pasos.replaceChildren(...(d.pasos || []).map((s) => h('div', { class: 'paso ' + s.estado }, icono(s.estado), h('div', {}, h('div', { class: 't' }, s.titulo), s.detalle ? h('div', { class: 'd' }, s.detalle) : null))));
    pasos.querySelector('.paso.activo')?.scrollIntoView({ block: 'nearest' });
  };
  (async function lanzar() {
    err.hidden = true; cuerpo.hidden = false; p.replaceChildren();
    let r;
    try { r = await nube.instalar({ carpeta: extra?.continuar ? null : carpeta }); } catch (e) { r = { ok: false, error: e.message }; }
    if (mio !== ticket) return;
    if (r.reinicio) return ir('4b');
    if (r.ok) return ir(4);
    cuerpo.hidden = true; err.hidden = false;
    let texto = '';
    try { texto = await nube.detalles(); } catch { /* sin detalles */ }
    const copiar = btn('Copiar detalles', '', async (e) => { await nube.copiar(texto); e.target.textContent = '¡Copiado!'; });
    err.replaceChildren(
      h('div', { class: 'msg error' }, h('strong', {}, 'Algo no ha salido bien. '), r.error || 'Ha habido un problema inesperado.'),
      h('details', {}, h('summary', {}, 'Detalles técnicos'), h('pre', {}, texto || 'Sin detalles disponibles.')));
    p.replaceChildren(copiar, h('div', { class: 'der' }, btn('Reintentar', 'primario', lanzar)));
  })();
};

PANTALLAS['4b'] = (v, p) => {
  const ilus = h('div', { class: 'ilus', html: '<svg viewBox="0 0 120 120" fill="none" aria-hidden="true"><circle cx="60" cy="60" r="54" fill="#2F6BFF" opacity=".12"/><rect x="28" y="34" width="64" height="44" rx="7" stroke="#2F6BFF" stroke-width="4"/><path d="M48 92h24M60 78v14" stroke="#2F6BFF" stroke-width="4" stroke-linecap="round"/><path d="M72 52a13 13 0 1 1-4-9.4M70 36v8h-8" stroke="#FFB547" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>' });
  v.classList.add('centro');
  v.append(ilus, h('h1', {}, 'Hay que reiniciar una vez'), h('p', { class: 'sub' }, 'Windows necesita reiniciarse para activar una pieza. Al volver, seguiremos solos donde lo dejamos.'));
  p.append(btn('Más tarde', '', () => nube.cerrar()), h('div', { class: 'der' }, btn('Reiniciar ahora', 'primario', () => nube.reiniciar())));
};

PANTALLAS[4] = (v, p) => {
  const campo = (id, etq, tipo, auto) => {
    const i = h('input', { id, type: tipo, autocomplete: auto, required: true });
    return { i, el: h('div', { class: 'campo' }, h('label', { for: id }, etq), i) };
  };
  const nombre = campo('c-nombre', 'Nombre', 'text', 'name');
  const email = campo('c-email', 'Correo', 'email', 'email');
  const clave = campo('c-clave', 'Contraseña', 'password', 'new-password');
  const clave2 = campo('c-clave2', 'Repetir contraseña', 'password', 'new-password');
  const barras = [0, 1, 2, 3].map(() => h('i'));
  const etqFuerza = h('span', {}, '');
  const colores = ['var(--error)', 'var(--aviso)', 'var(--sol)', 'var(--ok)'];
  const nombres = ['Muy corta', 'Justa', 'Buena', 'Fuerte'];
  const fuerza = (s) => {
    if (!s) return -1;
    if (s.length < 8) return 0;
    let n = 1;
    if (s.length >= 12) n++;
    if (/[a-z]/.test(s) && /[A-Z]/.test(s) && /\d/.test(s)) n++;
    else if (/\W/.test(s) && /\d/.test(s)) n++;
    return Math.min(3, n);
  };
  clave.i.addEventListener('input', () => {
    const f = fuerza(clave.i.value);
    barras.forEach((b, k) => (b.style.background = k <= f ? colores[f] : ''));
    etqFuerza.textContent = f >= 0 ? nombres[f] : '';
  });
  const error = h('div', { class: 'msg error', hidden: true, role: 'alert' });
  const mostrar = (t) => { error.textContent = t; error.hidden = !t; };
  // Tras crear la cuenta: verificación en dos pasos obligatoria (ventana de la puerta) antes de seguir
  let cuentaHecha = false;
  const proteger = async () => {
    mostrar(''); seguir.disabled = true; seguir.textContent = 'Protegiendo tu acceso…';
    let r;
    try { r = await nube.proteger(); } catch (e) { r = { ok: false, error: e.message }; }
    if (r.ok) return ir(5);
    seguir.disabled = false; seguir.textContent = 'Proteger mi acceso';
    mostrar(r.error || 'Activa al menos un método para seguir.');
  };
  const seguir = btn('Crear cuenta', 'primario', async () => {
    if (cuentaHecha) return proteger();
    [nombre, email, clave, clave2].forEach((c) => c.i.classList.remove('mal'));
    const fallo = (c, t) => { c.i.classList.add('mal'); mostrar(t); c.i.focus(); };
    if (!nombre.i.value.trim()) return fallo(nombre, 'Escribe tu nombre.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.i.value.trim())) return fallo(email, 'Escribe un correo válido, por ejemplo nombre@correo.com.');
    if (clave.i.value.length < 8) return fallo(clave, 'La contraseña necesita al menos 8 caracteres.');
    // Tu nube se abre desde internet con el enlace seguro (Funnel): la contraseña tiene que ser buena o fuerte
    if (fuerza(clave.i.value) < 2) return fallo(clave, 'Tu nube se podrá abrir desde internet: usa una contraseña más fuerte (12 caracteres o más, o mezcla mayúsculas, minúsculas y números).');
    if (clave.i.value !== clave2.i.value) return fallo(clave2, 'Las contraseñas no coinciden.');
    mostrar(''); seguir.disabled = true; seguir.textContent = 'Creando…';
    let r;
    try { r = await nube.crearCuenta({ nombre: nombre.i.value.trim(), email: email.i.value.trim(), clave: clave.i.value }); } catch (e) { r = { ok: false, error: e.message }; }
    if (r.ok) { cuentaHecha = true; [nombre, email, clave, clave2].forEach((c) => (c.i.disabled = true)); return proteger(); }
    seguir.disabled = false; seguir.textContent = 'Crear cuenta';
    mostrar(r.error || 'No hemos podido crear la cuenta. Inténtalo de nuevo.');
  });
  v.append(...cabecera('Crea tu cuenta', null), h('div', { class: 'cont', style: 'gap:12px' },
    h('div', { class: 'rejilla' }, nombre.el, email.el, clave.el, clave2.el),
    h('div', { class: 'fuerza' }, ...barras, etqFuerza),
    error,
    h('p', { class: 'pequeno' }, destino === 'servidor' ? 'Esta cuenta solo existe en tu servidor. Apunta la contraseña en un sitio seguro.' : 'Esta cuenta solo existe en tu ordenador. Apunta la contraseña en un sitio seguro.')));
  p.append(h('div', { class: 'der' }, seguir));
};

// Antes del panel: confirmar que eres tú (verificación en dos pasos)
PANTALLAS.bloqueo = (v, p) => {
  const error = h('div', { class: 'msg error', hidden: true, role: 'alert' });
  const verificar = btn('Confirmar', 'primario', async () => {
    error.hidden = true; verificar.disabled = true; verificar.textContent = 'Esperando…';
    let r;
    try { r = await nube.verificar(); } catch (e) { r = { ok: false, error: e.message }; }
    if (r.ok) return ir('panel');
    verificar.disabled = false; verificar.textContent = 'Confirmar';
    error.textContent = r.error || 'No se ha podido confirmar.'; error.hidden = false;
  });
  v.append(...cabecera('Confirma que <em>eres tú</em>', 'Tu nube está protegida con verificación en dos pasos: entra con tu contraseña y con uno de tus métodos (correo, app o llave de acceso).'), h('div', { class: 'cont' }, error));
  p.append(h('div', { class: 'der' }, verificar));
};

// ---------- acceso desde fuera de casa ----------
const NOMBRES_ACCESO = { tailscale: 'Tailscale', wireguard: 'WireGuard' };
const fila = (ic, t, extra) => h('div', { class: 'fila tarjeta' }, ic, h('div', { class: 't' }, t), extra);

// Selector común (paso 5 y Ajustes): dos tarjetas-radio + casilla de respaldo. valor() → {principal, respaldo}
function selectorAcceso(ini) {
  const wg = ini.wireguardDisponible !== false;
  let sel = wg && ini.principal ? ini.principal : 'tailscale';
  const casilla = h('input', { type: 'checkbox' });
  casilla.checked = ini.principal ? !!ini.respaldo : true;
  const opciones = [
    { id: 'tailscale', nombre: 'Tailscale', chip: 'Recomendado', libre: true,
      texto: 'Lo más fácil: un enlace seguro con HTTPS. Creas una cuenta gratuita de Tailscale una vez.' },
    { id: 'wireguard', nombre: 'WireGuard directo', chip: 'Máxima seguridad, sin terceros', libre: wg,
      texto: wg ? 'Tu iPhone habla directamente con tu casa, sin pasar por ninguna empresa. Software libre. Abrimos el puerto de tu router por ti (o te explicamos cómo).' : 'Pronto en Mac.' },
  ];
  const tarjetas = {};
  const pintar = () => opciones.forEach((o) => {
    const t = tarjetas[o.id];
    t.classList.toggle('sel', o.id === sel);
    t.setAttribute('aria-checked', o.id === sel ? 'true' : 'false');
    t.tabIndex = o.libre && o.id === sel ? 0 : -1;
  });
  const elegir = (id) => { sel = id; pintar(); tarjetas[id].focus(); };
  opciones.forEach((o) => {
    tarjetas[o.id] = h('div', {
      class: 'opcion' + (o.libre ? '' : ' pronto'), role: 'radio', 'aria-checked': 'false', 'aria-disabled': o.libre ? null : 'true',
      onclick: () => { if (o.libre) elegir(o.id); },
      onkeydown: (e) => {
        if (!o.libre) return;
        if (e.key === ' ') { e.preventDefault(); elegir(o.id); }
        else if (['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(e.key) && wg) { e.preventDefault(); elegir(o.id === 'tailscale' ? 'wireguard' : 'tailscale'); }
      },
    }, h('div', { class: 'n' }, o.nombre, h('span', { class: 'etiqueta' + (o.libre ? '' : ' gris') }, o.libre ? o.chip : 'Pronto')), h('div', { class: 'pequeno' }, o.texto));
  });
  pintar();
  const nodo = h('div', { class: 'selector-acceso' },
    h('div', { class: 'opciones', role: 'radiogroup', 'aria-label': 'Forma de conectar fuera de casa' }, tarjetas.tailscale, tarjetas.wireguard),
    wg ? h('label', { class: 'casilla' }, casilla, h('span', {}, 'Dejar el otro preparado de respaldo: si este deja de responder, tu iPhone salta solo al otro.')) : null);
  return {
    nodo,
    valor: () => ({ principal: sel, respaldo: wg && casilla.checked ? (sel === 'tailscale' ? 'wireguard' : 'tailscale') : null }),
    fijar: (principal, respaldo) => { sel = principal; casilla.checked = !!respaldo; pintar(); },
  };
}

// Dirección copiable numerada
function dirCopiable(n, texto) {
  const b = btn(h('span', { html: ICONOS.copiar }), 'chico', async (e) => {
    const el = e.currentTarget;
    await nube.copiar(texto);
    el.style.color = 'var(--ok)';
    setTimeout(() => (el.style.color = ''), 1500);
  }, { 'aria-label': 'Copiar dirección', title: 'Copiar dirección' });
  return h('div', { class: 'dir' }, h('span', {}, `${n}. ${texto}`), b);
}

// QR + pasos de WireGuard en el iPhone (sub-pantalla del paso 5 y modal de Ajustes)
function contenidoMovil(movil, direcciones) {
  const qr = h('div', { class: 'tarjeta qr' }, h('img', { src: movil.qr, alt: 'Código QR de WireGuard para tu iPhone', width: 220, height: 220 }));
  const pi = (n, ...t) => h('div', { class: 'pi' }, h('b', {}, String(n)), h('div', {}, ...t));
  const pasos = h('div', { class: 'pasos-iphone' },
    pi(1, 'Instala la app gratuita WireGuard desde el App Store'),
    pi(2, 'Pulsa «Añadir un túnel» → «Crear desde código QR» y escanea este código. Ponle de nombre «Mi nube»'),
    pi(3, 'En el túnel, activa «Activar bajo demanda» (Wi‑Fi y datos móviles): se conecta solo cuando hace falta'),
    pi(4, 'En la app Immich, en Ajustes → Red, añade como dirección de fuera de casa:',
      ...(direcciones || []).map((d, i) => dirCopiable(i + 1, d)),
      h('div', { class: 'pequeno' }, 'Activa «Cambio automático de URL»: Immich prueba las direcciones por orden y salta sola a la siguiente si una no responde.')));
  return [h('div', { class: 'listo' }, qr, pasos), h('div', { class: 'msg aviso' }, 'El código solo se muestra ahora. Si cambias de iPhone, crea otro en Ajustes.')];
}

// Cola común: accesoElegir → Tailscale si hace falta → QR de WireGuard si hace falta → fin()
// o: { v, zona, p, mio, val, saltar, fin, repetir, usarTailscale, alError }
async function aplicarAcceso(o) {
  const { v, zona, p, mio, val, saltar, fin } = o;
  const pieCon = (...x) => p.replaceChildren(...[saltar, ...x].filter(Boolean));
  pieCon();
  zona.replaceChildren(fila(spinner(), 'Preparando…'));
  cbAcceso = (d) => { if (mio === ticket) zona.replaceChildren(fila(spinner(), d.detalle || 'Trabajando…')); };
  let r;
  try { r = await nube.accesoElegir(val); } catch (e) { r = { ok: false, error: e.message }; }
  cbAcceso = null;
  if (mio !== ticket) return;
  if (!r.ok) {
    zona.replaceChildren(h('div', { class: 'msg error' }, r.error || 'No hemos podido activar el acceso. Puedes volver a intentarlo.'),
      r.cgnat ? btn('Usar Tailscale', '', o.usarTailscale) : null);
    pieCon(h('div', { class: 'der' }, btn('Reintentar', 'primario', o.repetir)));
    o.alError?.();
    return;
  }
  const aviso = r.aviso ? h('div', { class: 'msg aviso' }, r.aviso) : null;
  const cola = [];
  if (r.necesitaTailscale) cola.push('ts');
  if (r.movil) cola.push('wg');
  // Tailscale primero: así el QR de WireGuard ya lleva las dos direcciones (principal y respaldo) para la app Immich
  const siguiente = () => {
    const paso = cola.shift();
    if (paso === 'ts') return pasoTailscale();
    if (paso === 'wg') return pasoMovil();
    fin();
  };
  const pasoMovil = async () => {
    let dirs = r.direcciones || [];
    try { dirs = (await nube.accesoEstado()).direcciones || dirs; } catch { /* las de antes */ }
    if (mio !== ticket) return;
    v.replaceChildren(...cabecera('Conecta tu iPhone por <em>WireGuard</em>'), aviso, ...contenidoMovil(r.movil, dirs));
    pieCon(h('div', { class: 'der' }, btn('Ya lo he escaneado', 'primario', siguiente)));
  };
  const pasoTailscale = () => {
    const z = h('div', { class: 'cont' });
    v.replaceChildren(...cabecera('Conecta <em>Tailscale</em>', 'Ahora conectamos Tailscale. Se abrirá el navegador para que crees tu cuenta gratuita o entres en ella, una sola vez.'), aviso, z);
    const conectar = btn('Conectar', 'primario', async () => {
      pieCon();
      cbRemoto = (e) => {
        if (mio !== ticket) return;
        if (e.estado === 'preparando') z.replaceChildren(fila(spinner(), 'Preparando…'));
        else if (e.estado === 'esperando-login') z.replaceChildren(fila(spinner(), 'Termina en la ventana del navegador…', e.url ? btn('Abrir otra vez', 'chico', () => nube.abrir(e.url)) : null));
        else if (e.estado === 'activando') z.replaceChildren(fila(spinner(), 'Activando tu acceso…'));
        else if (e.estado === 'listo') z.replaceChildren(fila(h('div', { class: 'estado ok' }, '✓'), '¡Conectado!'));
        else if (e.estado === 'error') z.replaceChildren(h('div', { class: 'msg error' }, e.detalle || 'No hemos podido conectar.'));
      };
      z.replaceChildren(fila(spinner(), 'Preparando…'));
      let t;
      try { t = await nube.conectarRemoto(); } catch (e) { t = { ok: false, error: e.message }; }
      if (mio !== ticket) return;
      if (t.ok) {
        z.replaceChildren(fila(h('div', { class: 'estado ok' }, '✓'), '¡Conectado!'));
        const sig = btn('Siguiente', 'primario', siguiente);
        pieCon(h('div', { class: 'der' }, sig)); sig.focus();
      } else {
        z.replaceChildren(h('div', { class: 'msg error' }, t.error || 'No hemos podido conectar. Puedes volver a intentarlo o saltar este paso.'));
        pieCon(h('div', { class: 'der' }, btn('Reintentar', 'primario', () => conectar.click())));
      }
    });
    pieCon(h('div', { class: 'der' }, conectar));
    conectar.focus();
  };
  if (!cola.length && aviso) {
    zona.replaceChildren(aviso);
    pieCon(h('div', { class: 'der' }, btn('Siguiente', 'primario', fin)));
  } else siguiente();
}

PANTALLAS[5] = (v, p, mio) => {
  const zona = h('div', { class: 'cont' });
  v.append(...cabecera('Tus fotos, también <em>fuera de casa</em>', 'Elige cómo conecta tu iPhone cuando no estás en tu wifi. Las dos formas van cifradas y piden la verificación en dos pasos.'), zona);
  (async () => {
    let est;
    try { est = await nube.accesoEstado(); } catch { est = {}; }
    if (mio !== ticket) return;
    const sel = selectorAcceso({ wireguardDisponible: est.wireguardDisponible });
    const saltar = h('button', { type: 'button', class: 'enlace', onclick: () => ir(6) }, 'Saltar por ahora (solo en casa)');
    v.insertBefore(sel.nodo, zona);
    if (destino === 'servidor' && srvPublico) {
      // un VPS no está en tu wifi: sin este paso el iPhone no tendría por dónde entrar de forma segura
      saltar.hidden = true;
      v.insertBefore(h('div', { class: 'msg aviso' }, 'Tu servidor está en internet: este paso es necesario para que el iPhone entre con conexión cifrada.'), zona);
    }
    const siguiente = btn('Siguiente', 'primario', () => aplicarAcceso({
      v, zona, p, mio, val: sel.valor(), saltar, fin: () => ir(6),
      repetir: () => siguiente.click(),
      usarTailscale: () => { sel.fijar('tailscale', null); siguiente.click(); },
    }));
    p.append(saltar, h('div', { class: 'der' }, siguiente));
    siguiente.focus();
  })();
};

// Cerrar sesión en una nube que ya existía: el programa olvida su clave y vuelve a la pantalla de entrar
async function salirExistente(cerrarModal) {
  let r;
  try { r = await nube.salirExistente(); } catch (e) { r = { ok: false, error: e.message }; }
  cerrarModal?.();
  if (!r.ok) return modal([h('h2', {}, 'No se ha podido cerrar la sesión'), h('div', { class: 'msg error' }, r.error || 'Error desconocido.')], (c) => [btn('Entendido', 'primario', c)]);
  try { info = await nube.info(); } catch { /* valores de antes */ }
  await ir(info.nubeExistente ? 'entrar' : 0);
  if (r.aviso) modal([h('h2', {}, 'Sesión cerrada'), h('div', { class: 'msg aviso' }, r.aviso)], (c) => [btn('Entendido', 'primario', c)]);
}

// ---------- liberar espacio en el iPhone (2026-12-04: «MUY visible») ----------
// Subir a la nube NO borra nada del iPhone. Para ganar espacio: «Liberar espacio» de la app Immich (borra del móvil solo
// lo que ya está a salvo en la nube) y después vaciar «Eliminado recientemente» en Fotos (si no, el espacio no vuelve).
const LIBERAR_PASOS = [
  'Espera a que Immich diga que todo está subido («Restante: 0» en la copia de seguridad).',
  'En la app Immich, toca tu foto (arriba a la derecha) y entra en «Liberar espacio» (si no lo ves ahí, está en los ajustes de la app).',
  'Toca «Buscar y revisar», mira la lista y confirma: Immich borra del iPhone solo lo que ya está a salvo en tu nube.',
  'Abre la app Fotos › Álbumes › «Eliminado recientemente» › Seleccionar › «Eliminar todo». Hasta este paso el iPhone no recupera el espacio.',
];
const LIBERAR_OJO = [
  'Si usas Fotos de iCloud, lo que borres del iPhone también se borra de iCloud: desde ese momento esas fotos estarán solo en tu nube.',
  'Deja marcado «Conservar favoritos» y conserva el álbum de WhatsApp (si no, en los chats las fotos salen borrosas).',
];
function avisoNoLibera() {
  return h('div', { class: 'msg aviso', role: 'note' }, h('b', {}, 'Ojo: subir tus fotos a la nube NO libera espacio en el iPhone. '),
    'Siguen también en el móvil hasta que tú las quites. ', h('button', { type: 'button', class: 'enlace', onclick: modalLiberar }, 'Cómo liberar espacio'));
}
function modalLiberar() {
  modal([
    h('h2', {}, 'Cómo liberar espacio en el iPhone'),
    h('p', {}, 'Subir a tu nube no borra nada del móvil. Cuando todo esté subido, hazlo así:'),
    h('ol', { style: 'display:flex;flex-direction:column;gap:8px;padding-left:20px;margin:0' }, ...LIBERAR_PASOS.map((t) => h('li', {}, t))),
    h('div', { class: 'msg aviso' }, ...LIBERAR_OJO.map((t) => h('div', {}, t))),
    h('p', { class: 'pequeno' }, 'Antes de borrar algo importante, búscalo en «Ver mis fotos» y guarda una segunda copia de tu nube en otro disco.'),
  ], (c) => [btn('Entendido', 'primario', c)]);
  $('#modalCaja').scrollTop = 0;
}

// ---------- familia: una cuenta en tu nube para cada persona (2026-12-04) ----------
// El programa crea la cuenta y le da a esa persona un QR para entrar desde su móvil con la app de Immich. Crear o quitar
// cuentas pide confirmar que eres tú (tu verificación, o tu contraseña si la nube ya la tenías).
function pedirClaveDueno(titulo, seguir) {
  const clave = h('input', { type: 'password', autocomplete: 'current-password', 'aria-label': 'Contraseña de tu cuenta de la nube' });
  const error = h('div', { class: 'msg error', hidden: true, role: 'alert' });
  modal([h('h2', {}, titulo), h('p', {}, 'Para esto hace falta la contraseña de tu cuenta de la nube. No se guarda.'),
    h('div', { class: 'campo' }, h('label', {}, 'Tu contraseña'), clave), error], (c) => {
    const ok = btn('Continuar', 'primario', async () => {
      ok.disabled = true; error.hidden = true;
      const r = await seguir(clave.value);
      clave.value = '';
      if (r?.ok) return c();
      ok.disabled = false; error.textContent = r?.error || 'No ha funcionado.'; error.hidden = false;
    });
    return [btn('Cancelar', '', c), ok];
  });
}

// Lo que se le enseña a la persona (o se le manda en foto): QR de su invitación y los pasos en su móvil
function modalFamiliaLista(r, alCerrar) {
  const n = r.persona?.nombre || 'Esa persona';
  const img = (src, pie) => src ? h('div', { class: 'qr', style: 'width:200px' }, h('img', { src, alt: pie, style: 'width:180px;height:180px' }), h('div', { class: 'pequeno' }, pie)) : null;
  const copiar = (texto, etiqueta) => btn(etiqueta, 'chico', async (e) => {
    const b = e.currentTarget; await nube.copiar(texto); b.textContent = 'Copiado'; setTimeout(() => (b.textContent = etiqueta), 1500);
  });
  const pasos = h('ol', { class: 'pasos-familia', style: 'display:flex;flex-direction:column;gap:8px;padding-left:20px;margin:0' },
    h('li', {}, 'En su móvil, instala ', h('b', {}, 'Immich'), ' (App Store o Google Play).'),
    r.enlace
      ? h('li', {}, 'Con la cámara de su móvil, escanea este código y abre el enlace: ahí elige ', h('b', {}, 'su contraseña'), ' y su segundo paso (Face ID, códigos o correo). Tú no la sabrás.')
      : h('li', {}, 'Abre Immich y, donde pide el servidor, escribe ', h('b', {}, r.direccion || 'la dirección de tu nube'), '.'),
    r.enlace
      ? h('li', {}, 'Abre Immich, escribe la dirección que sale al final y pulsa ', h('b', {}, 'Entrar con NubeLocal'), '.')
      : h('li', {}, 'Entra con su correo ', h('b', {}, r.persona?.email || ''), ' y esta contraseña inicial: ', h('b', { style: 'font-family:var(--mono, monospace)' }, r.clave || ''), '. La app le pedirá cambiarla.'),
    h('li', {}, 'En la app, toca la nube de arriba y ', h('b', {}, 'activa la copia'), ': sus fotos suben solas.'));
  const wg = r.tunel === 'wireguard' ? h('div', { class: 'msg aviso' }, 'Tu acceso desde fuera va por WireGuard: su móvil también lo necesita. Añádelo en Ajustes → «Añadir otro iPhone» y que escanee ese código con la app WireGuard.') : null;
  modal([
    h('h2', {}, `Cuenta lista para ${n}`),
    r.aviso ? h('div', { class: 'msg aviso' }, r.aviso) : null,
    h('p', {}, r.enlace ? `Enséñale esta pantalla a ${n} (o hazle una foto y mándasela). El enlace vale 7 días y un solo uso.` : `Enséñale esta pantalla a ${n}. Sus fotos son solo suyas: tú no las ves si no las comparte.`),
    h('div', { style: 'display:flex;gap:12px;justify-content:center;flex-wrap:wrap' },
      img(r.qrImmich, 'App Immich'), r.enlace ? img(r.qrEnlace, 'Su invitación') : img(r.qrDireccion, 'Dirección de tu nube')),
    pasos, wg,
    h('div', { class: 'msg aviso' }, h('b', {}, 'Importante: '), 'subir las fotos no libera espacio en su móvil. Cuando Immich diga que todo está subido, que use «Liberar espacio» en la app y vacíe «Eliminado recientemente» en Fotos.'),
    h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
      r.enlace ? copiar(r.enlace, 'Copiar su enlace') : null, r.direccion ? copiar(r.direccion, 'Copiar la dirección') : null),
  ].filter(Boolean), (c) => [btn('Hecho', 'primario', () => { c(); alCerrar?.(); })]);
  $('#modalCaja').scrollTop = 0;   // el QR, arriba y a la vista (el foco del botón bajaba hasta el final)
}

function modalFamiliaAnadir(alTerminar) {
  const nombre = h('input', { type: 'text', autocomplete: 'off', maxlength: 60, 'aria-label': 'Su nombre' });
  const correo = h('input', { type: 'email', autocomplete: 'off', 'aria-label': 'Su correo' });
  const cuota = h('input', { type: 'number', min: 1, step: 1, placeholder: 'Sin límite', 'aria-label': 'Espacio máximo en GB (opcional)' });
  const pareja = h('input', { type: 'checkbox', id: 'famPareja' });
  const error = h('div', { class: 'msg error', hidden: true, role: 'alert' });
  modal([
    h('h2', {}, 'Añadir a alguien de tu familia'),
    h('p', {}, 'Tendrá su propia cuenta en tu nube, sin pagar más: sus fotos son solo suyas y entra desde su móvil con la app Immich.'),
    h('div', { class: 'campo' }, h('label', {}, 'Su nombre'), nombre),
    h('div', { class: 'campo' }, h('label', {}, 'Su correo (con él entrará)'), correo),
    h('div', { class: 'campo' }, h('label', {}, 'Espacio máximo en GB (opcional)'), cuota),
    h('label', { style: 'display:flex;gap:8px;align-items:flex-start' }, pareja, h('span', {}, 'Compartir mis fotos con esta persona (las verá en su app, como pareja). Puedes dejar de compartir cuando quieras desde la web de tu nube.')),
    error,
  ], (c) => {
    const crear = btn('Crear su cuenta', 'primario', async () => {
      crear.disabled = true; error.hidden = true;
      const datos = { nombre: nombre.value.trim(), email: correo.value.trim(), cuotaGB: cuota.value === '' ? null : Number(cuota.value), pareja: pareja.checked };
      const enviar = async (clave) => { try { return await nube.familiaAnadir({ ...datos, clave }); } catch (e) { return { ok: false, error: e.message }; } };
      let r = await enviar();
      if (r.necesitaClave) {
        c();
        return pedirClaveDueno('Confirma que eres tú', async (clave) => {
          const r2 = await enviar(clave);
          if (r2.ok) setTimeout(() => modalFamiliaLista(r2, alTerminar), 0);
          return r2;
        });
      }
      if (!r.ok) { crear.disabled = false; error.textContent = r.error || 'No se ha podido crear la cuenta.'; error.hidden = false; return; }
      c();
      modalFamiliaLista(r, alTerminar);
    });
    return [btn('Cancelar', '', c), crear];
  });
}

// Tarjeta de Ajustes: quién tiene cuenta en tu nube
function tarjetaFamilia() {
  const tit = h('div', { class: 't', style: 'font-size:16px;margin-bottom:6px' }, 'Tu familia');
  const t = h('div', { class: 'tarjeta', style: 'display:flex;flex-direction:column;gap:8px' }, tit, h('p', { class: 'pequeno' }, 'Cargando…'));
  const pintar = async () => {
    let r;
    try { r = await nube.familiaLista(); } catch (e) { r = { ok: false, error: e.message, familia: [] }; }
    const filas = (r.familia || []).map((f) => {
      const estado = r.puerta ? (f.listo ? 'Ya puede entrar' : f.invitacionPendiente ? 'Invitación sin usar' : 'Invitación caducada') : 'Cuenta creada';
      const quitar = btn('Quitar', 'chico', () => modal([
        h('h2', {}, `Quitar a ${f.nombre}`),
        h('p', {}, `${f.nombre} dejará de entrar en tu nube al momento, y su cuenta y sus fotos se borran de tu nube pasados 7 días. Las fotos que tenga en su móvil no se tocan. Si cambias de idea, vuelve a añadirla.`),
      ], (c) => [btn('Cancelar', '', c), btn('Quitar', 'primario', async () => {
        c();
        const enviar = async (clave) => { try { return await nube.familiaQuitar({ id: f.id, clave }); } catch (e) { return { ok: false, error: e.message }; } };
        const r2 = await enviar();
        if (r2.necesitaClave) return pedirClaveDueno('Confirma que eres tú', async (clave) => { const r3 = await enviar(clave); if (r3.ok) pintar(); return r3; });
        if (!r2.ok) modal([h('h2', {}, 'No se ha quitado'), h('div', { class: 'msg error' }, r2.error || 'No se ha podido quitar.')], (c2) => [btn('Entendido', 'primario', c2)]);
        pintar();
      })]));
      const otra = r.puerta && !f.listo ? btn('Nueva invitación', 'chico', async () => {
        let r2;
        try { r2 = await nube.familiaInvitar({ id: f.id }); } catch (e) { r2 = { ok: false, error: e.message }; }
        if (r2.ok) modalFamiliaLista(r2, pintar);
        else modal([h('h2', {}, 'No se ha podido'), h('div', { class: 'msg error' }, r2.error || 'No se ha podido crear la invitación.')], (c2) => [btn('Entendido', 'primario', c2)]);
      }) : null;
      return h('div', { class: 'fila', style: 'padding:8px 0' },
        h('div', { class: 't', style: 'flex:1' }, `${f.nombre} · ${f.email}`, h('div', { class: 'pequeno' }, estado + (f.pareja ? ' · ve tus fotos' : '') + (f.cuotaGB ? ` · máximo ${f.cuotaGB} GB` : ''))),
        otra, quitar);
    });
    t.replaceChildren(...[tit,
      h('p', { class: 'pequeno' }, 'Cada persona tiene su propia cuenta en tu nube, sin pagar más. Sus fotos son solo suyas y comparten el mismo disco.'),
      ...filas,
      r.error ? h('div', { class: 'msg aviso' }, r.error) : null,
      h('div', {}, btn('Añadir a alguien de tu familia', '', () => modalFamiliaAnadir(pintar)))].filter(Boolean));
  };
  pintar();
  return t;
}

// Ajustes con una nube que ya existía: la cuenta y cerrar sesión (el acceso desde fuera aún no)
function ajustesExistente(v, p) {
  const tit = (t) => h('div', { class: 't', style: 'font-size:16px;margin-bottom:6px' }, t);
  const cuenta = info.cuenta || {};
  const salir = btn('Cerrar sesión', '', () => modal([
    h('h2', {}, 'Cerrar sesión'),
    h('p', {}, `${info.producto} dejará de ver tu nube hasta que vuelvas a entrar. Tu nube y tus fotos no se tocan.`),
  ], (c) => [btn('Cancelar', '', c), btn('Cerrar sesión', 'primario', () => salirExistente(c))]));
  v.append(...cabecera('Ajustes', null), h('div', { class: 'cont scroll' },
    h('div', { class: 'tarjeta', style: 'display:flex;flex-direction:column;gap:8px' }, tit('Tu cuenta'),
      h('p', {}, cuenta.nombre ? `${cuenta.nombre} · ${cuenta.email || ''}` : cuenta.email || 'Conectado a tu nube'),
      h('p', { class: 'pequeno' }, `Tu nube de este ordenador (http://127.0.0.1:2283). ${info.producto} entra con una clave propia, «${info.producto} (este ordenador)»: al cerrar sesión se borra.`),
      h('div', {}, salir)),
    tarjetaFamilia(),
    h('div', { class: 'tarjeta' }, tit('Acceso desde fuera de casa'), h('p', {}, 'No disponible para una nube que ya tenías (por ahora).'))));
  p.append(btn('Volver', '', () => ir('panel')));
}

PANTALLAS.ajustes = (v, p, mio) => {
  if (info.existente) return ajustesExistente(v, p);
  const cont = h('div', { class: 'cont scroll' });
  v.append(...cabecera('Ajustes', 'Tu familia y cómo entras a tu nube cuando no estás en casa.'), cont);
  const tFamilia = tarjetaFamilia();
  const volver = btn('Volver', '', () => ir('panel'));
  p.append(volver);
  const tit = (t) => h('div', { class: 't', style: 'font-size:16px;margin-bottom:6px' }, t);

  const cargar = async () => {
    let est;
    try { est = await nube.accesoEstado(); } catch (e) { cont.replaceChildren(h('div', { class: 'msg error' }, e.message || 'No hemos podido leer el estado.')); return; }
    if (mio !== ticket) return;
    const vig = est.vigia;
    const nombre = (k) => NOMBRES_ACCESO[k] || k;

    // Estado
    const tEstado = h('div', { class: 'tarjeta' }, tit('Estado'));
    if (!est.principal) tEstado.append(h('p', {}, 'No has activado el acceso desde fuera.'));
    else {
      tEstado.append(h('p', {}, `Principal: ${nombre(est.principal)} · ` + (est.respaldo ? `Respaldo: ${nombre(est.respaldo)}` : 'Sin respaldo')));
      if (vig) tEstado.append(h('p', { style: `color:${vig.principalOk ? 'var(--ok)' : 'var(--error)'}` }, vig.principalOk ? 'Funciona' : (vig.detalle || 'No responde')));
      if (est.enRespaldo || vig?.enRespaldo) tEstado.append(h('div', { class: 'msg aviso' }, 'Tu acceso principal no responde: tu iPhone está usando el respaldo. Volverá solo cuando el principal funcione.'));
      const ev = (vig?.eventos || []).slice(-5);
      if (ev.length) tEstado.append(h('div', { class: 'pequeno' }, ...ev.map((e) => {
        const d = new Date(e.hora);
        const hora = isNaN(d) ? String(e.hora) : d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
        return h('div', {}, `${hora} · ${e.t}`);
      })));
    }

    // Cambiar
    const sel = selectorAcceso({ principal: est.principal, respaldo: est.respaldo, wireguardDisponible: est.wireguardDisponible });
    const zonaC = h('div', { style: 'display:flex;flex-direction:column;gap:12px' });
    const cancelar = h('button', { type: 'button', class: 'enlace', onclick: () => ir('ajustes') }, 'Volver');
    const guardar = btn('Guardar y activar', 'primario', () => {
      guardar.disabled = true;
      aplicarAcceso({
        v, zona: zonaC, p, mio, val: sel.valor(), saltar: cancelar, fin: () => ir('ajustes'),
        repetir: () => { guardar.disabled = false; guardar.click(); },
        usarTailscale: () => { sel.fijar('tailscale', null); guardar.disabled = false; guardar.click(); },
        alError: () => { guardar.disabled = false; },
      });
    });
    const tCambiar = h('div', { class: 'tarjeta', style: 'display:flex;flex-direction:column;gap:12px' }, tit(est.principal ? 'Cambiar' : 'Activar'), sel.nodo, zonaC);
    cont.replaceChildren(tFamilia, tEstado, tCambiar);
    p.replaceChildren(volver, h('div', { class: 'der' }, guardar));   // el botón, siempre a la vista en el pie

    // Móviles con WireGuard
    if (est.wireguard) {
      const tMov = h('div', { class: 'tarjeta', style: 'display:flex;flex-direction:column;gap:8px' }, tit('Móviles con WireGuard'));
      for (const m of est.wireguard.moviles || []) {
        const d = new Date(m.fecha);
        const fecha = isNaN(d) ? (m.fecha || '') : d.toLocaleDateString('es-ES');
        tMov.append(h('div', { class: 'fila' }, h('div', { class: 't' }, `${m.nombre} · ${m.ip} · ${fecha}`),
          btn('Quitar', 'chico', () => modal([
            h('h2', {}, 'Quitar iPhone'),
            h('p', {}, `¿Quitar ${m.nombre}? Ese iPhone dejará de entrar por WireGuard.`),
          ], (c) => [btn('Cancelar', '', c), btn('Quitar', 'primario', async () => {
            c();
            try { await nube.accesoQuitarMovil(m.ip); } catch { /* se refresca igualmente */ }
            ir('ajustes');
          })]))));
      }
      tMov.append(h('div', {}, btn('Añadir otro iPhone', '', () => {
        const entrada = h('input', { type: 'text', value: 'iPhone', 'aria-label': 'Nombre del iPhone' });
        const error = h('div', { class: 'msg error', hidden: true, role: 'alert' });
        modal([h('h2', {}, 'Añadir otro iPhone'), h('div', { class: 'campo' }, h('label', {}, 'Nombre del iPhone'), entrada), error], (c) => {
          const crear = btn('Crear', 'primario', async () => {
            crear.disabled = true; error.hidden = true;
            let r;
            try { r = await nube.accesoNuevoMovil({ nombre: entrada.value.trim() || 'iPhone', sustituir: false }); } catch (e) { r = { ok: false, error: e.message }; }
            if (!r.ok) { crear.disabled = false; error.textContent = r.error || 'No hemos podido crearlo.'; error.hidden = false; return; }
            let dirs = [];
            try { dirs = (await nube.accesoEstado()).direcciones || []; } catch { /* sin direcciones */ }
            c();
            modal([h('h2', {}, 'Conecta tu iPhone por WireGuard'), ...contenidoMovil(r, dirs)], (c2) => [btn('Ya lo he escaneado', 'primario', () => { c2(); ir('ajustes'); })]);
          });
          return [btn('Cancelar', '', c), crear];
        });
      })));
      cont.append(tMov);
    }
  };

  (async () => {
    if (destino === 'servidor') {
      let a;
      try { a = await nube.accesoAdministrar({}); } catch (e) { a = { ok: false, error: e.message }; }
      if (mio !== ticket) return;
      if (a.necesitaClave) {
        const clave = h('input', { type: 'password', autocomplete: 'off', 'aria-label': 'Contraseña de administrador (sudo) de tu servidor', placeholder: 'Contraseña de administrador (sudo) de tu servidor' });
        const error = h('div', { class: 'msg error', hidden: true, role: 'alert' });
        const seguir = btn('Continuar', 'primario', async () => {
          seguir.disabled = true; error.hidden = true;
          let r;
          try { r = await nube.accesoAdministrar({ clave: clave.value }); } catch (e) { r = { ok: false, error: e.message }; }
          clave.value = '';
          if (mio !== ticket) return;
          if (r.ok) return cargar();
          seguir.disabled = false; error.textContent = r.error || 'No hemos podido continuar.'; error.hidden = false;
        });
        cont.replaceChildren(tFamilia, h('div', { class: 'tarjeta campo' }, h('label', {}, 'Contraseña de administrador (sudo) de tu servidor'), clave, error, h('div', { style: 'margin-left:auto' }, seguir)));
        return;
      }
      if (!a.ok) { cont.replaceChildren(h('div', { class: 'msg error' }, a.error || 'No hemos podido acceder a tu servidor.')); return; }
    }
    cargar();
  })();
};

PANTALLAS[6] = (v, p, mio) => {
  const cont = h('div', { class: 'listo' });
  v.append(...cabecera('Ya tienes tu nube', 'Solo te queda conectar el iPhone.'), cont);
  if (!reducir()) confeti();
  (async () => {
    let f;
    try { f = await nube.final(); } catch { f = null; }
    if (mio !== ticket) return;
    if (!f) { cont.append(h('div', { class: 'msg error' }, 'No hemos podido leer los datos finales.')); return; }
    const [qr, pasos] = contenidoFinal(f, true);
    // Aviso legal al terminar (revisión legal 2026-12-02): NubeLocal guarda las fotos, pero no es una copia de seguridad.
    // Va dentro de la columna de los pasos (como tercera columna aplastaba los pasos)
    pasos.append(h('div', { class: 'msg aviso' }, 'NubeLocal no es una copia de seguridad: guarda una segunda copia de tus fotos en otro disco. Los discos también fallan.'));
    cont.append(qr, pasos);
    pasos.append(h('div', { class: 'pequeno' }, 'Tu familia puede tener su propia cuenta en tu nube, sin pagar más: ',
      h('button', { type: 'button', class: 'enlace', onclick: () => modalFamiliaAnadir() }, 'Añadir a alguien de tu familia'), '.'));
    p.append(btn('Cerrar', '', () => nube.cerrar()), h('div', { class: 'der' },
      btn('Importar por cable', '', modalImportar),
      btn('Abrir mis fotos', 'primario', () => nube.abrir(f.local))));
  })();
};

function contenidoFinal(f, conPasos) {
  const copiarBtn = btn(h('span', { html: ICONOS.copiar }), 'chico', async (e) => {
    const b = e.currentTarget;
    await nube.copiar(f.direccion);
    b.style.color = 'var(--ok)';
    setTimeout(() => (b.style.color = ''), 1500);
  }, { 'aria-label': 'Copiar dirección', title: 'Copiar dirección' });
  const dir = f.direccion ? h('div', { class: 'dir' }, h('span', {}, f.direccion), copiarBtn)
    : h('div', { class: 'dir' }, h('span', {}, 'No llegamos a tu servidor ahora mismo. Comprueba que está encendido.'));
  const respaldo = f.direcciones && f.direcciones.length > 1
    ? h('div', { class: 'pequeno', style: 'margin-top:6px;word-break:break-all' }, `Respaldo: ${f.direcciones[1]} (se usa sola si la primera falla)`) : null;
  const qr = h('div', { class: 'tarjeta qr' }, f.qr ? h('img', { src: f.qr, alt: 'Código QR para conectar el iPhone', width: 220, height: 220 }) : null, dir, respaldo);
  if (!conPasos) return [qr];
  const pi = (n, t) => h('div', { class: 'pi' }, h('b', {}, String(n)), h('span', {}, t));
  const wgP = f.principal === 'wireguard';
  const tsP = f.remoto && !wgP;   // con WireGuard principal, el enlace de Tailscale solo se enciende si WireGuard cae
  return [qr, h('div', { class: 'pasos-iphone' },
    pi(1, wgP ? 'Activa «Mi nube» en la app WireGuard y escanea el código con la cámara (copia la dirección que sale)' : tsP ? 'Escanea el código con la cámara del iPhone' : 'Escanea el código con la cámara del iPhone (copia la dirección que sale)'),
    pi(2, tsP ? 'Instala la app gratuita Immich (te lleva el enlace)' : 'Instala la app gratuita Immich desde el App Store'),
    pi(3, 'Pega la dirección, entra con tu cuenta y activa la Copia de seguridad'),
    avisoNoLibera(),
    f.remoto || wgP ? null : h('div', { class: 'msg aviso' }, 'Por ahora solo funciona en tu wifi de casa.'))];
}

function confeti() {
  const c = h('div', { class: 'confeti', 'aria-hidden': 'true' });
  const cols = ['#2F6BFF', '#FFB547', '#1FA971', '#D64545', '#6C93FF'];
  for (let i = 0; i < 44; i++) {
    const dx = Math.round(Math.random() * 160 - 80), rot = Math.round(Math.random() * 720 - 360);
    c.append(h('i', { style: `left:${Math.random() * 100}%;background:${cols[i % cols.length]};--dx:${dx}px;--rot:${rot}deg;animation-delay:${(Math.random() * 0.4).toFixed(2)}s` }));
  }
  document.body.append(c);
  setTimeout(() => c.remove(), 2200);
}

// ---------- asistente «Conecta tu iPhone» ----------
// Un paso por pantalla. Lo que el ordenador puede ver (Tailscale del móvil, sesión de la app, fotos que entran) se
// comprueba antes de dejar seguir; lo demás se marca a mano. Cada paso lleva su captura (src/ui/movil/paso-<id>.png)
// si existe; si no, una maqueta de la pantalla del iPhone con el toque resaltado.
const ilu = {
  // pantalla del iPhone; oscura = la app Immich (así se ve en el iPhone), clara = Ajustes, App Store y Tailscale
  tel(titulo, ...cosas) { return ilu.pantalla(false, titulo, ...cosas); },
  osc(titulo, ...cosas) { return ilu.pantalla(true, titulo, ...cosas); },
  pantalla(oscura, titulo, ...cosas) {
    return h('div', { class: 'tel' + (oscura ? ' oscura' : ''), 'aria-hidden': 'true' }, h('div', { class: 'tel-isla' }),
      h('div', { class: 'tel-barra' }, h('span', {}, '9:41'), h('span', {}, '▮▮▮')),
      titulo ? h('div', { class: 'tel-titulo' }, titulo) : null, h('div', { class: 'tel-cuerpo' }, ...cosas));
  },
  // lo que hay que tocar: borde naranja que late + «Toca aquí» con flecha
  marca: (t = 'Toca aquí') => h('span', { class: 'tel-marca' }, t),
  fila: (t, v, toque, marca) => h('div', { class: 'tel-fila' + (toque ? ' toque' : '') }, h('span', {}, t), v ?? null, toque ? ilu.marca(marca) : null),
  sw: (on = true) => h('i', { class: 'tel-sw' + (on ? ' on' : '') }),
  boton: (t, toque, marca) => h('div', { class: 'tel-boton' + (toque ? ' toque' : '') }, t, toque ? ilu.marca(marca) : null),
  campo: (t, v, toque, marca) => h('div', { class: 'tel-campo' + (toque ? ' toque' : '') }, h('small', {}, t), h('span', {}, v), toque ? ilu.marca(marca) : null),
  nota: (t) => h('div', { class: 'tel-nota' }, t),
  // aviso del sistema de iOS (permisos): título, texto y botones; el que hay que tocar, marcado
  alerta: (titulo, texto, botones) => h('div', { class: 'tel-alerta' }, h('b', {}, titulo), h('small', {}, texto),
    ...botones.map(([t, toque]) => h('div', { class: 'tel-alerta-b' + (toque ? ' toque' : '') }, t, toque ? ilu.marca() : null))),
  app: (nombre, sub, icono) => h('div', { class: 'tel-app' }, h('div', { class: 'tel-icono ' + icono }), h('div', {}, h('b', {}, nombre), h('small', {}, sub)), ilu.boton('Obtener', true)),
  cifra: (t, sub, n) => h('div', { class: 'tel-cifra' }, h('div', {}, h('b', {}, t), h('small', {}, sub)), h('strong', {}, n)),
};

function pasosMovil(d) {
  const corta = (d.direccion || '').replace(/^https:\/\//, '');
  const l = [];
  if (d.tunel === 'tailscale') {
    l.push({ id: 'ts-instalar', titulo: 'Instala Tailscale en el iPhone', qr: 'qrTailscale', qrPie: 'Abre la cámara del iPhone, apunta a este código y toca el aviso amarillo que sale',
      texto: ['Se abre el App Store con la app Tailscale (gratis).', 'Toca «Obtener» y confirma con Face ID o tu código.', 'Tailscale es la puerta privada entre tu iPhone y este ordenador: así tus fotos suben estés donde estés, sin pasar por ninguna empresa.'],
      maq: () => ilu.tel('App Store', ilu.app('Tailscale', 'Red privada', 'ts')) });
    l.push({ id: 'ts-entrar', titulo: 'Entra en Tailscale con tu cuenta',
      texto: ['Abre Tailscale y toca «Log in» (iniciar sesión).', 'Elige la MISMA cuenta que usa este ordenador (la de Google, Microsoft o Apple con la que lo activaste).', 'Si te pregunta si quieres recibir notificaciones, toca «Permitir».'],
      maq: () => ilu.tel('Tailscale', ilu.nota('Bienvenido a Tailscale'), ilu.boton('Log in', true), ilu.nota('Misma cuenta que tu ordenador')) });
    l.push({ id: 'ts-vpn', titulo: 'Deja que Tailscale cree la conexión privada',
      texto: ['El iPhone te enseña un aviso: «Tailscale quiere añadir configuraciones de VPN».', 'Toca «Permitir» y pon tu código o Face ID.', 'Es normal: «VPN» aquí solo significa el camino privado hasta tu casa.'],
      maq: () => ilu.tel(null, ilu.alerta('«Tailscale» quiere añadir configuraciones de VPN', 'Toda la actividad de red de este iPhone puede filtrarse o supervisarse al usar la VPN.', [['Permitir', true], ['No permitir']])) });
    l.push({ id: 'tailscale', titulo: 'Deja Tailscale encendido', compr: 'tailscale', espera: 'Esperando a que tu iPhone aparezca en tu red privada…',
      texto: ['En Tailscale, el interruptor de arriba tiene que estar en verde («Connected»).', 'Déjalo siempre así: no gasta casi batería.', 'Este ordenador comprueba solo que tu iPhone ya está en tu red.'],
      maq: () => ilu.tel('Tailscale', ilu.fila('Connected', ilu.sw(), true, 'En verde'), ilu.fila(corta.split('.')[0] || 'tu ordenador', h('b', { class: 'tel-ok' }, '●'))) });
  }
  if (d.tunel === 'wireguard') l.push({ id: 'wireguard', titulo: 'Enciende «Mi nube» en WireGuard', texto: ['En la app WireGuard del iPhone, activa el túnel «Mi nube».', 'Si aún no lo tienes, créalo en Ajustes de este programa › Acceso desde fuera.'],
    maq: () => ilu.tel('WireGuard', ilu.fila('Mi nube', ilu.sw(), true)) });
  l.push({ id: 'immich', titulo: 'Instala la app Immich', qr: 'qrImmich', qrPie: 'Abre la cámara del iPhone, apunta a este código y toca el aviso amarillo que sale',
    texto: ['Se abre el App Store con la app Immich (gratis).', 'Toca «Obtener» y confirma con Face ID o tu código.', 'Immich es la app que copia tus fotos a este ordenador.'],
    maq: () => ilu.tel('App Store', ilu.app('Immich', 'Fotos y vídeos', 'im')) });
  l.push({ id: 'direccion', titulo: 'Escribe la dirección de tu nube', qr: 'qrDireccion', qrPie: 'o escanéala con la cámara, toca el aviso y «Copiar»; luego pégala en Immich', dir: true,
    texto: ['Abre Immich. Toca la casilla «URL del servidor».', 'Escribe esta dirección tal cual, empezando por https://', 'Toca «Siguiente».'],
    maq: () => ilu.osc('Immich', ilu.campo('URL del servidor', d.direccion || '', true, 'Escríbela aquí'), ilu.boton('Siguiente')) });
  l.push({ id: 'sesion', titulo: 'Entra con tu cuenta', compr: 'sesion', espera: 'Esperando a que tu iPhone entre con tu cuenta…',
    texto: [`Correo: ${info.cuenta?.email || 'el mismo que en este programa'}.`, 'Contraseña: la misma que pusiste en este programa.', 'Toca «Iniciar sesión».'],
    maq: () => ilu.osc('Immich', ilu.campo('Correo', info.cuenta?.email || 'tu@correo.com'), ilu.campo('Contraseña', '••••••••'), ilu.boton('Iniciar sesión', true)) });
  l.push({ id: 'permiso-fotos', titulo: 'Deja que Immich vea TODAS tus fotos',
    texto: ['Al entrar, el iPhone pregunta: «Immich quiere acceder a tus fotos».', 'Toca «Permitir acceso total».', 'No toques «Limitar acceso»: si no, solo se copiarían las fotos que elijas a mano.'],
    maq: () => ilu.osc(null, ilu.alerta('«Immich» quiere acceder a tus fotos', 'Para hacer la copia de seguridad de tus fotos y vídeos.', [['Limitar acceso…'], ['Permitir acceso total', true], ['No permitir']])) });
  l.push({ id: 'nube', titulo: 'Abre la copia de seguridad',
    texto: ['En Immich verás tus fotos. Arriba a la derecha hay una nube.', 'Toca la nube.'],
    maq: () => ilu.osc(null, h('div', { class: 'tel-cabapp' }, h('b', {}, 'immich'), h('span', { class: 'tel-icn toque' }, '☁', ilu.marca())), h('div', { class: 'tel-rejilla' }, ...Array.from({ length: 12 }, () => h('i')))) });
  l.push({ id: 'albumes', titulo: 'Elige todo tu carrete',
    texto: ['Arriba, en «Álbumes de copia de seguridad», toca «Seleccionar».', 'Toca «Recientes» (es TODO tu carrete) hasta que se quede marcado.', 'Vuelve atrás con la flecha de arriba a la izquierda.', 'Con «Recientes» basta: no hace falta marcar los demás álbumes.'],
    maq: () => ilu.osc('Seleccionar álbumes', ilu.fila('Recientes', h('b', { class: 'tel-ok' }, '✓'), true), ilu.fila('Favoritos'), ilu.fila('Vídeos'), ilu.fila('Capturas de pantalla')) });
  l.push({ id: 'activar', titulo: 'Enciende la copia de seguridad',
    texto: ['Baja hasta el final de la pantalla de copia de seguridad.', 'Toca el interruptor «Habilitar copia de seguridad» hasta que se quede en verde.', 'Verás «Total» (todas tus fotos y vídeos), «Copia de seguridad» (las que ya están en tu ordenador) y «Restante» (las que faltan).'],
    maq: () => ilu.osc('Copia de seguridad', ilu.cifra('Total', 'Fotos y vídeos', '8.060'), ilu.cifra('Restante', 'Por copiar', '8.060'), h('div', { class: 'tel-fila toque' }, h('span', {}, 'Habilitar copia de seguridad'), ilu.sw(), ilu.marca())) });
  l.push({ id: 'no-libera', titulo: 'Ojo: subir NO libera espacio en tu iPhone', grande: true,
    texto: ['La copia de seguridad copia tus fotos a tu nube, pero NO las borra del iPhone: el móvil sigue igual de lleno.', 'Cuando todo esté subido, este programa te avisará: «Ya puedes liberar espacio».', 'Entonces, en la app Immich: «Liberar espacio» (borra del iPhone solo lo que ya está a salvo) y después vacía «Eliminado recientemente» en la app Fotos. Sin este último paso no se recupera el espacio.'],
    maq: () => ilu.tel('Liberar espacio', ilu.nota('Subir ≠ borrar'), ilu.fila('1 · Immich › Liberar espacio', h('span', { class: 'tel-v' }, '›'), true, 'Cuando todo esté subido'), ilu.fila('2 · Fotos › Eliminado recientemente', h('span', { class: 'tel-v' }, 'Eliminar todo'))) });
  l.push({ id: 'ajustes-ios', titulo: 'Que pueda seguir subiendo con la app cerrada',
    texto: ['Sal de Immich y abre la app Ajustes del iPhone (la rueda gris).', 'Baja casi hasta el final, toca «Apps» y luego «Immich».', 'Fotos: tiene que poner «Acceso total».', 'Actualización en segundo plano: en verde.', 'Si «Actualización en segundo plano» sale gris, actívala antes en Ajustes › General › Actualización en segundo plano.'],
    maq: () => ilu.tel('Ajustes › Immich', ilu.fila('Fotos', h('span', { class: 'tel-v' }, 'Acceso total ›'), true, 'Acceso total'), ilu.fila('Actualización en 2.º plano', ilu.sw(), true, 'En verde'), ilu.fila('Datos móviles', ilu.sw())) });
  l.push({ id: 'icloud', titulo: 'Si usas Fotos de iCloud: deja algo de espacio libre',
    texto: ['Si en Ajustes › Fotos tienes «Optimizar almacenamiento», muchas de tus fotos están solo en iCloud y el iPhone guarda una copia pequeña.', 'Para subir el original, el iPhone lo baja antes de iCloud, y para eso necesita hueco.', 'Si en Immich salen en rojo «No se encuentra el recurso en el dispositivo… iCloud», libera unos GB (en Ajustes › General › Almacenamiento del iPhone) y vuelve a abrir Immich.'],
    maq: () => ilu.tel('Almacenamiento del iPhone', h('div', { class: 'tel-barra-uso' }, h('i')), ilu.nota('Libre: deja al menos unos GB'), ilu.fila('Fotos', h('span', { class: 'tel-v' }, 'Optimizar ›'))) });
  l.push({ id: 'primera', titulo: 'La primera vez, deja el móvil TODA LA NOCHE enchufado', grande: true,
    texto: ['Enchufa el iPhone al cargador y conéctalo al wifi de casa.', 'Con la copia de seguridad encendida, puedes bloquear el móvil: Immich sigue subiendo en segundo plano cuando el iPhone se lo permite, sobre todo mientras carga con wifi.', 'La primera vez se copian TODAS las fotos que ya tienes: son muchas y tarda, es normal. Si un día ves que no avanza, abre Immich un momento y se pone al día.', 'A partir de mañana, las fotos nuevas que hagas se suben solas cada día, sin que te des cuenta.'],
    total: true,
    maq: () => ilu.osc('Copia de seguridad', h('div', { class: 'tel-noche' }, '☾'), ilu.nota('Enchufado · wifi de casa · bloqueado'), ilu.cifra('Total', 'Escríbelo aquí al lado', '8.060')) });
  l.push({ id: 'progreso', titulo: 'Tus fotos están entrando', compr: 'fotos', texto: [],
    maq: () => ilu.osc('Copia de seguridad', ilu.cifra('Total', 'Fotos y vídeos', '8.060'), ilu.cifra('Copia de seguridad', 'Ya en tu ordenador', 'subiendo…'), h('div', { class: 'tel-fila toque' }, h('span', {}, 'Restante'), h('b', {}, '…'), ilu.marca('Baja hasta 0'))) });
  l.push({ id: 'listo', titulo: 'Cuando acabe: todo a salvo', texto: ['En la copia de seguridad de Immich, «Restante» tiene que poner 0.', 'Este programa te lo avisa también en el panel: «Primera copia del iPhone: todo a salvo».'],
    maq: () => ilu.osc('Copia de seguridad', h('div', { class: 'tel-fila toque' }, h('span', {}, 'Restante'), h('b', {}, '0'), ilu.marca('Tiene que poner 0')), ilu.nota('Todo copiado en tu ordenador')) });
  return l;
}

PANTALLAS.movil = (v, p, mio) => {
  v.append(...cabecera('Conecta tu <em>iPhone</em>', 'Preparando tu nube para el móvil…'), h('div', { class: 'cont centro' }, spinner()));
  p.append(btn('Volver al panel', '', () => ir('panel')));
  (async () => {
    let d;
    try { d = await nube.movilPreparar(); } catch (e) { d = { ok: false, error: e.message }; }
    if (mio !== ticket) return;
    if (!d.ok) {
      v.replaceChildren(...cabecera('Conecta tu <em>iPhone</em>'), h('div', { class: 'cont' }, h('div', { class: 'msg error', role: 'alert' }, d.error)));
      p.replaceChildren(btn('Volver al panel', '', () => ir('panel')), h('div', { class: 'der' }, btn('Reintentar', 'primario', () => ir('movil'))));
      return;
    }
    const pasos = pasosMovil(d);
    let base = null;   // fotos que ya había al llegar al paso de progreso
    let totalIphone = null;   // el «Total» de la app, si lo apunta
    const pintar = (i) => {
      clearInterval(temporizador); temporizador = null;
      if (mio !== ticket) return;
      const s = pasos[i];
      const puntos = h('div', { class: 'mv-puntos', 'aria-hidden': 'true' }, ...pasos.map((_, j) => h('i', { class: j < i ? 'hecho' : j === i ? 'actual' : '' })));
      const fig = h('div', { class: 'mv-fig' }, s.maq());
      if (d.capturas?.includes(`paso-${s.id}.png`)) fig.replaceChildren(h('img', { class: 'mv-foto', alt: '', src: `movil/paso-${s.id}.png` }));
      const izq = h('div', { class: 'mv-izq' });
      if (s.texto.length) izq.append(h('ol', { class: 'mv-lista' + (s.grande ? ' mv-destacado' : '') }, ...s.texto.map((t) => h('li', {}, t))));
      if (s.total) {
        // el «Total» de la app: con él, el panel dice cuántas faltan y avisa si la primera copia se corta
        const entrada = h('input', { type: 'text', inputmode: 'numeric', placeholder: 'p. ej. 8060', value: totalIphone ? String(totalIphone) : '', 'aria-label': 'Total que pone en Immich' });
        const ok = h('span', { class: 'pequeno' });
        const guardar = async () => {
          const r = await nube.movilTotal(entrada.value);
          if (r.ok) { totalIphone = Number(entrada.value.replace(/\D/g, '')); ok.textContent = `Apuntado: ${totalIphone.toLocaleString('es-ES')}. El panel te dirá cuántas faltan y te avisará si se corta.`; }
          else ok.textContent = r.error;
        };
        izq.append(h('div', { class: 'campo mv-total' }, h('label', {}, 'En Immich, ¿cuánto pone en «Total»? (así te avisamos de cuántas faltan)'),
          h('div', { class: 'fila-campo' }, entrada, btn('Apuntar', '', guardar)), ok));
      }
      if (s.qr && d[s.qr]) izq.append(h('div', { class: 'mv-qr' }, h('img', { src: d[s.qr], alt: s.qrPie, width: 120, height: 120 }), h('div', { class: 'mv-qr-t' },
        s.dir ? h('div', { class: 'mv-dir' }, h('span', {}, d.direccion), btn(h('span', { html: ICONOS.copiar }), 'chico', async (e) => {
          const b = e.currentTarget; await nube.copiar(d.direccion); b.style.color = 'var(--ok)'; setTimeout(() => (b.style.color = ''), 1500);
        }, { 'aria-label': 'Copiar dirección', title: 'Copiar dirección' })) : null,
        h('div', { class: 'pequeno' }, s.qrPie))));
      const estado = h('div', { class: 'mv-estado', role: 'status' });
      izq.append(estado);
      v.replaceChildren(h('div', { class: 'mv-cab' }, h('span', { class: 'pequeno' }, `Conecta tu iPhone · paso ${i + 1} de ${pasos.length}`), puntos),
        h('h1', { class: 'mv-h1' + (s.grande ? ' mv-grande' : '') }, s.titulo), h('div', { class: 'mv' }, izq, fig));
      // el «Toca aquí» va fuera del móvil, a la izquierda y a la altura de lo que hay que tocar (que lleva el borde
      // naranja): así no tapa nada de la pantalla
      const tel = fig.querySelector('.tel');
      if (tel) for (const m of fig.querySelectorAll('.tel-marca')) {
        const dist = m.parentElement.getBoundingClientRect().left - tel.getBoundingClientRect().left;
        // lo que está lejos del borde (la nube, «Obtener»): el aviso va debajo, con la flecha hacia arriba
        if (dist > 40) m.classList.add('abajo'); else m.style.setProperty('--largo', `${Math.round(dist + 2)}px`);
      }
      const atras = i ? btn('Atrás', '', () => pintar(i - 1)) : btn('Volver al panel', '', () => ir('panel'));
      const sig = btn(i === pasos.length - 1 ? 'Terminar' : 'Siguiente', 'primario', () => pintar(i + 1));
      p.replaceChildren(atras, h('div', { class: 'der' }, sig));
      const marcar = (ok, t, error) => estado.replaceChildren(h('div', { class: 'estado ' + (ok ? 'ok' : error ? 'error' : 'vacio') }, ok ? '✓' : error ? '!' : ''), h('span', {}, t));
      if (s.id === 'listo') {
        // solo el usuario ve «Restantes: 0» en su iPhone: lo confirma él
        const ch = h('input', { type: 'checkbox', id: 'mv-cero' });
        estado.replaceChildren(h('label', { class: 'casilla', for: 'mv-cero' }, ch, 'En mi iPhone pone «Restante: 0»'));
        const fin = btn('Terminar', 'primario', () => {
          clearInterval(temporizador); temporizador = null;
          v.replaceChildren(...cabecera('Todo <em>a salvo</em>', 'Todas tus fotos y vídeos están en tu ordenador.'), h('div', { class: 'cont' },
            h('div', { class: 'msg ok', role: 'status' }, h('b', {}, 'Ya puedes liberar espacio en el iPhone. '), 'Subir no lo ha liberado: hazlo tú así.'),
            h('ol', { style: 'display:flex;flex-direction:column;gap:8px;padding-left:20px;margin:0' }, ...LIBERAR_PASOS.slice(1).map((t) => h('li', {}, t))),
            h('div', { class: 'msg aviso' }, ...LIBERAR_OJO.map((t) => h('div', {}, t))),
            h('div', { class: 'pequeno' }, 'Desde ahora, las fotos nuevas que hagas se suben solas cada día, sin que te des cuenta (sobre todo mientras el móvil carga con wifi). Abre la app Immich de vez en cuando para que no se retrase.')));
          p.replaceChildren(h('div', { class: 'der' }, btn('Ir al panel', 'primario', () => ir('panel'))));
          confeti();
        });
        fin.disabled = true; ch.onchange = () => { fin.disabled = !ch.checked; };
        sig.replaceWith(fin);
        return;
      }
      if (s.id === 'progreso') {
        sig.disabled = true;
        const num = h('strong', {}, '—'), ritmo = h('div', { class: 'pequeno' });
        const caja = h('div', { class: 'tarjeta mv-cuenta' }, num, h('span', {}, 'fotos y vídeos ya en tu ordenador'), ritmo);
        const causas = h('div', { class: 'msg aviso', hidden: true }, 'Aún no ha entrado nada. Revisa: Tailscale en verde · «Habilitar copia de seguridad» en verde · la dirección empieza por https:// · wifi · «Actualización en segundo plano» activada para Immich.');
        izq.prepend(caja); izq.append(causas);
        const inicio = Date.now();
        let previo = null, tPrevio = Date.now();
        const mirar = async () => {
          let r; try { r = await nube.movilComprobar({ paso: 'fotos' }); } catch (e) { r = { ok: false, error: e.message }; }
          if (mio !== ticket || !v.contains(caja)) return;
          if (!r.ok) { marcar(false, r.error, true); return; }
          if (base == null) base = r.fotos;
          const nuevas = r.fotos - base;
          num.textContent = r.fotos.toLocaleString('es-ES') + (totalIphone ? ` de ${totalIphone.toLocaleString('es-ES')}` : '');
          if (previo != null && r.fotos > previo) {
            const porMin = Math.round((r.fotos - previo) / ((Date.now() - tPrevio) / 60000));
            ritmo.textContent = `${nuevas.toLocaleString('es-ES')} nuevas desde que empezaste · unas ${porMin.toLocaleString('es-ES')} por minuto`;
          } else if (nuevas > 0) ritmo.textContent = `${nuevas.toLocaleString('es-ES')} nuevas desde que empezaste`;
          if (previo == null || r.fotos !== previo) tPrevio = Date.now();
          previo = r.fotos;
          if (nuevas > 0 || r.fotos > 0) { sig.disabled = false; causas.hidden = true; marcar(true, nuevas > 0 ? 'Está subiendo. Déjalo cargando con wifi; cuando en el iPhone ponga «Restante: 0», sigue.' : 'Tu nube ya tiene fotos. Si en el iPhone pone «Restante: 0», sigue.'); }
          else { marcar(false, 'Esperando la primera foto… Antes de subir, el iPhone «prepara» cada foto: con miles tarda unos minutos.'); causas.hidden = Date.now() - inicio < 120000; }
        };
        mirar(); temporizador = setInterval(mirar, 5000);
        return;
      }
      if (!s.compr) { estado.replaceChildren(h('span', { class: 'pequeno' }, 'Este paso solo se ve en tu iPhone: cuando lo tengas, sigue.')); sig.textContent = 'Hecho, sigo'; return; }
      sig.disabled = true;
      const saltar = h('button', { type: 'button', class: 'enlace', hidden: true, onclick: () => pintar(i + 1) }, 'No puedo comprobarlo, sigo');
      p.querySelector('.der').prepend(saltar);
      marcar(false, s.espera);
      const t0 = Date.now();
      const mirar = async () => {
        let r; try { r = await nube.movilComprobar({ paso: s.compr }); } catch (e) { r = { ok: false, error: e.message }; }
        if (mio !== ticket || !v.contains(estado)) return;
        if (r.ok) { clearInterval(temporizador); temporizador = null; marcar(true, `Comprobado: ${r.detalle}`); sig.disabled = false; saltar.hidden = true; sig.focus(); return; }
        marcar(false, r.error || r.detalle || s.espera, !!r.error);
        saltar.hidden = Date.now() - t0 < 60000;   // tras un minuto sin verlo, se puede seguir igualmente
      };
      mirar(); temporizador = setInterval(mirar, 4000);
    };
    pintar(0);
  })();
};

// ---------- asistente «Traer mis fotos de iCloud» ----------
// Camino oficial de Apple: la app «iCloud para Windows» (Apple inicia sesión y baja las fotos a este PC) o la copia de
// datos de privacy.apple.com (zips). NubeLocal no ve nunca la contraseña de Apple: solo importa lo que hay en el PC.
// Cada paso se comprueba desde aquí; misma estética que «Conecta tu iPhone».
function pasosIcloud(rama) {
  if (rama === 'apple') return [
    { id: 'pedir', titulo: 'Pide a Apple una copia de tus fotos', acciones: [['Abrir privacy.apple.com', 'icloudPrivacidad']],
      texto: ['Toca «Abrir privacy.apple.com» y entra con tu Apple ID. La contraseña y el código los pide Apple en su web, no este programa.',
        'Toca «Solicitar una copia de tus datos».', 'Marca solo «Fotos de iCloud» y sigue.',
        'Elige el tamaño de archivo más grande que te deje (por ejemplo 25 GB) y termina la solicitud.'],
      maq: () => ilu.tel('privacy.apple.com', ilu.fila('Solicitar una copia de tus datos', h('span', { class: 'tel-v' }, '›'), true), ilu.nota('Datos y privacidad de Apple')) },
    { id: 'esperar', titulo: 'Espera el correo de Apple',
      texto: ['Apple prepara la copia y te avisa por correo. Puede tardar varios días: es normal.',
        'Cuando llegue, entra otra vez en privacy.apple.com y descarga todos los archivos .zip a un disco con sitio (no hace falta descomprimirlos).',
        'Luego vuelve aquí: el siguiente paso los mete en tu nube.'],
      maq: () => ilu.tel('Correo', ilu.fila('Apple · Tu copia de datos está lista'), ilu.nota('Descarga todos los .zip')) },
    { id: 'zips', titulo: 'Mete la copia de Apple en tu nube', acciones: [['Elegir los .zip', 'icloudZips']], progreso: true,
      texto: ['Toca «Elegir los .zip» y selecciónalos todos a la vez.', 'NubeLocal los abre en una carpeta junto a ellos, sube cada foto a tu nube sin repetir las que ya tienes y va borrando esa carpeta de paso. Tus .zip no se tocan.'],
      maq: () => ilu.tel('Tus .zip', ilu.fila('Fotos de iCloud parte 1 de 3.zip'), ilu.fila('Fotos de iCloud parte 2 de 3.zip'), ilu.fila('Fotos de iCloud parte 3 de 3.zip')) },
    { id: 'listo', titulo: 'Todo a salvo', fin: true, texto: [] },
  ];
  return [
    { id: 'instalar', titulo: 'Instala iCloud para Windows', compr: 'instalado', espera: 'Esperando a que se instale iCloud para Windows…', acciones: [['Abrir Microsoft Store', 'icloudTienda']], otra: true,
      texto: ['Es la app oficial y gratuita de Apple para Windows. Con ella, tus fotos de iCloud aparecen en este ordenador.',
        'Toca «Abrir Microsoft Store» y luego «Obtener» (o «Instalar»).', 'Este programa comprueba solo cuando está instalada.'],
      maq: () => ilu.tel('Microsoft Store', h('div', { class: 'tel-app' }, h('div', { class: 'tel-icono icl' }), h('div', {}, h('b', {}, 'iCloud'), h('small', {}, 'Apple Inc.')), ilu.boton('Obtener', true))) },
    { id: 'entrar', titulo: 'Entra en iCloud con tu Apple ID', compr: 'sesion', espera: 'Esperando a que abras iCloud para Windows…', acciones: [['Abrir iCloud', 'icloudAbrir']],
      texto: ['Toca «Abrir iCloud» y entra con tu Apple ID.', 'Apple te pide tu contraseña y el código de 6 cifras que sale en el iPhone. Eso lo ve solo Apple: este programa nunca ve tu contraseña.',
        'Escríbela con calma: si fallas varias veces seguidas, Apple puede bloquear la cuenta un tiempo.'],
      maq: () => ilu.tel('iCloud', ilu.campo('Apple ID', 'tu@icloud.com'), ilu.campo('Contraseña', '••••••••'), ilu.boton('Iniciar sesión', true)) },
    { id: 'fotos', titulo: 'Activa Fotos en iCloud', compr: 'carpeta', espera: 'Esperando a que aparezcan tus fotos en este ordenador…',
      texto: ['En la ventana de iCloud para Windows, a la derecha de «Fotos en iCloud», haz clic en «⋯».', 'Activa «Fotos en iCloud» y haz clic en «Aceptar».',
        'No hace falta que descargues nada a mano: NubeLocal baja cada foto, la guarda en tu nube y devuelve el espacio, así tu disco C: no se llena.'],
      maq: () => ilu.tel('iCloud para Windows', ilu.fila('Fotos en iCloud', h('span', { class: 'tel-v' }, '⋯'), true, 'Haz clic en ⋯'), ilu.fila('iCloud Drive', ilu.sw(false))) },
    { id: 'traer', titulo: 'Trae tus fotos a tu nube', acciones: [['Empezar a traer mis fotos', 'icloudEmpezar']], progreso: true,
      texto: ['Toca «Empezar a traer mis fotos». Puedes seguir usando el ordenador: va a su ritmo.', 'Las que ya subió el iPhone no se repiten (se comparan por su huella).',
        'Con muchas fotos tarda horas. Deja el ordenador encendido; el móvil no hace falta.'],
      maq: () => ilu.tel('NubeLocal', h('div', { class: 'tel-noche' }, '☁'), ilu.nota('De iCloud a tu nube, en tu casa')) },
    { id: 'listo', titulo: 'Todo a salvo', fin: true, texto: [] },
  ];
}

PANTALLAS.icloud = (v, p, mio, extra) => {
  const rama = extra?.rama || 'windows';
  const pasos = pasosIcloud(rama);
  const pintar = (i) => {
    clearInterval(temporizador); temporizador = null;
    if (mio !== ticket) return;
    const s = pasos[i];
    const puntos = h('div', { class: 'mv-puntos', 'aria-hidden': 'true' }, ...pasos.map((_, j) => h('i', { class: j < i ? 'hecho' : j === i ? 'actual' : '' })));
    const cab = h('div', { class: 'mv-cab' }, h('span', { class: 'pequeno' }, `Traer mis fotos de iCloud · paso ${i + 1} de ${pasos.length}`), puntos);
    const atras = i ? btn('Atrás', '', () => pintar(i - 1)) : btn('Volver al panel', '', () => ir('panel'));
    if (s.fin) {
      v.replaceChildren(cab, ...cabecera('Todo <em>a salvo</em>', 'Tus fotos de iCloud ya están en tu nube, en tu casa.'), h('div', { class: 'cont' },
        h('div', { class: 'msg ok' }, rama === 'apple' ? 'La copia de Apple está entera en tu nube.' : 'Desde ahora, las fotos nuevas que lleguen a iCloud también entran solas en tu nube mientras este ordenador está encendido con NubeLocal abierto.'),
        h('div', { class: 'pequeno' }, 'Antes de borrar nada de iCloud o del iPhone, búscalo en «Ver mis fotos».')));
      p.replaceChildren(atras, h('div', { class: 'der' }, btn('Ir al panel', 'primario', () => ir('panel'))));
      confeti();
      return;
    }
    const fig = h('div', { class: 'mv-fig' }, s.maq());
    const izq = h('div', { class: 'mv-izq' }, h('ol', { class: 'mv-lista' }, ...s.texto.map((t) => h('li', {}, t))));
    const error = h('div', { class: 'msg error', hidden: true, role: 'alert' });
    if (s.acciones) izq.append(h('div', { class: 'mv-botones' }, ...s.acciones.map(([t, f], k) => btn(t, k ? '' : 'primario', async () => {
      error.hidden = true;
      let r; try { r = await nube[f](); } catch (e) { r = { ok: false, error: e.message }; }
      if (!r.ok && !r.cancelado) { error.textContent = r.error || 'No se ha podido.'; error.hidden = false; }
      if (r.ok && s.progreso) mirarProgreso();
    }))), error);
    if (s.otra) izq.append(h('button', { type: 'button', class: 'enlace', onclick: () => ir('icloud', { rama: 'apple' }) }, 'Prefiero no instalar nada: pedir una copia a Apple'));
    const estado = h('div', { class: 'mv-estado', role: 'status' });
    izq.append(estado);
    v.replaceChildren(cab, h('h1', { class: 'mv-h1' }, s.titulo), h('div', { class: 'mv' }, izq, fig));
    const tel = fig.querySelector('.tel');
    if (tel) for (const m of fig.querySelectorAll('.tel-marca')) {
      const dist = m.parentElement.getBoundingClientRect().left - tel.getBoundingClientRect().left;
      if (dist > 40) m.classList.add('abajo'); else m.style.setProperty('--largo', `${Math.round(dist + 2)}px`);
    }
    const sig = btn('Siguiente', 'primario', () => pintar(i + 1));
    p.replaceChildren(atras, h('div', { class: 'der' }, sig));
    const marcar = (ok, t, err) => estado.replaceChildren(h('div', { class: 'estado ' + (ok ? 'ok' : err ? 'error' : 'vacio') }, ok ? '✓' : err ? '!' : ''), h('span', {}, t));
    const n = (x) => Number(x || 0).toLocaleString('es-ES');
    function mirarProgreso() {
      clearInterval(temporizador);
      const tic = async () => {
        let r; try { r = await nube.icloudEstado(); } catch { return; }
        if (mio !== ticket || !v.contains(estado)) return;
        if (!r.activo) { marcar(false, 'Todavía no has empezado.'); return; }
        const linea = `${n(r.subidas)} subidas a tu nube · ${n(r.repetidas)} ya estaban · faltan ${n(r.pendientes)}` + (r.fallos ? ` · ${n(r.fallos)} con fallo` : '');
        if (r.aviso) marcar(false, `${linea}. ${r.aviso}`, true);
        else if (r.fase === 'al-dia' && r.total > 0) { marcar(true, `${linea}. Todo copiado.`); sig.disabled = false; }
        else marcar(false, `${linea}…` + (r.ultimoError ? ` Último aviso: ${r.ultimoError}` : ''));
      };
      tic(); temporizador = setInterval(tic, 3000);
    }
    if (s.progreso) { sig.disabled = true; sig.textContent = 'Terminar'; mirarProgreso(); return; }
    if (!s.compr) { estado.replaceChildren(h('span', { class: 'pequeno' }, 'Cuando lo tengas, sigue.')); sig.textContent = 'Hecho, sigo'; return; }
    sig.disabled = true;
    marcar(false, s.espera);
    const t0 = Date.now();
    const saltar = h('button', { type: 'button', class: 'enlace', hidden: true, onclick: () => pintar(i + 1) }, 'No puedo comprobarlo, sigo');
    p.querySelector('.der').prepend(saltar);
    const mirar = async () => {
      let r; try { r = await nube.icloudComprobar({ paso: s.compr }); } catch (e) { r = { ok: false, error: e.message }; }
      if (mio !== ticket || !v.contains(estado)) return;
      if (r.ok) { clearInterval(temporizador); temporizador = null; marcar(true, `Comprobado: ${r.detalle}`); sig.disabled = false; saltar.hidden = true; return; }
      marcar(false, r.error || r.detalle || s.espera, !!r.error);
      saltar.hidden = Date.now() - t0 < 60000;
    };
    mirar(); temporizador = setInterval(mirar, 4000);
  };
  pintar(0);
};

let quitarOyenteActualizacion = null;
PANTALLAS.panel = (v, p, mio) => {
  const punto = h('div', { class: 'punto' }), titulo = h('div', { class: 't', style: 'font-size:18px' }, 'Comprobando…');
  const fotos = h('strong', {}, '—'), libre = h('strong', {}, '—');
  const izq = h('div', { style: 'flex:1;display:flex;flex-direction:column;gap:12px' },
    h('div', { style: 'display:flex;align-items:center;gap:12px' }, punto, titulo),
    h('div', { class: 'stats' }, h('div', {}, fotos, 'Fotos y vídeos'), h('div', {}, libre, 'Espacio libre')));
  const tarj = h('div', { class: 'tarjeta', style: 'display:flex;gap:28px;align-items:center' }, izq);
  const lineaAcceso = h('div', { class: 'fila tarjeta', hidden: true });
  const primera = h('div', { class: 'msg', hidden: true, role: 'status' });
  const parada = h('div', { class: 'msg aviso', hidden: true, role: 'alert' });
  v.append(...cabecera('Tu nube', info.existente && info.cuenta?.email ? `La de este ordenador · ${info.cuenta.email}` : null), h('div', { class: 'cont scroll' }, parada, primera, tarj, lineaAcceso));
  // nube que ya tenías, apagada porque Docker Desktop está cerrado o colgado: se dice y se arranca desde aquí
  let arrancando = false;
  const pintarParada = (e) => {
    if (arrancando) return;
    const causa = { cerrado: 'Docker Desktop está cerrado', 'motor-parado': 'Docker Desktop está abierto pero su motor se ha parado', ok: 'Docker Desktop funciona, pero tu nube no responde',
      arreglando: 'El disco de tus fotos se desconectó y volvió; la estamos arrancando de nuevo (unos minutos)', 'montaje-rancio': 'El disco de tus fotos se desconectó y volvió' }[e.docker];
    parada.hidden = e.encendido || !e.existente || !causa || e.docker === 'sin-instalar';
    if (parada.hidden) return;
    const linea = h('span', {}, `${causa}: mientras tanto no entran fotos del móvil. `);
    const b = btn('Arrancar mi nube', 'chico', async () => {
      arrancando = true; b.disabled = true;
      cbDocker = (t) => { if (mio === ticket) linea.textContent = t; };
      let r; try { r = await nube.arrancarDocker(); } catch (x) { r = { ok: false, error: x.message }; }
      cbDocker = null; arrancando = false;
      if (mio !== ticket) return;
      if (r.ok) { parada.hidden = true; refrescar(); } else { linea.textContent = r.error || 'No se ha podido arrancar.'; b.disabled = false; }
    });
    parada.replaceChildren(h('b', {}, 'Tu nube está parada. '), linea, b);
  };
  const pintarPrimera = (q) => {
    primera.hidden = !q?.total;
    if (!q?.total) return;
    const n = (x) => x.toLocaleString('es-ES');
    primera.className = 'msg ' + (q.hecha ? 'ok' : q.parada ? 'aviso' : 'info');
    primera.replaceChildren(...(q.hecha
      ? [h('b', {}, 'Primera copia del iPhone: todo a salvo. Ya puedes liberar espacio en el iPhone. '), 'Subir no lo libera solo: usa «Liberar espacio» en la app Immich y luego vacía «Eliminado recientemente». ',
        h('button', { type: 'button', class: 'enlace', onclick: modalLiberar }, 'Cómo hacerlo'), h('br'), 'Desde ahora, las fotos nuevas se suben solas cada día sin que te des cuenta.']
      : q.parada
        ? [h('b', {}, `La primera copia se ha cortado: faltan ${n(q.faltan)} de ${n(q.total)}. `), 'Deja el móvil enchufado y con el wifi de casa (puede estar bloqueado): seguirá donde lo dejó.']
        : [h('b', {}, `Primera copia del iPhone: ${n(q.subidas)} de ${n(q.total)} · faltan ${n(q.faltan)}. `), 'La primera vez tarda, es normal: deja el móvil enchufado y con el wifi de casa; puede estar bloqueado.']));
  };
  (async () => {
    let a;
    try { a = await nube.accesoEstado(); } catch { return; }
    if (mio !== ticket) return;
    if (a.existente) {
      // nube que ya tenías: Tailscale de este ordenador + los móviles que tienen la app Immich con tu cuenta
      const hora = (t) => (t ? new Date(t).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
      const movs = (a.moviles || []).map((m) => `${/ios/i.test(m.sistema) ? 'iPhone' : m.nombre} (última vez ${hora(m.ultima)})`);
      const lineaMovil = h('div', { style: 'font-size:13px;color:var(--texto2)' }, movs.length ? `Móvil vinculado: ${movs.join(' · ')}` : 'Ningún móvil vinculado todavía: entra con tu cuenta en la app Immich del móvil.');
      if (a.principal) {
        // la dirección ya sale bajo el QR: aquí solo el método y el móvil, en poco alto (la ventana no crece)
        lineaAcceso.replaceChildren(h('div', { class: 'punto' }), h('div', { class: 't', style: 'font-size:14px' },
          'Acceso desde fuera: Tailscale · ' + (movs.length ? `Móvil vinculado: ${movs[0]}` : 'ningún móvil vinculado todavía')));
      } else {
        const err = h('div', { class: 'msg error', hidden: true, role: 'alert' });
        lineaAcceso.replaceChildren(h('div', { class: 'punto off' }), h('div', { class: 't' }, 'Acceso desde fuera: sin activar', h('div', { style: 'font-size:13px' }, a.error || 'Publica tu nube en tu red de Tailscale (no se abre nada a internet).'), lineaMovil, err),
          a.tailscale?.conectado ? btn('Activar', 'chico', async () => {
            const r = await nube.accesoElegir({ principal: 'tailscale' });
            if (r.ok) ir('panel'); else { err.textContent = r.error; err.hidden = false; }
          }) : null);
      }
      lineaAcceso.hidden = false;
      return;
    }
    const nom = (k) => ({ tailscale: 'Tailscale', wireguard: 'WireGuard' }[k] || k);
    if (!a.principal) {
      lineaAcceso.replaceChildren(h('div', { class: 'punto off' }), h('div', { class: 't' }, 'Acceso desde fuera: sin activar'), btn('Activar', 'chico', () => ir('ajustes')));
    } else {
      const uso = a.vigia?.enRespaldo || a.enRespaldo;
      lineaAcceso.replaceChildren(h('div', { class: 'punto' }), h('div', { class: 't' },
        `Acceso desde fuera: ${nom(a.principal)}` + (a.respaldo ? ` · respaldo ${nom(a.respaldo)}` : ''),
        uso ? h('div', { style: 'color:var(--aviso);font-size:13px' }, `Ahora usando el respaldo (${nom(a.respaldo)})`) : null));
    }
    lineaAcceso.hidden = false;
  })();
  // franja de actualización (arriba del panel): en curso, o aviso con «Entendido»
  const franja = $('#avisoActualizacion');
  if (franja && window.nube?.actualizacion) {
    const pintarAviso = (est) => {
      if (mio !== ticket) return;
      franja.replaceChildren();
      const enCurso = est && est.enCurso, aviso = est && est.aviso;
      if (!enCurso && !aviso) { franja.hidden = true; return; }
      franja.className = 'msg franja-actualizacion';
      if (enCurso) {
        franja.classList.add('aviso');
        franja.append(h('span', {}, 'Actualizando tu nube… · ' + (enCurso.texto || '')));
      } else {
        franja.classList.add(aviso.tipo === 'ok' ? 'ok' : aviso.tipo === 'vuelta-atras' || aviso.tipo === 'error' ? 'error' : 'aviso');
        const cuando = aviso.cuando ? new Date(aviso.cuando).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
        franja.append(h('span', {}, aviso.texto + (cuando ? ' · ' + cuando : '')),
          btn('Entendido', 'chico', async () => {
            franja.hidden = true;
            try { await nube.actualizacionVista(); } catch { /* sin puente */ }
          }));
      }
      franja.hidden = false;
    };
    nube.actualizacion().then(pintarAviso).catch(() => {});
    quitarOyenteActualizacion?.();   // uno solo, aunque se vuelva al panel muchas veces
    if (nube.onActualizacion) quitarOyenteActualizacion = nube.onActualizacion(pintarAviso);
  }
  let local = null;
  const refrescar = async () => {
    try {
      const e = await nube.estado();
      if (mio !== ticket) return;
      local = e.local;
      punto.classList.toggle('off', !e.encendido);
      titulo.textContent = e.encendido ? 'Tu nube está encendida' : 'Tu nube está apagada';
      fotos.textContent = e.fotos == null ? '—' : e.fotos.toLocaleString('es-ES');
      pintarPrimera(e.primera);
      pintarParada(e);
      libre.textContent = e.libreGB == null ? '—' : `${Math.round(e.libreGB)} GB`;
    } catch { titulo.textContent = 'No hemos podido comprobar el estado'; punto.classList.add('off'); }
  };
  refrescar();
  temporizador = setInterval(refrescar, 30000);
  (async () => {
    try {
      const f = await nube.final();
      if (mio !== ticket) return;
      tarj.append(...contenidoFinal(f, false));
      local = f.local;
    } catch { /* sin QR */ }
  })();
  // «Ver mis fotos»: visor propio en su ventana (sin navegador); la web de la nube queda como enlace
  const errorFotos = h('div', { class: 'msg error', hidden: true, role: 'alert' });
  v.querySelector('.cont').append(errorFotos);
  const verFotos = btn('Ver mis fotos', 'primario', async () => {
    errorFotos.hidden = true; verFotos.disabled = true;
    let r;
    try { r = await nube.verFotos(); } catch (e) { r = { ok: false, error: e.message }; }
    verFotos.disabled = false;
    if (!r.ok) { errorFotos.textContent = r.error || 'No se ha podido abrir el visor.'; errorFotos.hidden = false; }
  });
  p.append(btn('Cerrar', '', () => nube.cerrar()), h('div', { class: 'der una-linea' },
    // textos cortos y en una línea: con los siete, los largos se partían en dos (prueba del 2026-12-07)
    h('button', { type: 'button', class: 'enlace', title: 'Abrir en el navegador', onclick: () => local && nube.abrir(local) }, 'Navegador'),
    btn('Ajustes', '', () => ir('ajustes')),
    info.existente ? null : btn('Importar', '', modalImportar),
    btn('Conectar mi iPhone', '', () => ir('movil')),
    info.plataforma === 'win' ? btn('Traer de iCloud', '', () => ir('icloud')) : null,   // iCloud para Windows: solo en Windows
    verFotos));
};

// ---------- arranque ----------
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing || !$('#modal').hidden) return;
  const t = e.target;
  if (t.closest?.('button, a, summary, textarea')) return;
  if (t.type === 'checkbox' && !t.checked) return;
  const b = pie().querySelector('.primario:not(:disabled)');
  if (b) { e.preventDefault(); b.click(); }
});

async function iniciar() {
  $('#btnMin').addEventListener('click', () => nube.minimizar());
  $('#btnCerrar').addEventListener('click', () => nube.cerrar());
  nube.onProgreso((d) => cbProgreso?.(d));
  nube.onRemoto((d) => cbRemoto?.(d));
  nube.onAcceso((d) => cbAcceso?.(d));
  nube.onDocker?.((d) => cbDocker?.(d));
  nube.onImportar((d) => cbImportar?.(d));
  try { info = await nube.info(); } catch { /* valores por defecto */ }
  destino = info.destino || 'equipo'; srvPublico = !!info.publico;
  marca('[data-producto]', info.producto);
  document.title = info.producto;
  $('#version').textContent = info.version ? `Versión ${info.version}` : '';
  if (info.modo === 'panel') ir(info.verificacion ? 'bloqueo' : 'panel');
  else if (info.modo === 'continuar') ir(3, { continuar: true });
  else if (info.modo === 'cuenta') ir(4);
  else ir(info.nubeExistente ? 'entrar' : 0);   // ya hay un Immich aquí: entrar en él, no instalar otro
}
window.addEventListener('DOMContentLoaded', iniciar);
