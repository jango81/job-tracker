// Claude Code Stop hook: lint and typecheck the apps that have uncommitted code changes.
// Exit 0 means "let the session stop", exit 2 sends stderr back to the model.
// Internal errors exit 0 so that a broken hook never blocks a session.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const TIMEOUT_MS = 150_000;
const MAX_LINES = 30;
const MAX_CHARS = 2000;
const CHECKED_FILE =
  /^apps\/(api|web|e2e)\/(.*\/)?([^/]+\.([cm]?ts|tsx|[cm]?js)|tsconfig[^/]*\.json|package\.json|\.oxlintrc\.json)$/;

function shouldSkip(input) {
  // background_tasks lists only in-flight work. Shells are ignored: a dev server never ends.
  return (
    input.stop_hook_active ||
    input.hook_event_name !== 'Stop' ||
    input.agent_id ||
    input.permission_mode === 'plan' ||
    (input.background_tasks ?? []).some((task) => task.type !== 'shell')
  );
}

function git(cwd, ...args) {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    maxBuffer: 32 * 1024 * 1024,
  });
}

function changedFiles(root) {
  // With -z, a rename is followed by its old path as a separate entry without a status.
  const entries = git(
    root,
    'status',
    '--porcelain',
    '-z',
    '--untracked-files=all',
    '--',
    'apps',
  )
    .split('\0')
    .filter(Boolean);
  const paths = entries.map((entry) =>
    /^[ MADRCUT?!]{2} /.test(entry) ? entry.slice(3) : entry,
  );
  return paths.filter((path) => CHECKED_FILE.test(path)).sort();
}

function hashState(root, files) {
  const hash = createHash('sha256').update(git(root, 'rev-parse', 'HEAD'));
  for (const file of files) {
    const path = join(root, file);
    const content = existsSync(path) ? readFileSync(path) : null;
    hash.update(`\0${file}\0${content?.length ?? 'deleted'}\0`);
    if (content) hash.update(content);
  }
  return hash.digest('hex');
}

function killTree(child) {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
    });
  } else {
    process.kill(-child.pid, 'SIGKILL');
  }
}

function runChecks(root, apps) {
  // Turbo's JS entry point is run with node: no shell, and no `pnpm exec`.
  const args = [
    join(root, 'node_modules', 'turbo', 'bin', 'turbo'),
    'run',
    'lint',
    'typecheck',
    ...apps.map((app) => `--filter=@job-tracker/${app}`),
    '--output-logs=errors-only',
    '--continue',
  ];

  return new Promise((done, fail) => {
    const child = spawn(process.execPath, args, {
      cwd: root,
      detached: process.platform !== 'win32',
      env: {
        ...process.env,
        FORCE_COLOR: '0',
        // Turbo runs tasks with `pnpm run`, which would otherwise install
        // out-of-sync dependencies and rewrite the lockfile.
        pnpm_config_verify_deps_before_run: 'false',
      },
    });
    let output = '';
    const collect = (chunk) => {
      output = (output + chunk).slice(-100_000);
    };
    child.stdout.setEncoding('utf8').on('data', collect);
    child.stderr.setEncoding('utf8').on('data', collect);

    const timer = setTimeout(() => {
      killTree(child);
      done({ timedOut: true });
    }, TIMEOUT_MS);
    child.on('error', (error) => {
      clearTimeout(timer);
      fail(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      done({ code, output });
    });
  });
}

function skipMessage(reason) {
  process.stdout.write(
    JSON.stringify({ systemMessage: `Stop check: ${reason}` }),
  );
}

function report(failed, output) {
  const tail = output
    .trimEnd()
    .split(/\r?\n/)
    .slice(-MAX_LINES)
    .join('\n')
    .slice(-MAX_CHARS);
  process.stderr.write(
    `lint/typecheck failed in ${failed.join(', ')}; send this to the developer subagent\n${tail}\n`,
  );
}

async function main() {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  if (shouldSkip(input)) return;

  const root = git(input.cwd, 'rev-parse', '--show-toplevel').trim();
  if (!existsSync(join(root, 'node_modules'))) return;

  const files = changedFiles(root);
  if (!files.length) return;

  const gitDir = resolve(root, git(root, 'rev-parse', '--git-dir').trim());
  const stateFile = join(gitDir, 'stop-check-hash');
  const state = hashState(root, files);
  if (existsSync(stateFile) && readFileSync(stateFile, 'utf8') === state)
    return;

  const apps = [...new Set(files.map((file) => file.split('/')[1]))];
  const { timedOut, code, output } = await runChecks(root, apps);

  if (timedOut) {
    // Cached, so that the next stop does not wait for the same timeout again.
    writeFileSync(stateFile, state);
    skipMessage(`lint/typecheck of ${apps.join(', ')} timed out.`);
    return;
  }
  // No exit code means the checks were interrupted, so there is no result to keep.
  if (code === null) return;

  // Only a task named in Turbo's summary is a lint or type error; any other
  // failure comes from the tooling and is not cached.
  const summary =
    code === 0 ? '' : (output.match(/^\s*Failed:.*$/m)?.[0] ?? '');
  const failed = apps.filter((app) => summary.includes(`@job-tracker/${app}#`));
  if (code !== 0 && !failed.length) {
    skipMessage('lint/typecheck could not run, check turbo and pnpm.');
    return;
  }

  writeFileSync(stateFile, state);
  if (failed.length) {
    report(failed, output);
    process.exitCode = 2;
  }
}

main().catch(() => {
  process.exitCode = 0;
});
