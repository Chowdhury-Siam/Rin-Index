import {Hono} from 'hono';
import {HTTPException} from 'hono/http-exception';
import type {AppEnv,DriveFile} from '../types';
import {FOLDER_MIME,type TrashItem} from '../../shared/types';
import {requireAdmin} from '../middleware/auth';
import {createBackup,restoreBackup,readBackupBody} from '../services/backup';
import {forgetStorage} from '../services/storage';
import {audit,database,dashboard,preferences,savePreferences} from '../services/workspace';
import {readJson,validId} from '../services/drive-client';
const workspace=new Hono<AppEnv>();workspace.use('*',requireAdmin);
workspace.get('/dashboard',async c=>c.json(await dashboard(c.env)));
workspace.get('/preferences',async c=>c.json({preferences:await preferences(c.env)}));
workspace.put('/preferences',async c=>c.json({preferences:await savePreferences(c.env,await readJson(c.req.raw))}));
workspace.post('/trash/:id',async c=>{
 const d=database(c.env),id=validId(c.req.param('id')),body=await readJson<{action?:unknown}>(c.req.raw),row=await d.prepare('SELECT * FROM rin_trash WHERE id=?').bind(id).first<TrashItem>();
 if(!row)throw new HTTPException(404,{message:'Trash item not found.'});const client=c.get('drive').forDrive(row.drive);await client.writable();await client.contained(row.parent);
 const file=await client.json<DriveFile>('/files/'+id,{fields:'id,name,parents,trashed'});if(!file.trashed||!file.parents?.includes(row.parent))throw new HTTPException(409,{message:'Item changed outside Rin Index.'});
 if(body.action==='restore'){await client.collision(row.parent,file.name);await client.json('/files/'+id,{fields:'id'},{method:'PATCH',body:JSON.stringify({trashed:false})});}
 else if(body.action==='delete'){const r=await client.request('/files/'+id,{},{method:'DELETE'});if(!r.ok)throw new HTTPException(502,{message:'Drive refused deletion.'});await r.body?.cancel();await forgetStorage(c.env,id);}
 else throw new HTTPException(400,{message:'Choose restore or delete.'});
 await d.prepare('DELETE FROM rin_trash WHERE id=?').bind(id).run();client.invalidateFolder(row.parent);await audit(c,String(body.action),file.name);return c.json({ok:true});
});
workspace.put('/cover',async c=>{
 const body=await readJson<{folderId:string;imageId?:string}>(c.req.raw),d=database(c.env),folderId=validId(body.folderId);
 const folder=await c.get('drive').locate(folderId);if(folder.file.mimeType!==FOLDER_MIME)throw new HTTPException(400,{message:'Select a folder.'});
 if(body.imageId){const image=await c.get('drive').forDrive(folder.drive).child(validId(body.imageId),folderId);
 if(!image.mimeType.startsWith('image/'))throw new HTTPException(400,{message:'Select an image inside the folder.'});
 await d.prepare('INSERT INTO rin_folder_cover(folder_id,image_id) VALUES(?,?) ON CONFLICT(folder_id) DO UPDATE SET image_id=excluded.image_id').bind(folderId,image.id).run();}
 else await d.prepare('DELETE FROM rin_folder_cover WHERE folder_id=?').bind(folderId).run();
 return c.json({ok:true});
});
workspace.post('/backup',async c=>{const body=await readJson<{passphrase?:unknown}>(c.req.raw);const data=await createBackup(c.env,body.passphrase);return c.json(data,200,{'Content-Disposition':'attachment; filename="rin-index-backup.json"','Cache-Control':'no-store'});});
workspace.post('/restore',async c=>{const body=await readBackupBody(c.req.raw),result=await restoreBackup(c.env,body.passphrase,body.backup,body.confirm);await audit(c,'restore database','Encrypted workspace backup');return c.json(result);});
export default workspace;
