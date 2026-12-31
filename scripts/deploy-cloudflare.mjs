import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const workerPrefix = 'AMATERASU_WORKER_';
const deployEnv = { ...process.env };
const workerSecrets = {};

for (const [name, value] of Object.entries(process.env)) {
  if (!name.startsWith(workerPrefix)) continue;
  delete deployEnv[name];
  if (value) workerSecrets[name.slice(workerPrefix.length)] = value;
}

const missing = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']
  .filter(name => !deployEnv[name]?.trim());
if (!workerSecrets.GOOGLE_SERVICE_ACCOUNT?.trim()) {
  missing.push(...['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN']
    .filter(name => !workerSecrets[name]?.trim()));
}
if (missing.length) {
  console.error('Missing GitHub Repository secrets: ' + missing.join(', '));
  process.exit(1);
}

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const sourceConfig = join(projectRoot, 'wrangler.jsonc');
const { config, error } = ts.parseConfigFileTextToJson(sourceConfig, readFileSync(sourceConfig, 'utf8'));
if (error) throw new Error('Could not read wrangler.jsonc for deployment.');

config.name = deployEnv.CLOUDFLARE_WORKER_NAME?.trim() || config.name;
delete deployEnv.CLOUDFLARE_WORKER_NAME;
// Worker settings supplied by GitHub use secret bindings. The app already has its own defaults.
delete config.vars;
const usersDb = deployEnv.CLOUDFLARE_USERS_DB_ID?.trim();
delete deployEnv.CLOUDFLARE_USERS_DB_ID;
if (usersDb) config.d1_databases = [{ binding: 'USERS_DB', database_name: 'rin-index-users', database_id: usersDb }];

const deployDirectory = mkdtempSync(join(tmpdir(), 'amaterasu-deploy-'));
const secretsPath = join(deployDirectory, 'secrets.json');
// Keep the generated config alongside the source config so Wrangler resolves both paths the same way.
const configPath = join(projectRoot, '.' + basename(deployDirectory) + '.json');
try {
  writeFileSync(secretsPath, JSON.stringify(workerSecrets), { mode: 0o600, flag: 'wx' });
  writeFileSync(configPath, JSON.stringify(config), { flag: 'wx' });
  if (usersDb) {
    const migration = spawnSync(process.execPath, [
      join(projectRoot, 'node_modules', 'wrangler', 'bin', 'wrangler.js'),
      'd1', 'execute', 'USERS_DB', '--remote', '--file', join(projectRoot, 'migrations', '0001_managed_users.sql'), '--config', configPath, '--yes',
    ], { cwd: projectRoot, env: deployEnv, stdio: 'inherit' });
    if (migration.error || migration.status !== 0) throw new Error('Could not initialize custom user database.');
  }
  const result = spawnSync(process.execPath, [
    join(projectRoot, 'node_modules', 'wrangler', 'bin', 'wrangler.js'),
    'deploy', '--config', configPath, '--secrets-file', secretsPath,
  ], { cwd: projectRoot, env: deployEnv, stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(configPath, { force: true });
  rmSync(secretsPath, { force: true });
  rmdirSync(deployDirectory);
}
