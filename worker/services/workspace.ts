import type {Context} from 'hono';
import {HTTPException} from 'hono/http-exception';
import type {AppEnv,Env} from '../types';
import type {Activity,TrashItem,SitePreferences} from '../../shared/types';
import type {DriveClient} from './drive-client';
export function database(env:Env){if(!env.USERS_DB)throw new HTTPException(503,{message:'Configure the D1 database first.'});return env.USERS_DB;}
export const actor=(c:Context<AppEnv>)=>c.get('admin')?'Administrator':c.get('member')?.username||c.get('viewer')||'Guest';
export async function audit(c:Context<AppEnv>,action:string,detail:string,bytes=0){
 if(!c.env.USERS_DB)return;try{await c.env.USERS_DB.prepare('INSERT INTO rin_activity(id,at,actor,action,detail,bytes) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),Date.now(),actor(c),action,detail.slice(0,500),bytes).run();}catch{console.warn('Could not record workspace activity');}
}
export function scope(c:Context<AppEnv>,client:DriveClient,chain:string[],write=false,bytes?:number){
 const p=c.get('member')?.policy;if(!p||(!write&&!p.restrictRead))return;
 if(p.driveIds.length&&!p.driveIds.includes(client.drive.id))throw new HTTPException(403,{message:'Drive outside your assigned scope.'});
 if(p.folderIds.length&&!chain.some(id=>p.folderIds.includes(id)))throw new HTTPException(403,{message:'Folder outside your assigned scope.'});
 if(bytes!==undefined&&p.maxFileBytes&&bytes>p.maxFileBytes)throw new HTTPException(403,{message:'File exceeds your upload limit.'});
}
export async function reserveUpload(c:Context<AppEnv>,bytes:number){
 const member=c.get('member'),limit=member?.policy?.dailyBytes;if(!member||!limit)return '';
 const d=database(c.env),id=crypto.randomUUID(),day=Math.floor(Date.now()/86400000);
 const result=await d.prepare('INSERT INTO rin_upload_budget(id,user_id,day,bytes) SELECT ?,?,?,? WHERE COALESCE((SELECT SUM(bytes) FROM rin_upload_budget WHERE user_id=? AND day=?),0)+?<=?').bind(id,member.id,day,bytes,member.id,day,bytes,limit).run();
 if(!result.meta.changes)throw new HTTPException(403,{message:'Daily upload quota reached.'});return id;
}
export async function preferences(env:Env):Promise<SitePreferences>{if(!env.USERS_DB)return {};const row=await env.USERS_DB.prepare("SELECT value FROM rin_preferences WHERE key='site'").first<{value:string}>();return row?JSON.parse(row.value):{};}
export function normalizePreferences(input:unknown){
 if(!input||typeof input!=='object')throw new HTTPException(400,{message:'Invalid preferences.'});const p=input as SitePreferences,o:SitePreferences={};
 if(typeof p.siteName==='string')o.siteName=p.siteName.trim().slice(0,100);
 if(typeof p.accent==='string'&&/^#[0-9a-f]{6}$/i.test(p.accent))o.accent=p.accent;
 if(p.theme&&['dark','light','system','amoled'].includes(p.theme))o.theme=p.theme;
 if(typeof p.announcement==='string')o.announcement=p.announcement.slice(0,500);
 if(typeof p.logo==='string'&&/^https:\/\/[^\s]+$/i.test(p.logo)&&p.logo.length<1000)o.logo=p.logo;
 if(typeof p.favicon==='string'&&/^https:\/\/[^\s]+$/i.test(p.favicon)&&p.favicon.length<1000)o.favicon=p.favicon;
 if(Array.isArray(p.hideSidebar))o.hideSidebar=p.hideSidebar.filter(x=>['Search','Favorites','History'].includes(x));
 if(p.homepage&&['files','favorites','history'].includes(p.homepage))o.homepage=p.homepage;
 if(typeof p.grid==='boolean')o.grid=p.grid;
 if(p.language==='en'||p.language==='bn')o.language=p.language;
 return o;
}
export async function savePreferences(env:Env,input:unknown){const o=normalizePreferences(input);await database(env).prepare("INSERT INTO rin_preferences(key,value) VALUES('site',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(JSON.stringify(o)).run();return o;
}
export async function dashboard(env:Env){
 const d=database(env),now=Date.now();
 const [users,sessions,events,stats,trash]=await Promise.all([d.prepare('SELECT count(*) AS count FROM managed_users').first<{count:number}>(),d.prepare('SELECT count(*) AS count FROM managed_sessions WHERE expires>?').bind(now).first<{count:number}>(),d.prepare('SELECT * FROM rin_activity ORDER BY at DESC LIMIT 100').all<Activity>(),d.prepare('SELECT actor,action,count(*) AS count,sum(bytes) AS bytes FROM rin_activity WHERE at>? GROUP BY actor,action').bind(now-86400000).all<{actor:string;action:string;count:number;bytes:number}>(),d.prepare('SELECT * FROM rin_trash ORDER BY at DESC LIMIT 100').all<TrashItem>()]);
 const usage=(await d.prepare('SELECT (SELECT count(*) FROM rin_activity) AS activityRows,(SELECT count(*) FROM rin_shares) AS shares,(SELECT count(*) FROM rin_upload_budget) AS reservations,(SELECT count(*) FROM rin_folder_cover) AS covers').first<{activityRows:number;shares:number;reservations:number;covers:number}>());
 return {usage,users:users?.count||0,sessions:sessions?.count||0,events:events.results,stats:stats.results,trash:trash.results};
}
