// Lance Vitest depuis le chemin réel : sous Windows, un lecteur écrit « c: » au lieu
// de « C: » charge Vitest en double et fait échouer tous les tests.
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';

const cwd = realpathSync.native('.').replace(/^[a-z]:/, (l) => l.toUpperCase());
const r = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', ...process.argv.slice(2)], { cwd, stdio: 'inherit' });
process.exit(r.status ?? 1);
