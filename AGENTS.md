# Agent Guidelines for mtnview

`mtnview` is a fork of [CleanFrame](https://github.com/nthnclrk/CleanFrame) supporting **LG webOS** (tested on LG OLED C6, webOS 11.2.0 / Rockhopper) and **Samsung Tizen TVs** (Tizen 4.0+) from a shared UI core (`app/`) with thin platform adapters (`platforms/webos/`, `platforms/tizen/`).

## Runtime Constraints (LG webOS & Samsung Tizen Chromium)
- **Strict ES5 in `app/` and `platforms/`:** Keep `app/main.js`, `platforms/webos/device.js`, and `platforms/tizen/device.js` ES5-compatible (`var`, `function`, no `const`/`let`, arrow functions, or template literals).
- **CSS compatibility in `app/style.css`:** Do **not** use CSS `inset:` or flex/grid `gap:`. Use explicit `top`/`right`/`bottom`/`left` and child margin rules (`> * + *`).
- **`platforms/webos/appinfo.json`:**
  - Keep `"appCategory": ["home"]` as an **array** (webOS 11 `sam` rejects string values or `requiredPermissions` on fresh install).
  - Do **not** set `"handlesRelaunch": true` unless explicitly handling activation.
  - Bump `"version"` and reboot the TV whenever changing `app/icon*.png` so LG Home refreshes its icon cache.
- **`platforms/tizen/config.xml`:**
  - Keep `package` in `<tizen:application>` exactly 10 alphanumeric characters (`mtnview001`) and `id` as `<package>.<name>` (`mtnview001.mtnview`).
  - Keep `<!-- PLATFORM_SCRIPTS -->` in `app/index.html` so `scripts/package-tizen.mjs` injects `$WEBAPIS/webapis/webapis.js` without causing 404s on webOS.

## TV Daemon Constraints (`tv-backup/`, LG webOS only)
- `mtnview-home.js` runs on the TV's Node runtime via `init.d/99-mtnview-home` with `UV_THREADPOOL_SIZE=8` and watches only `["event3", "event0"]` (opening 5+ blocking `/dev/input/event*` streams starves libuv's default threadpool).
- Use `setsid` in `init.d/99-mtnview-home` so the daemon stays alive after SSH disconnects.
- Use `luna-send -n 1` for single queries (`luna-send -i` is 4KB stdio-buffered in non-TTY pipes).

## Verification
Before committing or deploying:
```sh
node --check app/main.js
node --check platforms/webos/device.js
node --check platforms/tizen/device.js
node --check tv-backup/mtnview-home.js
sh -n scripts/*.sh tv-backup/init.d/*
! grep -nE '(^|[{; ])(inset|gap):' app/style.css
npm test
npm run package
```

## Privacy
Never commit `.local/tv.env`, local TV IPs, SSH keys, Samsung certificates (`*.p12`, `profiles.xml`), `dist/*.ipk`, `dist/*.wgt`, or `app/assets/aerials/*.mp4`.
