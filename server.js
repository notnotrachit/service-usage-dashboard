import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { cleanUsage, isDate, usageFor } from './usage.js';

const data = cleanUsage(JSON.parse(await readFile(new URL('./service-usage.json', import.meta.url))));
const files = new Map([
  ['/', ['index.html', 'text/html']],
  ['/styles.css', ['styles.css', 'text/css']],
  ['/dashboard.js', ['dashboard.js', 'text/javascript']],
]);

function send(response, status, contentType, body) {
  response.writeHead(status, { 'Content-Type': contentType + '; charset=utf-8' });
  response.end(body);
}

export function createUsageServer() {
  return createServer(async (request, response) => {
    const json = (status, payload) => send(response, status, 'application/json', JSON.stringify(payload));
    if (request.method !== 'GET') {
      response.setHeader('Allow', 'GET');
      return json(405, { error: 'Use GET for this endpoint.' });
    }
    const { pathname, searchParams } = new URL(request.url, 'http://localhost');
    if (pathname === '/api/usage') {
      const service = searchParams.get('service') || '';
      const from = searchParams.get('from') ?? data.from;
      const to = searchParams.get('to') ?? data.to;
      if (service && !data.services.includes(service)) return json(400, { error: 'Unknown service.' });
      if (!isDate(from) || !isDate(to) || from > to || from < data.from || to > data.to) {
        return json(400, { error: 'Choose an ordered date range within the dataset.' });
      }
      return json(200, usageFor(data, { service, from, to }));
    }

    const file = files.get(pathname);
    if (!file) return json(404, { error: 'Page not found.' });
    const [name, contentType] = file;
    try {
      const body = await readFile(new URL('./public/' + name, import.meta.url));
      send(response, 200, contentType, body);
    } catch (error) {
      console.error(error);
      json(500, { error: 'Could not load the dashboard.' });
    }
  });
}
