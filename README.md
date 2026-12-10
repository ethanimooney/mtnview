<p align="center">
  <img src="app/icon.png" width="112" height="112" alt="mtnview icon" style="border-radius: 24px;" />
</p>

<h1 align="center">mtnview</h1>

<p align="center">
  A minimalist, ad-free home launcher for <strong>LG webOS</strong> (<code>com.mtnview.launcher</code>) &amp; <strong>Samsung Tizen (Beta)</strong> (<code>mtnview001.mtnview</code>) TVs.<br/>
  <strong><a href="https://mtnview.tv">Interactive Demo &amp; Website → mtnview.tv</a></strong><br/>
  <em>Originally forked from <a href="https://github.com/nthnclrk/CleanFrame">CleanFrame</a> with a shared ES5 UI core (<code>app/</code>) and thin platform adapters (<code>platforms/webos/</code> &amp; <code>platforms/tizen/</code>).</em>
</p>

<p align="center">
  <a href="https://github.com/ethanimooney/mtnview/actions/workflows/check.yml"><img src="https://github.com/ethanimooney/mtnview/actions/workflows/check.yml/badge.svg" alt="Check" /></a>
  <a href="https://github.com/ethanimooney/mtnview/releases/latest"><img src="https://img.shields.io/github/v/release/ethanimooney/mtnview" alt="Latest Release" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
</p>

<p align="center">
  <img src="docs/screenshots/home.png" width="49%" alt="mtnview Home Screen" />
  <img src="docs/screenshots/settings.png" width="49%" alt="mtnview Settings" />
</p>

---

## Features
- **Live Dynamic HDMI Cards:**
  - **LG webOS:** Reads plugged-in HDMI inputs, SIMPLINK/CEC device names, and live power state directly from `luna://com.webos.service.eim/getAllInputStatus`, hides eARC soundbars/AVRs automatically, matches icons (Apple TV, PlayStation, Nintendo Switch, Xbox, PC/Mac, Blu-ray, Roku/Fire TV/Shield, generic HDMI), and caches sleeping device names per port.
  - **Samsung Tizen:** Discovers connected/disconnected HDMI ports via `tizen.systeminfo` (`VIDEOSOURCE`) and switches inputs via `tizen.tvwindow.setSource()`. Includes remote-friendly **Settings → HDMI Inputs → Customize Home labels** to assign device names/icons or hide eARC/unused ports (available on both platforms).
- **Full-Length Mountain Aerials & Still Backdrops:** 6 uncut (4–7 min) Yosemite & Scottish Highlands Apple Aerials with seamless dual-`<video>` crossfades, single active hardware decoder, bottom-right location captions, and drop-in `assets/aerials/manifest.json` support for local JPEG stills or LAN video/photo URLs (with a built-in MIT-licensed alpine silhouette backdrop when no local media is installed).
- **Ambient Mode & Screen Protection:** Activates after 2.5 min idle (or pressing **Down**), drifts an Inter clock/date/weather overlay, shifts UI pixels subtly (`±2px` every 10 min), auto-dims from 9 PM–6 AM, and turns off the panel after 30/60 min (hardware `turnOffScreen` on LG webOS; pure-black overlay + system screensaver on Samsung Tizen).
- **Global-Ready & TV Remote Friendly:** Auto-detects **12h/24h** clock and **°F/°C** weather from locale, supports Magic Remote pointer hover focus and Samsung color keys, and tucks **Installed TV Apps** cleanly under Settings without cluttering Home.
- **Optional Rooted LG webOS Daemons (`tv-backup/`):**
  - `mtnview-home.js` + `init.d/99-mtnview-home`: Auto-discovered Magic Remote evdev hotkeys (dynamically mapped to your HDMI ports), global Screen Off shortcut, and auto-return to `mtnview` when non-Apple-TV HDMI consoles power off (6s grace period).
  - `init.d/99-mtnview`: Auto-launches `mtnview` on boot & Quick Start+ wake (automatically skipping when Apple TV or another active HDMI device wakes the TV via CEC).
  - `init.d/10-adblock-hosts`: Blocks LG ads, telemetry, and firmware update servers via bind-mounted `/etc/hosts`.

---

## Platform Comparison

| Capability | LG webOS (`platforms/webos/`) | Samsung Tizen 4.0+ — Beta (`platforms/tizen/`) |
| :--- | :--- | :--- |
| **Status** | Hardware-tested (LG OLED C6, webOS 11.2.0) | **Beta (Community-Tested)** — unit-tested & simulator-verified |
| **Package format** | `.ipk` (~114 KB) | `.wgt` (~146 KB unsigned w/ 512×512 icon; sign via Tizen CLI) |
| **HDMI discovery** | Automatic CEC names, power state & eARC hiding (`eim/getAllInputStatus`) | Port & connection discovery (`VIDEOSOURCE`) + in-app custom labels/hiding |
| **Installed TV apps** | `applicationManager/listLaunchPoints` + `launch` | `tizen.application.getAppsInfo` + `launch` (falls back to curated major app IDs on Tizen 6.5+ if restricted) |
| **Screen off (`Red` / sleep)** | Hardware OLED panel power-off (`tvpower/turnOffScreen`) | Pure-black overlay + system screensaver (`webapis.appcommon`) |
| **TV Settings card** | Launches native LG TV Settings (`com.palm.app.settings`) | Hidden (Samsung sandboxes system Settings from web apps) |
| **Default Home behavior** | Zero-flash native Home via rooted **Home Chooser** | Exits to Smart Hub on Back/`Exit`; use Samsung's *Autorun Last App* |
| **Aerial backdrops** | Symlinked MP4s in `/media/developer/mtnview-aerials` | Built-in alpine backdrop by default; use `--stills` (`~1.5 MB`) or LAN `manifest.json` URLs to fit TV flash |

---

## Repository Layout

```text
app/                  Shared ES5 UI core (index.html, main.js, style.css, icons, fonts)
platforms/
  webos/              LG webOS Luna bridge (device.js) + appinfo.json
  tizen/              Samsung Tizen API bridge (device.js) + config.xml
scripts/              Packagers (.ipk / .wgt), deploy helpers, unit tests, local dev server
tv-backup/            Optional rooted LG webOS daemons & ad-blocking init.d scripts
site/                 Interactive demo & landing page (mtnview.tv)
```

---

## Local Preview (No TV Required)

Preview either platform directly in your browser using keyboard arrow keys, `Enter`, and `Escape`:

```sh
npm run dev          # LG webOS preview (http://127.0.0.1:4173)
npm run dev:tizen    # Samsung Tizen preview with interactive mock TV bridge
```

In Tizen mock mode (`dev:tizen`), press **`R`** / **`G`** / **`Y`** / **`B`** to simulate Samsung remote color keys (`403`–`406`), and switch platforms anytime via `/?platform=webos` or `/?platform=tizen&mock=1`. To preview live looping video backdrops locally, run `./scripts/download-aerials.sh` first.

---

## Installation

### LG webOS — Quick Install (Rooted or Non-Rooted)
The core LG webOS app (~114 KB) works on **any LG webOS TV**, rooted or non-rooted:
1. Download `com.mtnview.launcher_<version>_all.ipk` from the [**Latest GitHub Release**](https://github.com/ethanimooney/mtnview/releases/latest).
2. Install it using [**webOS Dev Manager**](https://github.com/webosbrew/dev-manager-desktop) (Dev Mode) or **Homebrew Channel**.

### LG webOS — Full Rooted Setup (Aerials + Zero-Flash Home + Daemons)

#### Prerequisites
- A rooted LG webOS TV (tested on **LG OLED C6 / webOS 11.2.0**) with **Homebrew Channel** (`org.webosbrew.hbchannel`) and **SSH** enabled (port `22`, `root`).
- **Home Chooser** (`org.webosbrew.homechooser`) installed from Homebrew Channel (for zero-flash native Home button replacement).
- **Node.js 20+** and passwordless SSH access to your TV (`ssh-copy-id root@<TV_IP>`).

#### 1. Clone & configure TV IP
```sh
git clone https://github.com/ethanimooney/mtnview.git
cd mtnview
mkdir -p .local
cat << 'EOF' > .local/tv.env
LG_TV_IP=192.168.1.XX
NODE_BIN=$(which node)
EOF
```
*(You can also pass `<TV_IP>` directly as the first argument to any script instead of creating `.local/tv.env`.)*

#### 2. Download & convert the 6 mountain Aerials (macOS, Linux, or WSL)
```sh
./scripts/download-aerials.sh
```
Downloads the 6 full-length Yosemite & Scottish Highlands Apple Aerials and converts them into fast-start 720p MP4s in `app/assets/aerials/` (uses `avconvert` on macOS or `ffmpeg` on Linux/WSL). *(No Apple media is bundled in this repo; videos are fetched locally for personal use. You can also drop custom MP4s + an optional `manifest.json` array of `{"src","title","sub"}` into `/media/developer/mtnview-aerials/`.)*

#### 3. Build & install `mtnview` on the TV
```sh
./scripts/deploy-lg.sh
```
Runs unit tests, builds the ~114 KB `.ipk` package in `dist/`, installs it via `appInstallService`, links persistent Aerials, and launches `mtnview`.

#### 4. Sync the Aerial videos to persistent TV storage
```sh
./scripts/sync-aerials-lg.sh
```
Uploads the 6 MP4s to `/media/developer/mtnview-aerials` on the TV (bypassing `/tmp`) and symlinks them into the installed app so future app updates stay ~114 KB and install in ~1 second.

#### 5. Install TV daemons, ad-blocker & elevate Home Chooser (optional)
```sh
./scripts/restore-tv.sh
```
Copies `mtnview-home.js` and `init.d/*` scripts to `/var/lib/webosbrew/`, applies `/etc/hosts` ad & update blocking, elevates `org.webosbrew.homechooser.service`, and starts the remote & wake daemons.

#### 6. Set `mtnview` as your default Home screen
1. Open **Home Chooser** on your LG TV.
2. Select **mtnview**.
3. Press the **Home** button on your Magic Remote — `mtnview` now opens natively with zero LG Home flash.

*(If you change `app/icon*.png`, bump `"version"` in `platforms/webos/appinfo.json` and reboot the TV so webOS refreshes its icon cache.)*

---

### Samsung Tizen TV (Tizen 4.0+ — Beta / Community-Tested)

> **Note:** The Samsung Tizen build is unit-tested and verified in the local simulator, but has not yet been hardware-tested on a physical Samsung TV. Reports from Samsung owners (model + Tizen version) are very welcome via GitHub Issues!

#### 1. Build the Tizen app folder & unsigned `.wgt`
```sh
npm run package:tizen
```
Generates a ready-to-sign directory in `dist/tizen/` (with a 512×512 `icon.png`) and an unsigned package at `dist/mtnview_<version>_tizen-unsigned.wgt` (~146 KB, using the built-in alpine silhouette backdrop).

**Adding mountain backdrops without blowing Samsung TV flash limits:**
Because full-length Apple Aerial MP4s total ~1.6 GB (often exceeding Samsung TV internal app storage), you have two lightweight options:
- **Lightweight 1080p stills (~1.5 MB total, generated locally for personal use):**
  ```sh
  ./scripts/download-aerials.sh --stills
  node scripts/package-tizen.mjs --include-stills
  ```
- **Stream full MP4s or photos over your LAN:** Drop an `app/assets/aerials/manifest.json` pointing to `http://<YOUR_NAS_OR_SERVER>/...` URLs and bundle with `--include-stills` (which includes `manifest.json`). *(Full local MP4 bundling is also available via `node scripts/package-tizen.mjs --include-aerials` if your TV has enough free storage.)*

#### 2. Sign & sideload onto a Samsung TV in Developer Mode
Requires **Tizen Studio CLI** (`tizen` and `sdb` in `PATH`) with a configured Samsung developer certificate profile (or a community sideloader such as **TizenBrew**):
```sh
./scripts/deploy-tizen.sh <SAMSUNG_TV_IP> <TIZEN_CERT_PROFILE>
```
*(You can also set `SAMSUNG_TV_IP`, `TIZEN_PROFILE`, and `INCLUDE_STILLS=1` in `.local/tv.env`.)*

#### 3. Customize HDMI Cards
1. Open **Settings → HDMI Inputs → Customize Home labels**.
2. Press **OK** on each HDMI port to cycle device presets (`Apple TV`, `PS5`, `Nintendo Switch`, `Xbox`, `PC`, `Mac`, `Blu-ray`, `Roku`, `Fire TV`, `Shield`, or `Hidden` for eARC soundbars).
3. Enable Samsung's **Autorun Last App** TV setting so `mtnview` opens automatically on power-on.

---

## Remote Shortcuts

| Button | Scope | Action |
| :--- | :--- | :--- |
| **Home** | Global (Rooted LG daemon) | Opens `mtnview` natively via elevated Home Chooser |
| **Netflix** | Global (Rooted LG daemon) | Switches to Apple TV (auto-resolved HDMI port) |
| **Prime Video** | Global (Rooted LG daemon) | Switches to PlayStation (auto-resolved HDMI port) |
| **Disney+** | Global (Rooted LG daemon) | Switches to Nintendo Switch (auto-resolved HDMI port) |
| **LG Channels** | Global (Rooted LG daemon) | Turns OLED screen off (keeps eARC / soundbar audio playing) |
| **Red** | In `mtnview` (LG & Samsung) | Screen off (hardware OLED off on LG; blackout on Samsung) |
| **Green** | In `mtnview` (LG & Samsung) | Toggles Night Dim |
| **Yellow** | In `mtnview` (LG & Samsung) | Toggles Ambient Mode |
| **Blue** | In `mtnview` (LG & Samsung) | Skips to next mountain Aerial |
| **Down** | On cards (LG & Samsung) | Enters Ambient Mode (**Left/Right** skips Aerials) |

---

## Contributing
Contributions, bug reports, and LG webOS / Samsung Tizen hardware test reports are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for local preview, ES5/CSS compatibility rules, and PR guidelines.

## Credits & License
Originally forked and adapted from [CleanFrame](https://github.com/nthnclrk/CleanFrame) by [@nthnclrk](https://github.com/nthnclrk), then rebuilt for LG webOS and Samsung Tizen with live HDMI cards, full-length mountain Aerials, and OLED/screen protection.

Licensed under the **MIT License** — see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
