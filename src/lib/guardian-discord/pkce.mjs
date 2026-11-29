// Domain-separated AES-256-GCM key derived from dedicated hosted secret.
import {createHmac,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
const tok=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const valid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x)&&Buffer.from(x,'base64url').toString('base64url')===x;
function key(secret,state){if(!tok(secret)||!tok(state))throw Error('pkce_invalid');return createHmac('sha256',Buffer.from(secret,'hex')).update('Energon Guardian V3 PKCE key').digest();}
function aad(state){return Buffer.from('Energon Guardian V3 state:'+state,'ascii');}
export function sealVerifier(secret,state,verifier){if(!valid(verifier))throw Error('pkce_invalid');const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key(secret,state),iv);c.setAAD(aad(state));return Buffer.concat([iv,c.update(verifier,'ascii'),c.final(),c.getAuthTag()]).toString('hex');}
export function unsealVerifier(secret,state,sealed){try{if(typeof sealed!=='string'||!/^[0-9a-f]{142}$/.test(sealed))throw Error();const b=Buffer.from(sealed,'hex'),d=createDecipheriv('aes-256-gcm',key(secret,state),b.subarray(0,12));d.setAAD(aad(state));d.setAuthTag(b.subarray(55));const v=Buffer.concat([d.update(b.subarray(12,55)),d.final()]).toString('ascii');if(!valid(v))throw Error();return v;}catch{throw Error('pkce_invalid');}}
