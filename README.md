# NubeLocal

Tu nube de fotos en tu propio ordenador. NubeLocal instala y mantiene [Immich](https://github.com/immich-app/immich)
(software libre, AGPL-3.0) en Windows, en un Mac o en tu servidor Linux, para que las fotos del móvil se copien a un
disco tuyo y no a la nube de otro. Es gratis.

*Your photo cloud on your own computer: NubeLocal installs and maintains Immich on Windows, macOS or your own Linux
server, so your phone's photos are backed up to a disk you own. Free and open source (MIT).*

- Web y descarga: https://nubelocal.magmoragroup.com
- Novedades de cada versión: [`novedades.json`](novedades.json)
- Licencia: [MIT](LICENSE). Licencias de terceros: [`recursos/LICENCIAS.txt`](recursos/LICENCIAS.txt)

## Cómo se compila

Requisitos: Node.js 22 y Windows 10 2004 o posterior (para el instalador de Windows).

```
npm ci
npm run rootfs      # baja el Alpine minirootfs oficial que usa la distro de WSL
npm run dist:win    # instalador en dist/NubeLocal-Instalar-<versión>.exe
npm start           # abrir la app sin instalar
npm run demo        # recorrer el asistente sin tocar el equipo
```

Los instaladores publicados se compilan en GitHub Actions a partir de este repositorio
([`.github/workflows/compilar.yml`](.github/workflows/compilar.yml)); nadie los compila a mano.

## Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by
[SignPath Foundation](https://signpath.org/).

- Committers and reviewers: [repository collaborators](https://github.com/disaes/nubelocal/graphs/contributors)
- Approvers: [@disaes](https://github.com/disaes) (repository owner)

Every signed release is built from the source code in this repository by GitHub Actions and is approved by hand before
it is signed. Only the NubeLocal installer built from this repository is signed; no third-party program is signed with
this certificate.

**Privacy policy:** this program will not transfer any information to other networked systems unless specifically
requested by the user or the person installing or operating it. During setup it downloads the components it installs
(Immich and its container images, the Alpine Linux base system, and optionally Tailscale or WireGuard if the user turns
on remote access). Your photos only travel between your devices and the computer or server you choose. Full privacy
policy: https://nubelocal.magmoragroup.com/privacidad. The privacy policies of the components the user chooses to use
also apply: [Immich](https://immich.app/privacy-policy), [Tailscale](https://tailscale.com/privacy-policy).

## Política de firma de código

La firma gratuita la da [SignPath.io](https://about.signpath.io/) y el certificado es de
[SignPath Foundation](https://signpath.org/). Solo se firma el instalador compilado aquí por GitHub Actions, y cada
versión se aprueba a mano antes de firmarla. NubeLocal no envía nada a otros sistemas salvo lo que pidas tú (descargar
las piezas que instala y, si lo activas, el acceso desde fuera de casa). Privacidad:
https://nubelocal.magmoragroup.com/privacidad.
