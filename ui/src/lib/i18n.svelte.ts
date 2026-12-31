import {translate,setCurrentLanguage,type Language} from './i18n';
export type {Language} from './i18n';
function stored():Language|null{try{const value=localStorage.getItem('rin-language');return value==='bn'||value==='en'?value:null;}catch{return null;}}
export const locale=$state({language:(stored()||'en') as Language});
setCurrentLanguage(locale.language);
export function t(text:string){return translate(locale.language,text);}
function update(value:Language){locale.language=value;setCurrentLanguage(value);if(typeof document!=='undefined'&&document.documentElement)document.documentElement.lang=value;}
export function setLanguage(value:Language){if(value!=='en'&&value!=='bn')return;update(value);try{localStorage.setItem('rin-language',value);}catch{/* optional */}}
export function applyDefaultLanguage(value:Language|undefined){update(stored()||value||'en');}
