// G5E synthetic transcript only. No transport, real-time clock, or production approval.
import {chainRequest,validateChain} from './chain.mjs';
import {validateEligibility} from './eligibility.mjs';
export const MAX_AGE_MS=10000;
const fail=()=>{throw Error('freshness_evidence_invalid');};
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const exact=(x,k)=>obj(x)&&Object.keys(x).length===k.length&&k.every(a=>Object.hasOwn(x,a));
const hash=x=>typeof x==='string'&&/^0x[0-9a-f]{64}$/.test(x)&&x!=='0x'+'0'.repeat(64);
const quantity=x=>{if(typeof x!=='string'||!/^0x(?:0|[1-9a-f][0-9a-f]{0,13})$/.test(x))fail();const n=Number(BigInt(x));if(!Number.isSafeInteger(n))fail();return n;};
const time=x=>Number.isSafeInteger(x)&&x>=0;
const same=(a,b)=>a.number===b.number&&a.hash===b.hash&&a.parentHash===b.parentHash&&a.timestamp===b.timestamp;
export const headerRequest=(id,tag)=>{if(![6,7,8].includes(id)||(id===7?quantity(tag)<1:tag!=='latest'))fail();return {jsonrpc:'2.0',id,method:'eth_getBlockByNumber',params:[tag,false]};};
function pair(e,q){if(!exact(e,['request','response'])||!exact(e.request,['jsonrpc','id','method','params'])||e.request.jsonrpc!==q.jsonrpc||e.request.id!==q.id||e.request.method!==q.method||!Array.isArray(e.request.params)||e.request.params.length!==q.params.length||Object.keys(e.request.params).length!==q.params.length||!q.params.every((v,i)=>Object.hasOwn(e.request.params,i)&&e.request.params[i]===v))fail();const r=e.response;if(!exact(r,['jsonrpc','id','result'])||r.jsonrpc!=='2.0'||r.id!==q.id)fail();return r;}
function header(e,q){const h=pair(e,q).result;if(!obj(h)||!['number','hash','parentHash','timestamp'].every(k=>Object.hasOwn(h,k))||!hash(h.hash)||!hash(h.parentHash)||h.hash===h.parentHash)fail();const n=quantity(h.number),t=quantity(h.timestamp);if(n<1||t<1||!Number.isSafeInteger(t*1000))fail();return {number:n,hash:h.hash,parentHash:h.parentHash,timestamp:t};}
function timing(t){const keys=['startWall','endWall','useWall','startMono','endMono','useMono'];if(!exact(t,keys)||!keys.every(k=>time(t[k])))fail();for(const [a,b] of [['start','end'],['end','use'],['start','use']]){const wall=t[b+'Wall']-t[a+'Wall'],mono=t[b+'Mono']-t[a+'Mono'];if(wall<0||mono<0||wall>MAX_AGE_MS||mono>MAX_AGE_MS||Math.abs(wall-mono)>1000)fail();}}
// Timing must be collected by trusted server code in a future adapter, never from browser data.
// Conservative proposal: latest head must remain unchanged across the transcript.
// A head advance is a rejection, not proof of a reorg. No dispatch retry.
export function validateFresh(entries,wallet,cubeId,t){
 timing(t);if(!Array.isArray(entries)||entries.length!==9||Object.keys(entries).length!==9)fail();
 const first=header(entries[0],headerRequest(6,'latest'));
 const observed=validateEligibility(entries.slice(1,6),wallet,cubeId,first.hash);
 const canonical=header(entries[6],headerRequest(7,'0x'+first.number.toString(16)));
 const head=header(entries[7],headerRequest(8,'latest'));
 validateChain(pair(entries[8],chainRequest(9)),9);
 if(!same(first,canonical)||!same(first,head))fail();
 const blockMs=first.timestamp*1000;
 if(blockMs>t.startWall||t.useWall-blockMs>MAX_AGE_MS)fail();
 return Object.freeze({...observed,blockNumber:first.number,blockTimestamp:first.timestamp,observedAtMs:t.endWall,validatedAtMs:t.useWall,observationStartedAtMs:t.startWall,syntheticCanonicalityOnly:true});
}
