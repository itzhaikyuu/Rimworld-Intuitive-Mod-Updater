import { spawn } from 'node:child_process';

/**
 * Read-only demo run: like `npm run dev`, but on a throwaway user-data folder
 * and with every writing IPC channel refused. The setup wizard treats it as a
 * first launch; nothing on the real machine is changed.
 */
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const child = spawn(npm, ['run', 'dev'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, RIMU_SANDBOX: '1' },
});

child.on('close', (code) => {
  process.exit(code ?? 0);
});
