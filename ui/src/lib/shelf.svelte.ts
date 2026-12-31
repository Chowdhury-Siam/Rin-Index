import type {DriveFile} from '../../../shared/types';
import {appState} from './stores.svelte';
export interface WatchRecord{file:DriveFile;at:number;seconds:number;duration:number;complete:boolean}
type Shelf={favorites:DriveFile[];recent:DriveFile[];watch:WatchRecord[]};
export const shelfState=$state({revision:0});
function key(){return 'rin-shelf-v1:'+(appState.config?.admin?'admin':appState.config?.viewer?'user:'+appState.config.viewer:'guest');}
export function shelf():Shelf{void shelfState.revision;try{return JSON.parse(localStorage.getItem(key())||'null')||{favorites:[],recent:[],watch:[]};}catch{return {favorites:[],recent:[],watch:[]};}}
function save(data:Shelf){try{localStorage.setItem(key(),JSON.stringify(data));shelfState.revision++;}catch{/* optional */}}
function safeFile(file:DriveFile){const {id,name,mimeType,size,drive,path,duplicate}=file;return {id,name,mimeType,size,drive,path,duplicate};}
export function favorite(file:DriveFile){const data=shelf();data.favorites=data.favorites.some(f=>f.id===file.id)?data.favorites.filter(f=>f.id!==file.id):[safeFile(file),...data.favorites].slice(0,250);save(data);}
export function recent(file:DriveFile){const data=shelf();data.recent=[safeFile(file),...data.recent.filter(f=>f.id!==file.id)].slice(0,100);save(data);}
export function watch(file:DriveFile,seconds:number,duration:number,complete=false){if(!Number.isFinite(seconds)||!Number.isFinite(duration)||duration<=0)return;const data=shelf();data.watch=[{file:safeFile(file),at:Date.now(),seconds,duration,complete},...data.watch.filter(r=>r.file.id!==file.id)].slice(0,200);save(data);}
export function clearHistory(){const data=shelf();data.watch=[];data.recent=[];save(data);}
