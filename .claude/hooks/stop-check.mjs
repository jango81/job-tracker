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
const FINISHED = new Set(['completed', 'failed', 'killed', 'stopped']);

function shouldSkip(input) {
  return (
    input.stop_hook_active ||
    input.hook_event_name !== 'Stop' ||
    input.agent_id ||
    input.permission_mode === 'plan' ||
    (input.background_tasks ?? []).some((task) => !FINISHED.has(task.status))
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
  const filters = apps.map((app) => `--filter=@job-tracker/${app}`).join(' ');
  const command = `pnpm exec turbo run lint typecheck ${filters} --output-logs=errors-only --continue`;

  return new Promise((done, fail) => {
    // A shell is required to start pnpm.cmd on Windows; the command has no user input.
    const child = spawn(command, {
      cwd: root,
      shell: true,
      detached: process.platform !== 'win32',
      env: { ...process.env, FORCE_COLOR: '0' },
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

function report(apps, output) {
  // Turbo lists the failed tasks in its summary; fall back to every checked app.
  const summary = output.match(/^\s*Failed:.*$/m)?.[0] ?? '';
  const failed = apps.filter((app) => summary.includes(`@job-tracker/${app}#`));
  const names = (failed.length ? failed : apps).join(', ');
  const tail = output
    .trimEnd()
    .split(/\r?\n/)
    .slice(-MAX_LINES)
    .join('\n')
    .slice(-MAX_CHARS);
  process.stderr.write(
    `lint/typecheck failed in ${names}; send this to the developer subagent\n${tail}\n`,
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
    const systemMessage = `Stop check: lint/typecheck of ${apps.join(', ')} timed out and was skipped.`;
    process.stdout.write(JSON.stringify({ systemMessage }));
    return;
  }
  // No exit code means the checks were interrupted, so there is no result to keep.
  if (code === null) return;

  writeFileSync(stateFile, state);
  if (code !== 0) {
    report(apps, output);
    process.exitCode = 2;
  }
}

main().catch(() => {
  process.exitCode = 0;
});
