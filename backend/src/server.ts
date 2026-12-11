import fs from 'fs';
import { config } from './config';
import { createApp } from './app';
import { seed } from './seed';

if (!fs.existsSync(config.dataFile)) {
  console.log('No data file found, creating one.');
  seed();
}

const server = createApp().listen(config.port, () => {
  console.log(`API listening on http://localhost:${config.port} (${config.env})`);
});

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
