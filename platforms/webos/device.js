/*
 * LG webOS TV Luna Service adapter (window.FrameDevice).
 * Wraps PalmServiceBridge / webOS.service for HDMI EIM discovery, app launching,
 * screensaver inhibition, OLED screen-off, and webOSRelaunch activation.
 * Keep strict ES5 (var, function) for webOS Chromium compatibility.
 */
(function () {
  'use strict';

  var CONFIG = {
    selfId: 'com.mtnview.launcher',
    defaultTimeoutMs: 8000,
    eimTimeoutMs: 6000,
    powerTimeoutMs: 5000
  };

  function hasLuna() {
    return !!(
      (window.webOS && window.webOS.service && typeof window.webOS.service.request === 'function') ||
      typeof window.PalmServiceBridge === 'function'
    );
  }

  function selfId() {
    try {
      if (window.webOSSystem && window.webOSSystem.identifier) return window.webOSSystem.identifier;
    } catch (err) { /* ignore */ }
    return CONFIG.selfId;
  }

  function unavailable(done) {
    done({
      message: 'Open mtnview on your LG TV to use this control.',
      detail: 'The web preview cannot control the TV.'
    });
  }

  function failure(err, fallbackMsg) {
    var detail = '';
    if (err) detail = err.errorText || err.message || err.name || (err.errorCode ? 'Error ' + err.errorCode : '');
    return {
      message: fallbackMsg || 'The TV could not open this screen.',
      detail: detail || 'Try again, or press the Home button on your LG remote.'
    };
  }

  function luna(service, method, params, done, timeoutMs) {
    var finished = false, bridge = null, req = null;
    var timer = setTimeout(function () {
      finish({ message: 'The TV did not respond. Please try again.' });
    }, timeoutMs || CONFIG.defaultTimeoutMs);

    function finish(err, res) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (bridge && typeof bridge.cancel === 'function') {
        try { bridge.cancel(); } catch (e) { /* ignore */ }
      }
      if (req && typeof req.cancel === 'function') {
        try { req.cancel(); } catch (e) { /* ignore */ }
      }
      done(err, res);
    }

    if (window.webOS && window.webOS.service && typeof window.webOS.service.request === 'function') {
      try {
        req = window.webOS.service.request(service, {
          method: method,
          parameters: params || {},
          onSuccess: function (res) { finish(null, res); },
          onFailure: function (err) { finish(failure(err)); }
        });
      } catch (err) {
        finish(failure(err));
      }
      return function () { finish({ message: 'Request cancelled.', cancelled: true }); };
    }

    if (typeof window.PalmServiceBridge === 'function') {
      try {
        bridge = new window.PalmServiceBridge();
        bridge.onservicecallback = function (msg) {
          var res;
          try { res = JSON.parse(msg); } catch (e) { finish(failure(e)); return; }
          if (res && res.returnValue === false) finish(failure(res));
          else finish(null, res || {});
        };
        bridge.call(service.replace(/\/$/, '') + '/' + method, JSON.stringify(params || {}));
      } catch (err) {
        finish(failure(err));
      }
      return function () { finish({ message: 'Request cancelled.', cancelled: true }); };
    }

    clearTimeout(timer);
    unavailable(done);
    return function () {};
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
        appId: 'com.webos.app.hdmi' + n,
        inputId: 'HDMI_' + n
      };
    });
  }

  /* Prefer SIMPLINK CEC OSD name, then recognizable URCU brand, then EIM label; normalize common names. */
  function cleanDeviceName(label, osdName, brandName, num) {
    var generic = /^hdmi[\s_-]*\d*$/i;
    var raw = '';
    if (osdName && !generic.test(osdName.trim())) raw = osdName.trim();
    else if (brandName && /^(?:ps[345]|playstation|xbox|nintendo\s*switch|apple\s*tv|roku|shield|nvidia\s*shield|chromecast|google\s*tv|fire\s*tv|steam\s*deck|tivo|blu-?ray)$/i.test(brandName.trim())) raw = brandName.trim();
    else if (label && !generic.test(label.trim())) raw = label.trim();
    else if (brandName && !generic.test(brandName.trim())) raw = brandName.trim();
    else return 'HDMI ' + num;
    if (/^apple\s*tv$/i.test(raw)) return 'Apple TV';
    if (/^nintendo\s*switch$/i.test(raw)) return 'Nintendo Switch';
    if (/^fire\s*tv$/i.test(raw)) return 'Fire TV';
    if (/^google\s*tv$/i.test(raw)) return 'Google TV';
    if (/^ps5\s+game\s+console$/i.test(raw)) return 'PS5';
    if (/^ps4\s+game\s+console$/i.test(raw)) return 'PS4';
    return raw;
  }

  function sources(done) {
    if (!hasLuna()) { unavailable(done); return; }
    luna('luna://com.webos.service.eim', 'getAllInputStatus', {}, function (err, res) {
      if (err || !res || !Array.isArray(res.devices)) {
        done(null, defaultHdmiList());
        return;
      }
      var list = [], seen = {};
      res.devices.forEach(function (dev) {
        var match = dev && typeof dev.id === 'string' && /^HDMI[_ ]?(\d+)$/i.exec(dev.id);
        var num = match ? parseInt(match[1], 10) : 0;
        if (!num || seen[num]) return;
        seen[num] = true;
        var subs = Array.isArray(dev.subList) ? dev.subList : [];
        var simplink = null, urcu = null, hasAudioCec = false, hasNonAudioCec = false, j;
        for (j = 0; j < subs.length; j++) {
          if (subs[j] && subs[j].id === 'SIMPLINK') {
            if (!simplink || subs[j].cecpDevType !== 5) simplink = subs[j];
            if (subs[j].cecpDevType === 5) hasAudioCec = true;
            else hasNonAudioCec = true;
          } else if (subs[j] && subs[j].id === 'URCU') {
            urcu = subs[j];
          }
        }
        var label = dev.label || '';
        var osdName = (simplink && simplink.osdName) || '';
        var brandName = (urcu && (urcu.brandName || urcu.labelName)) || '';
        var serviceType = (urcu && urcu.serviceType) || '';
        /* Detect dedicated audio/eARC soundbars/AVRs without hiding playback devices (e.g. Apple TV) that advertise both CEC types. */
        var isAudio = serviceType === 'audio'
          || (urcu && urcu.connectedInput === 'ARC')
          || (hasAudioCec && !hasNonAudioCec && !serviceType)
          || /sound\s*bar|sonos|bose|sennheiser|denon|marantz|yamaha|onkyo|home\s*theater|receiver|\bavr\b/i.test(label + ' ' + osdName);
        var pluggedIn = dev.hdmiPlugIn !== undefined ? !!dev.hdmiPlugIn : !!dev.connected;
        var isAwake = !!(dev.active || dev.activate || dev.hdmiSignalExist || (simplink && simplink.cecPower === 'On'));
        list.push({
          number: num,
          name: cleanDeviceName(label, osdName, brandName, num),
          label: label || ('HDMI ' + num),
          osdName: osdName,
          brandName: brandName,
          serviceType: serviceType,
          isAudio: isAudio,
          pluggedIn: pluggedIn,
          connected: !!dev.connected,
          active: isAwake,
          appId: dev.appId || ('com.webos.app.hdmi' + num),
          inputId: dev.id
        });
      });
      if (!list.length) { done(null, defaultHdmiList()); return; }
      list.sort(function (a, b) { return a.number - b.number; });
      done(null, list);
    }, CONFIG.eimTimeoutMs);
  }

  function setSource(port, done) {
    cancelSource();
    if (typeof port !== 'number' || !isFinite(port) || port < 1 || Math.floor(port) !== port) {
      done({ message: 'This HDMI input is not available.' });
      return;
    }
    if (!hasLuna()) { unavailable(done); return; }

    var finished = false, cancelInner = null;
    function finish(err, value) {
      if (finished) return;
      finished = true;
      if (sourceCancel === cancel) sourceCancel = null;
      done(err, value);
    }
    function cancel() {
      if (cancelInner) cancelInner();
      finish({ message: 'Input change cancelled.', cancelled: true });
    }
    sourceCancel = cancel;

    var hdmiAppId = 'com.webos.app.hdmi' + port;
    cancelInner = luna('luna://com.webos.applicationManager', 'launch', { id: hdmiAppId }, function (err) {
      if (finished) return;
      if (!err) { finish(null, { number: port, name: 'HDMI ' + port, appId: hdmiAppId }); return; }
      cancelInner = luna('luna://com.webos.service.eim', 'switchInput', { inputId: 'HDMI_' + port }, function (eimErr) {
        if (finished) return;
        if (!eimErr) finish(null, { number: port, name: 'HDMI ' + port, appId: hdmiAppId });
        else finish(failure(err, 'Could not switch to HDMI ' + port + '.'));
      });
    });
  }

  /* ---------- System Apps & Power Control ---------- */
  function launchApp(id, done) {
    if (!hasLuna()) { unavailable(done); return; }
    luna('luna://com.webos.applicationManager', 'launch', { id: id }, function (err) {
      done(err ? failure(err) : null);
    });
  }

  function home(done) {
    launchApp('com.webos.app.home', done);
  }

  function settings(done) {
    if (!hasLuna()) { unavailable(done); return; }
    luna('luna://com.webos.applicationManager', 'launch', { id: 'com.palm.app.settings' }, function (err) {
      if (!err) { done(null); return; }
      luna('luna://com.webos.applicationManager', 'launch', { id: 'com.webos.app.setting' }, function (err2) {
        done(err2 ? failure(err2, 'Could not open LG TV settings.') : null);
      });
    });
  }

  /* Keep the TV's stock screensaver from overriding mtnview's own OLED Ambient Mode. */
  var screenSaverBridge = null;
  function inhibitScreenSaver() {
    var Bridge = window.WebOSServiceBridge || window.PalmServiceBridge;
    if (typeof Bridge !== 'function' || screenSaverBridge) return;
    try {
      var id = selfId();
      screenSaverBridge = new Bridge();
      screenSaverBridge.onservicecallback = function (msg) {
        var data;
        try { data = JSON.parse(msg); } catch (e) { return; }
        if (data && data.state === 'Active' && data.timestamp) {
          try {
            var reply = new Bridge();
            reply.call('luna://com.webos.service.tvpower/power/responseScreenSaverRequest', JSON.stringify({
              clientName: id,
              ack: false,
              timestamp: data.timestamp
            }));
          } catch (e) { /* ignore */ }
        }
      };
      screenSaverBridge.call('luna://com.webos.service.tvpower/power/registerScreenSaverRequest', JSON.stringify({
        subscribe: true,
        clientName: id
      }));
    } catch (e) { screenSaverBridge = null; }
  }

  function allowScreenSaver() {
    if (!screenSaverBridge) return;
    try { if (typeof screenSaverBridge.cancel === 'function') screenSaverBridge.cancel(); } catch (e) { /* ignore */ }
    screenSaverBridge = null;
  }

  function turnOffScreen(done) {
    var cb = typeof done === 'function' ? done : function () {};
    if (!hasLuna()) { unavailable(cb); return; }
    luna('luna://com.webos.service.tvpower', 'power/turnOffScreen', { standbyMode: 'active' }, function (err) {
      if (!err) { cb(null); return; }
      luna('luna://com.webos.service.tvpower', 'power/turnOffScreen', {}, function (err2) {
        cb(err2 ? failure(err2, 'Could not turn off the screen.') : null);
      });
    }, CONFIG.powerTimeoutMs);
  }

  var INTERNAL_APPS = [
    'com.webos.app.home', 'com.webos.app.livetv', 'com.palm.app.settings',
    'com.webos.app.setting', 'com.webos.app.connectionwizard', 'com.webos.app.notificationcenter',
    'com.webos.app.voice', 'com.webos.app.screensaver', 'com.webos.app.factorywin',
    'com.webos.app.softwareupdate', 'com.webos.app.self-diagnosis', 'com.webos.app.quicksettings',
    'com.webos.app.inputcommon'
  ];

  function apps(done) {
    if (!hasLuna()) { unavailable(done); return; }
    luna('luna://com.webos.applicationManager', 'listLaunchPoints', {}, function (err, res) {
      if (err) { done(err); return; }
      var list = (res && Array.isArray(res.launchPoints)) ? res.launchPoints : [];
      var seen = {}, result = [], self = selfId();
      list.forEach(function (a) {
        if (!a || !a.id) return;
        var id = a.id, name = a.title || a.name || '';
        if (!name || id === self || seen[id] || INTERNAL_APPS.indexOf(id) >= 0) return;
        if (a.visible === false || /^com\.webos\.app\.hdmi\d+$/i.test(id)) return;
        if (/(?:service|worker|preview|plugin|sdk|factory|daemon|overlay)/i.test(name + ' ' + id)) return;
        seen[id] = true;
        result.push({ appId: id, name: name });
      });
      result.sort(function (a, b) { return a.name.toLowerCase().localeCompare(b.name.toLowerCase()); });
      done(null, result);
    }, 15000);
  }

  /* Re-activate the window and refresh inputs whenever webOS relaunches mtnview. */
  function init(hooks) {
    var onWake = hooks && typeof hooks.onWake === 'function' ? hooks.onWake : null;
    if (typeof document !== 'undefined' && document && typeof document.addEventListener === 'function') {
      document.addEventListener('webOSRelaunch', function () {
        if (window.PalmSystem && typeof window.PalmSystem.activate === 'function') window.PalmSystem.activate();
        if (window.webOSSystem && typeof window.webOSSystem.activate === 'function') window.webOSSystem.activate();
        if (onWake) onWake();
      });
    }
  }

  window.FrameDevice = {
    platform: 'webos',
    meta: {
      brand: 'LG',
      tvLabel: 'LG TV',
      tvMenuDesc: 'TV settings & LG Home',
      homeLabel: 'LG Home',
      homeMenuLabel: 'LG webOS Home',
      homeMenuDesc: 'Open LG\u2019s stock Home screen',
      appsMenuLabel: 'Installed webOS Apps',
      appsMenuDesc: 'Launch Homebrew, Plex, Jellyfin, YouTube & other TV apps',
      settingsMenuLabel: 'LG TV Settings',
      remoteName: 'Magic Remote',
      ambientLabel: 'OLED ambient mode',
      ambientSectionTitle: 'OLED Protection & Audio',
      redDesc: 'Blank the OLED panel immediately (keeps eARC audio playing)',
      sleepDesc: 'Blank OLED panel after extended Ambient Mode (Red button works anytime)',
      aboutDesc: 'LG webOS launcher \u00b7 custom Aerials via assets/aerials/manifest.json'
    },
    capabilities: {
      tvSettings: true,
      turnOffScreen: true,
      autoInputNames: true
    },
    isAvailable: hasLuna,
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
