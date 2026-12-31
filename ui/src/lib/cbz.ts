// A bounded CBZ reader: only stored/deflated raster image entries, never paths or executable content.
export interface ComicPage { name:string; mime:string; offset:number; compressed:number; size:number; method:number }
const MAX_ARCHIVE=128*1024*1024,MAX_PAGE=20*1024*1024;
export function comicPages(buffer:ArrayBuffer):ComicPage[]{
 if(buffer.byteLength>MAX_ARCHIVE||buffer.byteLength<22)throw new Error('CBZ preview supports archives up to 128 MiB.');
 const v=new DataView(buffer),bytes=new Uint8Array(buffer);let end=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(v.getUint32(i,true)===0x06054b50&&i+22+v.getUint16(i+20,true)===bytes.length){end=i;break;}
 if(end<0||v.getUint16(end+4,true)||v.getUint16(end+6,true))throw new Error('Unsupported ZIP archive.');
 const count=v.getUint16(end+10,true),central=v.getUint32(end+16,true),length=v.getUint32(end+12,true);
 if(count>2000||central+length>end)throw new Error('Unsupported archive directory.');
 const pages:ComicPage[]=[];let p=central;
 for(let i=0;i<count;i++){
  if(p+46>central+length||v.getUint32(p,true)!==0x02014b50)throw new Error('Invalid ZIP directory.');
  const flags=v.getUint16(p+8,true),method=v.getUint16(p+10,true),compressed=v.getUint32(p+20,true),size=v.getUint32(p+24,true),nameLen=v.getUint16(p+28,true),extra=v.getUint16(p+30,true),comment=v.getUint16(p+32,true),local=v.getUint32(p+42,true);
  if(p+46+nameLen+extra+comment>central+length)throw new Error('Invalid ZIP entry.');
  const name=new TextDecoder().decode(bytes.subarray(p+46,p+46+nameLen));p+=46+nameLen+extra+comment;
  const ext=name.split('.').pop()?.toLowerCase()||'',mime=({jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',avif:'image/avif'} as Record<string,string>)[ext];
  if(!mime||name.startsWith('__MACOSX/'))continue;
  if(flags&1||![0,8].includes(method)||size>MAX_PAGE||local+30>central||v.getUint32(local,true)!==0x04034b50)throw new Error('Unsupported or oversized comic page.');
  const offset=local+30+v.getUint16(local+26,true)+v.getUint16(local+28,true);
  if(offset+compressed>central||(method===0&&compressed!==size))throw new Error('Invalid comic page.');
  pages.push({name,mime,offset,compressed,size,method});
 }
 return pages.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'}));
}
export async function comicImage(buffer:ArrayBuffer,page:ComicPage):Promise<Blob>{
 const blob=new Blob([buffer.slice(page.offset,page.offset+page.compressed)]);if(page.method===0)return new Blob([blob],{type:page.mime});
 const reader=blob.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();const parts:Uint8Array<ArrayBuffer>[]=[];let total=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>page.size||total>MAX_PAGE)throw new Error('Comic page exceeds its declared size.');parts.push(new Uint8Array(value));}}finally{await reader.cancel();}
 if(total!==page.size)throw new Error('Invalid comic page size.');return new Blob(parts,{type:page.mime});
}
