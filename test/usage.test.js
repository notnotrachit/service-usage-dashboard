import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanUsage, usageFor } from '../usage.js';
import { createUsageServer } from '../server.js';

function usageRow(day, fields = {}) {
  return {
    date: '2026-10-' + String(day).padStart(2, '0'),
    service: 'search',
    region: 'ap-south-1',
    requests: 100,
    errors: 2,
    p95_ms: 200,
    cost_usd: 12,
    ...fields,
  };
}

test('cleans duplicate and conflicting rows while preserving traffic with unknown fields', () => {
  const rows = [
    usageRow(1),
    usageRow(1),
    usageRow(2),
    usageRow(2, { service: 'Search', requests: 500 }),
    usageRow(4, { requests: 900, errors: 3, cost_usd: -5, p95_ms: null }),
  ];
  const data = cleanUsage(rows);
  const result = usageFor(data, { from: data.from, to: data.to, service: 'search' });

  assert.deepEqual(data.services, ['search']);
  assert.equal(result.reported, 2);
  assert.equal(result.expected, 4);
  assert.equal(result.requests, 1000);
  assert.equal(result.errorRate, 5 / 1000);
  assert.equal(result.cost, 12);
  assert.equal(result.costRows, 1);
  assert.equal(result.rows[1].p95_ms, null);
  assert.deepEqual(result.daily.map(({ errorRate }) => errorRate), [0.02, null, null, 3 / 900]);
  assert.deepEqual(result.issues.map(({ type }) => type).sort(), [
    'conflict', 'duplicate', 'missingRow', 'normalizedService', 'unknownCost', 'unknownLatency',
  ]);
});

test('API flags the search regression and applies service and date filters inclusively', async (t) => {
  const server = createUsageServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));
  const base = 'http://127.0.0.1:' + server.address().port;

  const full = await (await fetch(base + '/api/usage')).json();
  assert.equal(full.services.length, 8);
  assert.equal(full.reported, 238);
  assert.deepEqual(full.alerts.map(({ service }) => service), ['search']);
  assert.equal(full.byService.find(({ service }) => service === 'web-gateway').trend.status, 'incomplete');

  const filtered = await fetch(base + '/api/usage?service=search&from=2026-10-24&to=2026-10-30');
  assert.equal(filtered.status, 200);
  const search = await filtered.json();
  assert.equal(search.rows.length, 7);
  assert.ok(search.rows.every((row) => row.service === 'search'));
  assert.equal(search.rows[0].date, '2026-10-24');
  assert.equal(search.rows.at(-1).date, '2026-10-30');
  assert.equal(search.errorRate, full.alerts[0].after);
  assert.equal(search.byService[0].trend.status, 'shortRange');

  for (const query of ['from=2026-02-30', 'from=2026-10-27&to=2026-10-23', 'service=unknown']) {
    assert.equal((await fetch(base + '/api/usage?' + query)).status, 400);
  }
  assert.equal((await fetch(base)).status, 200);
});
