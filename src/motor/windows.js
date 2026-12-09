// Windows: una distribución propia de WSL2 (Alpine) con Docker Engine (moby, Apache-2.0) dentro.
// Sin Docker Desktop: el cliente no necesita su licencia ni ve sus ventanas. Nada se mezcla con otras distros de WSL.
const { spawn, execFile } = require('child_process');
const dgram = require('dgram');
const fs = require('fs');
const os = require('os');
const path = require('path');
const c = require('./comun');
const acceso = require('./acceso');
const upnp = require('./upnp');

const { marca } = c;
const DISTRO = process.env.NUBE_DISTRO || marca.distro;           // la prueba usa otra distro para no tocar nada
const RAIZ = '/opt/nubelocal';                                      // dentro de la distro: compose, .env, bienvenida
const ENV_WSL = { ...process.env, WSL_UTF8: '1' };                  // wsl.exe habla UTF-16 si no

function ejecutar(exe, args, segundos = 120, opciones = {}) {
  return new Promise((resolve) => {
    let salida = '';
    const p = spawn(exe, args, { windowsHide: true, env: ENV_WSL, ...opciones });
    const t = setTimeout(() => { salida += `\n[sin terminar en ${segundos} s]`; p.kill(); }, segundos * 1000);
    p.stdout?.on('data', (d) => { salida += d; opciones.alDato?.(String(d)); });
    p.stderr?.on('data', (d) => { salida += d; opciones.alDato?.(String(d)); });
    p.on('error', (e) => { clearTimeout(t); resolve({ codigo: 127, salida: e.message }); });
    p.on('close', (codigo) => { clearTimeout(t); resolve({ codigo: codigo ?? 1, salida: salida.replace(/\0/g, '').trim() }); });
  });
}

const wsl = (args, s, o) => ejecutar('wsl.exe', args, s, o);
const enDistro = (orden, s = 120, o) => wsl(['-d', DISTRO, '-u', 'root', '-e', 'sh', '-c', orden], s, o);
const docker = (args, s = 120, o) => wsl(['-d', DISTRO, '-u', 'root', '-e', 'docker', ...args], s, o);
const compose = (args, s = 600, o) => docker(['compose', '--project-directory', RAIZ, '-f', `${RAIZ}/docker-compose.yml`, ...args], s, o);

function powershell(script, s = 60) {
  return ejecutar('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], s);
}

// C:\Users\Ana\Fotos → /mnt/c/Users/Ana/Fotos
const aLinux = (ruta) => `/mnt/${ruta[0].toLowerCase()}${ruta.slice(2).replace(/\\/g, '/')}`;
const comillas = (t) => `'${String(t).replace(/'/g, `'\\''`)}'`;

// Solo el motor vive aquí; la carpeta elegida por el usuario contiene la biblioteca.
function carpetaMotor() {
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  if (path.parse(local).root.toLowerCase() !== `${process.env.SystemDrive || 'C:'}\\`.toLowerCase()) {
    throw new Error('La carpeta local del usuario no está en el disco del sistema. No se instalará el motor en el disco de datos.');
  }
  return path.join(local, DISTRO);
}

function libreGB(ruta) {
  try { const s = fs.statfsSync(ruta); return Math.floor((s.bavail * s.bsize) / 2 ** 30); } catch { return null; }
}

// ---------- comprobación del equipo ----------
async function distroExiste() {
  const r = await wsl(['-l', '-q'], 30);
  return r.codigo === 0 && r.salida.split(/\r?\n/).map((l) => l.trim()).includes(DISTRO);
}

// Discos que se desconectan solos o que Windows no da por sanos (últimos 14 días). Una sola llamada a PowerShell.
// Devuelve { "F": { eventos: 63, salud: "Healthy" }, ... } y {} si falla o tarda más de 20 s (nunca bloquea la instalación).
const PS_DISCOS = `$r=@{}
try{
$ev=Get-WinEvent -FilterHashtable @{LogName='System';ProviderName='disk';Id=157,153,51,7;StartTime=(Get-Date).AddDays(-14)} -ErrorAction SilentlyContinue
$n=@{}
foreach($e in $ev){if($e.Message -match '(?:disco|disk|Harddisk)\\s*(\\d+)'){$k=[int]$Matches[1];$n[$k]=1+[int]$n[$k]}}
$malos=@{}
foreach($d in Get-PhysicalDisk -ErrorAction SilentlyContinue){if("$($d.HealthStatus)" -ne 'Healthy'){$malos[[int]$d.DeviceId]="$($d.HealthStatus)"}}
foreach($k in (@($n.Keys)+@($malos.Keys)|Sort-Object -Unique)){
$salud='Healthy';if($malos.ContainsKey($k)){$salud=$malos[$k]}
foreach($p in (Get-Partition -DiskNumber $k -ErrorAction SilentlyContinue|Where-Object DriveLetter)){$r["$($p.DriveLetter)"]=@{eventos=[int]$n[$k];salud=$salud}}
}
}catch{}
# letras que están en un disco de verdad (fuera quedan unidades virtuales, de red o de nube montada)
try{$r['_fisicas']=-join (Get-Partition -ErrorAction Stop|Where-Object DriveLetter|ForEach-Object{"$($_.DriveLetter)"})}catch{}
ConvertTo-Json $r -Compress`;
async function discosInestables() {
  try {
    const r = await powershell(PS_DISCOS, 20);
    const j = JSON.parse(r.salida.slice(r.salida.indexOf('{')));
    return j && typeof j === 'object' ? j : {};
  } catch { return {}; }
}

// ¿La carpeta está en un disco giratorio (HDD)? Si no se sabe, false.
async function discoGiratorio(carpeta) {
  try {
    const letra = String(carpeta || '')[0];
    if (!/^[A-Za-z]$/.test(letra)) return false;
    const r = await powershell(`$p=Get-Partition -DriveLetter ${letra} -ErrorAction SilentlyContinue; $d=Get-PhysicalDisk -ErrorAction SilentlyContinue | Where-Object { [int]$_.DeviceId -eq [int]$p.DiskNumber }; "$($d.MediaType)"`, 20);
    return r.salida.trim() === 'HDD';
  } catch { return false; }
}

async function comprobar() {
  const items = [];
  const build = Number(os.release().split('.')[2] || 0);
  items.push({ id: 'windows', titulo: 'Versión de Windows', ok: build >= 19041,
    detalle: build >= 19041 ? `Windows ${build >= 22000 ? 11 : 10} (compilación ${build})` : `Hace falta Windows 10 versión 2004 o posterior (tienes la compilación ${build}). Actualiza Windows y vuelve a intentarlo.` });

  // Architecture 12 = ARM64 (portátiles Snapdragon): ahí el programa va emulado y process.arch dice «x64»
  const v = await powershell('$cs=Get-CimInstance Win32_ComputerSystem; $p=Get-CimInstance Win32_Processor | Select -First 1; "$($cs.HypervisorPresent)|$($p.VirtualizationFirmwareEnabled)|$([math]::Round($cs.TotalPhysicalMemory/1GB))|$($p.Architecture)"', 40);
  const [hv, vf, ram, arq] = v.salida.trim().split('|');
  const virt = hv === 'True' || vf === 'True';
  if (!hv || !vf) {
    // sin WMI (PowerShell bloqueado por la empresa o roto) no se sabe: se sigue y, si falla, lo dirá la instalación
    c.log('comprobar: WMI sin respuesta', v.codigo, v.salida.slice(-300));
    items.push({ id: 'virtualizacion', titulo: 'Virtualización', ok: true, aviso: true, detalle: 'No he podido comprobarla: si la instalación se para, revisa que esté activada en la BIOS' });
  } else {
    items.push({ id: 'virtualizacion', titulo: 'Virtualización', ok: virt,
      detalle: virt ? 'Activada' : 'Está desactivada en la BIOS. Busca «Intel VT-x» o «AMD SVM» en la configuración de arranque y actívala.' });
  }
  const gb = Number(ram) || Math.round(os.totalmem() / 2 ** 30);
  items.push({ id: 'memoria', titulo: 'Memoria', ok: gb >= 4, aviso: gb < 8,
    detalle: gb >= 8 ? `${gb} GB` : gb >= 4 ? `${gb} GB: funcionará, pero irá más lento` : `${gb} GB: hacen falta al menos 4 GB` });
  // el motor (Alpine de x64 dentro de WSL) aún no tiene versión para ARM
  const arm = arq === '12' || process.arch === 'arm64';
  const x64 = process.arch === 'x64' && !arm;
  items.push({ id: 'arquitectura', titulo: 'Procesador', ok: x64,
    detalle: x64 ? '64 bits' : arm ? 'Los Windows con procesador ARM (Snapdragon) aún no son compatibles. Usa «Tu servidor privado» o un PC con Intel o AMD.' : 'Hace falta un procesador de 64 bits (x64)' });

  const ubicaciones = [];
  const malos = await discosInestables();
  // Discos por USB o extraíbles: si se desconectan o se quedan sin corriente, la nube se para (pasó en pruebas con un
  // Immich en F: el 2026-12-03). Se ofrecen, pero con aviso y detrás de los internos.
  const usb = new Set();
  const bus = await powershell("Get-Volume | ? DriveLetter | % { $p = Get-Partition -DriveLetter $_.DriveLetter -EA SilentlyContinue; $k = if ($p) { Get-Disk -Number $p.DiskNumber -EA SilentlyContinue }; \"v|$($_.DriveLetter)|$($_.DriveType)|$($k.BusType)\" }", 40);
  for (const l of bus.salida.split(/\r?\n/)) {
    const [clase, a, b, via] = l.trim().split('|');
    if (clase === 'v' && a && (/removable/i.test(b) || /^(usb|sd|mmc)$/i.test(via || ''))) usb.add(a.toUpperCase());
  }
  for (const letra of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    const raiz = `${letra}:\\`;
    if (!fs.existsSync(raiz)) continue;
    const libre = libreGB(raiz);
    if (libre === null || libre < 5) continue;
    // una unidad virtual (nube montada, subst, red…) no sirve para las fotos; si no se sabe, se deja pasar
    if (typeof malos._fisicas === 'string' && !malos._fisicas.toUpperCase().includes(letra)) continue;
    const esSistema = `${letra}:`.toLowerCase() === (process.env.SystemDrive || 'C:').toLowerCase();
    ubicaciones.push({ ruta: esSistema ? path.join(os.homedir(), 'Pictures', marca.producto) : `${letra}:\\${marca.producto}`,
      nombre: esSistema ? 'Este equipo (disco del sistema)' : usb.has(letra) ? `Disco externo ${letra}:` : `Disco ${letra}:`, libreGB: libre, recomendada: false, letra,
      externo: usb.has(letra), aviso: usb.has(letra) ? 'Disco por USB: si se desconecta o se queda sin corriente, tu nube se para. Mejor un disco interno.' : undefined });
    const m = malos[letra];
    if (m && (m.eventos >= 3 || (m.salud && m.salud !== 'Healthy'))) {
      const u = ubicaciones[ubicaciones.length - 1];
      u.inestable = true;
      u.motivo = m.eventos >= 3 ? `Este disco se ha desconectado ${m.eventos} veces en las últimas 2 semanas` : 'Windows dice que este disco no está sano';
    }
  }
  // los inestables van al final y nunca son la recomendada (si solo hay inestables, el primero, pero con aviso)
  // (revisión de Codex 2026-12-04: un interno con menos de 10 GB no puede tapar a un externo con sitio)
  const sinSitio = (u) => (u.libreGB < 10 ? 1 : 0);
  ubicaciones.sort((a, b) => (a.inestable ? 1 : 0) - (b.inestable ? 1 : 0) || sinSitio(a) - sinSitio(b) || (a.externo ? 1 : 0) - (b.externo ? 1 : 0) || b.libreGB - a.libreGB);
  if (ubicaciones[0]) {
    ubicaciones[0].recomendada = true;
    if (ubicaciones[0].inestable) ubicaciones[0].aviso = 'Todos los discos tienen problemas: no guardes ahí fotos que no puedas perder';
  }
  const inestables = ubicaciones.filter((u) => u.inestable).map((u) => `${u.letra}:`);
  items.push({ id: 'discos', titulo: 'Salud de los discos', ok: true, aviso: inestables.length > 0,
    detalle: inestables.length ? `${inestables.length === 1 ? `El disco ${inestables[0]} se desconecta solo` : `Los discos ${inestables.join(', ')} se desconectan solos`}: no guardes ahí las fotos` : 'Todos los discos funcionan bien' });
  const espacio = (ubicaciones[0]?.libreGB || 0) >= 30;
  // la nube ocupa unos 6 GB antes de la primera foto (motor + Immich + base de datos)
  const mas = ubicaciones[0]?.libreGB || 0;
  items.push({ id: 'espacio', titulo: 'Espacio libre', ok: mas >= 10, aviso: !espacio,
    detalle: mas >= 10 ? `${mas} GB libres en ${ubicaciones[0].nombre.replace(/^Este equipo \(disco del sistema\)$/, 'el disco del sistema')}` : `${mas} GB libres: hacen falta al menos 10 GB. Libera espacio o conecta un disco.` });
  return { ok: items.every((i) => i.ok), items, ubicaciones };
}

// ---------- pasos que piden administrador (una sola ventana de Windows) ----------
// Activa WSL si falta, abre la red de casa (para usar la nube en el wifi sin Tailscale) y deja pasar WireGuard (UDP;
// solo responde a quien tiene su llave). Devuelve {reinicio}. soloWireguard: instalaciones anteriores al acceso por WireGuard.
// El script va dentro de la orden (-EncodedCommand), no en un archivo: un .ps1 en la carpeta del usuario lo podría
// cambiar cualquier programa suyo justo antes de ejecutarse como administrador. El resultado vuelve por el código de
// salida (0 = hecho, 3010 = falta reiniciar), así el administrador tampoco escribe en carpetas del usuario.
const psTexto = (t) => `'${String(t).replace(/'/g, "''")}'`;
// 2: solo perfil Privado, red de casa (LocalSubnet) y portproxy en la IP de casa
// 3: + tarea «<producto> red de casa» que reapunta el portproxy si cambia la IP
const REDCASA_VERSION = 3;
// Script de la tarea programada: busca la IP de casa y deja el portproxy del puerto apuntando solo a ella.
// Corto a propósito (va codificado dentro del script de administrador, que se codifica otra vez).
function scriptRedCasa(puerto) {
  return [
    "$ErrorActionPreference='Continue'",
    "$g=Get-NetIPConfiguration|?{$_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' -and $_.InterfaceAlias -notmatch 'vEthernet|WSL|Hyper-V|VPN|Tailscale|ZeroTier|Hamachi|WireGuard|VirtualBox|VMware'}",
    "$i=@($g.IPv4Address.IPAddress|?{$_ -like '192.168.*' -or $_ -like '10.*'})[0]",
    'if(!$i){exit 0}',
    `$e=@(netsh interface portproxy show v4tov4|%{if($_ -match '^\\s*(\\S+)\\s+(\\d+)\\s+(\\S+)\\s+(\\d+)' -and $matches[2] -eq '${puerto}'){$matches[1]}})`,
    'if($e.Count -eq 1 -and $e[0] -eq $i){exit 0}',
    `foreach($a in $e){netsh interface portproxy delete v4tov4 listenport=${puerto} listenaddress=$a|Out-Null}`,
    `netsh interface portproxy add v4tov4 listenport=${puerto} listenaddress=$i connectport=${puerto} connectaddress=127.0.0.1|Out-Null`,
  ].join('\n');
}
function scriptAdministrador({ puerto, necesitaWsl, soloWireguard, ipLan, ipsAntes }) {
  const l = ["$ErrorActionPreference='Continue';$rb=0"];
  if (necesitaWsl) {
    l.push("foreach($f in 'VirtualMachinePlatform','Microsoft-Windows-Subsystem-Linux'){$x=Enable-WindowsOptionalFeature -Online -FeatureName $f -All -NoRestart;if($x.RestartNeeded){$rb=1}}",
      'wsl.exe --update --web-download|Out-Null');
  }
  if (!soloWireguard) {
    // se quitan las entradas de antes (0.0.0.0 de versiones anteriores, o la IP de casa que tuviera)
    for (const ip of new Set(['0.0.0.0', ...ipsAntes])) l.push(`netsh interface portproxy delete v4tov4 listenport=${puerto} listenaddress=${ip}|Out-Null`);
    l.push(`netsh interface portproxy add v4tov4 listenport=${puerto} listenaddress=${ipLan} connectport=${puerto} connectaddress=127.0.0.1|Out-Null`,
      `Remove-NetFirewallRule -DisplayName ${psTexto(marca.producto)} -EA SilentlyContinue`,
      // solo redes marcadas como privadas (casa) y solo equipos de esa misma red: nada en redes de dominio ni públicas
      `New-NetFirewallRule -DisplayName ${psTexto(marca.producto)} -Direction Inbound -Protocol TCP -LocalPort ${puerto} -RemoteAddress LocalSubnet -Action Allow -Profile Private|Out-Null`);
    // tarea de SYSTEM que reapunta el portproxy si el router le da otra IP al equipo (la orden va codificada, sin .ps1 en disco)
    const tarea = psTexto(`${marca.producto} red de casa`);
    const orden = Buffer.from(scriptRedCasa(puerto), 'utf16le').toString('base64');
    l.push(`$tn=${tarea}`,
      `$ac=New-ScheduledTaskAction -Execute 'powershell.exe' -Argument '-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -EncodedCommand ${orden}'`,
      "$tr=@((New-ScheduledTaskTrigger -AtStartup),(New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5)))",
      "$pr=New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest",
      "$st=New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2) -MultipleInstances IgnoreNew",
      'Unregister-ScheduledTask -TaskName $tn -Confirm:$false -EA SilentlyContinue',
      'Register-ScheduledTask -TaskName $tn -Action $ac -Trigger $tr -Principal $pr -Settings $st -Force|Out-Null');
  }
  // WireGuard llega desde internet por el router: privada o pública (Windows marca muchas wifis de casa como públicas),
  // nunca de dominio. Solo para este programa (el relé) y WireGuard descarta todo lo que no venga con su llave.
  l.push(`Remove-NetFirewallRule -DisplayName ${psTexto(`${marca.producto} WireGuard`)} -EA SilentlyContinue`,
    `New-NetFirewallRule -DisplayName ${psTexto(`${marca.producto} WireGuard`)} -Direction Inbound -Protocol UDP -LocalPort ${acceso.WG.puerto} -Program ${psTexto(c.lanzador.exe)} -Action Allow -Profile Private,Public|Out-Null`,
    'if($rb){exit 3010};exit 0');
  return l.join('\n');
}
async function pasoAdministrador(puerto, carpetaDatos, necesitaWsl, soloWireguard = false) {
  try { fs.unlinkSync(path.join(carpetaDatos, 'admin.ps1')); } catch { /* versiones anteriores lo dejaban aquí */ }
  const guardado = c.leerEstado();
  const ipLan = ipCasa() || '0.0.0.0';
  const script = scriptAdministrador({ puerto, necesitaWsl, soloWireguard, ipLan, ipsAntes: guardado.redCasaIp ? [guardado.redCasaIp] : [] });
  const codificado = Buffer.from(script, 'utf16le').toString('base64');
  // la línea de órdenes de Windows admite 32.767 caracteres (va dos veces: aquí y en la del administrador)
  if (codificado.length > 14000) return { ok: false, error: 'El paso de administrador no cabe en la orden.' };
  // Una sola petición de permiso (UAC) al cliente; espera a que termine.
  const r = await powershell(`try { $p = Start-Process powershell.exe -Verb RunAs -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-EncodedCommand','${codificado}'; $null = $p.Handle; $p.WaitForExit(); "codigo:$($p.ExitCode)" } catch { 'cancelado' }`, 30 * 60);
  if (r.salida.includes('cancelado')) return { ok: false, error: 'Hace falta tu permiso de administrador para continuar. Pulsa «Reintentar» y acepta la ventana de Windows.' };
  const codigo = Number((r.salida.match(/codigo:(-?\d+)/) || [])[1]);
  c.log('administrador:', r.salida.trim().slice(-200), 'red de casa en', ipLan);
  if (codigo !== 0 && codigo !== 3010) return { ok: false, error: 'El paso de administrador no terminó bien.' };
  if (!soloWireguard) c.guardarEstado({ redCasaIp: ipLan });
  return { ok: true, reinicio: codigo === 3010 };
}

// ---------- instalación ----------
// rootfs: Alpine minirootfs que viaja dentro del instalador (recursos/linux/alpine.tar)
function rutaRootfs(recursos) { return path.join(recursos, 'linux', 'alpine.tar'); }

// WSL copia a su red el MTU más bajo de los adaptadores de Windows (1280 con Tailscale para Windows u otra VPN): los
// paquetes cifrados del contenedor de Tailscale (1280 + 80 de cabeceras) no caben y el enlace público (Funnel) no
// contesta. Probado el 2026-12-07: con 1280 se corta al cifrar; con 1420 contesta desde fuera.
const MTU_WSL = 'm=$(cat /sys/class/net/eth0/mtu 2>/dev/null); [ -n "$m" ] && [ "$m" -lt 1360 ] && ip link set eth0 mtu 1420';

const ARRANQUE = `#!/bin/sh
# ${marca.producto}: arranca Docker Engine dentro de la distro y se queda vivo (mientras viva, WSL no la apaga)
${MTU_WSL}
if ! pidof dockerd >/dev/null 2>&1; then
  rm -f /var/run/docker.pid
  nohup dockerd >/var/log/dockerd.log 2>&1 &
fi
exec sleep 2147483647
`;

async function instalar({ carpeta, carpetaDatos, recursos, emitir, opciones = {} }) {
  const pasos = [
    { id: 'motor', titulo: 'Preparando Windows' },
    { id: 'espacio', titulo: 'Creando tu espacio privado' },
    { id: 'contenedores', titulo: 'Instalando el motor' },
    { id: 'immich', titulo: 'Descargando tu nube (unos 2 GB)' },
    { id: 'encender', titulo: 'Encendiendo tu nube' },
    { id: 'arranque', titulo: 'Arranque automático con Windows' },
  ];
  const estado = Object.fromEntries(pasos.map((p) => [p.id, { estado: 'pendiente', detalle: '' }]));
  let porcentaje = 0;
  const avisar = (id, est, detalle = '', pct, mensaje) => {
    if (id) estado[id] = { estado: est, detalle };
    if (pct !== undefined) porcentaje = pct;
    emitir({ pasos: pasos.map((p) => ({ ...p, ...estado[p.id] })), porcentaje, mensaje: mensaje || detalle });
  };
  const fallo = (id, error, tecnico = '') => { c.log('ERROR', id, error, tecnico.slice(-800)); avisar(id, 'error', error); return { ok: false, error }; };

  const guardado = c.leerEstado();
  carpeta = carpeta || guardado.carpeta;
  if (!carpeta) return { ok: false, error: 'No sé dónde guardar las fotos: vuelve a elegir la carpeta.' };
  const fotos = path.join(carpeta, 'Fotos');
  const importado = path.join(carpeta, 'Importado del iPhone');
  const sistema = path.join(carpetaMotor(), 'Sistema');
  for (const d of [fotos, importado, sistema]) fs.mkdirSync(d, { recursive: true });
  const puerto = guardado.puerto || await c.puertoLibre(marca.puerto);
  c.guardarEstado({ carpeta, puerto });
  c.log('instalar en', carpeta, 'puerto', puerto, 'distro', DISTRO);

  // 1) WSL + permisos (solo si falta algo)
  avisar('motor', 'activo', 'Comprobando las piezas de Windows', 3);
  const existe = await distroExiste();
  // «wsl --status» da 0 aunque WSL2 no pueda arrancar: se mira la Plataforma de máquina virtual y que el WSL
  // moderno (el que entiende --version) esté instalado
  const vmp = await powershell("(Get-CimInstance Win32_OptionalFeature | Where-Object Name -eq 'VirtualMachinePlatform').InstallState", 60);
  const wslOk = vmp.salida.trim() === '1' && (await wsl(['--version'], 30)).codigo === 0;
  c.log('WSL: plataforma', vmp.salida.trim(), 'listo', wslOk, 'distro existe', existe);
  if (!opciones.sinAdministrador && (!wslOk || guardado.redCasa !== REDCASA_VERSION)) {
    avisar('motor', 'activo', 'Windows te pedirá permiso una vez', 5);
    const a = await pasoAdministrador(puerto, carpetaDatos, !wslOk);
    if (!a.ok) return fallo('motor', a.error);
    c.guardarEstado({ redCasa: REDCASA_VERSION, cortafuegosWg: true });
    if (a.reinicio) {
      c.guardarEstado({ pendienteReinicio: true });
      avisar('motor', 'hecho', 'Falta reiniciar', 10);
      return { reinicio: true };
    }
  }
  avisar('motor', 'hecho', 'Listo', 10);

  // 2) distro propia
  avisar('espacio', 'activo', 'Creando el espacio donde vivirá tu nube', 12);
  if (!existe) {
    const r = await wsl(['--import', DISTRO, sistema, rutaRootfs(recursos), '--version', '2'], 600);
    if (r.codigo) {
      if (/HCS_E_HYPERV_NOT_INSTALLED|HCS_E_SERVICE_NOT_AVAILABLE|VirtualMachinePlatform|0x80370102|0x8004032d|virtualiza/i.test(r.salida)) {
        // la Plataforma de máquina virtual está activada pero falta el reinicio: pantalla de reinicio y se sigue solo
        c.log('WSL2 aún no arranca (falta reiniciar):', r.salida.slice(-300));
        c.guardarEstado({ pendienteReinicio: true });
        avisar('espacio', 'pendiente', 'Falta reiniciar');
        return { reinicio: true };
      }
      return fallo('espacio', 'No se pudo crear el espacio privado.', r.salida);
    }
  }
  await enDistro(`mkdir -p ${RAIZ}/bienvenida && printf '[boot]\\nsystemd=false\\n[automount]\\noptions = "metadata"\\n[interop]\\nappendWindowsPath=false\\n' > /etc/wsl.conf`, 60);
  avisar('espacio', 'hecho', 'Listo', 18);

  // 3) Docker Engine (paquetes de Alpine)
  avisar('contenedores', 'activo', 'Descargando el motor', 20);
  let r = await enDistro('command -v dockerd >/dev/null || (apk update && apk add --no-cache docker docker-cli-compose)', 900);
  if (r.codigo) return fallo('contenedores', 'No se pudo instalar el motor. ¿Tienes internet?', r.salida);
  // Redes propias de Docker (10.213.x): en WSL2 todas las distros comparten la red, y así no choca con otro Docker
  // (Docker Desktop) ni con la red interna de WSL (172.16-31.x)
  await escribirRuta('/etc/docker/daemon.json', JSON.stringify({ bip: '10.213.255.1/24',
    'default-address-pools': [{ base: '10.213.0.0/17', size: 24 }], 'log-driver': 'local' }, null, 1));
  await escribirRuta('/usr/local/bin/nubelocal-arranque', ARRANQUE);
  await enDistro('chmod +x /usr/local/bin/nubelocal-arranque', 30);
  arrancarServicio();
  const vivo = await c.esperar(async () => (await docker(['info', '--format', '{{.ServerVersion}}'], 20)).codigo === 0, 180, 3000);
  if (!vivo) return fallo('contenedores', 'El motor no arranca.', (await enDistro('tail -n 30 /var/log/dockerd.log', 20)).salida);
  avisar('contenedores', 'hecho', 'Listo', 25);

  // 4) Immich: compose + .env, y descarga de imágenes
  avisar('immich', 'activo', 'Preparando', 26);
  const equipo = guardado.equipo || c.nombreEquipo();
  c.guardarEstado({ equipo });
  const zona = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid';
  c.fijarImmichSiNueva(guardado);   // Immich fijado a la versión que trae este programa (versiones.js)
  await escribirCompose();
  acceso.migrar();
  await acceso.escribirArchivos(module.exports);   // acceso desde fuera: scripts del vigía y de Tailscale
  const hayEnv = (await enDistro(`test -f ${RAIZ}/.env`, 20)).codigo === 0;
  if (!hayEnv) await escribir('.env', c.env(zona));   // la contraseña de la base de datos no se cambia nunca
  await escribir('puerta.env', c.puertaEnv());          // la puerta: verificación en dos pasos
  await escribir('puerta/puerta.js', c.programaPuerta());
  let bajadas = 0;
  // un corte de red a mitad (o el registro de imágenes saturado) no para la instalación: se reintenta
  // hasta 3 veces y cada intento sigue donde iba el anterior
  const bajar = () => compose(['pull', 'immich-server', 'immich-machine-learning', 'redis', 'database', 'puerta'], 3600, {
    alDato: (t) => {
      bajadas += (t.match(/Pulled/g) || []).length;
      avisar('immich', 'activo', 'Descargando', Math.min(70, 28 + bajadas * 10));
    },
  });
  const saturado = (t) => /toomanyrequests|rate limit|429/i.test(t);
  r = await bajar();
  for (let intento = 2; r.codigo && intento <= 3; intento++) {
    c.log('descarga: reintento', intento, r.salida.slice(-300));
    // registro de imágenes saturado (2026-12-07: «toomanyrequests» de ghcr.io): esperar más que con un corte de red
    await new Promise((listo) => setTimeout(listo, saturado(r.salida) ? 60000 * intento : 10000));
    r = await bajar();
  }
  if (r.codigo) {
    return fallo('immich', saturado(r.salida)
      ? 'El servidor de descargas está saturado ahora mismo (no es tu internet). Espera un par de minutos y pulsa «Reintentar»: sigue donde lo dejó.'
      : 'No se pudo descargar tu nube. ¿Tienes internet? Pulsa «Reintentar»: sigue donde lo dejó.', r.salida);
  }
  avisar('immich', 'hecho', 'Descargado', 72);

  // 5) encender y esperar a que responda
  avisar('encender', 'activo', 'La primera vez tarda un par de minutos', 74);
  // En WSL2 las distros comparten la red: los puentes de Docker de una instalación anterior borrada (br-*, 10.213.x)
  // se quedan y la subred fija del acceso queda duplicada → la nube arranca pero no contesta (2026-12-07, reinstalar
  // sin reiniciar WSL). Se quitan solo los br-* de 10.213.x que no son de este Docker.
  await enDistro("ids=$(docker network ls -q); for b in $(ip route | awk '/^10\\.213\\./{print $3}' | sort -u); do case $b in br-*) echo \"$ids\" | grep -qx \"${b#br-}\" || ip link del $b;; esac; done; true", 60);
  r = await compose(['up', '-d', '--remove-orphans'], 900);
  if (r.codigo) return fallo('encender', 'No se pudo encender tu nube.', r.salida);
  const responde = await c.esperar(() => c.immichResponde(puerto), 600, 4000);
  if (!responde) return fallo('encender', 'Tu nube no responde.', (await docker(['ps', '-a'], 30)).salida);
  avisar('encender', 'hecho', `En marcha en el puerto ${puerto}`, 92);

  // 6) arranque con Windows (el propio programa en la bandeja mantiene viva la nube)
  avisar('arranque', 'activo', '', 94);
  if (!opciones.sinArranque) {
    await powershell(`Set-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name ${psTexto(marca.producto)} -Value ${psTexto(c.comandoPropio('--servicio'))}`, 30);
  }
  avisar('arranque', 'hecho', opciones.sinArranque ? 'Omitido (prueba)' : 'Listo', 100, 'Instalación terminada');
  c.guardarEstado({ instalado: true, pendienteReinicio: false, version: 1 });
  return { ok: true, puerto };
}

async function escribir(relativo, contenido) { return escribirRuta(`/opt/nubelocal/${relativo}`, contenido); }

// docker-compose.yml con lo guardado (instalar, y al cambiar el acceso desde fuera en los Ajustes)
async function escribirCompose() {
  const { carpeta, puerto, equipo } = c.leerEstado();
  const giratorio = await discoGiratorio(carpetaMotor());
  await escribir('docker-compose.yml', c.compose({ fotos: aLinux(path.join(carpeta, 'Fotos')), importado: aLinux(path.join(carpeta, 'Importado del iPhone')), puerto, equipo, discoGiratorio: giratorio }));
}
const leer = (relativo) => enDistro(`cat ${RAIZ}/${relativo}`, 20);

async function escribirRuta(destino, contenido) {
  const b64 = Buffer.from(contenido, 'utf8').toString('base64');
  const d = comillas(destino);
  // por trozos: una línea de órdenes no admite más de unos pocos KB (el programa de la puerta ocupa ~200 KB)
  const trozos = b64.match(/.{1,16000}/g) || [''];
  for (let i = 0; i < trozos.length; i++) {
    const r = await enDistro(`${i ? '' : `mkdir -p "$(dirname ${d})" && `}echo ${trozos[i]} | base64 -d ${i ? '>>' : '>'} ${d}.nuevo`, 30);
    if (r.codigo) throw new Error(`No se pudo escribir ${destino}: ${r.salida}`);
  }
  const r = await enDistro(`mv -f ${d}.nuevo ${d}`, 30);
  if (r.codigo) throw new Error(`No se pudo escribir ${destino}: ${r.salida}`);
}

// Mantiene viva la distro con Docker dentro. Lo llama el instalador y el modo --servicio al entrar en Windows.
let guardian = null;
function arrancarServicio() {
  if (guardian && guardian.exitCode === null) return guardian;
  // las instalaciones de antes tienen un nubelocal-arranque sin el arreglo del MTU
  spawn('wsl.exe', ['-d', DISTRO, '-u', 'root', '-e', 'sh', '-c', MTU_WSL], { windowsHide: true, env: ENV_WSL, stdio: 'ignore' })
    .on('error', (e) => c.log('mtu de WSL', e.message));
  guardian = spawn('wsl.exe', ['-d', DISTRO, '-u', 'root', '-e', '/usr/local/bin/nubelocal-arranque'],
    { windowsHide: true, env: ENV_WSL, stdio: 'ignore' });
  guardian.on('exit', (code) => c.log('guardián terminó', code));
  return guardian;
}

function pararServicio() {
  if (guardian) { guardian.removeAllListeners('exit'); guardian.kill(); guardian = null; }
  return wsl(['--terminate', DISTRO], 60);
}

function reiniciarEquipo() {
  // al volver, el instalador sigue solo
  return powershell(`Set-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce' -Name ${psTexto(marca.producto)} -Value ${psTexto(c.comandoPropio('--continuar'))}; shutdown.exe /r /t 5`, 30);
}

function ipCasa() {
  // la de la tarjeta de casa (sin WSL, Hyper-V ni VPN, como para el router); si no hay, la primera 192.168.x / 10.x
  const lan = upnp.ipsCasa().find((ip) => /^(192\.168\.|10\.)/.test(ip));
  if (lan) return lan;
  for (const lista of Object.values(os.networkInterfaces())) {
    for (const i of lista || []) {
      // 192.168.x / 10.x: la red de casa (172.16-31 suele ser la red interna de WSL, no sirve para el iPhone)
      if (i.family === 'IPv4' && !i.internal && /^(192\.168\.|10\.)/.test(i.address)) return i.address;
    }
  }
  return null;
}

// Importación por cable: el iPhone aparece en «Este equipo» (driver de Apple: app «Dispositivos Apple» o iTunes).
async function importarCable(destino, emitir) {
  const ps = `
$sh = New-Object -ComObject Shell.Application
$pc = $sh.NameSpace(17)
$tel = $pc.Items() | Where-Object { $_.Name -match 'iPhone|iPad|Apple' } | Select-Object -First 1
if (-not $tel) { 'ERROR:No veo el iPhone. Conéctalo con el cable, desbloquéalo y pulsa «Confiar».'; exit }
$int = $tel.GetFolder.Items() | Select-Object -First 1
if (-not $int) { 'ERROR:El iPhone está bloqueado o no ha dado permiso. Desbloquéalo y pulsa «Confiar».'; exit }
$dcim = $int.GetFolder.Items() | Where-Object { $_.Name -eq 'DCIM' } | Select-Object -First 1
if (-not $dcim) { $dcim = $int }
$dst = $sh.NameSpace(${psTexto(destino)})
$n = 0; $carpetas = @($dcim.GetFolder.Items())
foreach ($cpt in $carpetas) {
  $n++
  "AVANCE:$n/$($carpetas.Count):$($cpt.Name)"
  $dst.CopyHere($cpt, 4 + 16 + 512 + 1024)
}
"OK:$n"`;
  return new Promise((resolve) => {
    let ultimo = '';
    const p = spawn('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-Command', ps], { windowsHide: true });
    p.stdout.on('data', (d) => {
      for (const l of String(d).split(/\r?\n/)) {
        const m = l.match(/^AVANCE:(\d+)\/(\d+):(.*)/);
        if (m) emitir({ mensaje: `Copiando ${m[3]}`, porcentaje: Math.round((m[1] / m[2]) * 90) });
        if (l.trim()) ultimo = l.trim();
      }
    });
    p.on('close', () => {
      if (ultimo.startsWith('ERROR:')) resolve({ ok: false, error: ultimo.slice(6) });
      else if (ultimo.startsWith('OK:')) resolve({ ok: true, carpetas: Number(ultimo.slice(3)) });
      else resolve({ ok: false, error: `La copia no terminó: ${ultimo}` });
    });
  });
}

// ---------- acceso desde fuera con WireGuard ----------
// El router manda el UDP 51820 a este Windows; WSL2 no recibe UDP de fuera por sí solo, así que el propio programa
// (en la bandeja, el mismo proceso que mantiene viva la nube) lo pasa a la distro. Solo es un relé: WireGuard cifra y
// descarta todo lo que no venga de un móvil con su llave.
let rele = null;
const MAX_ORIGENES = 64;   // móviles distintos a la vez: más sería basura o un ataque que gasta sockets
// ¿Parece un paquete de WireGuard? Origen nuevo: solo si es un inicio de saludo (tipo 1, 148 bytes).
function aceptarPaquete(msg, conocido) {
  if (!msg || msg.length < 32 || msg[0] < 1 || msg[0] > 4 || msg[1] || msg[2] || msg[3]) return false;
  return conocido || (msg[0] === 1 && msg.length === 148);
}
async function ipDistro() {
  const r = await enDistro("ip -4 -o addr show eth0 | awk '{print $4}' | cut -d/ -f1", 20);
  return /^\d+\.\d+\.\d+\.\d+$/.test(r.salida.trim()) ? r.salida.trim() : null;
}
async function arrancarRele(puerto = acceso.WG.puerto) {
  if (rele) return { ok: true, v4: rele.v4, v6: rele.v6 };
  let destino = await ipDistro();
  const clientes = new Map();   // «ip|puerto» del móvil → socket hacia la distro
  const entradas = [];
  let avisoLleno = 0;
  const abiertas = { udp4: false, udp6: false };
  const recibir = (srv) => (msg, de) => {
    if (!destino) return;
    const clave = `${de.address}|${de.port}`;
    let k = clientes.get(clave);
    if (!aceptarPaquete(msg, !!k)) return;
    if (!k) {
      if (clientes.size >= MAX_ORIGENES) {
        for (const [cl, o] of clientes) if (Date.now() - o.visto > 180000) { o.s.close(); clientes.delete(cl); }
        if (clientes.size >= MAX_ORIGENES) {
          if (Date.now() - avisoLleno > 60000) { avisoLleno = Date.now(); c.log('relé wireguard: demasiados orígenes, se descartan paquetes nuevos'); }
          return;
        }
      }
      const s = dgram.createSocket('udp4');
      k = { s, visto: Date.now() };
      s.on('message', (resp) => { k.visto = Date.now(); srv.send(resp, de.port, de.address); });
      s.on('error', (e) => c.log('relé wireguard:', e.message));
      clientes.set(clave, k);
    }
    k.visto = Date.now();
    k.s.send(msg, puerto, destino);
  };
  for (const tipo of ['udp4', 'udp6']) {
    const srv = dgram.createSocket({ type: tipo, ipv6Only: tipo === 'udp6' });
    srv.on('message', recibir(srv));
    const ok = await new Promise((res) => {
      srv.once('error', (e) => { c.log('relé wireguard', tipo, e.message); res(false); });
      srv.bind(puerto, tipo === 'udp4' ? '0.0.0.0' : '::', () => res(true));
    });
    if (ok) { entradas.push(srv); abiertas[tipo] = true; }
  }
  if (!entradas.length) return { ok: false, v4: false, v6: false, error: `El puerto ${puerto} (UDP) de este equipo lo usa otro programa.` };
  // la IP de la distro cambia si WSL se reinicia; los móviles callados más de 3 minutos se olvidan
  const reloj = setInterval(async () => {
    destino = (await ipDistro()) || destino;
    for (const [clave, k] of clientes) if (Date.now() - k.visto > 180000) { k.s.close(); clientes.delete(clave); }
  }, 60000);
  rele = { entradas, reloj, clientes, v4: abiertas.udp4, v6: abiertas.udp6 };
  c.log('relé wireguard en marcha →', destino);
  return { ok: true, v4: rele.v4, v6: rele.v6 };
}
function pararRele() {
  if (!rele) return;
  clearInterval(rele.reloj);
  for (const s of rele.entradas) s.close();
  for (const k of rele.clientes.values()) k.s.close();
  rele = null;
}

// Abre el puerto en el router (UPnP) hacia este equipo. El cortafuegos de Windows se abre en el paso de administrador
// (las instalaciones anteriores al acceso por WireGuard lo piden aquí, una vez).
async function abrirPuertoWg(red, carpetaDatos, modo = 'upnp') {
  const guardado = c.leerEstado();
  if (!guardado.cortafuegosWg && process.env.NUBE_PRUEBA !== '1') {
    const a = await pasoAdministrador(guardado.puerto, carpetaDatos, false, true);
    if (!a.ok) return { ok: false, error: a.error, ipInterna: red.ipCasa };
    c.guardarEstado({ cortafuegosWg: true });
  }
  const r = await arrancarRele();
  if (!r.ok) return { ok: false, error: r.error, ipInterna: red.ipCasa };
  if (modo === 'ipv6') {
    // por IPv6 no hay router que abrir: solo hace falta que el relé escuche en IPv6
    if (!r.v6) return { ok: false, error: 'No se pudo abrir la entrada IPv6 de WireGuard (puerto 51820 UDP ocupado o IPv6 desactivado en este equipo).', ipInterna: red.ipCasa };
    return { ok: true, ipInterna: red.ipCasa };
  }
  if (!r.v4) return { ok: false, error: `El puerto ${acceso.WG.puerto} (UDP) de este equipo lo usa otro programa.`, ipInterna: red.ipCasa };
  if (!red.upnp) return { ok: false, sinUpnp: true, error: 'Tu router no tiene UPnP activado (o no contesta).', ipInterna: red.ipCasa };
  return upnp.abrirPuerto({ puerto: acceso.WG.puerto, ipInterna: red.ipCasa });
}

// Lo llama quien mantiene viva la nube (bandeja o asistente): relé encendido y el puerto del router renovado cada
// 20 minutos si se abrió por UPnP (un router reiniciado lo olvida; si cambia la IP del equipo en casa, se reapunta).
let mantenimiento = null;
function mantenerAcceso() {
  const a = c.leerEstado().acceso;
  if (!a?.wireguard?.privada || (a.principal !== 'wireguard' && a.respaldo !== 'wireguard')) {
    pararRele(); clearInterval(mantenimiento); mantenimiento = null; return;
  }
  arrancarRele().then((r) => {
    if (!r.ok) return c.log('relé wireguard:', r.error);
    // abierto «a medias»: el modo elegido necesita la entrada que no se pudo abrir (antes no se apuntaba)
    const modo = a.wireguard.modo;
    if (modo === 'ipv6' && !r.v6) c.log('relé wireguard: sin entrada IPv6 (el modo IPv6 no funcionará)');
    if (modo !== 'ipv6' && !r.v4) c.log('relé wireguard: sin entrada IPv4 (puerto ocupado): el router no podrá llegar');
  });
  const renovar = async () => {
    const w = c.leerEstado().acceso?.wireguard;
    if (w?.modo !== 'upnp') return;
    const ip = upnp.ipsCasa()[0] || w.ipInterna;
    const m = await upnp.puertoAbierto({ puerto: acceso.WG.puerto }).catch(() => null);
    if (m?.abierto && m.ipInterna === ip && !(m.concesion > 0 && m.concesion < 2 * 86400)) return;   // si le quedan <2 días, se vuelve a pedir
    const r = await upnp.abrirPuerto({ puerto: acceso.WG.puerto, ipInterna: ip }).catch((e) => ({ ok: false, error: e.message }));
    c.log('wireguard: puerto del router', r.ok ? `abierto otra vez hacia ${ip}` : `no se pudo abrir: ${r.error}`);
    if (r.ok && ip !== w.ipInterna) c.guardarEstado({ acceso: { ...c.leerEstado().acceso, wireguard: { ...w, ipInterna: ip } } });
  };
  if (!mantenimiento) { renovar(); mantenimiento = setInterval(renovar, 20 * 60000); }
}

module.exports = {
  _scriptAdministrador: scriptAdministrador, _scriptRedCasa: scriptRedCasa, _aceptarPaquete: aceptarPaquete,
  plataforma: 'win', comprobar, instalar, docker, compose, escribir, escribirCompose, leer, arrancarServicio, reiniciarEquipo, ipCasa,
  importarCable, pararServicio, DISTRO, enDistro, discosInestables, discoGiratorio,
  // La BD queda en el volumen Docker (ext4); las copias y el vigilante, en el disco del sistema.
  carpetaMotor, aLinux, sh: enDistro, raiz: RAIZ, rutaCopias: () => aLinux(path.join(carpetaMotor(), 'Sistema', 'copias')), diagnosticar: acceso.diagnosticar, abrirPuertoWg, arrancarRele, pararRele, mantenerAcceso,
};
