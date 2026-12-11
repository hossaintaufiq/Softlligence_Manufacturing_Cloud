// Builds the route tree for the single deployment out of the five apps, so each
// page is still written once, in its own app. The output (src/app) is not committed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'src', 'app');
// The sign-in app owns "/"; a route group keeps its layout to itself.
const apps = { sso: '(sso)', steel: 'steel', garments: 'garments', retail: 'retail', admin: 'admin' };

fs.rmSync(out, { recursive: true, force: true });

for (const [app, segment] of Object.entries(apps)) {
  const source = path.join(root, 'apps', app, 'src', 'app');
  for (const entry of fs.readdirSync(source, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const from = path.join(entry.parentPath, entry.name);
    const to = path.join(out, segment, path.relative(source, from));
    fs.mkdirSync(path.dirname(to), { recursive: true });
    if (!entry.name.endsWith('.tsx')) {
      fs.copyFileSync(from, to);
      continue;
    }
    const code = fs.readFileSync(from, 'utf8');
    const names = ['default', ...['metadata', 'viewport'].filter((n) => code.includes(`export const ${n}`))];
    const target = path.relative(path.dirname(to), from).replaceAll('\\', '/').replace(/\.tsx$/, '');
    fs.writeFileSync(to, `export { ${names.join(', ')} } from '${target}';\n`);
  }
}
console.log('Composed', Object.keys(apps).join(', '), 'into src/app');
