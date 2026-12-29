// Fails if any Angular component is not split into .ts + .html + .scss.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'client', 'src', 'app');
const problems = [];
let components = 0;

for (const entry of readdirSync(root, { recursive: true })) {
  const file = join(root, entry);
  if (!file.endsWith('.ts')) continue;
  const source = readFileSync(file, 'utf8');
  const count = (source.match(/@Component\s*\(/g) ?? []).length;
  if (count === 0) continue;
  components += count;

  const name = relative(root, file);
  if (count > 1) problems.push(`${name}: more than one component in a file`);
  if (/^\s*template\s*:/m.test(source)) problems.push(`${name}: inline template`);
  if (/^\s*styles\s*:/m.test(source)) problems.push(`${name}: inline styles`);

  const stem = basename(file, '.ts');
  for (const [key, ext] of [['templateUrl', 'html'], ['styleUrl', 'scss']]) {
    if (!source.includes(`${key}: './${stem}.${ext}'`)) problems.push(`${name}: missing ${key} for ${stem}.${ext}`);
    if (!existsSync(join(dirname(file), `${stem}.${ext}`))) problems.push(`${name}: ${stem}.${ext} does not exist`);
  }
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`OK: ${components} components, all split into .ts, .html and .scss`);
