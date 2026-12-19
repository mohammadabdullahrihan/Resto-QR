// Regenerate docs/api.md from the route table. Usage: npm run docs:api
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../app.js';
import { buildApiDocs } from '../utils/routeTable.js';

const target = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../docs/api.md');
fs.writeFileSync(target, buildApiDocs(createApp()));
console.log(`Wrote ${target}`);
process.exit(0);
