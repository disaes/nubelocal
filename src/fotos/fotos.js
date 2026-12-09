// Visor «Mis fotos» de NubeLocal. Todo sale de la API de Immich (sin modificarla) por nubefotos://nube/api/…, que el
// programa reenvía a la nube con su clave: línea de tiempo por meses y días, fotos/vídeos, búsqueda por fecha, lugar,
// persona y contenido («playa»), álbumes, personas, lugares y categorías, y una ficha de cada foto o vídeo.
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const reducir = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function h(tag, attrs = {}, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const x of hijos.flat()) if (x != null && x !== false) el.append(x.nodeType ? x : document.createTextNode(String(x)));
  return el;
}

// ---------- la nube ----------
class ErrorNube extends Error {}
async function api(ruta, cuerpo, metodo) {
  let r;
  try {
    r = await fetch(`/api/${ruta}`, cuerpo === undefined ? { method: metodo || 'GET' }
      : { method: metodo || 'POST', body: JSON.stringify(cuerpo), headers: { 'content-type': 'application/json' } });
  } catch { throw new ErrorNube('Tu nube no responde ahora mismo. Comprueba que está encendida.'); }
  if (!r.ok) {
    if (r.status === 401) throw new ErrorNube('Por seguridad, cada 8 horas hay que confirmar otra vez que eres tú: cierra esta ventana y vuelve a pulsar «Ver mis fotos».');
    if (r.status >= 500) throw new ErrorNube('Tu nube no responde ahora mismo. Comprueba que está encendida.');
    throw new ErrorNube(`La nube ha contestado con un error (${r.status}).`);
  }
  return r.status === 204 ? null : r.json();
}
const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== '')).toString();
const miniatura = (id, tam = 'thumbnail') => `/api/assets/${id}/thumbnail?size=${tam}`;

// Las fechas se guardan como «hora local leída en UTC»: así un 14 de agosto en Tenerife es 14 de agosto en cualquier equipo
const F = (o) => new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', ...o });
const fDia = F({ weekday: 'long', day: 'numeric' }), fMes = F({ month: 'long' }), fLarga = F({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fCorta = F({ day: 'numeric', month: 'short', year: 'numeric' }), fHora = F({ hour: '2-digit', minute: '2-digit' });
const mayus = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const num = (n) => new Intl.NumberFormat('es-ES', { useGrouping: 'always' }).format(n);
const plural = (n, uno, varios) => `${num(n)} ${n === 1 ? uno : varios}`;
const claveDia = (d) => d.toISOString().slice(0, 10);
const claveMes = (d) => d.toISOString().slice(0, 7);
function duracion(t) {   // 67040 (ms, Immich 3) o «0:01:07.040» → «1:07»
  let s;
  if (typeof t === 'number') s = Math.round(t / 1000);
  else { const m = /^(\d+):(\d+):(\d+)/.exec(t || ''); if (!m) return ''; s = (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]); }
  return s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
// Immich pone los países en inglés («Spain»): se pasan a español con los nombres que ya trae el sistema
const PAISES = (() => {
  const m = new Map();
  try {
    const en = new Intl.DisplayNames(['en'], { type: 'region' }), es = new Intl.DisplayNames(['es'], { type: 'region' });
    for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
      const cod = String.fromCharCode(a, b);
      try { const n = en.of(cod); if (n && n !== cod) m.set(n, es.of(cod)); } catch { /* código no válido */ }
    }
  } catch { /* sin nombres de países: se dejan como vienen */ }
  return m;
})();
const pais = (n) => (n && PAISES.get(n)) || n;
const sinTildes = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Un elemento de la lista, venga de la línea de tiempo (columnas) o de una búsqueda
const deActivo = (a) => ({ id: a.id, foto: a.type === 'IMAGE', fecha: new Date(a.localDateTime || a.fileCreatedAt), dur: a.duration, ciudad: a.exifInfo?.city || null });
function deCubo(d) {
  return d.id.map((id, i) => ({
    id, foto: !!d.isImage[i], dur: d.duration?.[i] || null, ciudad: d.city?.[i] || null,
    fecha: new Date(Date.parse(d.fileCreatedAt[i]) + (d.localOffsetHours?.[i] || 0) * 3600e3),
  }));
}

const ICONOS = {
  biblioteca: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="1.8" y="1.8" width="5.2" height="5.2" rx="1.4"/><rect x="9" y="1.8" width="5.2" height="5.2" rx="1.4"/><rect x="1.8" y="9" width="5.2" height="5.2" rx="1.4"/><rect x="9" y="9" width="5.2" height="5.2" rx="1.4"/></svg>',
  albumes: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="2" y="4" width="12" height="10" rx="2"/><path d="M4 2h8" stroke-linecap="round"/><path d="M3 12l3.2-3.4 2.4 2.2 1.8-1.6L13 12"/></svg>',
  personas: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="8" cy="5.5" r="3"/><path d="M2.5 14c.8-2.8 3-4.2 5.5-4.2s4.7 1.4 5.5 4.2" stroke-linecap="round"/></svg>',
  lugares: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M8 14.5s5-4.4 5-8.3A5 5 0 0 0 3 6.2c0 3.9 5 8.3 5 8.3z"/><circle cx="8" cy="6.3" r="1.8"/></svg>',
  categorias: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2 8.6V2.8c0-.4.4-.8.8-.8h5.8l5.4 5.4-6.4 6.4L2 8.6z" stroke-linejoin="round"/><circle cx="5.4" cy="5.4" r="1.1"/></svg>',
  calendario: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="2" y="3" width="12" height="11" rx="2"/><path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" stroke-linecap="round"/></svg>',
  buscar: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="7" cy="7" r="5"/><path d="M11 11l3.5 3.5" stroke-linecap="round"/></svg>',
  play: '<svg width="9" height="9" viewBox="0 0 10 10"><path d="M2 1.2v7.6L8.6 5z" fill="currentColor"/></svg>',
  volver: '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M10 3L5 8l5 5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

// Categorías: búsqueda por contenido de Immich (CLIP). La consulta va en inglés porque el modelo que trae Immich de
// serie entiende mejor el inglés; el cliente ve el nombre en español.
const CATEGORIAS = [
  ['Playa', 'beach'], ['Montaña', 'mountain landscape'], ['Nieve', 'snow'], ['Comida', 'food on a plate'],
  ['Mascotas', 'pet dog or cat'], ['Ciudades', 'city street with buildings'], ['Atardeceres', 'sunset sky'],
  ['Fiestas', 'party celebration'], ['Naturaleza', 'nature forest trees'], ['Documentos', 'document with text'],
  ['Coches', 'car'], ['Selfis', 'selfie'],
];
// Lo que escribe el cliente en español, al modelo en inglés (si el modelo es multilingüe, también lo entiende)
const TRADUCE = {
  playa: 'beach', playas: 'beach', mar: 'sea', costa: 'coast', arena: 'sand', olas: 'waves', isla: 'island', montana: 'mountain',
  montanas: 'mountains', nieve: 'snow', esqui: 'skiing', perro: 'dog', perros: 'dogs', gato: 'cat', gatos: 'cats', mascota: 'pet',
  mascotas: 'pets', caballo: 'horse', pajaro: 'bird', pajaros: 'birds', comida: 'food', cena: 'dinner', desayuno: 'breakfast',
  cafe: 'coffee', cerveza: 'beer', vino: 'wine', tarta: 'cake', pastel: 'cake', atardecer: 'sunset', atardeceres: 'sunset',
  amanecer: 'sunrise', cielo: 'sky', nubes: 'clouds', noche: 'night', ciudad: 'city', calle: 'street', edificio: 'building',
  edificios: 'buildings', puente: 'bridge', iglesia: 'church', castillo: 'castle', coche: 'car', coches: 'cars', moto: 'motorcycle',
  bici: 'bicycle', bicicleta: 'bicycle', barco: 'boat', avion: 'airplane', tren: 'train', fiesta: 'party', fiestas: 'party',
  cumpleanos: 'birthday', boda: 'wedding', navidad: 'christmas', concierto: 'concert', futbol: 'football', piscina: 'swimming pool',
  nino: 'child', ninos: 'children', bebe: 'baby', familia: 'family', amigos: 'friends', grupo: 'group of people', selfi: 'selfie',
  selfie: 'selfie', retrato: 'portrait', arbol: 'tree', arboles: 'trees', bosque: 'forest', flor: 'flower', flores: 'flowers',
  jardin: 'garden', campo: 'countryside', lago: 'lake', rio: 'river', cascada: 'waterfall', desierto: 'desert', volcan: 'volcano',
  documento: 'document', documentos: 'documents', texto: 'text', captura: 'screenshot', capturas: 'screenshots', papel: 'paper',
  en: 'on', con: 'with', y: 'and', de: 'of', del: 'of the', la: 'the', el: 'the', los: 'the', las: 'the', un: 'a', una: 'a',
};
const aIngles = (t) => t.split(/\s+/).map((w) => TRADUCE[sinTildes(w)] || w).join(' ');

// ---------- estado ----------
const E = { tipo: 'todo', vista: null, pila: [], items: new Map(), personas: null, ciudades: null, observador: null, carga: 0 };
const lista = $('#lista'), cabeza = $('#cabeza'), contenido = $('#contenido'), cargando = $('#cargando'), anios = $('#anios');

function aviso(texto, ms = 3500) {
  const a = $('#aviso');
  a.textContent = texto; a.hidden = false;
  clearTimeout(aviso.t); aviso.t = setTimeout(() => (a.hidden = true), ms);
}

// ---------- fondo vivo: fotos del propio cliente ----------
const fondo = { lado: 0, cola: [], t: null };
function ponerFondo(url) {
  if (!url) return;
  const img = new Image();
  img.onload = () => {
    const capas = [$('#fondoA'), $('#fondoB')];
    const nueva = capas[fondo.lado ^= 1], vieja = capas[fondo.lado ^ 1];
    nueva.style.backgroundImage = `url("${url}")`;
    nueva.classList.remove('visible'); void nueva.offsetWidth; nueva.classList.add('visible');
    vieja.classList.remove('visible');
  };
  img.src = url;
}
async function fondoVivo() {
  try {
    const r = await api('search/random', { size: 12, type: 'IMAGE' });
    fondo.cola = (Array.isArray(r) ? r : r?.assets?.items || []).map((a) => a.id);
  } catch { fondo.cola = []; }
  if (!fondo.cola.length) return;
  let i = 0;
  ponerFondo(miniatura(fondo.cola[0], 'preview'));
  clearInterval(fondo.t);
  if (!reducir()) fondo.t = setInterval(() => { if ($('#visor').hidden && !E.fondoFijo) ponerFondo(miniatura(fondo.cola[++i % fondo.cola.length], 'preview')); }, 30000);
}

// ---------- celdas y meses ----------
function celda(it) {
  E.items.set(it.id, it);
  const img = h('img', { alt: '', loading: 'lazy', decoding: 'async', src: miniatura(it.id), draggable: 'false' });
  img.addEventListener('load', () => img.classList.add('lista'), { once: true });
  img.addEventListener('error', () => img.classList.add('rota'), { once: true });   // sin miniatura todavía: celda lisa
  const que = it.foto ? 'Foto' : 'Vídeo';
  return h('button', { type: 'button', class: 'celda', dataset: { id: it.id }, 'aria-label': `${que} del ${fLarga.format(it.fecha)}${it.ciudad ? `, ${it.ciudad}` : ''}` },
    img,
    it.foto ? null : h('span', { class: 'dur' }, h('span', { html: ICONOS.play }), duracion(it.dur) || 'Vídeo'),
    it.ciudad ? h('span', { class: 'etq' }, it.ciudad) : null);
}
const cuentaTexto = (its) => {
  const v = its.filter((x) => !x.foto).length, f = its.length - v;
  return [f ? plural(f, 'foto', 'fotos') : null, v ? plural(v, 'vídeo', 'vídeos') : null].filter(Boolean).join(' · ');
};
const pasaTipo = (it) => E.tipo === 'todo' || (E.tipo === 'fotos' ? it.foto : !it.foto);

// Pinta los días de un mes dentro de su tarjeta (los elementos ya vienen ordenados del más nuevo al más viejo)
function pintarDias(caja, its) {
  let dia = null, rej = null;
  for (const it of its) {
    const k = claveDia(it.fecha);
    if (k !== dia) {
      dia = k;
      const lugares = [...new Set(its.filter((x) => claveDia(x.fecha) === k && x.ciudad).map((x) => x.ciudad))].slice(0, 2);
      rej = h('div', { class: 'rejilla' });
      caja.append(h('div', { class: 'dia', dataset: { dia: k } }, h('h3', {}, mayus(fDia.format(it.fecha)), lugares.length ? h('span', {}, `· ${lugares.join(', ')}`) : null), rej));
    }
    rej.append(celda(it));
  }
}
function tarjetaMes(fecha, its, texto) {
  const sec = h('section', { class: 'mes cristal', dataset: { mes: claveMes(fecha), anio: fecha.getUTCFullYear() } },
    h('header', {}, h('h2', {}, mayus(fMes.format(fecha)), ' ', h('span', {}, String(fecha.getUTCFullYear()))), h('span', { class: 'cuenta' }, texto ?? cuentaTexto(its))));
  pintarDias(sec, its);
  return sec;
}

// ---------- cabecera de cada vista ----------
function pintarCabeza(titulo, sub, conVolver) {
  cabeza.replaceChildren(...[
    conVolver && E.pila.length ? h('button', { type: 'button', class: 'volver', onclick: volver }, h('span', { html: ICONOS.volver }), 'Volver') : null,
    h('h1', { html: titulo }), sub ? h('p', {}, sub) : null].filter(Boolean));
  cabeza.style.animation = 'none'; void cabeza.offsetWidth; cabeza.style.animation = '';
}
function limpiar() {
  E.carga++;
  E.observador?.disconnect(); E.observador = null;
  E.items.clear();
  lista.replaceChildren();
  anios.hidden = true; anios.replaceChildren();
  cargando.hidden = true;
  contenido.scrollTop = 0;
}
function vacio(titulo, texto, boton) {
  lista.append(h('div', { class: 'vacio-msg cristal' }, h('b', {}, titulo), texto, boton ? h('div', { style: 'margin-top:14px' }, boton) : null));
}
function fallo(err, reintentar) {
  cargando.hidden = true;
  vacio('No hemos podido cargar tus fotos', err instanceof ErrorNube ? err.message : 'Algo ha fallado al leer tu nube.',
    h('button', { type: 'button', class: 'mas', onclick: reintentar }, 'Reintentar'));
}

// ---------- línea de tiempo (biblioteca, un álbum o una persona) ----------
async function lineaDeTiempo(filtro, titulo, sub) {
  limpiar();
  const mio = E.carga;
  pintarCabeza(titulo, sub, true);
  cargando.hidden = false;
  let cubos;
  try { cubos = await api(`timeline/buckets?${qs(filtro)}`); } catch (e) { if (mio === E.carga) fallo(e, () => mostrar(E.vista, true)); return; }
  if (mio !== E.carga) return;
  cargando.hidden = true;
  if (!cubos.length) return vacio('Aún no hay nada aquí', 'En cuanto el iPhone copie tus fotos, aparecerán aquí ordenadas por fecha.');
  const ancho = lista.clientWidth || 900;
  const cols = Math.max(1, Math.floor((ancho - 32 + 6) / (148 + 6))), lado = (ancho - 32 - (cols - 1) * 6) / cols;
  const huecos = cubos.map((cb) => {
    const fecha = new Date(`${String(cb.timeBucket).slice(0, 7)}-01T00:00:00Z`);
    const alto = 64 + Math.ceil(cb.count / cols) * (lado + 6) + Math.min(cb.count, 5) * 30;
    return h('section', { class: 'hueco-mes', style: `height:${Math.round(alto)}px`, dataset: { cubo: cb.timeBucket, mes: claveMes(fecha), anio: fecha.getUTCFullYear(), cuenta: cb.count } });
  });
  lista.append(...huecos);
  pintarAnios(huecos);
  E.observador = new IntersectionObserver((entradas) => {
    for (const en of entradas) if (en.isIntersecting) { E.observador.unobserve(en.target); cargarMes(en.target, filtro, mio); }
  }, { root: contenido, rootMargin: '900px 0px' });
  huecos.forEach((x) => E.observador.observe(x));
}
const cargasMes = new WeakMap();
function cargarMes(hueco, filtro, mio) {
  if (cargasMes.has(hueco)) return cargasMes.get(hueco);
  const p = (async () => {
    let d;
    try { d = await api(`timeline/bucket?${qs({ ...filtro, timeBucket: hueco.dataset.cubo })}`); } catch (e) {
      if (mio === E.carga) { hueco.replaceWith(h('div', { class: 'vacio-msg cristal' }, e.message)); }
      return null;
    }
    if (mio !== E.carga || !hueco.isConnected) return null;
    const todos = deCubo(d).sort((a, b) => b.fecha - a.fecha);
    const its = todos.filter(pasaTipo);
    const fecha = new Date(`${hueco.dataset.mes}-01T00:00:00Z`);
    const sec = tarjetaMes(fecha, its);
    if (!its.length) sec.classList.add('vacio');
    if (reducir()) sec.style.animation = 'none';
    hueco.replaceWith(sec);
    return sec;
  })();
  cargasMes.set(hueco, p);
  return p;
}

// ---------- resultados de una búsqueda (por páginas) ----------
// pedir(pagina) → { items, siguiente }. agrupar: por meses y días (fechas, lugares, vídeos) o en orden de parecido (contenido)
async function resultados({ titulo, sub, pedir, agrupar, porPagina }) {
  limpiar();
  const mio = E.carga;
  pintarCabeza(titulo, sub, true);
  let pagina = 1, total = 0, ultimoMes = null, rejPlana = null, centinela = null, boton = null, ocupado = false;
  const traer = async () => {
    if (ocupado) return;
    ocupado = true; cargando.hidden = false; boton?.remove();
    let r;
    try { r = await pedir(pagina); } catch (e) { ocupado = false; if (mio === E.carga) fallo(e, () => mostrar(E.vista, true)); return; }
    ocupado = false;
    if (mio !== E.carga) return;
    cargando.hidden = true;
    const its = r.items.filter(pasaTipo);
    total += its.length;
    if (!total && !r.siguiente) {
      vacio('Sin resultados', 'No hay fotos ni vídeos que coincidan. Prueba con otra palabra, un lugar o una fecha.');
      return;
    }
    if (agrupar) {
      for (const it of its) {
        const k = claveMes(it.fecha);
        if (!ultimoMes || ultimoMes.dataset.mes !== k) { ultimoMes = tarjetaMes(it.fecha, [], ''); lista.append(ultimoMes); }
        const dias = ultimoMes.querySelectorAll('.dia'), ult = dias[dias.length - 1];
        if (ult && ult.dataset.dia === claveDia(it.fecha)) ult.querySelector('.rejilla').append(celda(it));
        else pintarDias(ultimoMes, [it]);
      }
      lista.querySelectorAll('.mes').forEach((m) => { m.querySelector('.cuenta').textContent = cuentaTexto([...m.querySelectorAll('.celda')].map((c) => E.items.get(c.dataset.id))); });
      pintarAnios([...lista.querySelectorAll('.mes')]);
    } else {
      if (!rejPlana) { rejPlana = h('div', { class: 'rejilla' }); lista.append(h('section', { class: 'mes cristal' }, rejPlana)); }
      its.forEach((it) => rejPlana.append(celda(it)));
    }
    pagina++;
    if (!r.siguiente) { centinela?.remove(); E.observador?.disconnect(); return; }
    if (porPagina) {   // por contenido: siempre hay «más parecidas», así que se piden a mano
      boton = h('button', { type: 'button', class: 'mas', onclick: traer }, 'Ver más');
      lista.append(boton);
    } else {
      centinela?.remove();
      centinela = h('div', { style: 'height:1px' });
      lista.append(centinela);
      E.observador?.disconnect();
      E.observador = new IntersectionObserver((en) => { if (en[0].isIntersecting) traer(); }, { root: contenido, rootMargin: '700px 0px' });
      E.observador.observe(centinela);
    }
  };
  await traer();
}
const tipoApi = () => (E.tipo === 'fotos' ? 'IMAGE' : E.tipo === 'videos' ? 'VIDEO' : undefined);
const porMetadatos = (filtro) => async (pagina) => {
  const r = await api('search/metadata', { ...filtro, type: tipoApi(), order: 'desc', page: pagina, size: 200, withExif: true });
  return { items: (r.assets?.items || []).map(deActivo), siguiente: r.assets?.nextPage };
};
const porContenido = (consulta) => async (pagina) => {
  const r = await api('search/smart', { query: consulta, type: tipoApi(), page: pagina, size: 60, withExif: true });
  return { items: (r.assets?.items || []).map(deActivo), siguiente: r.assets?.nextPage };
};

// ---------- años ----------
function pintarAnios(secciones) {
  const vistos = [...new Set(secciones.map((s) => s.dataset.anio).filter(Boolean))];
  if (vistos.length < 2) { anios.hidden = true; return; }
  anios.replaceChildren(...vistos.map((a) => h('button', { type: 'button', dataset: { anio: a }, 'aria-label': `Ir a ${a}`, onclick: () => irAnio(a) }, a)));
  anios.hidden = false;
  marcarAnio();
}
function irAnio(a) {
  const s = lista.querySelector(`[data-anio="${a}"]:not(.vacio)`);
  if (s) s.scrollIntoView({ behavior: reducir() ? 'auto' : 'smooth', block: 'start' });
}
function marcarAnio() {
  if (anios.hidden) return;
  const caja = contenido.getBoundingClientRect(), arriba = caja.top + caja.height * 0.35;   // el año de lo que ocupa la vista
  let actual = null;
  for (const s of lista.querySelectorAll('[data-anio]')) { if (s.getBoundingClientRect().bottom > arriba) { actual = s.dataset.anio; break; } }
  anios.querySelectorAll('button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.anio === actual)));
}
contenido.addEventListener('scroll', () => { cancelAnimationFrame(marcarAnio.r); marcarAnio.r = requestAnimationFrame(marcarAnio); }, { passive: true });

// Ir a un día dentro de la biblioteca: se carga su mes y se baja hasta ese día (o el más cercano de ese mes)
async function irADia(valor) {
  if (!valor) return;
  const veniaDeVideos = E.tipo === 'videos';
  if (veniaDeVideos) ponerTipo('todo');   // la línea de tiempo completa: con «Vídeos» solo habría la primera página
  if (veniaDeVideos || E.vista?.tipo !== 'biblioteca' || !E.vista.filtro) await mostrar({ tipo: 'biblioteca' }, veniaDeVideos && E.vista?.tipo === 'biblioteca');
  const mes = valor.slice(0, 7);
  let s = lista.querySelector(`[data-mes="${mes}"]`);
  if (!s) {
    const mesesHay = [...lista.querySelectorAll('[data-mes]')].map((x) => x.dataset.mes);
    const cerca = mesesHay.find((m) => m <= mes) || mesesHay[mesesHay.length - 1];
    if (!cerca) return;
    aviso(`No hay fotos de ${fMes.format(new Date(`${mes}-01T00:00:00Z`))} de ${mes.slice(0, 4)}: te llevo a lo más cercano.`);
    s = lista.querySelector(`[data-mes="${cerca}"]`);
  }
  if (s.classList.contains('hueco-mes')) { E.observador?.unobserve(s); s = await cargarMes(s, E.vista.filtro, E.carga) || s; }
  const dias = [...s.querySelectorAll('.dia')];
  const d = dias.find((x) => x.dataset.dia <= valor) || dias[dias.length - 1];
  if (d && d.dataset.dia !== valor && s.dataset.mes === mes) aviso('Ese día no hay fotos: te llevo al día más cercano.');
  (d || s).scrollIntoView({ behavior: reducir() ? 'auto' : 'smooth', block: 'center' });
  if (d) { d.animate([{ background: 'rgba(47,107,255,.28)' }, { background: 'transparent' }], { duration: 1800, easing: 'ease-out' }); }
}

// ---------- vistas ----------
// v: { tipo: 'biblioteca'|'albumes'|'album'|'personas'|'persona'|'lugares'|'lugar'|'categorias'|'contenido'|'fecha', … }
async function mostrar(v, sinPila) {
  // las secciones del lateral empiezan de cero; lo demás (un álbum, una persona, una búsqueda) se puede «Volver»
  if (!sinPila && E.vista) {
    if (['biblioteca', 'albumes', 'personas', 'lugares', 'categorias'].includes(v.tipo)) E.pila = []; else E.pila.push(E.vista);
  }
  E.vista = v;
  E.fondoFijo = false;
  if (!E.deBusqueda) $('#busca').value = '';   // lo escrito solo se queda mientras se ve lo que se buscó
  E.deBusqueda = false;
  const raiz = { biblioteca: 'biblioteca', album: 'albumes', albumes: 'albumes', persona: 'personas', personas: 'personas', lugar: 'lugares', lugares: 'lugares', categorias: 'categorias' }[v.tipo];
  document.querySelectorAll('.sec').forEach((b) => (b.dataset.vista === raiz ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  if (v.fondo) { E.fondoFijo = true; ponerFondo(miniatura(v.fondo, 'preview')); }
  switch (v.tipo) {
    case 'biblioteca':
      if (E.tipo === 'videos') return resultados({ titulo: 'Tus <span>vídeos</span>', sub: 'Del más reciente al más antiguo.', pedir: porMetadatos({}), agrupar: true });
      v.filtro = { visibility: 'timeline' };
      return lineaDeTiempo(v.filtro, E.tipo === 'fotos' ? 'Tus <span>fotos</span>' : 'Tus <span>recuerdos</span>', E.resumen || '');
    case 'album':
      v.filtro = { albumId: v.id };
      return lineaDeTiempo(v.filtro, esc(v.nombre), v.sub);
    case 'persona':
      v.filtro = { personId: v.id, visibility: 'timeline' };
      return lineaDeTiempo(v.filtro, esc(v.nombre || 'Sin nombre'), 'Todas las fotos en las que aparece.');
    case 'lugar':
      return resultados({ titulo: esc(v.ciudad), sub: 'Fotos y vídeos hechos aquí.', pedir: porMetadatos({ city: v.ciudad }), agrupar: true });
    case 'fecha':
      return resultados({ titulo: esc(v.etiqueta), sub: 'Fotos y vídeos de esas fechas.', pedir: porMetadatos({ takenAfter: v.desde, takenBefore: v.hasta }), agrupar: true });
    case 'contenido':
      return resultados({ titulo: `«${esc(v.texto)}»`, sub: v.sub || 'Las que más se parecen, primero.', pedir: porContenido(v.consulta), agrupar: false, porPagina: true });
    case 'albumes': return vistaAlbumes();
    case 'personas': return vistaPersonas();
    case 'lugares': return vistaLugares();
    case 'categorias': return vistaCategorias();
    default: return null;
  }
}
function volver() { const v = E.pila.pop(); if (v) mostrar(v, true); }
function esc(t) { return String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }

function tarjeta({ img, titulo, sub, onclick, i }) {
  const im = img ? h('img', { alt: '', loading: 'lazy', src: img }) : null;
  im?.addEventListener('load', () => im.classList.add('lista'), { once: true });
  return h('button', { type: 'button', class: 'tarjeta', style: `animation-delay:${Math.min(i, 12) * 45}ms`, onclick }, im,
    h('div', { class: 'pie' }, h('b', {}, titulo), sub ? h('small', {}, sub) : null));
}

async function vistaAlbumes() {
  limpiar(); const mio = E.carga;
  pintarCabeza('Tus <span>álbumes</span>', 'Los álbumes que has creado en el iPhone o en tu nube.');
  cargando.hidden = false;
  let al;
  try { al = await api('albums'); } catch (e) { if (mio === E.carga) fallo(e, () => mostrar(E.vista, true)); return; }
  if (mio !== E.carga) return;
  cargando.hidden = true;
  if (!al.length) return vacio('Aún no tienes álbumes', 'Crea uno en la app del iPhone y aparecerá aquí.');
  al.sort((a, b) => String(b.endDate || '').localeCompare(String(a.endDate || '')));
  lista.append(h('div', { class: 'tarjetas' }, al.map((a, i) => tarjeta({
    i, img: a.albumThumbnailAssetId ? miniatura(a.albumThumbnailAssetId, 'preview') : null, titulo: a.albumName || 'Sin título',
    sub: [plural(a.assetCount || 0, 'elemento', 'elementos'), a.startDate ? fCorta.format(new Date(a.startDate)) : null].filter(Boolean).join(' · '),
    onclick: () => mostrar({ tipo: 'album', id: a.id, nombre: a.albumName || 'Sin título', sub: plural(a.assetCount || 0, 'elemento', 'elementos'), fondo: a.albumThumbnailAssetId }),
  }))));
}

async function cargarPersonas() {
  if (!E.personas) { const r = await api(`people?${qs({ withHidden: false, size: 500 })}`); E.personas = r.people || []; }
  return E.personas;
}
async function vistaPersonas() {
  limpiar(); const mio = E.carga;
  pintarCabeza('<span>Personas</span>', 'Tu nube reconoce las caras sola. Ponles nombre para buscarlas escribiéndolo.');
  cargando.hidden = false;
  let ps;
  try { E.personas = null; ps = await cargarPersonas(); } catch (e) { if (mio === E.carga) fallo(e, () => mostrar(E.vista, true)); return; }
  if (mio !== E.carga) return;
  cargando.hidden = true;
  if (!ps.length) return vacio('Aún no hay caras reconocidas', 'Tu nube las va encontrando poco a poco al analizar las fotos (puede tardar unas horas la primera vez).');
  lista.append(h('div', { class: 'caras' }, ps.map((p, i) => {
    const nombre = h('b', { class: p.name ? '' : 'sin' }, p.name || 'Sin nombre');
    const caja = h('div', { class: 'cara cristal', style: `animation-delay:${Math.min(i, 16) * 35}ms` });
    const abrirP = () => mostrar({ tipo: 'persona', id: p.id, nombre: p.name });
    const nombrar = h('button', { type: 'button', class: 'nombrar', onclick: (ev) => {
      ev.stopPropagation();
      const campo = h('input', { value: p.name || '', 'aria-label': 'Nombre', maxlength: 80 });
      const guardar = async () => {
        const n = campo.value.trim();
        if (n === (p.name || '')) { campo.replaceWith(nombre); return; }
        try { await api(`people/${p.id}`, { name: n }, 'PUT'); p.name = n; nombre.textContent = n || 'Sin nombre'; nombre.className = n ? '' : 'sin'; aviso(n ? `Guardado: ${n}` : 'Nombre quitado'); } catch (e2) { aviso(e2.message); }
        campo.replaceWith(nombre);
      };
      campo.addEventListener('keydown', (k) => { if (k.key === 'Enter') campo.blur(); if (k.key === 'Escape') { campo.value = p.name || ''; campo.blur(); } });
      campo.addEventListener('blur', guardar, { once: true });
      nombre.replaceWith(campo); campo.focus(); campo.select();
    } }, p.name ? 'Cambiar nombre' : 'Poner nombre');
    caja.append(h('button', { type: 'button', class: 'foto', onclick: abrirP, 'aria-label': `Ver fotos de ${p.name || 'esta persona'}` }, h('img', { alt: '', loading: 'lazy', src: `/api/people/${p.id}/thumbnail` })), nombre, nombrar);
    return caja;
  })));
}

async function cargarCiudades() {
  if (!E.ciudades) E.ciudades = (await api('search/cities')) || [];
  return E.ciudades;
}
async function vistaLugares() {
  limpiar(); const mio = E.carga;
  pintarCabeza('<span>Lugares</span>', 'Donde hiciste las fotos (las que guardan la ubicación).');
  cargando.hidden = false;
  let cs;
  try { E.ciudades = null; cs = await cargarCiudades(); } catch (e) { if (mio === E.carga) fallo(e, () => mostrar(E.vista, true)); return; }
  if (mio !== E.carga) return;
  cargando.hidden = true;
  if (!cs.length) return vacio('Aún no hay lugares', 'Aparecerán cuando haya fotos con ubicación (el iPhone la guarda si la cámara tiene permiso).');
  cs.sort((a, b) => String(a.exifInfo?.city).localeCompare(String(b.exifInfo?.city), 'es'));
  lista.append(h('div', { class: 'tarjetas' }, cs.map((a, i) => tarjeta({
    i, img: miniatura(a.id, 'preview'), titulo: a.exifInfo?.city || 'Sin nombre', sub: [a.exifInfo?.state, pais(a.exifInfo?.country)].filter(Boolean).join(', '),
    onclick: () => mostrar({ tipo: 'lugar', ciudad: a.exifInfo?.city, fondo: a.id }),
  }))));
}

function vistaCategorias() {
  limpiar(); const mio = E.carga;
  pintarCabeza('<span>Categorías</span>', 'Tu nube mira qué sale en cada foto: elige una y verás las que más se parecen.');
  const caja = h('div', { class: 'tarjetas' });
  lista.append(caja);
  CATEGORIAS.forEach(([nombre, consulta], i) => {
    const t = tarjeta({ i, img: null, titulo: nombre, sub: 'Por lo que sale en la foto', onclick: () => mostrar({ tipo: 'contenido', texto: nombre, consulta, fondo: t.dataset.portada || null }) });
    caja.append(t);
  });
  // portadas de una en una (cada una es una búsqueda por contenido)
  (async () => {
    for (const t of caja.children) {
      if (mio !== E.carga) return;
      const consulta = CATEGORIAS[[...caja.children].indexOf(t)][1];
      try {
        const r = await api('search/smart', { query: consulta, size: 1, page: 1 });
        const a = r.assets?.items?.[0];
        if (a && mio === E.carga) {
          t.dataset.portada = a.id;
          const im = h('img', { alt: '', src: miniatura(a.id, 'preview') });
          im.addEventListener('load', () => im.classList.add('lista'), { once: true });
          t.prepend(im);
        }
      } catch { return; }
    }
  })();
}

// ---------- buscador ----------
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
// Fechas escritas a mano: «2023», «agosto 2023», «14 de agosto de 2023», «14/08/2023», «2023-08-14», «hoy», «ayer»
function leerFecha(texto) {
  const t = sinTildes(texto).replace(/\s+de\s+/g, ' ').replace(/\s+del\s+/g, ' ');
  const hoy = new Date();
  const rango = (a, m, d) => {
    const desde = d ? new Date(a, m, d) : m != null ? new Date(a, m, 1) : new Date(a, 0, 1);
    const hasta = d ? new Date(a, m, d + 1) : m != null ? new Date(a, m + 1, 1) : new Date(a + 1, 0, 1);
    const etiqueta = d ? mayus(fLarga.format(new Date(Date.UTC(a, m, d)))) : m != null ? `${mayus(MESES[m])} de ${a}` : `Año ${a}`;
    return { desde: desde.toISOString(), hasta: hasta.toISOString(), etiqueta };
  };
  const mesDe = (x) => MESES.findIndex((n) => n === x || (x.length >= 3 && n.startsWith(x)));
  let m;
  if (t === 'hoy') return rango(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  if (t === 'ayer') { const y = new Date(hoy - 864e5); return rango(y.getFullYear(), y.getMonth(), y.getDate()); }
  if ((m = /^(19|20)\d{2}$/.exec(t))) return rango(+t);
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t))) return rango(+m[1], m[2] - 1, +m[3]);
  if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(t))) return rango(m[3].length === 2 ? 2000 + +m[3] : +m[3], m[2] - 1, +m[1]);
  if ((m = /^(\d{1,2}) ([a-z]+)(?: (\d{4}))?$/.exec(t)) && mesDe(m[2]) >= 0) return rango(m[3] ? +m[3] : hoy.getFullYear(), mesDe(m[2]), +m[1]);
  if ((m = /^([a-z]+)(?: (\d{4}))?$/.exec(t)) && mesDe(m[1]) >= 0 && m[1].length >= 3) return rango(m[2] ? +m[2] : hoy.getFullYear(), mesDe(m[1]));
  return null;
}

const busca = $('#busca'), sug = $('#sugerencias');
let opciones = [], marcada = -1;
async function sugerir() {
  const texto = busca.value.trim();
  if (!texto) { cerrarSug(); return; }
  const n = sinTildes(texto);
  const [ps, cs] = await Promise.all([cargarPersonas().catch(() => []), cargarCiudades().catch(() => [])]);
  if (busca.value.trim() !== texto) return;
  opciones = [];
  const f = leerFecha(texto);
  if (f) opciones.push({ grupo: 'Fecha', icono: ICONOS.calendario, titulo: f.etiqueta, ir: () => mostrar({ tipo: 'fecha', ...f }) });
  ps.filter((p) => p.name && sinTildes(p.name).includes(n)).slice(0, 4)
    .forEach((p) => opciones.push({ grupo: 'Personas', img: `/api/people/${p.id}/thumbnail`, titulo: p.name, ir: () => mostrar({ tipo: 'persona', id: p.id, nombre: p.name }) }));
  cs.filter((a) => sinTildes(a.exifInfo?.city).includes(n) || [a.exifInfo?.country, pais(a.exifInfo?.country)].some((p) => sinTildes(p) === n)).slice(0, 4)
    .forEach((a) => opciones.push({ grupo: 'Lugares', icono: ICONOS.lugares, titulo: a.exifInfo.city, extra: pais(a.exifInfo.country), ir: () => mostrar({ tipo: 'lugar', ciudad: a.exifInfo.city, fondo: a.id }) }));
  CATEGORIAS.filter(([c]) => sinTildes(c).startsWith(n)).slice(0, 2)
    .forEach(([c, q]) => opciones.push({ grupo: 'Categorías', icono: ICONOS.categorias, titulo: c, ir: () => mostrar({ tipo: 'contenido', texto: c, consulta: q }) }));
  opciones.push({ grupo: 'Por lo que sale en la foto', icono: ICONOS.buscar, titulo: `Buscar «${texto}»`, ir: () => mostrar({ tipo: 'contenido', texto, consulta: aIngles(texto) }) });
  marcada = 0;
  pintarSug();
}
function pintarSug() {
  let grupo = null;
  sug.replaceChildren();
  opciones.forEach((o, i) => {
    if (o.grupo !== grupo) { grupo = o.grupo; sug.append(h('div', { class: 'sug-grupo' }, grupo)); }
    sug.append(h('button', { type: 'button', class: 'sug', role: 'option', 'aria-selected': String(i === marcada), onmousedown: (e) => { e.preventDefault(); elegir(i); } },
      o.img ? h('img', { class: 'mini', alt: '', src: o.img }) : h('span', { class: 'ic', html: o.icono }), h('span', {}, o.titulo), o.extra ? h('small', {}, o.extra) : null));
  });
  sug.hidden = false; busca.setAttribute('aria-expanded', 'true');
}
function cerrarSug() { sug.hidden = true; busca.setAttribute('aria-expanded', 'false'); opciones = []; marcada = -1; }
function elegir(i) { const o = opciones[i]; if (!o) return; cerrarSug(); busca.blur(); E.deBusqueda = true; o.ir(); }
busca.addEventListener('input', () => { opciones = []; clearTimeout(sugerir.t); sugerir.t = setTimeout(sugerir, 110); });
busca.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!opciones.length) return;
    e.preventDefault(); marcada = (marcada + (e.key === 'ArrowDown' ? 1 : -1) + opciones.length) % opciones.length; pintarSug();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    clearTimeout(sugerir.t);
    if (opciones.length) elegir(Math.max(0, marcada));
    else if (busca.value.trim()) sugerir().then(() => elegir(0));
  } else if (e.key === 'Escape') { busca.value = ''; cerrarSug(); busca.blur(); }
});
busca.addEventListener('blur', () => setTimeout(cerrarSug, 120));
busca.addEventListener('focus', () => { if (busca.value.trim()) sugerir(); });

// ---------- visor de una foto o vídeo ----------
const V = { lista: [], i: 0 };
const visor = $('#visor'), escena = $('#visorEscena'), ficha = $('#ficha');
function abrirVisor(id) {
  V.lista = [...lista.querySelectorAll('.celda')].map((c) => E.items.get(c.dataset.id)).filter(Boolean);
  V.i = Math.max(0, V.lista.findIndex((x) => x.id === id));
  V.origen = document.activeElement;
  visor.hidden = false;
  pintarVisor();
  $('#vCerrar').focus();
}
function cerrarVisor() {
  escena.querySelector('video')?.pause();
  visor.hidden = true; escena.replaceChildren(); ficha.replaceChildren();
  V.origen?.focus?.();
}
async function pintarVisor() {
  const it = V.lista[V.i];
  if (!it) return;
  $('#vAnterior').disabled = V.i === 0;
  $('#vSiguiente').disabled = V.i >= V.lista.length - 1;
  const previa = miniatura(it.id, 'preview');
  $('#visorFondo').style.backgroundImage = `url("${previa}")`;
  if (it.foto) {
    const img = h('img', { alt: `Foto del ${fLarga.format(it.fecha)}`, src: previa, draggable: 'false' });
    img.addEventListener('error', () => {   // sin vista previa (aún preparándose o el archivo no se puede leer)
      if (!img.isConnected) return;   // ya se pasó a otra foto
      img.remove();
      escena.replaceChildren(h('p', { class: 'sin-vista' }, 'No se puede mostrar esta foto todavía. Si es muy reciente, tu nube aún la está preparando.'));
    }, { once: true });
    escena.replaceChildren(img);
  } else {
    const v = h('video', { controls: true, autoplay: true, playsinline: true, preload: 'auto', poster: previa, src: `/api/assets/${it.id}/video/playback` });
    v.addEventListener('error', () => aviso('No se ha podido reproducir este vídeo. Si es muy reciente, tu nube aún lo está preparando.'), { once: true });
    escena.replaceChildren(v);
  }
  // la siguiente, ya pedida
  const sig = V.lista[V.i + 1];
  if (sig) new Image().src = miniatura(sig.id, 'preview');
  ficha.replaceChildren(h('h2', {}, mayus(fLarga.format(it.fecha))), h('div', { class: 'hora' }, `${fHora.format(it.fecha)} · ${it.foto ? 'Foto' : `Vídeo${it.dur ? ` de ${duracion(it.dur)}` : ''}`}`));
  const pedida = it.id;
  let a, albs;
  try { [a, albs] = await Promise.all([api(`assets/${it.id}`), api(`albums?${qs({ assetId: it.id })}`).catch(() => [])]); } catch { return; }
  if (V.lista[V.i]?.id !== pedida || visor.hidden) return;
  const x = a.exifInfo || {};
  const filas = [];
  const lugar = [x.city, x.state, pais(x.country)].filter(Boolean).join(', ');
  if (lugar && !x.city) filas.push(['Lugar', lugar]);
  else if (lugar) filas.push(['Lugar', h('button', { type: 'button', class: 'chip', style: 'padding-left:10px', onclick: () => { cerrarVisor(); mostrar({ tipo: 'lugar', ciudad: x.city, fondo: it.id }); } }, lugar)]);
  const gente = (a.people || []).filter((p) => p.name);
  if (gente.length) filas.push(['Personas', h('div', { class: 'chips' }, gente.map((p) => h('button', { type: 'button', class: 'chip', onclick: () => { cerrarVisor(); mostrar({ tipo: 'persona', id: p.id, nombre: p.name }); } }, h('img', { alt: '', src: `/api/people/${p.id}/thumbnail` }), p.name)))]);
  if (albs?.length) filas.push(['Álbumes', h('div', { class: 'chips' }, albs.map((al) => h('button', { type: 'button', class: 'chip', style: 'padding-left:10px', onclick: () => { cerrarVisor(); mostrar({ tipo: 'album', id: al.id, nombre: al.albumName, fondo: al.albumThumbnailAssetId }); } }, al.albumName)))]);
  const camara = [[x.make, x.model].filter(Boolean).join(' '), x.fNumber ? `f/${x.fNumber}` : null, x.exposureTime ? `${x.exposureTime} s` : null, x.iso ? `ISO ${x.iso}` : null].filter(Boolean).join(' · ');
  if (camara) filas.push(['Cámara', camara]);
  const tam = [x.exifImageWidth && x.exifImageHeight ? `${x.exifImageWidth} × ${x.exifImageHeight}` : null, x.fileSizeInByte ? `${(x.fileSizeInByte / 2 ** 20).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB` : null].filter(Boolean).join(' · ');
  if (tam) filas.push(['Tamaño', tam]);
  if (a.originalFileName) filas.push(['Archivo', a.originalFileName]);
  if (x.description) filas.push(['Descripción', x.description]);
  ficha.append(h('dl', {}, filas.map(([t, d]) => h('div', {}, h('dt', {}, t), h('dd', {}, d)))));
}
function mover(paso) {
  const n = V.i + paso;
  if (n < 0 || n >= V.lista.length) return;
  escena.querySelector('video')?.pause();
  V.i = n; pintarVisor();
}
$('#vAnterior').addEventListener('click', () => mover(-1));
$('#vSiguiente').addEventListener('click', () => mover(1));
$('#vCerrar').addEventListener('click', cerrarVisor);
lista.addEventListener('click', (e) => { const c = e.target.closest('.celda'); if (c) abrirVisor(c.dataset.id); });

document.addEventListener('keydown', (e) => {
  if (!visor.hidden) {
    if (e.key === 'Escape') cerrarVisor();
    else if (e.key === 'ArrowLeft') mover(-1);
    else if (e.key === 'ArrowRight') mover(1);
    else if (e.key === 'Tab') {   // el foco no sale del visor
      const f = [...visor.querySelectorAll('button:not([disabled]), video')];
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0]?.focus(); }
    }
    return;
  }
  if (e.key === '/' && document.activeElement !== busca && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) { e.preventDefault(); busca.focus(); }
  if (e.key === 'F11') { e.preventDefault(); window.ventanaFotos?.control('pantalla'); }
});

// ---------- arranque ----------
document.querySelectorAll('[data-icono]').forEach((el) => (el.innerHTML = ICONOS[el.dataset.icono]));
document.querySelectorAll('.sec').forEach((b) => b.addEventListener('click', () => mostrar({ tipo: b.dataset.vista })));
document.querySelectorAll('[data-control]').forEach((b) => b.addEventListener('click', () => window.ventanaFotos?.control(b.dataset.control)));
window.ventanaFotos?.onMax((max) => document.body.classList.toggle('maxi', max));
$('.barra').addEventListener('dblclick', (e) => { if (!e.target.closest('button, input, .buscador')) window.ventanaFotos?.control('maximizar'); });
function ponerTipo(tipo) {
  E.tipo = tipo;
  document.querySelectorAll('.tipos button').forEach((x) => x.setAttribute('aria-checked', String(x.dataset.tipo === tipo)));
}
document.querySelectorAll('.tipos button').forEach((b) => b.addEventListener('click', () => {
  if (E.tipo === b.dataset.tipo) return;
  ponerTipo(b.dataset.tipo);
  if (E.vista && !['albumes', 'personas', 'lugares', 'categorias'].includes(E.vista.tipo)) mostrar(E.vista, true);
}));
$('#dia').max = new Date().toISOString().slice(0, 10);
$('#dia').addEventListener('change', (e) => irADia(e.target.value));

async function resumen() {
  try {
    const [f, v] = await Promise.all([api('search/statistics', { type: 'IMAGE' }), api('search/statistics', { type: 'VIDEO' })]);
    E.resumen = `${plural(f.total, 'foto', 'fotos')} y ${plural(v.total, 'vídeo', 'vídeos')}, de la más reciente a la más antigua.`;
    $('#cuentaTotal').replaceChildren(h('b', {}, plural(f.total, 'foto', 'fotos')), h('br'), h('b', {}, plural(v.total, 'vídeo', 'vídeos')), h('br'), 'en tu nube, en casa');
    if (E.vista?.tipo === 'biblioteca' && E.tipo !== 'videos') cabeza.querySelector('p')?.replaceChildren(E.resumen);
    // mientras el iPhone sube, la nube cambia con el visor abierto: si ha entrado algo, se repinta lo que se está
    // viendo (sin mover a quien está mirando más abajo ni con una foto abierta)
    const total = f.total + v.total;
    if (E.total != null && total !== E.total && $('#visor').hidden && E.vista) {
      if (E.vista.tipo === 'albumes' || (['biblioteca', 'album'].includes(E.vista.tipo) && contenido.scrollTop < 200)) mostrar(E.vista, true);
    }
    E.total = total;
  } catch { /* sin cifras */ }
}
fondoVivo();
resumen();
setInterval(() => { if (!document.hidden) resumen(); }, 20000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) resumen(); });
window.addEventListener('focus', resumen);
mostrar({ tipo: 'biblioteca' });
