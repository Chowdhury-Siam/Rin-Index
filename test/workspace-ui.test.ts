import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {qrMatrix,qrSvg} from '../ui/src/lib/qr';
import {translate,setCurrentLanguage,translateCurrent} from '../ui/src/lib/i18n';
import {bn} from '../ui/src/lib/bn';

test('offline QR byte-mode matrices match independently verified reference vectors for three capacities',()=>{
 const vectors=[
 ['https://rin.example/share/'+'a'.repeat(43),'0ff254c81ee974e3bf335a7be53a3f3dc7dbcf149fc5f8af2e8ef085c388d3de',41],
 ['https://'+'a'.repeat(180)+'/share/'+'b'.repeat(43),'80a060250ecf5caff7ff6555aa58da6f4ac20a9e7d588d430fa34c1eab547780',57],
 ['https://'+'a'.repeat(300)+'/share/'+'b'.repeat(43),'c7d4f68f24a4667cc7cd4421e4a0eb3026ea77e3468af02c9ea8b58b2bb5fcb2',77]
 ] as const;
 for(const [url,hash,size] of vectors){const m=qrMatrix(url,0);assert.equal(m.length,size);assert.equal(createHash('sha256').update(m.flat().map(x=>x?'1':'0').join('')).digest('hex'),hash);}
 const image=qrSvg(vectors[0][0]);assert.match(image,/viewBox="0 0 49 49"/);assert.ok(!image.includes(vectors[0][0]));
 assert.throws(()=>qrMatrix('x'.repeat(600)),/too long/);
});
test('English and Bengali translations cover workspace actions without translating arbitrary file names',()=>{
 assert.ok(Object.keys(bn).length>=450);
 assert.equal(translate('bn','Files'),'ফাইল');
 assert.equal(translate('en','Files'),'Files');
 assert.equal(translate('bn','Rin-Index-source.zip'),'Rin-Index-source.zip');
 for(const key of ['Share folder','Upload only','Database backup and restore','Retained storage (MiB; 0 = unlimited)','QR code','Default language'])assert.notEqual(translate('bn',key),key);
 setCurrentLanguage('bn');assert.equal(translateCurrent('Your retained-storage quota has been reached.'),'আপনার সংরক্ষিত স্টোরেজ সীমা পূর্ণ হয়েছে।');setCurrentLanguage('en');
});
