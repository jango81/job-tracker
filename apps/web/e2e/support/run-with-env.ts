import { spawn } from 'node:child_process';
import { apiEnv, webEnv } from './e2e-env.ts';

// Starts a server of the e2e run with exactly the environment from e2e-env.ts.
// The `env` option of a Playwright webServer is not relied on: Playwright may merge its
// own process environment into it, which would pass the whole shell (and any credentials
// in it) to the servers. This launcher sets the environment of the server itself.
//
// Usage: node run-with-env.ts <api|web> "<command>"

const PROFILES = { api: apiEnv, web: webEnv } as const;

function isProfile(value: string | undefined): value is keyof typeof PROFILES {
  return value === 'api' || value === 'web';
}

const [profile, command] = process.argv.slice(2);

if (!isProfile(profile) || !command) {
  console.error('Usage: node run-with-env.ts <api|web> "<command>"');
  process.exit(2);
}

const child = spawn(command, {
  shell: true,
  stdio: 'inherit',
  env: PROFILES[profile](),
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => child.kill(signal));
}

child.on('error', (error) => {
  console.error(error);
  process.exit(1);
});

child.on('exit', (code) => {
  process.exit(code ?? 1);
});
