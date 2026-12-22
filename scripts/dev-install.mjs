// Copies the built plugin into a test vault as "ReList (dev)", id relist-dev,
// so it can sit next to the ReList installed from Community plugins.
//
// The target folder is read from .dev-plugin-dir (one line, git-ignored), or
// from the RELIST_DEV_DIR environment variable. Run it with `npm run dev`,
// which builds first.

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

const CONFIG = '.dev-plugin-dir';
const dir = process.env.RELIST_DEV_DIR
  || (existsSync(CONFIG) ? readFileSync(CONFIG, 'utf8').trim() : '');

if (!dir) {
  console.error(`No target folder. Put it in ${CONFIG} (one line), or set RELIST_DEV_DIR.`);
  process.exit(1);
}

mkdirSync(dir, { recursive: true });
copyFileSync('main.js', join(dir, 'main.js'));
copyFileSync('styles.css', join(dir, 'styles.css'));

const manifest = JSON.parse(readFileSync('manifest.json', 'utf8'));
manifest.id = 'relist-dev';
manifest.name = 'ReList (dev)';
writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

console.log(`Installed ReList (dev) in ${dir}`);
