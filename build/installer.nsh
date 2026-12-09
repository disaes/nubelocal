; Antes de instalar nada: NubeLocal necesita Windows 10 2004 (compilación 19041) o posterior, de 64 bits.
; En Windows 7/8/8.1 el programa (Electron 33) ni siquiera abriría y la nube (WSL2) no existe: se avisa y se sale.
!include "WinVer.nsh"
!include "x64.nsh"

!macro customInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "NubeLocal necesita Windows 10 u 11 de 64 bits. Este ordenador es de 32 bits. No se ha instalado nada." /SD IDOK
    Quit
  ${EndIf}
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_ICONSTOP "NubeLocal necesita Windows 10 (versión 2004 o posterior) u 11. Este ordenador tiene una versión anterior de Windows, que no puede ejecutar la nube. No se ha instalado nada." /SD IDOK
    Quit
  ${EndIf}
  ${WinVerGetBuild} $0
  ${If} $0 < 19041
    MessageBox MB_ICONSTOP "NubeLocal necesita Windows 10 versión 2004 o posterior (tienes la compilación $0). Actualiza Windows desde Configuración > Windows Update y vuelve a abrir este instalador. No se ha instalado nada." /SD IDOK
    Quit
  ${EndIf}
!macroend
