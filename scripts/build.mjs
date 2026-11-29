import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
// Serialize filesystem work on Windows to avoid competing directory creation
// when Next.js writes nested page segments in a synced folder.
const env = {...process.env};
if (process.platform === 'win32') env.UV_THREADPOOL_SIZE = '1';
const result = spawnSync(process.execPath, [require.resolve('next/dist/bin/next'), 'build', '--webpack', ...process.argv.slice(2)], {stdio: 'inherit', env});
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
