const dayMs = 86_400_000;
const minimumIncrease = 0.0025;

export function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

function dateRange(from, to) {
  const days = [];
  for (let time = Date.parse(from); time <= Date.parse(to); time += dayMs) {
    days.push(new Date(time).toISOString().slice(0, 10));
  }
  return days;
}

export function cleanUsage(input) {
  const grouped = new Map();
  const pairs = new Map();
  const dates = [];
  const issues = [];
  for (const source of input) {
    const { date, region, requests, errors, p95_ms, cost_usd } = source;
    const service = source.service.trim().toLowerCase();
    const pair = JSON.stringify([service, region]);
    const key = JSON.stringify([date, pair]);
    pairs.set(pair, { service, region });
    dates.push(date);
    if (source.service !== service) issues.push({ type: 'normalizedService', date, service, region });
    const value = { date, service, region, requests, errors, p95_ms, cost_usd };
    if (!grouped.has(key)) grouped.set(key, new Map());
    const values = grouped.get(key);
    const signature = JSON.stringify(value);
    if (values.has(signature)) issues.push({ type: 'duplicate', date, service, region });
    values.set(signature, value);
  }

  const rows = [];
  const from = dates.sort()[0];
  const to = dates.at(-1);
  for (const date of dateRange(from, to)) {
    for (const [pair, identity] of pairs) {
      const group = grouped.get(JSON.stringify([date, pair]));
      if (!group || group.size > 1) {
        const issue = { type: group ? 'conflict' : 'missingRow', date, ...identity };
        issues.push(issue);
        continue;
      }
      const row = group.values().next().value;
      if (row.cost_usd < 0 || row.cost_usd === null) {
        issues.push({ type: 'unknownCost', date, ...identity });
        row.cost_usd = null;
      }
      if (row.p95_ms === null) issues.push({ type: 'unknownLatency', date, ...identity });
      rows.push(row);
    }
  }

  return {
    from, to, rows, issues,
    pairs: [...pairs.values()],
    services: [...new Set([...pairs.values()].map(({ service }) => service))].sort(),
  };
}

function totals(rows) {
  let requests = 0;
  let errors = 0;
  let costCents = 0;
  let costRows = 0;
  for (const row of rows) {
    requests += row.requests;
    errors += row.errors;
    if (row.cost_usd !== null) {
      costCents += Math.round(row.cost_usd * 100);
      costRows++;
    }
  }
  return {
    requests, errors, costRows,
    cost: costRows ? costCents / 100 : null,
    errorRate: requests ? errors / requests : null,
  };
}

function compareWeeks(rows, days, pairCount) {
  if (days.length < 14) return { status: 'shortRange' };
  const recentStart = days.at(-7);
  const previousStart = days.at(-14);
  const previousRows = rows.filter(({ date }) => date >= previousStart && date < recentStart);
  const recentRows = rows.filter(({ date }) => date >= recentStart);
  if (previousRows.length !== 7 * pairCount || recentRows.length !== 7 * pairCount) {
    return { status: 'incomplete' };
  }
  const { errorRate: before } = totals(previousRows);
  const { errorRate: after } = totals(recentRows);
  if (before === null || after === null) return { status: 'noTraffic' };
  const increase = after - before;
  const alert = increase >= minimumIncrease ? { before, after, increase } : null;
  return { status: 'compared', alert };
}

export function usageFor(data, { service, from, to }) {
  const days = dateRange(from, to);
  const services = service ? [service] : data.services;
  const inScope = (row) => row.date >= from && row.date <= to && (!service || row.service === service);
  const rows = data.rows.filter(inScope);
  const pairCount = data.pairs.filter((pair) => !service || pair.service === service).length;
  const byService = services.map((name) => {
    const serviceRows = rows.filter((row) => row.service === name);
    const pairs = data.pairs.filter((pair) => pair.service === name);
    return {
      service: name,
      regions: pairs.map((pair) => pair.region),
      expected: days.length * pairs.length,
      reported: serviceRows.length,
      ...totals(serviceRows),
      trend: compareWeeks(serviceRows, days, pairs.length),
    };
  });
  const alerts = byService
    .filter(({ trend }) => trend.alert)
    .map(({ service, trend }) => ({ service, ...trend.alert }))
    .sort((a, b) => b.increase - a.increase);
  return {
    bounds: { from: data.from, to: data.to },
    services: data.services,
    filters: { service, from, to },
    expected: days.length * pairCount,
    reported: rows.length,
    ...totals(rows),
    byService,
    alerts,
    comparedServices: byService.filter(({ trend }) => trend.status === 'compared').length,
    daily: days.map((date) => {
      const dayRows = rows.filter((row) => row.date === date);
      return { date, reported: dayRows.length, expected: pairCount, ...totals(dayRows) };
    }),
    issues: data.issues.filter(inScope),
    rows,
  };
}
