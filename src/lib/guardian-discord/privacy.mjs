import {createHmac} from 'node:crypto';
const events=new Set(['oauth_exchange','oauth_identity','assignment','rate_limit','cleanup','request']);
const results=new Set(['accepted','denied','failed','uncertain','limited','completed']);
const lanes=new Set(['session','challenge','begin','callback','confirm','recovery']);
// No arbitrary details, IDs, timestamps, request objects, errors, or caller text are serialized.
export function safeRecord(event,result){
  if(typeof event!=='string'||!events.has(event)||typeof result!=='string'||!results.has(result))return JSON.stringify({event:'request',result:'denied'});
  return JSON.stringify({event,result});
}
// Trusted server-side subject only; never use arbitrary forwarded IP headers as identity.
// This is a fixture key boundary, not production secret management.
export function rateKey(secret,lane,subject){
  if(!Buffer.isBuffer(secret)||secret.length!==32||typeof lane!=='string'||!lanes.has(lane)||typeof subject!=='string'||!/^([a-zA-Z0-9_-]{1,128})$/.test(subject))throw new Error('invalid_rate_subject');
  return createHmac('sha256',secret).update('energon-rate-v1\0'+lane+'\0'+subject,'utf8').digest('hex');
}
