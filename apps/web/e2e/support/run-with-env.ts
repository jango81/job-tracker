import { spawn } from 'node:child_process';
import { constants } from 'node:os';
import { apiEnv, webEnv } from './e2e-env.ts';

// Starts a server of the e2e run with exactly the environment from e2e-env.ts.
// The `env` option of a Playwright webServer is not relied on: Playwright may merge its
// own process environment into it, which would pass the whole shell (and any credentials
// in it) to the servers. This launcher sets the environment of the server itself.
//
// Usage: node run-with-env.ts <api|web> "<command>"

const PROFILES = { api: apiEnv, web: webEnv } as const;

function isProfile(value: string | undefined): value is keyof typeof PROFILES {
  return value !== undefined && Object.hasOwn(PROFILES, value);
}

const [profile, command] = process.argv.slice(2);

if (!isProfile(profile) || !command) {
  console.error(
    `Usage: node run-with-env.ts <${Object.keys(PROFILES).join('|')}> "<command>"`,
  );
  process.exit(2);
}

const child = spawn(command, {
  shell: true,
  stdio: 'inherit',
  env: PROFILES[profile](),
});

// Relays Ctrl+C and termination for manual runs. With `shell: true` the signal reaches
// the shell, not the server it started; Playwright does not depend on this, it stops a
// webServer by killing its whole process tree (group kill on POSIX, taskkill /T on
// Windows).
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => child.kill(signal));
}

child.on('error', (error) => {
  console.error(error);
  process.exit(1);
});

// A child killed by a signal exits with 128 + the signal number, as a shell reports it.
child.on('exit', (code, signal) => {
  process.exit(code ?? 128 + (signal ? constants.signals[signal] : 0));
});
