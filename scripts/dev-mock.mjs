import { spawn } from 'node:child_process';

/**
 * Development helper: runs `npm run dev` with the mock settings-folder conflict
 * switched on, so the in-app prompt can be checked without a real second
 * settings folder (and without any chance of moving or deleting one).
 *
 * Set as a script variable instead of relying on shell syntax, so it works the
 * same in cmd, PowerShell and Git Bash.
 */
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const child = spawn(npm, ['run', 'dev'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, RIMU_MOCK_SETTINGS_CONFLICT: '1' },
});

child.on('close', (code) => {
  process.exit(code ?? 0);
});
