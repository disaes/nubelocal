// Lo poco que hace falta en el navegador: llaves de acceso (WebAuthn), copiar e imprimir.
(() => {
  const csrf = document.querySelector('meta[name=csrf]')?.content || '';
  const aB = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
  const aS = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const post = async (ruta, datos) => {
    const r = await fetch(ruta, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'x-csrf': csrf }, body: JSON.stringify(datos || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || `Error ${r.status}`);
    return j;
  };
  const nombreEquipo = () => {
    const u = navigator.userAgent;
    if (/iPhone/.test(u)) return 'iPhone'; if (/iPad/.test(u)) return 'iPad';
    if (/Android/.test(u)) return 'Android'; if (/Mac OS X/.test(u)) return 'Mac';
    if (/Windows/.test(u)) return 'Windows'; return 'Este dispositivo';
  };
  const credJSON = (c) => ({
    id: c.id, rawId: aS(c.rawId), type: c.type,
    response: {
      clientDataJSON: aS(c.response.clientDataJSON),
      ...(c.response.attestationObject ? { attestationObject: aS(c.response.attestationObject), transports: c.response.getTransports?.() || [] } : {}),
      ...(c.response.authenticatorData ? { authenticatorData: aS(c.response.authenticatorData), signature: aS(c.response.signature), userHandle: c.response.userHandle ? aS(c.response.userHandle) : null } : {}),
    },
  });
  const fallo = (boton, e) => {
    const p = boton.parentElement.querySelector('[data-llave-error]');
    const texto = e.name === 'NotAllowedError' ? 'Cancelado o sin respuesta. Vuelve a intentarlo.'
      : e.name === 'InvalidStateError' ? 'Este dispositivo ya tiene una llave de esta nube.' : e.message;
    if (p) { p.textContent = texto; p.hidden = false; }
    boton.disabled = false;
  };

  document.querySelectorAll('[data-llave]').forEach((b) => {
    if (!window.PublicKeyCredential || !window.isSecureContext) {
      b.disabled = true;
      const p = b.parentElement.querySelector('[data-llave-error]');
      if (p) { p.textContent = 'Este navegador o esta dirección no admiten llaves de acceso. Entra por tu dirección segura (https).'; p.hidden = false; }
      return;
    }
    b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        if (b.dataset.llave === 'crear') {
          const o = await post('/puerta/llave/opciones-crear');
          o.challenge = aB(o.challenge); o.user.id = aB(o.user.id);
          o.excludeCredentials = (o.excludeCredentials || []).map((c) => ({ ...c, id: aB(c.id) }));
          const c = await navigator.credentials.create({ publicKey: o });
          const r = await post('/puerta/llave/crear', { credencial: credJSON(c), nombre: nombreEquipo() });
          location.href = r.ir;
        } else {
          const o = await post('/puerta/llave/opciones-entrar');
          o.challenge = aB(o.challenge);
          o.allowCredentials = (o.allowCredentials || []).map((c) => ({ ...c, id: aB(c.id) }));
          const c = await navigator.credentials.get({ publicKey: o });
          const r = await post('/puerta/llave/entrar', { credencial: credJSON(c) });
          location.href = r.ir;
        }
      } catch (e) { fallo(b, e); }
    });
  });
  document.querySelectorAll('[data-copiar]').forEach((b) => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.copiar); b.textContent = 'Copiado'; } catch { /* sin portapapeles */ }
  }));
  document.querySelectorAll('[data-imprimir]').forEach((b) => b.addEventListener('click', () => print()));
})();
