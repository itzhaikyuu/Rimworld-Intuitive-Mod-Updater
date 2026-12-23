import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUMP_KINDS,
  isVersionGreater,
  isValidVersion,
  resolveReleaseVersion,
  type BumpKind,
} from './versioning';

/**
 * Local release helper.
 *
 * Usage:
 *   npm run release:win                     # bump patch, verify, build, package
 *   npm run release:minor                   # bump minor
 *   npm run release:major                   # bump major
 *   npm run release:win -- --version 1.4.0  # explicit version
 *   npm run release:win -- --no-bump        # package current version
 *   npm run release:win -- --skip-checks    # skip lint/tests (not recommended)
 *
 * It never commits, tags, pushes, or publishes. It only updates local files
 * and writes installers into release/.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packagePath = path.join(root, 'package.json');
const lockPath = path.join(root, 'package-lock.json');

const args = process.argv.slice(2);

function flagValue(flag: string): string | undefined {
  const index = args.indexOf(flag);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`Missing value for ${flag}.`);
  }
  return value;
}

function run(command: string): void {
  console.log(`\n> ${command}`);
  const result = spawnSync(command, {
    cwd: root,
    stdio: 'inherit',
    shell: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`Command failed (exit ${result.status}): ${command}`);
  }
}

function warnAboutDirtyTree(): void {
  const result = spawnSync('git', ['status', '--porcelain'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (result.status === 0 && result.stdout.trim()) {
    console.warn(
      '\n[warn] The working tree has uncommitted changes. The release will use them as-is.\n'
    );
  }
}

function writeJson(file: string, value: unknown): void {
  const raw = readFileSync(file, 'utf8');
  const trailingNewline = raw.endsWith('\n') ? '\n' : '';
  writeFileSync(file, JSON.stringify(value, null, 2) + trailingNewline);
}

function updateVersionFiles(nextVersion: string): void {
  const pkg = JSON.parse(readFileSync(packagePath, 'utf8')) as {
    version?: string;
  };
  pkg.version = nextVersion;
  writeJson(packagePath, pkg);

  if (existsSync(lockPath)) {
    const lock = JSON.parse(readFileSync(lockPath, 'utf8')) as {
      version?: string;
      packages?: Record<string, { version?: string }>;
    };
    lock.version = nextVersion;
    if (lock.packages?.['']) {
      lock.packages[''].version = nextVersion;
    }
    writeJson(lockPath, lock);
  }
}

function main(): void {
  const bumpFlag = flagValue('--bump');
  const versionFlag = flagValue('--version');
  const noBump = args.includes('--no-bump');
  const skipChecks = args.includes('--skip-checks');

  if (bumpFlag && !BUMP_KINDS.includes(bumpFlag as BumpKind)) {
    throw new Error(
      `Invalid --bump "${bumpFlag}". Use one of: ${BUMP_KINDS.join(', ')}.`
    );
  }
  if (noBump && (bumpFlag || versionFlag)) {
    throw new Error('--no-bump cannot be combined with --bump or --version.');
  }
  if (versionFlag && !isValidVersion(versionFlag)) {
    throw new Error(`Invalid --version "${versionFlag}" (expected X.Y.Z).`);
  }

  const packageSnapshot = readFileSync(packagePath, 'utf8');
  const lockSnapshot = existsSync(lockPath)
    ? readFileSync(lockPath, 'utf8')
    : null;
  const currentVersion = (JSON.parse(packageSnapshot) as { version?: string })
    .version;
  if (!currentVersion) {
    throw new Error('package.json has no version field.');
  }

  const nextVersion = noBump
    ? currentVersion
    : resolveReleaseVersion(currentVersion, {
        bump: bumpFlag as BumpKind | undefined,
        version: versionFlag,
      });

  if (versionFlag && !isVersionGreater(nextVersion, currentVersion)) {
    throw new Error(
      `--version ${nextVersion} must be greater than the current ${currentVersion}.`
    );
  }

  console.log(`RIMU release: ${currentVersion} -> ${nextVersion}`);
  warnAboutDirtyTree();

  if (!skipChecks) {
    run('npm run lint');
    run('npm test');
  }

  let bumped = false;
  const restore = (): void => {
    writeFileSync(packagePath, packageSnapshot);
    if (lockSnapshot !== null) writeFileSync(lockPath, lockSnapshot);
  };

  try {
    if (nextVersion !== currentVersion) {
      updateVersionFiles(nextVersion);
      bumped = true;
      console.log(`\nUpdated package.json and package-lock.json to ${nextVersion}.`);
    }

    run('npm run dist:win');

    const latestYml = path.join(root, 'release', 'latest.yml');
    if (existsSync(latestYml)) {
      const match = readFileSync(latestYml, 'utf8').match(
        /^version:\s*(.+)$/m
      );
      const packagedVersion = match?.[1]?.trim();
      if (packagedVersion && packagedVersion !== nextVersion) {
        console.warn(
          `[warn] release/latest.yml says ${packagedVersion}, expected ${nextVersion}.`
        );
      } else {
        console.log(`\nrelease/latest.yml version: ${packagedVersion ?? 'unknown'}`);
      }
    } else {
      console.warn(
        '\n[warn] release/latest.yml was not produced; auto-update checksum verification will fall back to URL matching.'
      );
    }

    console.log(
      [
        '',
        `Release v${nextVersion} built locally.`,
        'Artifacts in release/: RIMU-Setup.exe, RIMU-Portable.exe, latest.yml',
        'Run `npm run dist:linux` and `npm run flatpak` for the Linux packages.',
        'Then upload every file that scripts/finalize-release.mjs lists to the GitHub release.',
        'No git commit, tag, push, or publish was performed.',
      ].join('\n')
    );
  } catch (err) {
    if (bumped) {
      restore();
      console.error(
        `\nRelease failed; package.json/package-lock.json restored to ${currentVersion}.`
      );
    }
    throw err;
  }
}

try {
  main();
} catch (err) {
  console.error(`\n[release] ${(err as Error).message}`);
  process.exitCode = 1;
}
