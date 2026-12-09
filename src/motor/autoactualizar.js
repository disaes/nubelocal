// NubeLocal se actualiza solo (2026-12-03). Solo en Windows y con el programa instalado (no en desarrollo).
// 1. Cada 6 h mira <servidor>/ultima.json. Viene firmado con Ed25519 (scripts/publicar-version.js); aquí solo va la
//    clave pública: nadie puede colar un instalador sin la clave privada, aunque controle el servidor o la conexión.
// 2. Baja el instalador y comprueba su tamaño y su sha256 (los de ultima.json, que van firmados).
// 3. Guarda una copia del programa instalado y deja a un vigilante (PowerShell aparte, sin ventana) que cierra
//    NubeLocal, instala en silencio, arranca la versión nueva y espera a que confirme que arrancó
//    (marcarArranque). Si en 3 min no lo hace, restaura la copia y arranca la de antes: nunca se queda sin programa.
// 4. Al volver, el aviso: «NubeLocal se ha actualizado a X» o «No se pudo actualizar; sigues en la versión buena».
// Si la versión nueva trae otro Immich, lo sube actualizar.js después, con su copia y su vuelta atrás.
// Mac: el .dmg no se puede instalar solo; se avisa de que hay versión nueva.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const c = require('./comun');
const { comparar } = require('./versiones');

const PUBLICA = crypto.createPublicKey(`-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAm6ga5gyQcjgUgo4k8hPcvCYNbQgg+VgaRmBSZKj0yFA=
-----END PUBLIC KEY-----`);
const ESPERA_ARRANQUE = Number(process.env.NUBE_ESPERA_ARRANQUE) || 180;   // segundos que el vigilante espera a que la versión nueva diga «he arrancado»

let cfg = null;   // { datos, version, exe, plataforma, empaquetado, avisar }
function iniciar(opciones) { cfg = opciones; }
const base = () => (process.env.NUBE_ACTUALIZACIONES || c.marca.actualizaciones || '').replace(/\/?$/, '/');
const carpeta = () => path.join(cfg.datos, 'actualizacion');
const marcaArranque = (version) => path.join(carpeta(), `arranco-${version}.ok`);

// ---------- 1. ¿hay versión nueva? ----------
async function bajarTexto(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(30000), cache: 'no-store' });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.text();
}

// Comprueba la firma y devuelve lo que dice ultima.json (o lanza un error)
function leerManifiesto(texto) {
  const { datos, firma } = JSON.parse(texto);
  if (typeof datos !== 'string' || typeof firma !== 'string') throw new Error('ultima.json sin datos o sin firma');
  if (!crypto.verify(null, Buffer.from(datos, 'utf8'), PUBLICA, Buffer.from(firma, 'base64url'))) throw new Error('ultima.json con la firma mal: no se usa');
  const m = JSON.parse(Buffer.from(datos, 'base64url').toString('utf8'));
  if (m.producto !== c.marca.id || !/^\d+\.\d+\.\d+$/.test(String(m.version))) throw new Error('ultima.json no es de este programa');
  return m;
}

async function buscar() {
  if (!base() || base() === '/') return null;
  const m = leerManifiesto(await bajarTexto(`${base()}ultima.json`));
  return comparar(m.version, cfg.version) > 0 ? m : null;
}

// ---------- 2. bajar y comprobar el instalador ----------
async function bajarInstalador(m) {
  const w = m.win;
  if (!w || !/^[A-Za-z0-9._-]+\.exe$/.test(w.archivo) || !/^[0-9a-f]{64}$/.test(w.sha256)) throw new Error('ultima.json sin instalador de Windows');
  fs.mkdirSync(carpeta(), { recursive: true });
  const destino = path.join(carpeta(), w.archivo);
  const huella = (ruta) => crypto.createHash('sha256').update(fs.readFileSync(ruta)).digest('hex');
  if (fs.existsSync(destino) && fs.statSync(destino).size === w.tamano && huella(destino) === w.sha256) return destino;
  const r = await fetch(`${base()}${encodeURIComponent(w.archivo)}`, { signal: AbortSignal.timeout(30 * 60000) });
  if (!r.ok) throw new Error(`instalador: ${r.status}`);
  const parcial = `${destino}.parcial`;
  fs.writeFileSync(parcial, Buffer.from(await r.arrayBuffer()));
  const tam = fs.statSync(parcial).size;
  const h = huella(parcial);
  if (tam !== w.tamano || h !== w.sha256) { fs.rmSync(parcial, { force: true }); throw new Error(`el instalador bajado no coincide con el firmado (${tam} bytes, ${h.slice(0, 12)}…)`); }
  fs.renameSync(parcial, destino);
  return destino;
}

// ---------- 3. instalar con red de seguridad ----------
const VIGILANTE = `param([int]$Padre, [string]$Instalador, [string]$Exe, [string]$Anterior, [string]$Programa, [string]$Version, [string]$Marca, [string]$Resultado, [string]$Registro, [int]$Espera, [string]$Entorno = '')
$ErrorActionPreference = 'Continue'
# las variables NUBE_* de NubeLocal (WMI no las hereda): las usa el programa al arrancarlo
if ($Entorno) { ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Entorno)) | ConvertFrom-Json).PSObject.Properties | ForEach-Object { [Environment]::SetEnvironmentVariable($_.Name, [string]$_.Value, 'Process') } }
function Apuntar($t) { Add-Content -LiteralPath $Registro -Value ("{0} vigilante: {1}" -f (Get-Date -Format o), $t) -Encoding UTF8 }
function CerrarPrograma { Get-Process | Where-Object { $_.Path -and ($_.Path -ieq $Exe) } | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep 2 }
Apuntar "esperando a que se cierre NubeLocal ($Padre)"
Wait-Process -Id $Padre -Timeout 60 -ErrorAction SilentlyContinue
CerrarPrograma
$p = Start-Process -FilePath $Instalador -ArgumentList '/S' -PassThru -Wait
$ver = ''
try { $ver = (Get-Item -LiteralPath $Exe).VersionInfo.ProductVersion } catch { }
Apuntar "instalador terminó con $($p.ExitCode); versión instalada '$ver'"
$ok = $false
if ($p.ExitCode -eq 0 -and ($ver -eq $Version -or $ver -like "$Version.*")) {
  Start-Process -FilePath $Exe -ArgumentList '--servicio'
  for ($i = 0; $i -lt $Espera; $i += 2) { if (Test-Path -LiteralPath $Marca) { $ok = $true; break }; Start-Sleep 2 }
}
if ($ok) { Set-Content -LiteralPath $Resultado -Value 'ok' -Encoding UTF8; Apuntar 'versión nueva en marcha'; exit 0 }
Apuntar 'la versión nueva no ha arrancado: se restaura la anterior'
CerrarPrograma
robocopy $Anterior $Programa /MIR /R:2 /W:2 /NFL /NDL /NJH /NJS /NP | Out-Null
Apuntar "restaurada (robocopy $LASTEXITCODE)"
Set-Content -LiteralPath $Resultado -Value ("vuelta-atras:instalador $($p.ExitCode), versión '$ver'") -Encoding UTF8
Start-Process -FilePath $Exe -ArgumentList '--servicio'
`;

async function instalar(m, instalador) {
  const programa = path.dirname(cfg.exe);
  const anterior = path.join(carpeta(), 'anterior');
  // copia del programa que funciona (para volver a él si la versión nueva no arranca)
  const r = spawnSync('robocopy', [programa, anterior, '/MIR', '/R:2', '/W:2', '/NFL', '/NDL', '/NJH', '/NJS', '/NP'], { windowsHide: true });
  if (r.status === null || r.status >= 8 || !fs.existsSync(path.join(anterior, path.basename(cfg.exe)))) throw new Error(`no se pudo guardar la copia del programa (robocopy ${r.status})`);
  const vigilante = path.join(carpeta(), 'vigilante.ps1');
  fs.writeFileSync(vigilante, `﻿${VIGILANTE}`, 'utf8');
  const resultado = path.join(carpeta(), 'resultado.txt');
  fs.rmSync(resultado, { force: true });
  fs.rmSync(marcaArranque(m.version), { force: true });
  c.guardarEstado({ actualizandoPrograma: { de: cfg.version, a: m.version, immich: m.immich || null, cuando: new Date().toISOString() } });
  c.log('autoactualizar: instalando', cfg.version, '→', m.version);
  const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', vigilante,
    '-Padre', String(process.pid), '-Instalador', instalador, '-Exe', cfg.exe, '-Anterior', anterior, '-Programa', programa,
    '-Version', m.version, '-Marca', marcaArranque(m.version), '-Resultado', resultado, '-Registro', path.join(cfg.datos, 'registro.log'),
    '-Espera', String(ESPERA_ARRANQUE)];
  const nube = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^NUBE_/.test(k)));
  if (Object.keys(nube).length) args.push('-Entorno', Buffer.from(JSON.stringify(nube)).toString('base64'));
  try { lanzarSuelto(['powershell.exe', ...args]); } catch (e) { c.guardarEstado({ actualizandoPrograma: null }); throw e; }
  return { saliendo: true };
}

// El vigilante tiene que sobrevivir al cierre de NubeLocal. Con spawn no vale (probado el 2026-12-03): sin «detached»
// muere con el programa (job de libuv) y con «detached» PowerShell no llega a arrancar (sin consola). Se crea con WMI,
// que lo lanza fuera de cualquier job, oculto (ShowWindow 0).
function lanzarSuelto(linea) {
  const cmd = linea.map((a) => `"${String(a).replace(/"/g, '')}"`).join(' ');
  const ps = `$ProgressPreference = 'SilentlyContinue'
$si = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }
$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '${cmd.replace(/'/g, "''")}'; ProcessStartupInformation = $si }
"$($r.ReturnValue) $($r.ProcessId)"`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  const [codigo, pid] = String(r.stdout || '').trim().split(/\s+/);
  if (codigo !== '0') throw new Error(`no se pudo lanzar el vigilante (${codigo || r.error?.message || r.stderr})`);
  c.log('autoactualizar: vigilante en marcha, pid', pid);
}

// ---------- al arrancar: la versión nueva confirma que vive y se avisa del resultado ----------
function marcarArranque() {
  if (!cfg) return;
  const a = c.leerEstado().actualizandoPrograma;
  if (!a) return;
  if (a.a === cfg.version) {
    try { fs.mkdirSync(carpeta(), { recursive: true }); fs.writeFileSync(marcaArranque(cfg.version), new Date().toISOString()); } catch (e) { c.log('autoactualizar: sin marca de arranque', e.message); }
    c.guardarEstado({ actualizandoPrograma: null, programaFallido: null });
    cfg.avisar('ok', `${c.marca.producto} se ha actualizado a la versión ${cfg.version}.${a.immich ? ' Ahora se comprueba tu nube con la versión nueva.' : ''}`);
  } else if (a.de === cfg.version) {
    let motivo = '';
    try { motivo = fs.readFileSync(path.join(carpeta(), 'resultado.txt'), 'utf8').trim(); } catch { /* sin resultado: el vigilante no llegó a acabar */ }
    if (motivo === 'ok') return;   // aún arrancando la nueva (no debería pasar: el vigilante la ha arrancado ella)
    c.log('autoactualizar: volvió a', cfg.version, motivo);
    const previo = c.leerEstado().programaFallido;
    c.guardarEstado({ actualizandoPrograma: null, programaFallido: { version: a.a, intentos: previo?.version === a.a ? (previo.intentos || 0) + 1 : 1, cuando: Date.now() } });
    cfg.avisar('vuelta-atras', `No se pudo actualizar ${c.marca.producto} a la versión ${a.a}. Sigues en la ${cfg.version}, que funciona; se reintentará más adelante.`);
  }
}

// ---------- entrada: lo llama el modo servicio al arrancar y cada 6 h ----------
// puedeInstalar(): false mientras el cliente usa la ventana o la nube se está actualizando (se deja para luego)
let revisando = false;
async function revisar({ puedeInstalar = () => true } = {}) {
  if (!cfg || revisando) return { ok: true, nada: true };
  revisando = true;
  try {
    const m = await buscar();
    if (!m) return { ok: true, nada: true };
    const f = c.leerEstado().programaFallido;
    if (f?.version === m.version && (f.intentos >= 3 || Date.now() - f.cuando < 24 * 3600 * 1000)) { c.log(`autoactualizar: la ${m.version} falló hace poco; no se reintenta aún`); return { ok: false, error: `la ${m.version} falló hace poco` }; }
    if (cfg.plataforma !== 'win' || !cfg.empaquetado) {
      if (c.leerEstado().versionAvisada !== m.version) {
        c.guardarEstado({ versionAvisada: m.version });
        if (cfg.plataforma === 'mac') cfg.avisar('nueva', `Hay una versión nueva de ${c.marca.producto} (${m.version}). Descárgala desde el enlace de tu compra.`);
      }
      return { ok: true, nueva: m.version };
    }
    const instalador = await bajarInstalador(m);
    if (!puedeInstalar()) return { ok: true, pendiente: m.version };
    return await instalar(m, instalador);
  } catch (e) {
    c.log('autoactualizar:', e.message);
    return { ok: false, error: e.message };
  } finally { revisando = false; }
}

module.exports = { iniciar, revisar, marcarArranque, _prueba: { leerManifiesto, VIGILANTE } };
