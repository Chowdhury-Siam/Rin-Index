// Byte-mode QR Code, error correction L, versions 6, 10 and 15.
// Purely local: no share URL is ever sent to a QR generation service.
type QRSpec={version:number;data:number;ecc:number;blocks:number;centers:number[]};
const specs:QRSpec[]=[
 {version:6,data:136,ecc:18,blocks:2,centers:[6,34]},
 {version:10,data:274,ecc:18,blocks:4,centers:[6,28,50]},
 {version:15,data:523,ecc:22,blocks:6,centers:[6,26,48,70]}
];
function mul(a:number,b:number){let result=0;while(b){if(b&1)result^=a;b>>=1;a<<=1;if(a&256)a^=0x11d;}return result;}
function parity(data:number[],count:number){
 let polynomial=[1],root=1;
 for(let i=0;i<count;i++){const next=new Array<number>(polynomial.length+1).fill(0);for(let j=0;j<polynomial.length;j++){next[j]^=polynomial[j];next[j+1]^=mul(polynomial[j],root);}polynomial=next;root=mul(root,2);}
 const remainder=[...data,...new Array<number>(count).fill(0)];
 for(let i=0;i<data.length;i++){const factor=remainder[i];if(factor)for(let j=0;j<polynomial.length;j++)remainder[i+j]^=mul(polynomial[j],factor);}
 return remainder.slice(data.length);
}
function codewords(bytes:Uint8Array,spec:QRSpec){
 const bits:number[]=[];const put=(value:number,width:number)=>{for(let j=width-1;j>=0;j--)bits.push(value>>>j&1);};
 put(4,4);put(bytes.length,spec.version<10?8:16);for(const byte of bytes)put(byte,8);
 put(0,Math.min(4,spec.data*8-bits.length));while(bits.length%8)bits.push(0);
 const data:number[]=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((a,b)=>a*2+b,0));
 for(let i=0;data.length<spec.data;i++)data.push(i%2?0x11:0xec);
 const blocks:number[][]=[],check:number[][]=[];let offset=0;const short=Math.floor(spec.data/spec.blocks),long=spec.data%spec.blocks;
 for(let i=0;i<spec.blocks;i++){const length=short+(i>=spec.blocks-long?1:0),block=data.slice(offset,offset+length);offset+=length;blocks.push(block);check.push(parity(block,spec.ecc));}
 const result:number[]=[];for(let i=0;i<short+(long?1:0);i++)for(const block of blocks)if(i<block.length)result.push(block[i]);for(let i=0;i<spec.ecc;i++)for(const block of check)result.push(block[i]);return result;
}
const bit=(v:number,i:number)=>!!(v>>>i&1);
function maskBit(mask:number,x:number,y:number){
 switch(mask){case 0:return (x+y)%2===0;case 1:return y%2===0;case 2:return x%3===0;case 3:return (x+y)%3===0;case 4:return (Math.floor(y/2)+Math.floor(x/3))%2===0;case 5:return x*y%2+x*y%3===0;case 6:return (x*y%2+x*y%3)%2===0;default:return ((x+y)%2+x*y%3)%2===0;}
}
function matrix(spec:QRSpec,words:number[],mask:number){
 const n=17+spec.version*4,modules=Array.from({length:n},()=>new Array<boolean>(n).fill(false)),fixed=Array.from({length:n},()=>new Array<boolean>(n).fill(false));
 function set(x:number,y:number,on:boolean){if(x>=0&&y>=0&&x<n&&y<n){modules[y][x]=on;fixed[y][x]=true;}}
 for(let i=0;i<n;i++){set(6,i,i%2===0);set(i,6,i%2===0);}
 for(const [cx,cy] of [[3,3],[n-4,3],[3,n-4]])for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const ring=Math.max(Math.abs(dx),Math.abs(dy));set(cx+dx,cy+dy,ring!==2&&ring!==4);}
 for(const cy of spec.centers)for(const cx of spec.centers){if((cx===6&&cy===6)||(cx===6&&cy===n-7)||(cx===n-7&&cy===6))continue;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(cx+dx,cy+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1);}
 const fmt=8|mask;let remainder=fmt;for(let i=0;i<10;i++)remainder=(remainder<<1)^((remainder>>>9)*0x537);const format=((fmt<<10)|remainder)^0x5412;
 for(let i=0;i<=5;i++)set(8,i,bit(format,i));set(8,7,bit(format,6));set(8,8,bit(format,7));set(7,8,bit(format,8));for(let i=9;i<15;i++)set(14-i,8,bit(format,i));
 for(let i=0;i<8;i++)set(n-1-i,8,bit(format,i));for(let i=8;i<15;i++)set(8,n-15+i,bit(format,i));set(8,n-8,true);
 if(spec.version>=7){let r=spec.version;for(let i=0;i<12;i++)r=(r<<1)^((r>>>11)*0x1f25);const version=(spec.version<<12)|r;for(let i=0;i<18;i++){const x=n-11+i%3,y=Math.floor(i/3);set(x,y,bit(version,i));set(y,x,bit(version,i));}}
 let index=0,up=true;
 for(let right=n-1;right>=1;right-=2){if(right===6)right=5;for(let v=0;v<n;v++){const y=up?n-1-v:v;for(let i=0;i<2;i++){const x=right-i;if(fixed[y][x])continue;const on=index<words.length*8&&bit(words[Math.floor(index/8)],7-index%8);modules[y][x]=on!==maskBit(mask,x,y);index++;}}up=!up;}
 if(index<words.length*8)throw new Error('QR capacity mismatch.');
 return modules;
}
function penalty(m:boolean[][]){
 const n=m.length;let score=0,dark=0;
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){if(m[y][x])dark++;if(x&&y&&m[y][x]===m[y-1][x]&&m[y][x]===m[y][x-1]&&m[y][x]===m[y-1][x-1])score+=3;}
 for(let i=0;i<n;i++)for(const line of [m[i],m.map(row=>row[i])]){let run=1;for(let j=1;j<n;j++){if(line[j]===line[j-1])run++;else{if(run>=5)score+=run-2;run=1;}}if(run>=5)score+=run-2;const s=line.map(v=>v?'1':'0').join('');for(let j=0;j<=n-11;j++)if(s.slice(j,j+11)==='10111010000'||s.slice(j,j+11)==='00001011101')score+=40;}
 return score+Math.floor(Math.abs(dark*100/n/n-50)/5)*10;
}
export function qrMatrix(text:string,forcedMask?:number):boolean[][]{
 const bytes=new TextEncoder().encode(text),spec=specs.find(s=>bytes.length*8+4+(s.version<10?8:16)<=s.data*8);
 if(!spec)throw new Error('This URL is too long for the QR code.');
 const words=codewords(bytes,spec);if(forcedMask!==undefined)return matrix(spec,words,forcedMask);
 let best=matrix(spec,words,0),score=penalty(best);for(let mask=1;mask<8;mask++){const next=matrix(spec,words,mask),p=penalty(next);if(p<score){score=p;best=next;}}return best;
}
export function qrSvg(text:string){const m=qrMatrix(text),n=m.length+8;const paths:string[]=[];for(let y=0;y<m.length;y++)for(let x=0;x<m.length;x++)if(m[y][x])paths.push(`M${x+4} ${y+4}h1v1h-1z`);return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="360" height="360" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="white"/><path fill="black" d="${paths.join('')}"/></svg>`;}
