/*
 * Samsung Tizen TV Device API adapter (window.FrameDevice).
 * Wraps tizen.systeminfo, tizen.tvwindow, tizen.application, tizen.tvinputdevice,
 * and webapis.appcommon ($WEBAPIS/webapis/webapis.js).
 *
 * Platform notes:
 * - Tizen VIDEOSOURCE exposes HDMI ports & connection state, not CEC device names
 *   (users can assign custom labels/icons or hide eARC ports in Settings -> HDMI Inputs).
 * - Public Tizen APIs disallow launching native TV Settings and hardware panel power-off;
 *   capabilities flags reflect this so app/main.js adapts cleanly.
 * - Keep strict ES5 (var, function) for Tizen 4.0+ Chromium compatibility.
 */
(function () {
  'use strict';

  var CONFIG = {
    selfId: 'mtnview001.mtnview',
    defaultTimeoutMs: 8000,
    sourceTimeoutMs: 6000,
    appsTimeoutMs: 15000
  };

  var COLOR_KEYS = ['ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue'];

  /*
   * Curated fallback list of well-known Samsung Tizen TV app IDs.
   * Newer Tizen firmware (6.5+) may restrict getAppsInfo() for public-signed certs
   * while still allowing tizen.application.launch(appId).
   */
  var FALLBACK_APPS = [
    { appId: '3201807016597', name: 'Apple TV' },
    { appId: '3201901017640', name: 'Disney+' },
    { appId: '3201907018807', name: 'Netflix' },
    { appId: '3201512006963', name: 'Plex' },
    { appId: '3201910019365', name: 'Prime Video' },
    { appId: '3201606009684', name: 'Spotify' },
    { appId: '3202203026841', name: 'Twitch' },
    { appId: '111299001912', name: 'YouTube' }
  ];

  function hasTizen() {
    return !!(
      window.tizen &&
      (window.tizen.systeminfo || window.tizen.tvwindow || window.tizen.application)
    );
  }

  function selfId() {
    try {
      if (window.tizen && window.tizen.application && typeof window.tizen.application.getCurrentApplication === 'function') {
        var cur = window.tizen.application.getCurrentApplication();
        if (cur && cur.appInfo && cur.appInfo.id) return cur.appInfo.id;
      }
    } catch (err) { /* ignore */ }
    return CONFIG.selfId;
  }

  function unavailable(done) {
    done({
      message: 'Open mtnview on your Samsung TV to use this control.',
      detail: 'The web preview cannot control the TV.'
    });
  }

  function failure(err, fallbackMsg) {
    var detail = '';
    if (err) detail = err.message || err.name || (err.code ? 'Error ' + err.code : '');
    return {
      message: fallbackMsg || 'The TV could not open this screen.',
      detail: detail || 'Try again, or press the Home button on your Samsung remote.'
    };
  }

  /* ---------- Remote Key Registration ---------- */
  function registerColorKeys() {
    if (!window.tizen || !window.tizen.tvinputdevice) return;
    var input = window.tizen.tvinputdevice;
    var registeredBatch = false;
    if (typeof input.registerKeyBatch === 'function') {
      try {
        input.registerKeyBatch(COLOR_KEYS);
        registeredBatch = true;
      } catch (err) { /* fall through to per-key registration */ }
    }
    if (!registeredBatch && typeof input.registerKey === 'function') {
      for (var i = 0; i < COLOR_KEYS.length; i++) {
        try { input.registerKey(COLOR_KEYS[i]); } catch (e) { /* ignore */ }
      }
    }
    /* Best-effort registration for physical Exit button (keyCode 10182) on older Samsung remotes. */
    if (typeof input.registerKey === 'function') {
      try { input.registerKey('Exit'); } catch (e2) { /* ignore */ }
    }
  }

  function init() {
    registerColorKeys();
  }

  /* ---------- HDMI Input Discovery & Switching ---------- */
  var sourceCancel = null;
  function cancelSource() { if (sourceCancel) sourceCancel(); }

  function defaultHdmiList() {
    return [1, 2, 3, 4].map(function (n) {
      return {
        number: n,
        name: 'HDMI ' + n,
        label: 'HDMI ' + n,
        osdName: '',
        brandName: '',
        serviceType: '',
        isAudio: false,
        pluggedIn: false,
        connected: false,
        active: false,
        appId: '',
        inputId: 'HDMI_' + n
      };
    });
  }

  /* Extract numeric HDMI port from a SystemInfoVideoSource object (returns 0 for non-HDMI). */
  function parseHdmiNumber(src) {
    if (!src) return 0;
    var type = String(src.type || '').toUpperCase();
    if (type !== 'HDMI' && type.indexOf('HDMI') !== 0) return 0;
    if (typeof src.number === 'number' && isFinite(src.number) && src.number >= 1) {
      return Math.floor(src.number);
    }
    var m = /(\d+)$/.exec(String(src.name || src.type || ''));
    return m ? parseInt(m[1], 10) : 0;
  }

  function activeHdmiNumber() {
    try {
      if (window.tizen && window.tizen.tvwindow && typeof window.tizen.tvwindow.getSource === 'function') {
        var cur = window.tizen.tvwindow.getSource();
        return parseHdmiNumber(cur);
      }
    } catch (err) { /* ignore */ }
    return 0;
  }

  function queryVideoSources(done) {
    if (!window.tizen || !window.tizen.systeminfo || typeof window.tizen.systeminfo.getPropertyValue !== 'function') {
      unavailable(done);
      return function () {};
    }
    var finished = false;
    var timer = setTimeout(function () {
      finish({ message: 'The TV did not respond. Please try again.' });
    }, CONFIG.sourceTimeoutMs);

    function finish(err, val) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      done(err, val);
    }

    try {
      window.tizen.systeminfo.getPropertyValue(
        'VIDEOSOURCE',
        function (videoSource) { finish(null, videoSource || {}); },
        function (err) { finish(failure(err, 'Could not read HDMI inputs.')); }
      );
    } catch (err) {
      finish(failure(err, 'Could not read HDMI inputs.'));
    }

    return function () { finish({ message: 'Request cancelled.', cancelled: true }); };
  }

  function sources(done) {
    if (!hasTizen()) { unavailable(done); return; }
    queryVideoSources(function (err, vs) {
      if (err || !vs) { done(null, defaultHdmiList()); return; }
      var connected = Array.isArray(vs.connected) ? vs.connected : [];
      var disconnected = Array.isArray(vs.disconnected) ? vs.disconnected : [];
      var activeNum = activeHdmiNumber();
      var list = [], seen = {};

      function addGroup(arr, isConnected) {
        for (var i = 0; i < arr.length; i++) {
          var src = arr[i];
          var num = parseHdmiNumber(src);
          if (!num || seen[num]) continue;
          seen[num] = true;
          var label = (src.name && typeof src.name === 'string') ? src.name.trim() : ('HDMI ' + num);
          list.push({
            number: num,
            name: label || ('HDMI ' + num),
            label: label || ('HDMI ' + num),
            osdName: '',
            brandName: '',
            serviceType: '',
            isAudio: false,
            pluggedIn: isConnected,
            connected: isConnected,
            active: isConnected && activeNum === num,
            appId: '',
            inputId: 'HDMI_' + num
          });
        }
      }

      addGroup(connected, true);
      addGroup(disconnected, false);
      if (!list.length) { done(null, defaultHdmiList()); return; }
      list.sort(function (a, b) { return a.number - b.number; });
      done(null, list);
    });
  }

  function findRawHdmiSource(vs, port) {
    var groups = [
      Array.isArray(vs && vs.connected) ? vs.connected : [],
      Array.isArray(vs && vs.disconnected) ? vs.disconnected : []
    ];
    for (var g = 0; g < groups.length; g++) {
      for (var i = 0; i < groups[g].length; i++) {
        if (parseHdmiNumber(groups[g][i]) === port) return groups[g][i];
      }
    }
    return null;
  }

  /* Background mtnview after switching HDMI so the input receives full-screen focus & Anynet+ CEC control. */
  function hideSelf() {
    try {
      if (window.tizen && window.tizen.application && typeof window.tizen.application.getCurrentApplication === 'function') {
        var cur = window.tizen.application.getCurrentApplication();
        if (cur && typeof cur.hide === 'function') { cur.hide(); return true; }
      }
    } catch (err) { /* ignore */ }
    return false;
  }

  function setSource(port, done) {
    cancelSource();
    if (typeof port !== 'number' || !isFinite(port) || port < 1 || Math.floor(port) !== port) {
      done({ message: 'This HDMI input is not available.' });
      return;
    }
    if (!hasTizen() || !window.tizen.tvwindow || typeof window.tizen.tvwindow.setSource !== 'function') {
      unavailable(done);
      return;
    }

    var finished = false, cancelInner = null;
    var timer = setTimeout(function () {
      finish({ message: 'The TV did not respond. Please try again.' });
    }, CONFIG.defaultTimeoutMs);

    function finish(err, value) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (sourceCancel === cancel) sourceCancel = null;
      done(err, value);
    }
    function cancel() {
      if (cancelInner) cancelInner();
      finish({ message: 'Input change cancelled.', cancelled: true });
    }
    sourceCancel = cancel;

    cancelInner = queryVideoSources(function (err, vs) {
      if (finished) return;
      if (err) { finish(err); return; }
      var target = findRawHdmiSource(vs, port);
      if (!target) {
        finish({ message: 'HDMI ' + port + ' was not found on this TV.' });
        return;
      }
      try {
        window.tizen.tvwindow.setSource(
          target,
          function () {
            if (finished) return;
            hideSelf();
            finish(null, { number: port, name: target.name || ('HDMI ' + port), inputId: 'HDMI_' + port });
          },
          function (setErr) {
            finish(failure(setErr, 'Could not switch to HDMI ' + port + '.'));
          }
        );
      } catch (e) {
        finish(failure(e, 'Could not switch to HDMI ' + port + '.'));
      }
    });
  }

  /* ---------- System Apps & Screen Saver ---------- */
  function launchApp(id, done) {
    var cb = typeof done === 'function' ? done : function () {};
    if (!hasTizen() || !window.tizen.application || typeof window.tizen.application.launch !== 'function') {
      unavailable(cb);
      return;
    }
    try {
      window.tizen.application.launch(
        id,
        function () { cb(null); },
        function (err) { cb(failure(err, 'Could not launch this app.')); }
      );
    } catch (err) {
      cb(failure(err, 'Could not launch this app.'));
    }
  }

  function home(done) {
    var cb = typeof done === 'function' ? done : function () {};
    if (!hasTizen() || !window.tizen.application || typeof window.tizen.application.getCurrentApplication !== 'function') {
      unavailable(cb);
      return;
    }
    try {
      window.tizen.application.getCurrentApplication().exit();
      cb(null);
    } catch (err) {
      cb(failure(err, 'Could not open Samsung Smart Hub.'));
    }
  }

  function settings(done) {
    var cb = typeof done === 'function' ? done : function () {};
    cb({
      message: 'Samsung TVs do not allow apps to open TV Settings directly.',
      detail: 'Press the Settings or Home button on your Samsung remote.'
    });
  }

  function setScreenSaverState(enable) {
    try {
      var appcommon = window.webapis && window.webapis.appcommon;
      if (!appcommon || typeof appcommon.setScreenSaver !== 'function') return;
      var states = appcommon.AppCommonScreenSaverState || { SCREEN_SAVER_OFF: 0, SCREEN_SAVER_ON: 1 };
      var state = enable ? states.SCREEN_SAVER_ON : states.SCREEN_SAVER_OFF;
      appcommon.setScreenSaver(state, function () {}, function () {});
    } catch (err) { /* ignore */ }
  }

  function inhibitScreenSaver() { setScreenSaverState(false); }
  function allowScreenSaver() { setScreenSaverState(true); }

  function turnOffScreen(done) {
    var cb = typeof done === 'function' ? done : function () {};
    /* Public Tizen APIs cannot cut panel power directly; allow system screensaver alongside pure-black overlay. */
    allowScreenSaver();
    cb(null);
  }

  function fallbackAppsCopy() {
    return FALLBACK_APPS.map(function (a) { return { appId: a.appId, name: a.name }; });
  }

  function apps(done) {
    if (!hasTizen() || !window.tizen.application) {
      unavailable(done);
      return;
    }
    if (typeof window.tizen.application.getAppsInfo !== 'function') {
      done(null, fallbackAppsCopy());
      return;
    }
    var finished = false;
    var timer = setTimeout(function () {
      finish(null, fallbackAppsCopy());
    }, CONFIG.appsTimeoutMs);

    function finish(err, res) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      done(err, res);
    }

    try {
      window.tizen.application.getAppsInfo(
        function (list) {
          var arr = Array.isArray(list) ? list : [];
          var seen = {}, result = [], self = selfId();
          for (var i = 0; i < arr.length; i++) {
            var a = arr[i];
            if (!a || !a.id) continue;
            var id = String(a.id), name = String(a.name || '').trim();
            if (!name || id === self || seen[id] || a.show === false) continue;
            if (/^(?:org\.tizen\.|com\.samsung\.tv\.(?:aria|system|setting)|sec\.)/i.test(id)) continue;
            if (/(?:service|worker|preview|plugin|sdk|factory|daemon|overlay|ime)/i.test(name + ' ' + id)) continue;
            seen[id] = true;
            result.push({ appId: id, name: name });
          }
          if (!result.length) { finish(null, fallbackAppsCopy()); return; }
          result.sort(function (a, b) { return a.name.toLowerCase().localeCompare(b.name.toLowerCase()); });
          finish(null, result);
        },
        function () { finish(null, fallbackAppsCopy()); }
      );
    } catch (err) {
      finish(null, fallbackAppsCopy());
    }
  }

  window.FrameDevice = {
    platform: 'tizen',
    meta: {
      brand: 'Samsung',
      tvLabel: 'Samsung TV',
      tvMenuDesc: 'Apps, inputs & Smart Hub',
      homeLabel: 'Smart Hub',
      homeMenuLabel: 'Samsung Smart Hub',
      homeMenuDesc: 'Exit mtnview to Samsung Smart Hub',
      appsMenuLabel: 'Installed TV Apps',
      appsMenuDesc: 'Launch Plex, Jellyfin, YouTube & other Samsung TV apps',
      settingsMenuLabel: 'Samsung TV Settings',
      remoteName: 'Samsung Remote',
      ambientLabel: 'Ambient mode',
      ambientSectionTitle: 'Screen Protection & Audio',
      redDesc: 'Black out the screen immediately',
      sleepDesc: 'Black out screen after extended Ambient Mode (Red button works anytime)',
      aboutDesc: 'Samsung Tizen launcher \u00b7 custom Aerials via assets/aerials/manifest.json'
    },
    capabilities: {
      tvSettings: false,
      turnOffScreen: false,
      autoInputNames: false
    },
    isAvailable: hasTizen,
    init: init,
    launchApp: launchApp,
    home: home,
    settings: settings,
    apps: apps,
    sources: sources,
    setSource: setSource,
    cancelSource: cancelSource,
    inhibitScreenSaver: inhibitScreenSaver,
    allowScreenSaver: allowScreenSaver,
    turnOffScreen: turnOffScreen
  };
}());
