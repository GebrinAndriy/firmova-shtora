import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const read = f => readFileSync(new URL('../assets/' + f, import.meta.url), 'utf8');
function slice(src, start, end) {
  const a = src.indexOf(start); assert.notEqual(a, -1, start);
  const b = src.indexOf(end, a + start.length); assert.notEqual(b, -1, end);
  return src.slice(a, b);
}

// The shared helpers from api.js, with the given admin setting.
function helpers(qtyDiscount) {
  const window = {};
  runInNewContext(slice(read('api.js'), '// Quantity discount: tiers', 'window.fshPromoMult'),
    { window, CFG: { qtyDiscount } });
  return window;
}

const TIERS = { on: true, tiers: [{ n: 3, pct: 20 }, { n: 2, pct: 10 }, { n: 4, pct: 30 }] };

test('the highest tier reached applies, and beyond the last one it stays', () => {
  const w = helpers(TIERS);
  assert.deepEqual([1, 2, 3, 4, 5, 9].map(n => w.fshQtyPct(n)), [0, 10, 20, 30, 30, 30]);
});

test('the next tier is offered until the top one', () => {
  const w = helpers(TIERS);
  assert.deepEqual({ ...w.fshQtyNext(1) }, { n: 2, pct: 10 });
  assert.deepEqual({ ...w.fshQtyNext(3) }, { n: 4, pct: 30 });
  assert.equal(w.fshQtyNext(4), null);
});

test('switched off or broken tiers give no discount', () => {
  assert.equal(helpers({ ...TIERS, on: false }).fshQtyPct(4), 0);
  assert.equal(helpers(undefined).fshQtyPct(4), 0);
  const w = helpers({ on: true, tiers: [{ n: 1, pct: 50 }, { n: 2, pct: 0 }, { n: 3, pct: 120 }, { n: '3', pct: '15' }] });
  assert.deepEqual([1, 2, 3].map(n => w.fshQtyPct(n)), [0, 0, 15]);
});

test('fabric discounts are off: no crossed-out prices', () => {
  const window = {};
  runInNewContext(slice(read('api.js'), 'window.fshPromoPct = function', '// Quantity discount: tiers'),
    { window, CFG: { promo: { on: true, percent: 40 }, fabrics: [{ id: 'a', promo: 30 }] } });
  assert.equal(window.fshPromoPct('a'), 0);
});

// The cart maths from kviz.js: blinds counted per blind, discount off the whole order.
function cartWith(cart, prices) {
  const ctx = { cart, priceWin: c => prices.get(c), window: helpers(TIERS) };
  runInNewContext(slice(read('kviz.js'), '// Blinds in the cart', 'function syncQty') +
    ';this.r={n:cartBlinds(),pct:qtyPct(),full:cartFull(),sum:cartSum(),w:шторN};', ctx);
  return ctx.r;
}

test('a window with two blinds counts as two, and the total is discounted', () => {
  const a = { blinds: [{}, {}] }, b = { blinds: [{}] };
  const r = cartWith([a, b], new Map([[a, 1800], [b, 900]]));
  assert.equal(r.n, 3);
  assert.equal(r.pct, 20);
  assert.equal(r.full, 2700);
  assert.equal(r.sum, 2160);
});

test('one blind pays full price; an individually priced blind leaves the total to the manager', () => {
  const a = { blinds: [{}] };
  assert.equal(cartWith([a], new Map([[a, 900]])).sum, 900);
  const b = { blinds: [{}] };
  assert.equal(cartWith([a, b], new Map([[a, 900], [b, null]])).sum, null);
});

test('the blind count reads naturally', () => {
  const { w } = cartWith([], new Map());
  assert.deepEqual([1, 2, 4, 5, 11, 21, 22].map(w),
    ['1 штору', '2 штори', '4 штори', '5 штор', '11 штор', '21 штору', '22 штори']);
});

test('the admin card lists the tiers as editable rows and starts from the site default', () => {
  const src = readFileSync(new URL('../admin/admin.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const ctx = { draft: {}, CFG: { qtyDiscount: TIERS } };
  runInNewContext(slice(src, 'const esc = s =>', '\n\n') + '\n' +
    slice(src, 'function qtyRow(t, i)', 'function нормалізуватиТарифи') + ';this.html = qtyCard();', ctx);
  assert.equal((ctx.html.match(/data-path="qtyDiscount\.tiers\.\d+\.n"/g) || []).length, 3);
  assert.match(ctx.html, /data-path="qtyDiscount\.on" checked/);
  assert.match(ctx.html, /data-delqty="2"/);
  assert.notEqual(ctx.draft.qtyDiscount, TIERS, 'the draft gets a copy, not the site default itself');
});
