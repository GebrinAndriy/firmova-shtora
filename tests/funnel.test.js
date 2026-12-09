import assert from 'node:assert/strict';
import { test } from 'node:test';

delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
process.env.ADMIN_PASSWORD_HASH = 'test-admin';
process.env.MANAGER_PASSWORD_HASH = 'test-manager';
process.env.ADMIN_SESSION_SECRET = 'test-secret';

const { makeCookie } = await import('../lib/auth.js');
const { push, hset } = await import('../lib/store.js');
const { default: funnel, деньКиєва } = await import('../api/funnel.js');

async function call({ method = 'GET', query = {}, body, ua = 'Mozilla/5.0 (iPhone)', ip = '10.0.0.1', auth = false } = {}) {
  const headers = { 'user-agent': ua, 'x-forwarded-for': ip };
  if (auth) headers.cookie = (await makeCookie('admin')).split(';')[0];
  const res = {
    code: 200, data: null, headers: {},
    status(c) { this.code = c; return this; },
    json(d) { this.data = d; return this; },
    end() { return this; },
    setHeader(k, v) { this.headers[k] = v; }
  };
  await funnel({ method, query, body, headers }, res);
  return res;
}

const сьогодні = () => деньКиєва(new Date());

test('steps are counted per source; bots and junk are not', async () => {
  for (const s of ['visit', 'visit', 'calc', 'price']) assert.equal((await call({ method: 'POST', body: JSON.stringify({ s, src: 'ads' }) })).code, 204);
  await call({ method: 'POST', body: { s: 'visit', src: 'other' } });
  await call({ method: 'POST', body: { s: 'visit', src: 'ads' }, ua: 'facebookexternalhit/1.1' });
  assert.equal((await call({ method: 'POST', body: { s: 'hack', src: 'ads' } })).code, 400);
  assert.equal((await call({ method: 'POST', body: 'not json' })).code, 400);

  const r = await call({ query: { days: '1' }, auth: true });
  const day = r.data.days.at(-1);
  assert.equal(day.day, сьогодні());
  assert.equal(day.ads.visit, 2);
  assert.equal(day.ads.calc, 1);
  assert.equal(day.ads.price, 1);
  assert.equal(day.other.visit, 1);
  assert.equal(деньКиєва(new Date(r.data.since)), сьогодні(), 'the start moment is recorded');
});

test('leads and payments come from the lead list, split by ad source', async () => {
  const at = new Date().toISOString();
  await push('leads', { id: 'f-1', at, source: 'Квіз-калькулятор', total: 900, utm: { fbclid: 'x' } });
  await push('leads', { id: 'f-2', at, source: 'Квіз-калькулятор', total: 500, utm: {} });
  await push('leads', { id: 'f-3', at, source: 'Чат', total: 700, utm: { fbclid: 'y' } });
  await hset('lead-status:h', 'f-1', 'оплачено');
  const r = await call({ query: { days: '7' }, auth: true });
  const day = r.data.days.at(-1);
  assert.equal(r.data.days.length, 7);
  assert.deepEqual([day.ads.lead, day.ads.paid, day.ads.paidSum], [1, 1, 900]);
  assert.deepEqual([day.other.lead, day.other.paid], [1, 0]);
  assert.deepEqual(r.data.paidList.map(x => [x.id, x.total, x.src, x.from]), [['f-1', 900, 'ads', 'калькулятор']]);
});

test('leads made before the counter started are left out', async () => {
  const since = (await call({ query: { days: '1' }, auth: true })).data.since;
  const before = new Date(Date.parse(since) - 1000).toISOString();
  await push('leads', { id: 'f-old', at: before, source: 'Квіз-калькулятор', total: 1910, utm: {} });
  await hset('lead-status:h', 'f-old', 'оплачено');
  const r = await call({ query: { days: '90' }, auth: true });
  const day = r.data.days.at(-1);
  assert.equal(day.other.paid, 0, 'the funnel step leaves it out');
  assert.ok(r.data.paidList.some(x => x.id === 'f-old' && x.total === 1910), 'the paid list still shows it');
});

test('the report needs a login; a flood from one address stops counting', async () => {
  assert.equal((await call({ query: {} })).code, 401);
  for (let i = 0; i < 45; i++) await call({ method: 'POST', body: { s: 'mode', src: 'other' }, ip: '10.9.9.9' });
  const day = (await call({ query: { days: '1' }, auth: true })).data.days.at(-1);
  assert.equal(day.other.mode, 40);
});

test('visits from a logged-in admin or manager are not counted', async () => {
  const before = (await call({ query: { days: '1' }, auth: true })).data.days.at(-1).other.size;
  const r = await call({ method: 'POST', body: { s: 'size', src: 'other' }, auth: true, ip: '10.1.2.3' });
  assert.equal(r.code, 204);
  const after = (await call({ query: { days: '1' }, auth: true })).data.days.at(-1).other.size;
  assert.equal(after, before);
});

test('a lead opened inside Instagram or Facebook counts as Facebook / Instagram', async () => {
  const at = new Date().toISOString();
  await push('leads', { id: 'f-ig', at, source: 'Квіз-калькулятор', total: 650, utm: {}, came: 'instagram' });
  await hset('lead-status:h', 'f-ig', 'оплачено');
  const r = await call({ query: { days: '1' }, auth: true });
  assert.equal(r.data.paidList.find(x => x.id === 'f-ig').src, 'ads');
});

test('any past day can be picked; a future or broken date falls back to today', async () => {
  const r = await call({ query: { days: '7', end: '2026-10-05' }, auth: true });
  assert.deepEqual(r.data.days.map(d => d.day), ['2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05']);
  for (const end of ['2999-01-01', '2026-02-30', 'junk']) {
    const x = await call({ query: { days: '1', end }, auth: true });
    assert.deepEqual(x.data.days.map(d => d.day), [сьогодні()]);
  }
});

test('funnel steps count people: a second lead from one phone and staff leads are not +1', async () => {
  const before = (await call({ query: { days: '1' }, auth: true })).data.days.at(-1).other;
  const at = new Date().toISOString();
  await push('leads', { id: 'p-1', at, source: 'Квіз-калькулятор', phone: '0671112233', total: 400, utm: {} });
  await push('leads', { id: 'p-2', at, source: 'Квіз-калькулятор', phone: '+38 067 111 22 33', total: 500, utm: {}, hold: 7 });
  await push('leads', { id: 'p-3', at, source: 'Квіз-калькулятор', phone: '0509998877', total: 300, utm: {}, staff: 'manager' });
  await hset('lead-status:h', 'p-1', 'оплачено');
  await hset('lead-status:h', 'p-2', 'оплачено');
  const r = await call({ query: { days: '1' }, auth: true });
  const after = r.data.days.at(-1).other;
  assert.equal(after.lead - before.lead, 1);
  assert.equal(after.paid - before.paid, 1);
  assert.equal(after.paidSum - before.paidSum, 900, 'money still counts both orders');
  assert.ok(r.data.paidList.some(x => x.id === 'p-2'), 'the paid list still shows every order');
});

test('visits are split by how they arrived and by device; junk values are ignored', async () => {
  const before = (await call({ query: { days: '1' }, auth: true })).data.days.at(-1).other;
  await call({ method: 'POST', body: { s: 'visit', src: 'other', via: 'google', dev: 'm' }, ip: '10.7.0.1' });
  await call({ method: 'POST', body: { s: 'visit', src: 'other', via: 'direct', dev: 'd' }, ip: '10.7.0.2' });
  await call({ method: 'POST', body: { s: 'visit', src: 'other', via: '<x>', dev: 'tv' }, ip: '10.7.0.3' });
  const after = (await call({ query: { days: '1' }, auth: true })).data.days.at(-1).other;
  assert.equal(after.visit - before.visit, 3);
  assert.equal(after.via.google - before.via.google, 1);
  assert.equal(after.via.direct - before.via.direct, 1);
  assert.equal(after.dev.m - before.dev.m, 1);
  assert.equal(after.dev.d - before.dev.d, 1);
  assert.equal(Object.keys(after.via).length, 6);
});

test('the first-screen A/B test: steps, leads and payments are counted per variant', async () => {
  const day = async () => (await call({ query: { days: '1' }, auth: true })).data.days.at(-1);
  const before = await day();
  await call({ method: 'POST', body: { s: 'visit', src: 'ads', ab: 'a' }, ip: '10.8.0.1' });
  await call({ method: 'POST', body: { s: 'visit', src: 'ads', ab: 'b' }, ip: '10.8.0.2' });
  await call({ method: 'POST', body: { s: 'calc', src: 'ads', ab: 'b' }, ip: '10.8.0.2' });
  await call({ method: 'POST', body: { s: 'visit', src: 'ads', ab: 'zzz' }, ip: '10.8.0.3' });
  await call({ method: 'POST', body: { s: 'visit', src: 'ads', ab: 'c' }, ip: '10.8.0.4' });
  await call({ method: 'POST', body: { s: 'price', src: 'ads', ab: 'c' }, ip: '10.8.0.4' });
  const at = new Date().toISOString();
  await push('leads', { id: 'ab-1', at, source: 'Квіз-калькулятор', phone: '0631110001', total: 700, utm: { fbclid: 'q' }, ab: 'b' });
  await hset('lead-status:h', 'ab-1', 'оплачено');
  const r = await call({ query: { days: '1' }, auth: true });
  const after = r.data.days.at(-1);
  const d = (v, k) => after.ab[v].ads[k] - before.ab[v].ads[k];
  assert.equal(after.ads.visit - before.ads.visit, 4, 'every visit still counts in the total');
  assert.deepEqual([d('c', 'visit'), d('c', 'price'), d('c', 'calc')], [1, 1, 0]);
  assert.deepEqual([d('a', 'visit'), d('b', 'visit'), d('b', 'calc'), d('a', 'calc')], [1, 1, 1, 0]);
  assert.deepEqual([d('b', 'lead'), d('b', 'paid'), d('b', 'paidSum'), d('a', 'lead')], [1, 1, 700, 0]);
  assert.equal(r.data.paidList.find(x => x.id === 'ab-1').ab, 'b');
});
