import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { configSource, toEnv } from '../src/config-source';
import { settings } from '../../worker/settings';

const evaluate = (source: string) => toEnv(runInNewContext('const config = ' + source + '; config;'));
const same = (a: Record<string, string>, b: Record<string, string>) => assert.deepEqual(settings(a as never), settings(b as never));

test('the GDI-style settings block keeps every supplied value and means the same to the Worker', () => {
  const config = {
    SITE_NAME: 'My "Drive"\n// still a value $& $` ${1} \\ end',
    DRIVE_SCOPE: 'readonly',
    GOOGLE_REFRESH_TOKEN: 'token-"\\\n',
    DRIVES: JSON.stringify([{ id: 'root', name: 'Personal' }, { id: 'shared', name: 'Work' }]),
    INDEX_USERS: JSON.stringify([{ username: 'viewer', password: 'quotes" and \\slashes' }]),
    GOOGLE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'test@example.test', private_key: 'BEGIN\nkey\nEND\n' }),
    SHOW_QUOTA: 'false', FILES_PAGE_SIZE: '250',
    FUTURE_OPTION: 'preserved'
  };
  const source = configSource(config), env = evaluate(source);
  for (const [key, value] of Object.entries(config)) assert.equal(env[key], value, key);
  same(env, config);
  assert.match(source, /\/\/ ── Google Drive connection/);
  assert.match(source, /DRIVES: \[ +\/\/ .*\n {4}\{ id: "root", name: "Personal" \},/);
  assert.match(source, /SHOW_QUOTA: false, +\/\/ /);
  assert.match(source, /FILES_PAGE_SIZE: 250, +\/\/ /);
  assert.match(source, /SHOW_FILE_SIZE: true, +\/\/ /);
  assert.match(source, /INDEX_PUBLIC: false,/, 'visitor accounts make the index private');
});

test('every default shown in the block behaves like leaving the setting out', () => {
  for (const config of [{}, { SITE_NAME: 'Public settings only', DRIVE_ID: 'root' }, { GOOGLE_LOGIN: 'true', GOOGLE_LOGIN_USERS: '@example.com' }, { GOOGLE_LOGIN: 'true', ADMIN_EMAILS: 'a@example.com' }]) {
    const env = evaluate(configSource(config));
    same(env, config);
    for (const secret of ['GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN', 'ADMIN_PASSWORD', 'INDEX_USERS', 'DRIVES']) assert.equal(env[secret], undefined, secret);
  }
  assert.match(configSource({}), /INDEX_PUBLIC: true,/);
});
