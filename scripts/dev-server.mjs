#!/usr/bin/env node
/*
 * Local HTTP preview server for mtnview with HTTP Range support (for MP4 Aerials),
 * runtime platform switching (?platform=webos | ?platform=tizen), and an optional
 * browser mock for Samsung Tizen TV APIs (--mock / ?mock=1).
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const APP_DIR = path.join(ROOT, 'app');
const PLATFORMS_DIR = path.join(ROOT, 'platforms');
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 4173);

function argValue(flag) {
  const pref = `${flag}=`;
  const hit = process.argv.find((a) => a.startsWith(pref));
  return hit ? hit.slice(pref.length) : '';
}

const DEFAULT_PLATFORM = (argValue('--platform') || process.env.PLATFORM || 'webos').toLowerCase() === 'tizen' ? 'tizen' : 'webos';
const DEFAULT_MOCK = process.argv.includes('--mock') || process.env.MOCK === '1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff2': 'font/woff2'
};

const MOCK_TIZEN_JS = `/* Local browser simulator for Samsung Tizen TV APIs (dev preview only). */
(function () {
  'use strict';
  var activePort = 1;
  var videoSources = {
    connected: [
      { type: 'HDMI', number: 1, name: 'HDMI 1' },
      { type: 'HDMI', number: 2, name: 'HDMI 2' },
      { type: 'HDMI', number: 3, name: 'HDMI 3' }
    ],
    disconnected: [
      { type: 'HDMI', number: 4, name: 'HDMI 4' }
    ]
  };
  var mockApps = [
    { id: 'mtnview001.mtnview', name: 'mtnview', show: true },
    { id: '111299001912', name: 'YouTube', show: true },
    { id: '3201512006963', name: 'Plex', show: true },
    { id: 'jellyfin.tizen', name: 'Jellyfin', show: true },
    { id: '3201907018807', name: 'Netflix', show: true },
    { id: '3201606009684', name: 'Spotify', show: true },
    { id: 'tizenbrew.app', name: 'TizenBrew', show: true }
  ];
  function log() {
    if (window.console && console.info) {
      console.info.apply(console, ['[Tizen Mock]'].concat(Array.prototype.slice.call(arguments)));
    }
  }
  function notify(msg) {
    log(msg);
    var toast = document.getElementById('toast');
    if (toast) {
      toast.textContent = '[Tizen Sim] ' + msg;
      toast.className = 'toast is-on';
      clearTimeout(toast._simT);
      toast._simT = setTimeout(function () { toast.className = 'toast'; }, 2400);
    }
  }
  window.tizen = {
    systeminfo: {
      getPropertyValue: function (prop, ok, err) {
        if (prop === 'VIDEOSOURCE') setTimeout(function () { ok(videoSources); }, 40);
        else if (err) err({ name: 'NotSupportedError', message: 'Unknown property ' + prop });
      }
    },
    tvwindow: {
      getSource: function () { return { type: 'HDMI', number: activePort, name: 'HDMI ' + activePort }; },
      setSource: function (src, ok) {
        activePort = src && src.number ? src.number : activePort;
        setTimeout(function () {
          notify('Switched TV input to HDMI ' + activePort);
          if (ok) ok();
        }, 250);
      },
      show: function (ok) { if (ok) ok(); },
      hide: function (ok) { if (ok) ok(); }
    },
    tvinputdevice: {
      registerKeyBatch: function (keys) { log('Registered remote keys:', keys.join(', ')); },
      registerKey: function (key) { log('Registered remote key:', key); }
    },
    application: {
      getCurrentApplication: function () {
        return {
          appInfo: { id: 'mtnview001.mtnview' },
          hide: function () { log('Application hidden (HDMI foreground)'); },
          exit: function () { notify('Exited mtnview to Samsung Smart Hub'); }
        };
      },
      getAppsInfo: function (ok) { setTimeout(function () { ok(mockApps); }, 60); },
      launch: function (id, ok) {
        var found = mockApps.filter(function (a) { return a.id === id; })[0];
        setTimeout(function () {
          notify('Launched ' + (found ? found.name : id));
          if (ok) ok();
        }, 120);
      }
    }
  };
  window.webapis = {
    appcommon: {
      AppCommonScreenSaverState: { SCREEN_SAVER_OFF: 0, SCREEN_SAVER_ON: 1 },
      setScreenSaver: function (state, ok) {
        log('ScreenSaver state:', state === 0 ? 'OFF (inhibited)' : 'ON (allowed)');
        if (ok) ok();
      }
    }
  };
  /* Map keyboard R/G/Y/B to Samsung remote color keys (403-406) for easy desktop testing. */
  var colorMap = { r: 403, g: 404, y: 405, b: 406 };
  document.addEventListener('keydown', function (ev) {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    var mapped = colorMap[String(ev.key || '').toLowerCase()];
    if (!mapped) return;
    ev.preventDefault();
    var synth = new KeyboardEvent('keydown', { keyCode: mapped, which: mapped, bubbles: true, cancelable: true });
    Object.defineProperty(synth, 'keyCode', { get: function () { return mapped; } });
    document.dispatchEvent(synth);
  }, true);
}());
`;

function resolveFile(baseDir, relPath) {
  const full = path.resolve(baseDir, relPath);
  if (full !== baseDir && !full.startsWith(baseDir + path.sep)) return null;
  return full;
}

function getRequestPlatform(urlObj) {
  const q = (urlObj.searchParams.get('platform') || '').toLowerCase();
  if (q === 'tizen' || q === 'webos') return q;
  return DEFAULT_PLATFORM;
}

function isRequestMock(urlObj, platform) {
  const q = urlObj.searchParams.get('mock');
  if (q === '1' || q === 'true') return true;
  if (q === '0' || q === 'false') return false;
  return DEFAULT_MOCK || (platform === 'tizen' && urlObj.searchParams.get('platform') === 'tizen');
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  let urlObj;
  try {
    urlObj = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  const platform = getRequestPlatform(urlObj);
  const mock = isRequestMock(urlObj, platform);
  const rel = urlObj.pathname === '/' ? 'index.html' : decodeURIComponent(urlObj.pathname).replace(/^\/+/, '');

  if (rel === 'mock-tizen.js') {
    const body = Buffer.from(MOCK_TIZEN_JS, 'utf8');
    res.writeHead(200, { 'Content-Type': MIME_TYPES['.js'], 'Cache-Control': 'no-store', 'Content-Length': body.length });
    res.end(req.method === 'HEAD' ? undefined : body);
    return;
  }

  if (rel === 'index.html') {
    const htmlPath = path.join(APP_DIR, 'index.html');
    const qs = `?platform=${platform}${mock ? '&mock=1' : ''}`;
    const noAerials = urlObj.searchParams.get('aerials') === '0';
    const platformScripts = [
      (platform === 'tizen' && mock) ? '<script src="mock-tizen.js"></script>' : '',
      noAerials ? '<style>.aerial,.loc{display:none!important;}</style>' : ''
    ].filter(Boolean).join('\n');
    const html = fs.readFileSync(htmlPath, 'utf8')
      .replace('<!-- PLATFORM_SCRIPTS -->', platformScripts)
      .replace('src="device.js"', `src="device.js${qs}"`);
    const body = Buffer.from(html, 'utf8');
    res.writeHead(200, { 'Content-Type': MIME_TYPES['.html'], 'Cache-Control': 'no-store', 'Content-Length': body.length });
    res.end(req.method === 'HEAD' ? undefined : body);
    return;
  }

  /* Route platform-specific manifests and device bridges to platforms/<platform>/. */
  let filePath = null;
  if (rel === 'device.js' || rel === 'appinfo.json' || rel === 'config.xml') {
    filePath = resolveFile(path.join(PLATFORMS_DIR, platform), rel);
  } else {
    filePath = resolveFile(APP_DIR, rel);
  }

  if (!filePath) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const baseHeaders = {
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Cache-Control': ext === '.mp4' ? 'public, max-age=3600' : 'no-store'
    };

    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        res.end();
        return;
      }
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? Math.min(parseInt(match[2], 10), stat.size - 1) : stat.size - 1;
      if (start > end || start >= stat.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        res.end();
        return;
      }
      res.writeHead(206, {
        ...baseHeaders,
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Content-Length': end - start + 1
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, {
      ...baseHeaders,
      'Content-Length': stat.size
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, HOST, () => {
  const mode = DEFAULT_PLATFORM === 'tizen' ? `Samsung Tizen${DEFAULT_MOCK ? ' (mock TV bridge)' : ''}` : 'LG webOS';
  console.log(`mtnview local preview server (${mode}) running at http://${HOST}:${PORT}`);
  console.log(`  Switch anytime: http://${HOST}:${PORT}/?platform=webos  |  http://${HOST}:${PORT}/?platform=tizen&mock=1`);
});
