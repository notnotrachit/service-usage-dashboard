const byId = (id) => document.getElementById(id);
const number = new Intl.NumberFormat('en-US');
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const percent = new Intl.NumberFormat('en-US', { style: 'percent', minimumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const yearFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

const formatNumber = (value) => number.format(value);
const formatMoney = (value) => value === null ? '—' : money.format(value);
const formatRate = (value) => value === null ? '—' : percent.format(value);
const formatDate = (value) => dateFormat.format(new Date(value));
const dateLabel = (from, to) => from === to ? formatDate(from) : formatDate(from) + ' – ' + formatDate(to);
const points = (value) => (value * 100).toFixed(2) + ' pp';
const plural = (count, word) => count + ' ' + word + (count === 1 ? '' : 's');

const form = byId('filters');
const serviceInput = byId('service');
const fromInput = byId('from');
const toInput = byId('to');
let data;
let activeRequest;

function setText(id, value) {
  byId(id).textContent = value;
}

function setFilters(filters) {
  serviceInput.value = filters.service;
  fromInput.value = filters.from;
  toInput.value = filters.to;
}

function renderInsight() {
  const alert = data.alerts[0];
  const insight = byId('insight');
  const inspect = byId('inspect');
  insight.classList.toggle('attention', Boolean(alert));
  inspect.hidden = !alert || Boolean(data.filters.service);
  setText('insight-label', alert ? 'Needs attention' : '7-day comparison');
  const skipped = data.byService.length - data.comparedServices;
  if (!alert) {
    setText('insight-title', data.comparedServices ? 'No error-rate increases flagged' : 'Comparison unavailable');
    setText('insight-detail', data.daily.length < 14
      ? 'Select at least 14 days to compare two full weeks.'
      : data.comparedServices + ' of ' + data.byService.length + ' services had complete coverage and traffic in both weeks.');
    return;
  }
  const { service, before, after, increase } = alert;
  setText('insight-title', service + ' error rate is rising');
  const comparison = dateLabel(data.daily.at(-14).date, data.daily.at(-8).date) + ' vs. ' +
    dateLabel(data.daily.at(-7).date, data.daily.at(-1).date);
  const coverage = skipped ? ' Comparison unavailable for ' + plural(skipped, 'service') + '.' : '';
  setText('insight-detail', formatRate(before) + ' → ' + formatRate(after) + ' (+' + points(increase) + '). ' + comparison + '.' + coverage);
}

function renderMetrics() {
  setText('requests', formatNumber(data.requests));
  setText('requests-detail', data.reported + '/' + data.expected + ' records included');
  setText('rate', formatRate(data.errorRate));
  setText('rate-detail', formatNumber(data.errors) + ' failed requests');
  setText('cost', formatMoney(data.cost));
  setText('cost-detail', data.costRows === data.expected ? 'USD across reported records' :
    'USD · ' + plural(data.expected - data.costRows, 'record') + ' without cost');
}

function renderChart() {
  const chart = byId('chart');
  chart.replaceChildren();
  const maximum = Math.max(0.002, ...data.daily.map(({ errorRate }) => errorRate ?? 0));
  const step = Math.ceil(maximum * 1000 / 3) / 1000;
  const scale = step * 3;
  const axis = document.createElement('div');
  axis.className = 'axis';
  axis.setAttribute('aria-hidden', 'true');
  const tickFormat = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
  for (const tick of [scale, step * 2, step, 0]) {
    const label = document.createElement('span');
    label.textContent = tickFormat.format(tick);
    axis.append(label);
  }

  const plot = document.createElement('div');
  plot.className = 'plot';
  plot.style.setProperty('--days', data.daily.length);
  const caption = document.createElement('div');
  caption.className = 'dates';
  caption.setAttribute('aria-hidden', 'true');
  const tickIndices = [0, Math.floor((data.daily.length - 1) / 2), data.daily.length - 1];
  let incomplete = false;
  for (const [index, day] of data.daily.entries()) {
    const gap = day.reported < day.expected;
    incomplete ||= gap;
    const bar = document.createElement('button');
    const value = document.createElement('span');
    bar.type = 'button';
    bar.className = 'bar';
    bar.classList.toggle('partial', gap);
    bar.classList.toggle('missing', day.errorRate === null);
    value.style.setProperty('--height', (day.errorRate ?? 0) / scale * 100 + '%');
    const label = formatDate(day.date) + ' · ' + (day.errorRate === null ? 'Error rate unavailable' : formatRate(day.errorRate) + ' error rate') +
      ' · ' + day.reported + '/' + day.expected + ' records';
    bar.setAttribute('aria-label', label);
    bar.title = label;
    const showDetail = () => setText('chart-detail', label);
    bar.addEventListener('focus', showDetail);
    bar.addEventListener('mouseenter', showDetail);
    bar.addEventListener('click', showDetail);
    bar.append(value);
    plot.append(bar);
    if (tickIndices.includes(index)) {
      const date = document.createElement('span');
      date.textContent = formatDate(day.date);
      caption.append(date);
    }
  }
  chart.append(axis, plot, caption);
  setText('chart-range', dateLabel(data.filters.from, data.filters.to));
  setText('chart-detail', 'Select a day to see its rate and coverage.');
  byId('chart-coverage').hidden = !incomplete;
}

function serviceSignal(row) {
  const alert = row.trend.alert;
  if (alert) return { label: '+' + points(alert.increase), className: 'up', title: 'Error rate increased' };
  if (row.trend.status === 'compared') return { label: 'No alert', className: 'clear' };
  const labels = { incomplete: 'Incomplete data', shortRange: 'Range too short', noTraffic: 'No traffic' };
  return { label: labels[row.trend.status], className: 'unavailable' };
}

function renderServices() {
  if (!data) return;
  const query = byId('search').value.trim().toLowerCase();
  const shown = data.byService.filter(({ service, regions }) => [service, ...regions].some((value) => value.includes(query)));
  shown.sort((a, b) => (b.trend.alert?.increase ?? 0) - (a.trend.alert?.increase ?? 0) ||
    (b.errorRate ?? -1) - (a.errorRate ?? -1) || a.service.localeCompare(b.service));
  setText('service-count', shown.length + ' of ' + plural(data.byService.length, 'service'));
  const body = byId('service-rows');
  body.replaceChildren();
  if (!shown.length) {
    const empty = body.insertRow().insertCell();
    empty.colSpan = 5;
    empty.className = 'empty';
    empty.textContent = 'No services match your search.';
  }
  for (const row of shown) {
    const item = body.insertRow();
    const heading = document.createElement('th');
    heading.scope = 'row';
    const link = document.createElement('button');
    link.className = 'service-name';
    link.type = 'button';
    link.textContent = row.service;
    link.disabled = data.filters.service === row.service;
    link.addEventListener('click', () => inspectService(row.service));
    const region = document.createElement('small');
    region.textContent = row.regions.join(', ');
    heading.append(link, region);
    item.append(heading);
    const requests = item.insertCell();
    requests.textContent = formatNumber(row.requests);
    if (row.reported !== row.expected) {
      const coverage = document.createElement('small');
      coverage.textContent = row.reported + '/' + row.expected + ' records';
      requests.append(coverage);
    }
    item.insertCell().textContent = formatRate(row.errorRate);
    const cost = item.insertCell();
    cost.textContent = formatMoney(row.cost);
    if (row.costRows !== row.expected && row.cost !== null) {
      const coverage = document.createElement('small');
      coverage.textContent = 'Partial';
      cost.append(coverage);
    }
    const signal = serviceSignal(row);
    const status = document.createElement('span');
    status.className = 'signal ' + signal.className;
    status.textContent = signal.label;
    if (signal.title) status.title = signal.title;
    item.insertCell().append(status);
  }
}

function renderQuality() {
  const descriptions = {
    normalizedService: 'Standardized service name',
    duplicate: 'Removed duplicate',
    conflict: 'Excluded conflicting records',
    missingRow: 'Missing service record',
    unknownCost: 'Excluded negative or missing cost',
    unknownLatency: 'Latency unavailable',
  };
  setText('coverage', data.reported + '/' + data.expected + ' records included');
  const issues = byId('quality-issues');
  issues.replaceChildren();
  if (!data.issues.length) {
    const item = document.createElement('li');
    item.textContent = 'No data issues in this selection.';
    issues.append(item);
  }
  for (const { type, date, service, region } of data.issues) {
    const item = document.createElement('li');
    item.textContent = formatDate(date) + ' · ' + service + ' (' + region + ') · ' + descriptions[type];
    issues.append(item);
  }
}

function render() {
  if (serviceInput.options.length === 1) {
    for (const service of data.services) serviceInput.add(new Option(service, service));
    for (const input of [fromInput, toInput]) {
      input.min = data.bounds.from;
      input.max = data.bounds.to;
    }
  }
  setFilters(data.filters);
  setText('snapshot', 'Snapshot through ' + yearFormat.format(new Date(data.bounds.to)));
  setText('snapshot-date', yearFormat.format(new Date(data.bounds.to)));
  renderInsight();
  renderMetrics();
  renderChart();
  renderServices();
  renderQuality();
  form.hidden = false;
  byId('results').hidden = false;
}

async function load(filters) {
  activeRequest?.abort();
  const request = new AbortController();
  activeRequest = request;
  const params = new URLSearchParams(filters);
  byId('retry').hidden = true;
  byId('message').classList.remove('error');
  setText('message', 'Loading usage data…');
  try {
    const response = await fetch('/api/usage?' + params, { signal: request.signal });
    if (!response.ok) throw new Error((await response.json()).error);
    const result = await response.json();
    if (request.signal.aborted) return;
    data = result;
    render();
    setText('message', '');
  } catch (error) {
    if (request.signal.aborted) return;
    if (data) setFilters(data.filters);
    setText('message', error instanceof TypeError ? 'Could not connect to the usage API.' : error.message);
    byId('message').classList.add('error');
    byId('retry').onclick = () => load(filters);
    byId('retry').hidden = false;
  }
}

function inspectService(service) {
  byId('search').value = '';
  load({ ...data.filters, service });
  byId('overview').scrollIntoView();
  serviceInput.focus({ preventScroll: true });
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  load(new FormData(form));
});
byId('reset').addEventListener('click', () => {
  byId('search').value = '';
  load();
});
byId('inspect').addEventListener('click', () => inspectService(data.alerts[0].service));
byId('search').addEventListener('input', renderServices);
byId('quality-link').addEventListener('click', () => { byId('quality').open = true; });
load();
