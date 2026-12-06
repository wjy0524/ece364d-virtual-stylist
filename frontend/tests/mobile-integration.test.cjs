// Run with Node 24: node --test tests/mobile-integration.test.cjs
// Uses the real TS helpers/API client. Only native modules, auth and HTTP are
// replaced at the boundary; these tests never contact the shared backend.
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { registerHooks, stripTypeScriptTypes } = require('node:module');
const { pathToFileURL, fileURLToPath } = require('node:url');
const path = require('node:path');

const lib = path.resolve(__dirname, '../src/lib');
const originalFetch = globalThis.fetch;
const originalBase = process.env.EXPO_PUBLIC_API_URL;
const boundary = { session: null, getSession: null, calls: [], response: null };
globalThis.__virtualStylistTest = boundary;
process.env.EXPO_PUBLIC_API_URL = 'https://backend.test';

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL === pathToFileURL(path.join(lib, 'api.ts')).href) {
      const mocks = {
        'react-native': 'virtual-stylist-test:native',
        'expo-file-system': 'virtual-stylist-test:files',
        './supabase': 'virtual-stylist-test:auth',
      };
      if (mocks[specifier]) return { url: mocks[specifier], shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    const mocks = {
      'virtual-stylist-test:native': 'export const Platform = { OS: "web" };',
      'virtual-stylist-test:files': 'export class File {}',
      'virtual-stylist-test:auth': 'export const supabase = { auth: { getSession: () => globalThis.__virtualStylistTest.getSession() } };',
    };
    if (mocks[url]) return { format: 'module', source: mocks[url], shortCircuit: true };
    if (url.startsWith(pathToFileURL(lib + path.sep).href) && url.endsWith('.ts')) {
      return {
        format: 'module',
        source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8'), { mode: 'transform' }),
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

let api, preferences, measurements, createRequestGuard;

before(async () => {
  api = await import(pathToFileURL(path.join(lib, 'api.ts')).href);
  preferences = await import(pathToFileURL(path.join(lib, 'preferences.ts')).href);
  measurements = await import(pathToFileURL(path.join(lib, 'measurements.ts')).href);
  ({ createRequestGuard } = await import(pathToFileURL(path.join(lib, 'request-guard.ts')).href));
});

beforeEach(() => {
  boundary.session = { user: { id: 'account-a' }, access_token: 'test-token-a' };
  boundary.getSession = async () => ({ data: { session: boundary.session } });
  boundary.calls = [];
  boundary.response = {};
  globalThis.fetch = async (url, options) => {
    boundary.calls.push({ url, options });
    return new Response(JSON.stringify(boundary.response), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
});

after(() => {
  hooks.deregister();
  globalThis.fetch = originalFetch;
  if (originalBase === undefined) delete process.env.EXPO_PUBLIC_API_URL;
  else process.env.EXPO_PUBLIC_API_URL = originalBase;
  delete globalThis.__virtualStylistTest;
});

function focusGuard() {
  const guard = createRequestGuard();
  guard.mount();
  guard.focus();
  return guard;
}

test('a late response from an unmounted account is rejected', async () => {
  const guard = focusGuard();
  const request = guard.begin('closet');
  let resolve;
  const response = new Promise(done => { resolve = done; });
  const visible = [];
  const finish = response.then(items => { if (request.isCurrent()) visible.push(...items); });
  guard.unmount();
  resolve(['old account clothing']);
  await finish;
  assert.deepEqual(visible, []);
});

test('latest request wins when responses arrive out of order', () => {
  const guard = focusGuard();
  const old = guard.begin('outfits');
  const latest = guard.begin('outfits');
  assert.equal(old.isCurrent(), false);
  assert.equal(latest.isFocused(), true);
});

test('leaving a screen blocks delayed redirects without cancelling its own save result', () => {
  const guard = focusGuard();
  const save = guard.begin('save');
  guard.blur();
  assert.equal(save.isCurrent(), true);
  assert.equal(save.isFocused(), false);
  guard.focus();
  assert.equal(save.isFocused(), false);
});

test('unmount and remount cannot revive a request from the previous lifetime', () => {
  const guard = focusGuard();
  const old = guard.begin('load');
  guard.unmount();
  guard.mount();
  guard.focus();
  const next = guard.begin('load');
  assert.equal(old.isCurrent(), false);
  assert.equal(next.isCurrent(), true);
});

test('invalidating one operation preserves unrelated requests', () => {
  const guard = focusGuard();
  const load = guard.begin('load');
  const save = guard.begin('save');
  guard.invalidate('load');
  assert.equal(load.isCurrent(), false);
  assert.equal(save.isCurrent(), true);
});

test('all updated API functions reject data owned by a different account before HTTP', async () => {
  boundary.session = { user: { id: 'account-b' }, access_token: 'test-token-b' };
  const prefs = { aesthetics: ['casual'], preferred_fits: ['relaxed'], occasions: ['work'], disliked_items: ['wool'] };
  const outfit = { id: 'look-a', items: [{ id: 'item-a' }], occasion: 'Work', explanation: 'Example', ranking_score: 80 };
  const operations = [
    () => api.getItems('account-a'),
    () => api.getProducts('account-a'),
    () => api.addProduct('https://store.test/item', 'account-a'),
    () => api.getRecommendations('Work', 'account-a'),
    () => api.getSavedOutfits('account-a'),
    () => api.saveOutfit(outfit, 'account-a'),
    () => api.unsaveOutfit('look-a', 'account-a'),
    () => api.rateOutfit(outfit, true, 'account-a'),
    () => api.getMe('account-a'),
    () => api.savePreferences(prefs, 'account-a'),
    () => api.saveMeasurements({ chest: 96 }, 'account-a'),
    () => api.getProduct('product-a', 'account-a'),
    () => api.getSizeRecommendation('product-a', 'account-a'),
    () => api.reimportProduct('product-a', 'account-a'),
    () => api.updateProduct('product-a', { name: 'Updated' }, 'account-a'),
    () => api.deleteProduct('product-a', 'account-a'),
  ];
  for (const operation of operations) await assert.rejects(operation, /account changed/i);
  assert.equal(boundary.calls.length, 0);
});

test('account switching during asynchronous session lookup never sends the old form', async () => {
  let finishLookup;
  boundary.getSession = () => new Promise(resolve => { finishLookup = resolve; });
  const request = api.saveMeasurements({ waist: 80 }, 'account-a');
  const rejected = assert.rejects(request, /account changed/i);
  finishLookup({ data: { session: { user: { id: 'account-b' }, access_token: 'test-token-b' } } });
  await rejected;
  assert.equal(boundary.calls.length, 0);
});

test('sign-out blocks protected requests before HTTP', async () => {
  boundary.session = null;
  await assert.rejects(() => api.getMe('account-a'), /log in/i);
  assert.equal(boundary.calls.length, 0);
});

test('a preference save sends all preserved arrays with the matching token', async () => {
  const prefs = { aesthetics: ['casual', 'vintage'], preferred_fits: ['relaxed'], occasions: ['work'], disliked_items: ['wool'] };
  await api.savePreferences(prefs, 'account-a');
  assert.equal(boundary.calls.length, 1);
  const { url, options } = boundary.calls[0];
  assert.equal(url, 'https://backend.test/api/me/preferences');
  assert.equal(options.method, 'PUT');
  assert.equal(options.headers.get('Authorization'), 'Bearer test-token-a');
  assert.deepEqual(JSON.parse(options.body), prefs);
});

test('a size-recommendation HTTP failure remains an error for the screen to display', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ detail: 'Sizing temporarily unavailable' }), { status: 503 });
  await assert.rejects(() => api.getSizeRecommendation('product-a', 'account-a'), error => {
    assert.equal(error.status, 503);
    assert.match(error.message, /Sizing temporarily unavailable/);
    return true;
  });
});

test('changing one preference preserves the other saved fields and custom aesthetics', () => {
  const original = { aesthetics: ['vintage', 'casual'], preferred_fits: ['relaxed'], occasions: ['work'], disliked_items: ['wool'] };
  const loaded = preferences.readStylePreferences(original);
  const updated = { ...loaded, aesthetics: preferences.togglePreferenceValue(loaded.aesthetics, 'formal') };
  assert.deepEqual(updated.aesthetics, ['vintage', 'casual', 'formal']);
  assert.deepEqual(updated.preferred_fits, original.preferred_fits);
  assert.deepEqual(updated.occasions, original.occasions);
  assert.deepEqual(updated.disliked_items, original.disliked_items);
  assert.deepEqual(original.aesthetics, ['vintage', 'casual']);
});

test('malformed preference responses cannot become a destructive empty save', () => {
  assert.throws(() => preferences.readStylePreferences(null));
  assert.throws(() => preferences.readStylePreferences({ aesthetics: [] }));
  assert.throws(() => preferences.readStylePreferences({ aesthetics: [42], preferred_fits: [], occasions: [], disliked_items: [] }));
});

test('preference toggles handle case differences without duplicating a selection', () => {
  assert.deepEqual(preferences.togglePreferenceValue(['Casual', 'vintage'], 'casual'), ['vintage']);
  assert.deepEqual(preferences.addPreferenceValue(['Wool'], 'wool'), ['Wool']);
});

test('the local clothing-size key belongs to one account', () => {
  assert.notEqual(preferences.sizeStorageKey('account-a'), preferences.sizeStorageKey('account-b'));
  assert.notEqual(preferences.sizeStorageKey('account-a'), 'vs_size');
});

test('opening and saving measurements unchanged preserves exact stored values and unseen fields', () => {
  const original = { chest: 96.1234, waist: 81.27, sleeve: 63.72, foot_length: 27.04 };
  const displayed = measurements.formatMeasurementValues(original, 'in');
  const saved = measurements.mergeMeasurementValues(original, displayed, 'in');
  assert.deepEqual(saved, original);
  assert.notEqual(saved, original);
});

test('editing a measurement converts inches while preserving other values', () => {
  const original = { chest: 96.1234, waist: 81.27, sleeve: 63.72, foot_length: 27.04 };
  const values = measurements.formatMeasurementValues(original, 'in');
  values.waist = '33.5';
  const saved = measurements.mergeMeasurementValues(original, values, 'in');
  assert.equal(saved.waist, 85.09);
  assert.equal(saved.chest, original.chest);
  assert.equal(saved.sleeve, original.sleeve);
  assert.equal(saved.foot_length, original.foot_length);
  assert.equal(original.waist, 81.27);
});

test('clearing a visible measurement leaves unseen measurements intact', () => {
  const original = { chest: 96, sleeve: 63.7, foot_length: 27.1 };
  const values = measurements.formatMeasurementValues(original, 'cm');
  values.chest = '';
  assert.deepEqual(measurements.mergeMeasurementValues(original, values, 'cm'), { sleeve: 63.7, foot_length: 27.1 });
});

test('invalid and out-of-range measurements are rejected before saving', () => {
  for (const value of ['0', '-1', '300', '301', 'Infinity', 'abc']) {
    assert.throws(() => measurements.mergeMeasurementValues({}, { chest: value }, 'cm'), /chest/i);
  }
});

test('switching measurement units repeatedly does not round unchanged server values', () => {
  const original = { chest: 96.1234, waist: 81.27, sleeve: 63.72 };
  let current = original;
  for (const unit of ['in', 'cm', 'in', 'cm']) {
    current = measurements.mergeMeasurementValues(current, measurements.formatMeasurementValues(current, unit), unit);
  }
  assert.deepEqual(current, original);
});
