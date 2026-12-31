import {bn} from './bn';
export type Language='en'|'bn';
let active:Language='en';
export function translate(language:Language,text:string){return language==='bn'?(bn[text]||text):text;}
export function currentLanguage(){return active;}
export function setCurrentLanguage(value:Language){active=value;}
export function translateCurrent(text:string){return translate(active,text);}
