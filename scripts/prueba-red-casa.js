// Prueba sin red ni administrador: el paso de administrador (tarea de la red de casa), el filtro del relé y el modo IPv6.
// Uso: node scripts/prueba-red-casa.js
process.env.NUBE_PRUEBA = '1';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const w = require('../src/motor/windows');

let fallos = 0;
const ok = (nombre, cond, extra = '') => { console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${extra ? ' · ' + extra : ''}`); if (!cond) fallos++; };
const TOPE = 14000;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nube-redcasa-'));

// PowerShell de verdad comprueba que el texto es válido (sin ejecutarlo)
function sintaxisPs(nombre, texto) {
  const f = path.join(tmp, nombre + '.ps1');
  fs.writeFileSync(f, texto, 'utf8');
  const orden = `$e=$null;[void][System.Management.Automation.Language.Parser]::ParseInput((Get-Content -Raw '${f}'),[ref]$null,[ref]$e); if($e){$e; exit 1}`;
  const r = spawnSync('powershell', ['-NoProfile', '-Command', orden], { encoding: 'utf8' });
  ok(`PowerShell válido: ${nombre}`, r.status === 0, r.status === 0 ? '' : (r.stdout || r.stderr).slice(0, 300));
}

// 1) script de administrador con la tarea
const script = w._scriptAdministrador({ puerto: 2283, necesitaWsl: false, soloWireguard: false, ipLan: '192.168.1.50', ipsAntes: ['192.168.1.40'] });
ok('el script crea la tarea', script.includes('Register-ScheduledTask') && script.includes('red de casa') && script.includes('-EncodedCommand'));
const b64 = Buffer.from(script, 'utf16le').toString('base64');
ok('cabe en la orden', b64.length < TOPE, `${b64.length} < ${TOPE}`);

// 2) la orden de la tarea, decodificada
const m = script.match(/-EncodedCommand ([A-Za-z0-9+/=]+)'/);
const interno = m ? Buffer.from(m[1], 'base64').toString('utf16le') : '';
ok('la tarea lleva el script codificado', !!m);
ok('el script de la tarea reapunta el portproxy', interno.includes('portproxy') && interno.includes('listenport=2283') && interno.includes('192.168.'));
ok('coincide con scriptRedCasa', interno === w._scriptRedCasa(2283));

// 3) sintaxis PowerShell
sintaxisPs('red-casa', w._scriptRedCasa(2283));
sintaxisPs('administrador', script);

// 4) filtro del relé
const paquete = (tipo, largo) => { const b = Buffer.alloc(largo); b[0] = tipo; return b; };
ok('basura se descarta', !w._aceptarPaquete(Buffer.from('hola'), true) && !w._aceptarPaquete(Buffer.alloc(40, 7), true));
ok('tipo 1 de 148 bytes, origen nuevo: pasa', w._aceptarPaquete(paquete(1, 148), false));
ok('tipo 4 de origen nuevo: no pasa', !w._aceptarPaquete(paquete(4, 100), false));
ok('tipo 4 de origen conocido: pasa', w._aceptarPaquete(paquete(4, 100), true));
ok('bytes 1-3 distintos de cero: no pasa', !w._aceptarPaquete(Object.assign(paquete(1, 148), { 2: 9 }), true));
ok('tipo 1 de otro tamaño, origen nuevo: no pasa', !w._aceptarPaquete(paquete(1, 100), false));

// 5) modo IPv6: abrirPuertoWg arranca el relé de verdad (pregunta la IP a la distro con wsl y abre el UDP 51820),
// y esta prueba no puede tocar ni wsl ni puertos reales: se salta.
(async () => {
  console.log('SALTADA modo ipv6 sin UPnP: no se puede aislar del relé (wsl + puerto UDP real)');
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* temporal */ }
  console.log(fallos ? `\n${fallos} FALLA(S)` : '\nTodo OK');
  process.exit(fallos ? 1 : 0);
})();
