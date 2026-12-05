import { createUsageServer } from './server.js';

const port = Number(process.env.PORT ?? 4173);
const server = createUsageServer();
server.listen(port, '127.0.0.1', () => {
  console.log('Dashboard running at http://127.0.0.1:' + server.address().port);
});
