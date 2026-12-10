import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../platforms/tizen/device.js', import.meta.url), 'utf8');

function loadDevice(globals = {}) {
  const windowObj = { ...globals };
  const ctx = vm.createContext({
    window: windowObj,
    setTimeout,
    clearTimeout
  });
  vm.runInContext(src, ctx);
  return windowObj.FrameDevice;
}

test('exposes Samsung Tizen metadata, capabilities, and unavailable error without tizen global', (_, done) => {
  const dev = loadDevice();
  assert.equal(dev.platform, 'tizen');
  assert.equal(dev.meta.brand, 'Samsung');
  assert.equal(dev.meta.tvLabel, 'Samsung TV');
  assert.equal(dev.capabilities.tvSettings, false);
  assert.equal(dev.capabilities.turnOffScreen, false);
  assert.equal(dev.capabilities.autoInputNames, false);
  assert.equal(dev.isAvailable(), false);
  dev.setSource(1, (err) => {
    assert.ok(err && /Samsung TV/i.test(err.message));
    done();
  });
});

test('init registers color keys via registerKeyBatch, best-effort Exit key, and falls back to registerKey', () => {
  const batchCalls = [];
  const singleOnBatch = [];
  const dev1 = loadDevice({
    tizen: {
      tvinputdevice: {
        registerKeyBatch(keys) { batchCalls.push(Array.from(keys)); },
        registerKey(k) { singleOnBatch.push(k); }
      }
    }
  });
  dev1.init();
  assert.deepEqual(batchCalls, [['ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue']]);
  assert.deepEqual(singleOnBatch, ['Exit']);

  const singleCalls = [];
  const dev2 = loadDevice({
    tizen: {
      tvinputdevice: {
        registerKey(k) { singleCalls.push(k); }
      }
    }
  });
  dev2.init();
  assert.deepEqual(singleCalls, ['ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue', 'Exit']);
});

test('sources combines connected & disconnected HDMI inputs, marks active source, and falls back on error', async () => {
  const dev1 = loadDevice({
    tizen: {
      systeminfo: {
        getPropertyValue(prop, ok) {
          assert.equal(prop, 'VIDEOSOURCE');
          setTimeout(() => ok({
            connected: [
              { type: 'TV', number: 1 },
              { type: 'HDMI', number: 3 },
              { type: 'HDMI', number: 1 }
            ],
            disconnected: [
              { type: 'HDMI', number: 2 },
              { type: 'HDMI', number: 4 }
            ]
          }), 0);
        }
      },
      tvwindow: {
        getSource() { return { type: 'HDMI', number: 1 }; }
      }
    }
  });
  assert.equal(dev1.isAvailable(), true);
  const list1 = await new Promise((resolve, reject) => dev1.sources((err, res) => (err ? reject(err) : resolve(res))));
  assert.deepEqual(Array.from(list1, (x) => [x.number, x.name, x.connected, x.pluggedIn, x.active]), [
    [1, 'HDMI 1', true, true, true],
    [2, 'HDMI 2', false, false, false],
    [3, 'HDMI 3', true, true, false],
    [4, 'HDMI 4', false, false, false]
  ]);

  const dev2 = loadDevice({
    tizen: {
      systeminfo: {
        getPropertyValue(_prop, _ok, fail) {
          setTimeout(() => fail({ name: 'SecurityError', message: 'denied' }), 0);
        }
      }
    }
  });
  const list2 = await new Promise((resolve, reject) => dev2.sources((err, res) => (err ? reject(err) : resolve(res))));
  assert.deepEqual(Array.from(list2, (x) => x.number), [1, 2, 3, 4]);
});

test('setSource passes raw VIDEOSOURCE object to tizen.tvwindow.setSource and hides app', (_, done) => {
  const rawHdmi2 = { type: 'HDMI', number: 2, _opaque: true };
  let receivedSource = null;
  let hidden = false;

  const dev = loadDevice({
    tizen: {
      systeminfo: {
        getPropertyValue(_prop, ok) {
          setTimeout(() => ok({ connected: [rawHdmi2], disconnected: [] }), 0);
        }
      },
      tvwindow: {
        setSource(srcObj, ok) {
          receivedSource = srcObj;
          setTimeout(() => ok(), 0);
        }
      },
      application: {
        getCurrentApplication() {
          return { hide() { hidden = true; } };
        }
      }
    }
  });

  dev.setSource(2, (err, input) => {
    assert.equal(err, null);
    assert.equal(input.number, 2);
    assert.strictEqual(receivedSource, rawHdmi2);
    assert.equal(hidden, true);
    done();
  });
});

test('setSource reports missing HDMI port cleanly', (_, done) => {
  const dev = loadDevice({
    tizen: {
      systeminfo: {
        getPropertyValue(_prop, ok) {
          setTimeout(() => ok({ connected: [{ type: 'HDMI', number: 1 }], disconnected: [] }), 0);
        }
      },
      tvwindow: {
        setSource() { assert.fail('should not call setSource'); }
      }
    }
  });

  dev.setSource(4, (err) => {
    assert.ok(err && /HDMI 4/i.test(err.message));
    done();
  });
});

test('apps lists installed Tizen apps and excludes self, hidden, and system packages', (_, done) => {
  const dev = loadDevice({
    tizen: {
      application: {
        getCurrentApplication() { return { appInfo: { id: 'mtnview001.mtnview' } }; },
        getAppsInfo(ok) {
          setTimeout(() => ok([
            { id: 'mtnview001.mtnview', name: 'mtnview', show: true },
            { id: 'org.tizen.browser', name: 'Internet', show: true },
            { id: 'com.samsung.tv.aria-video', name: 'Aria', show: true },
            { id: '111299001912', name: 'YouTube', show: true },
            { id: '3201512006963', name: 'Plex', show: true },
            { id: 'custom.hidden', name: 'Hidden App', show: false },
            { id: 'custom.service', name: 'Helper Service', show: true }
          ]), 0);
        }
      }
    }
  });

  dev.apps((err, list) => {
    assert.equal(err, null);
    assert.deepEqual(Array.from(list, (a) => [a.appId, a.name]), [
      ['3201512006963', 'Plex'],
      ['111299001912', 'YouTube']
    ]);
    done();
  });
});

test('apps falls back to curated Samsung app IDs when getAppsInfo is restricted or empty', async () => {
  const devDenied = loadDevice({
    tizen: {
      application: {
        getAppsInfo(_ok, fail) { setTimeout(() => fail({ name: 'SecurityError', message: 'denied' }), 0); }
      }
    }
  });
  const list1 = await new Promise((resolve, reject) => devDenied.apps((err, res) => (err ? reject(err) : resolve(res))));
  assert.ok(list1.length >= 6);
  assert.ok(list1.some((a) => a.appId === '111299001912' && a.name === 'YouTube'));
  assert.ok(list1.some((a) => a.appId === '3201512006963' && a.name === 'Plex'));

  const devEmpty = loadDevice({
    tizen: {
      application: {
        getAppsInfo(ok) { setTimeout(() => ok([]), 0); }
      }
    }
  });
  const list2 = await new Promise((resolve, reject) => devEmpty.apps((err, res) => (err ? reject(err) : resolve(res))));
  assert.ok(list2.length >= 6);
});

test('launchApp and home invoke tizen.application methods', async () => {
  const launched = [];
  let exited = false;
  const dev = loadDevice({
    tizen: {
      application: {
        launch(id, ok) { launched.push(id); setTimeout(() => ok(), 0); },
        getCurrentApplication() { return { exit() { exited = true; } }; }
      }
    }
  });

  await new Promise((resolve, reject) => dev.launchApp('111299001912', (err) => (err ? reject(err) : resolve())));
  assert.deepEqual(launched, ['111299001912']);

  await new Promise((resolve, reject) => dev.home((err) => (err ? reject(err) : resolve())));
  assert.equal(exited, true);
});

test('settings returns sandbox explanation and screensaver / turnOffScreen call webapis.appcommon', (_, done) => {
  const states = [];
  const dev = loadDevice({
    tizen: { application: {} },
    webapis: {
      appcommon: {
        AppCommonScreenSaverState: { SCREEN_SAVER_OFF: 0, SCREEN_SAVER_ON: 1 },
        setScreenSaver(state) { states.push(state); }
      }
    }
  });

  dev.inhibitScreenSaver();
  dev.allowScreenSaver();
  dev.turnOffScreen((err) => {
    assert.equal(err, null);
    assert.deepEqual(states, [0, 1, 1]);
    dev.settings((sErr) => {
      assert.ok(sErr && /Samsung TVs/i.test(sErr.message));
      done();
    });
  });
});
