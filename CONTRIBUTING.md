# Contributing to mtnview

Thanks for your interest in **mtnview**! This project is an open-source TV launcher originally forked from [CleanFrame](https://github.com/nthnclrk/CleanFrame) by Nathan Clark, supporting both **LG webOS** and **Samsung Tizen** TVs from a shared UI core.

## Repository Layout

- `app/` — Shared ES5 UI runtime (`index.html`, `main.js`, `style.css`, icons, fonts, and optional local Aerials).
- `platforms/webos/` — LG webOS Luna service adapter (`device.js`) and `appinfo.json`.
- `platforms/tizen/` — Samsung Tizen TV API adapter (`device.js`) and `config.xml`.
- `tv-backup/` — Optional rooted LG webOS daemons & adblock scripts.
- `scripts/` — Packagers (`.ipk` & `.wgt`), deploy helpers, unit tests, and local preview server.

## Getting Started

1. **Fork & clone** the repository:
   ```sh
   git clone https://github.com/<your-username>/mtnview.git
   cd mtnview
   ```
2. **Create a feature branch:**
   ```sh
   git checkout -b my-improvement
   ```
3. **Preview locally in any browser** (works without a TV):
   ```sh
   npm run dev          # LG webOS preview (http://127.0.0.1:4173)
   npm run dev:tizen    # Samsung Tizen preview with mock TV bridge
   ```
   Use your keyboard arrow keys, `Enter`, `Escape` (Back), and `R`/`G`/`Y`/`B` (in Tizen mock mode) to simulate the TV remote.

## Coding & TV Browser Compatibility Rules

Both LG webOS and Samsung Tizen run older embedded Chromium engines, so please follow these rules for all files under `app/` and `platforms/`:

- **Strict ES5 JavaScript** in `app/main.js` and `platforms/*/device.js` (`var`, `function`, no `const`/`let`, arrow functions, or template literals).
- **No CSS `inset:` or `gap:`** in `app/style.css` — use explicit `top`/`right`/`bottom`/`left` and child margin rules (`> * + *`).
- **Keep `platforms/webos/appinfo.json` valid:** `"appCategory"` must remain an array (`["home"]`).
- **Keep `platforms/tizen/config.xml` valid:** `package` must remain a 10-character alphanumeric ID (`mtnview001`).
- **Keep TV daemons lightweight:** In `tv-backup/mtnview-home.js`, avoid high-frequency `luna-send` polling and keep `UV_THREADPOOL_SIZE=8` when watching `/dev/input/event*`.
- **Never commit private data:** Do not commit `.local/tv.env`, TV IPs, SSH keys, Samsung signing certs (`*.p12`), `dist/*.ipk`, `dist/*.wgt`, or `app/assets/aerials/*.mp4`.

## Running Checks & Tests

Before opening a pull request, run the same checks as CI:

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

## Submitting a Pull Request

- Keep PRs focused and describe what you changed and which LG webOS or Samsung Tizen model/version you tested on (if applicable).
- Include screenshots if your change affects the UI layout.

## License

By contributing, you agree that your contributions will be licensed under the **MIT License** (see [LICENSE](LICENSE)). Please preserve all original CleanFrame copyright notices.
