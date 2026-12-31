import { HTTPException } from 'hono/http-exception';
import { USER_PERMISSIONS, type ManagedUser, type UserPermission } from '../../shared/types';
import type { Env } from '../types';
import { settings } from '../settings';
const encoder = new TextEncoder();
export const MEMBER_COOKIE = 'rin_member';
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
function hex(bytes: Uint8Array) { return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join(''); }
async function digest(value: string) { return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)))); }
async function passwordHash(password: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: 100000 }, key, 256)));
}
function equal(a: string, b: string) { let diff = a.length ^ b.length; for (let i = 0; i < 64; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i); return diff === 0; }
type Row = { id: string; username: string; salt: string; password_hash: string; permissions: string; enabled: number };
function view(row: Row): ManagedUser { return { id: row.id, username: row.username, permissions: (JSON.parse(row.permissions) as UserPermission[]).filter(p => USER_PERMISSIONS.includes(p)), enabled: !!row.enabled }; }
function db(env: Env) { if (!env.USERS_DB) throw new HTTPException(503, { message: 'User management requires the USERS_DB D1 binding.' }); return env.USERS_DB; }
export async function listUsers(env: Env) { const result = await db(env).prepare('SELECT * FROM managed_users ORDER BY username').all<Row>(); return result.results.map(view); }
type Input = { username?: unknown; password?: unknown; permissions?: unknown; enabled?: unknown };
export async function saveUser(env: Env, input: Input, id?: string) {
  const d = db(env), old = id ? await d.prepare('SELECT * FROM managed_users WHERE id=?').bind(id).first<Row>() : null;
  if (id && !old) throw new HTTPException(404, { message: 'User not found.' });
  const username = input.username === undefined ? old?.username : input.username;
  if (typeof username !== 'string' || !/^[A-Za-z0-9_.-]{3,64}$/.test(username)) throw new HTTPException(400, { message: 'Username must contain 3–64 letters, digits, dots, underscores or hyphens.' });
  if ([env.ADMIN_USERNAME || 'admin', ...settings(env).viewers.map(v => v.username)].some(v => v.toLowerCase() === username.toLowerCase())) throw new HTTPException(409, { message: 'That username is reserved.' });
  const permissions = input.permissions === undefined ? old ? view(old).permissions : [] : input.permissions;
  if (!Array.isArray(permissions) || permissions.some(p => !USER_PERMISSIONS.includes(p))) throw new HTTPException(400, { message: 'Invalid permissions.' });
  if (input.enabled !== undefined && typeof input.enabled !== 'boolean') throw new HTTPException(400, { message: 'Invalid enabled value.' });
  const enabled = input.enabled === undefined ? old?.enabled ?? 1 : Number(input.enabled);
  const password = input.password;
  if ((!old || password !== undefined) && (typeof password !== 'string' || password.length < 12 || password.length > 256)) throw new HTTPException(400, { message: 'Password must contain 12–256 characters.' });
  const salt = typeof password === 'string' ? random() : old!.salt, hash = typeof password === 'string' ? await passwordHash(password, salt) : old!.password_hash;
  const userId = id || crypto.randomUUID();
  const duplicate = await d.prepare('SELECT id FROM managed_users WHERE username=? COLLATE NOCASE AND id<>?').bind(username,userId).first();
  if (duplicate) throw new HTTPException(409, { message: 'That username already exists.' });
  const row: Row = { id: userId, username, salt, password_hash: hash, permissions: JSON.stringify([...new Set(permissions)]), enabled };
  const statement = old ? d.prepare('UPDATE managed_users SET username=?,salt=?,password_hash=?,permissions=?,enabled=? WHERE id=?').bind(username,salt,hash,row.permissions,enabled,userId) : d.prepare('INSERT INTO managed_users(id,username,salt,password_hash,permissions,enabled) VALUES(?,?,?,?,?,?)').bind(userId,username,salt,hash,row.permissions,enabled);
  if (old && (password !== undefined || !enabled || username !== old.username)) await d.batch([statement,d.prepare('DELETE FROM managed_sessions WHERE user_id=?').bind(userId)]);
  else await statement.run();
  return view(row);
}
export async function removeUser(env: Env,id: string) { const d=db(env); await d.batch([d.prepare('DELETE FROM managed_sessions WHERE user_id=?').bind(id),d.prepare('DELETE FROM managed_users WHERE id=?').bind(id)]); }
export async function loginMember(env: Env,username: string,password: string,ttl: number) {
  if (!env.USERS_DB || username.length > 64 || password.length > 256) return null;
  const d=env.USERS_DB, row=await d.prepare('SELECT * FROM managed_users WHERE username=? COLLATE NOCASE').bind(username).first<Row>();
  const hash=await passwordHash(password,row?.salt || 'invalid-account');
  if (!row || !equal(hash,row.password_hash) || !row.enabled) return null;
  const token=random(), expires=Date.now()+ttl*1000;
  await d.batch([d.prepare('DELETE FROM managed_sessions WHERE expires<=?').bind(Date.now()),d.prepare('INSERT INTO managed_sessions(token_hash,user_id,expires) VALUES(?,?,?)').bind(await digest(token),row.id,expires)]);
  return { token, user: view(row) };
}
export async function readMember(env: Env,token?: string) {
  if (!env.USERS_DB || !token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const row=await env.USERS_DB.prepare('SELECT u.* FROM managed_sessions s JOIN managed_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>? AND u.enabled=1').bind(await digest(token),Date.now()).first<Row>();
  return row ? view(row) : null;
}
export async function revokeMember(env: Env,token?: string) {
  if (env.USERS_DB && token && /^[a-f0-9]{64}$/.test(token)) await env.USERS_DB.prepare('DELETE FROM managed_sessions WHERE token_hash=?').bind(await digest(token)).run();
}
