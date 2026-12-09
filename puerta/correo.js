// Envío de los códigos por correo con SMTP (sin dependencias). Vale para el remitente de NubeLocal (servicio de
// envío con plan gratis) o para el correo del propio cliente. Puerto 465 = TLS directo; 587/25 = STARTTLS.
const net = require('net');
const tls = require('tls');
const crypto = require('crypto');

function lector(sock) {
  let buf = '', pendiente = null, error = null;
  const intentar = () => {
    if (!pendiente) return;
    if (error) { const p = pendiente; pendiente = null; p.reject(error); return; }
    const lineas = buf.split('\r\n');
    for (let i = 0; i < lineas.length - 1; i++) {
      if (/^\d{3} /.test(lineas[i])) {
        const texto = lineas.slice(0, i + 1).join('\n');
        buf = lineas.slice(i + 1).join('\r\n');
        const p = pendiente; pendiente = null;
        p.resolve({ codigo: Number(lineas[i].slice(0, 3)), texto });
        return;
      }
    }
  };
  const alDato = (d) => { buf += d.toString('utf8'); intentar(); };
  const alError = (e) => { error = e; intentar(); };
  const alCerrar = () => { error = error || new Error('El servidor de correo cerró la conexión'); intentar(); };
  sock.on('data', alDato).on('error', alError).on('close', alCerrar);
  return {
    leer: () => new Promise((resolve, reject) => { pendiente = { resolve, reject }; intentar(); }),
    soltar: () => sock.off('data', alDato).off('error', alError).off('close', alCerrar),
  };
}

const cabecera = (t) => `=?UTF-8?B?${Buffer.from(t).toString('base64')}?=`;
const base64Lineas = (t) => Buffer.from(t).toString('base64').replace(/.{76}/g, '$&\r\n');
const direccion = (d) => String(d).replace(/[\r\n<>]/g, '').trim();

function mensaje({ de, nombreDe, para, asunto, texto, html }) {
  const limite = `nl-${crypto.randomBytes(9).toString('hex')}`;
  const dominio = direccion(de).split('@')[1] || 'nubelocal';
  return [
    `From: ${cabecera(nombreDe)} <${direccion(de)}>`,
    `To: <${direccion(para)}>`,
    `Subject: ${cabecera(asunto)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomBytes(12).toString('hex')}@${dominio}>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${limite}"`,
    '',
    `--${limite}`, 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', base64Lineas(texto),
    `--${limite}`, 'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: base64', '', base64Lineas(html),
    `--${limite}--`, '',
  ].join('\r\n');
}

// cfg: {host, puerto, usuario, clave, remitente, nombre}. Lanza un Error con la respuesta literal del servidor.
async function enviar(cfg, { para, asunto, texto, html }) {
  const puerto = Number(cfg.puerto) || 587;
  const tiempo = 20000;
  const directo = cfg.tls === undefined ? puerto === 465 : !!cfg.tls;
  let sock = directo ? tls.connect({ host: cfg.host, port: puerto, servername: cfg.host }) : net.connect({ host: cfg.host, port: puerto });
  sock.setTimeout(tiempo, () => sock.destroy(new Error('El servidor de correo no responde')));
  let l = lector(sock);
  const orden = async (linea, esperado) => {
    if (linea !== null) sock.write(`${linea}\r\n`);
    const r = await l.leer();
    if (!esperado.includes(r.codigo)) throw new Error(`SMTP: ${r.texto.split('\n').pop()}`);
    return r;
  };
  try {
    await orden(null, [220]);
    let ehlo = await orden('EHLO nubelocal', [250]);
    if (!directo) {
      if (!/STARTTLS/i.test(ehlo.texto)) throw new Error('El servidor de correo no ofrece conexión cifrada (STARTTLS)');
      await orden('STARTTLS', [220]);
      l.soltar();
      sock = tls.connect({ socket: sock, servername: cfg.host });
      await new Promise((ok, mal) => sock.once('secureConnect', ok).once('error', mal));
      sock.setTimeout(tiempo, () => sock.destroy(new Error('El servidor de correo no responde')));
      l = lector(sock);
      ehlo = await orden('EHLO nubelocal', [250]);
    }
    if (cfg.usuario) {
      const plano = Buffer.from(`\0${cfg.usuario}\0${cfg.clave}`).toString('base64');
      await orden(`AUTH PLAIN ${plano}`, [235]);
    }
    await orden(`MAIL FROM:<${direccion(cfg.remitente)}>`, [250]);
    await orden(`RCPT TO:<${direccion(para)}>`, [250, 251]);
    await orden('DATA', [354]);
    const cuerpo = mensaje({ de: cfg.remitente, nombreDe: cfg.nombre || 'NubeLocal', para, asunto, texto, html })
      .replace(/\r\n\./g, '\r\n..');
    await orden(`${cuerpo}\r\n.`, [250]);
    sock.write('QUIT\r\n');
  } finally {
    setTimeout(() => sock.destroy(), 500);
  }
}

module.exports = { enviar };
