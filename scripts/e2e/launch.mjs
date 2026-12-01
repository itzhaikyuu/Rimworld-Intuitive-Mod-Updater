import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Electron entry for the end-to-end run.
 *
 * The profile is moved before anything else is imported, so every module that
 * asks Electron for the app-data folder gets the sandbox instead of the real
 * %APPDATA%\RIMU.
 */
const sandbox = process.env.RIMU_E2E_DIR;
const reportPath = process.env.RIMU_E2E_REPORT;

if (!sandbox || !reportPath) {
  console.log('E2E_CRASH missing RIMU_E2E_DIR/RIMU_E2E_REPORT');
  app.exit(2);
}

app.setPath('userData', path.join(sandbox, 'profile'));
app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  let code = 0;
  try {
    const bundle = process.env.RIMU_E2E_BUNDLE || 'backend.mjs';
    const { run } = await import(`./.build/${bundle}`);
    const report = await run(sandbox);
    const failed = report.checks.filter((check) => !check.ok);
    fs.writeFileSync(
      reportPath,
      JSON.stringify({ checks: report.checks }, null, 2),
      'utf-8'
    );
    console.log(
      `E2E ${report.checks.length - failed.length}/${report.checks.length} checks passed`
    );
    for (const check of failed) {
      console.log(`FAIL ${check.id} :: ${String(check.detail).slice(0, 500)}`);
    }
    code = failed.length > 0 ? 1 : 0;
  } catch (err) {
    console.log(`E2E_CRASH ${err?.stack ?? err}`);
    code = 2;
  } finally {
    app.exit(code);
  }
});
