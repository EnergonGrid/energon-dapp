// G5D offline decoded transcript boundary. No RPC transport, signing, database or live composition.
import {POLICY,chainRequest,codeRequest,validateChain,validateCode} from './chain.mjs';
const fail=()=>{throw new Error('eligibility_evidence_invalid');};
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const addr=x=>typeof x==='string'&&/^0x[0-9a-f]{40}$/.test(x)&&x!=='0x'+'0'.repeat(40);
const word=x=>typeof x==='string'&&/^0x[0-9a-f]{64}$/.test(x);
const one='0x'+'1'.padStart(64,'0');
export function requests(wallet,cubeId,blockHash){
 if(!addr(wallet)||!Number.isSafeInteger(cubeId)||cubeId<1||cubeId>1000000)fail();
 const code=codeRequest(2,blockHash), ref=code.params[1];
 const call=(id,data)=>Object.freeze({jsonrpc:'2.0',id,method:'eth_call',params:Object.freeze([Object.freeze({to:POLICY.contract,data}),ref])});
 return Object.freeze([chainRequest(1),code,call(3,'0x70a08231'+wallet.slice(2).padStart(64,'0')),call(4,'0x6352211e'+cubeId.toString(16).padStart(64,'0')),chainRequest(5)]);
}
function same(a,b){
 if(b===null||typeof b!=='object')return a===b;
 if(Array.isArray(b))return Array.isArray(a)&&a.length===b.length&&Object.keys(a).length===b.length&&b.every((v,i)=>Object.hasOwn(a,i)&&same(a[i],v));
 const k=Object.keys(b);return exact(a,k)&&k.every(key=>same(a[key],b[key]));
}
function result(response,id){if(!exact(response,['jsonrpc','id','result'])||response.jsonrpc!=='2.0'||response.id!==id||!word(response.result))fail();return response.result;}
export function validateEligibility(entries,wallet,cubeId,blockHash){
 const expected=requests(wallet,cubeId,blockHash);
 if(!Array.isArray(entries)||entries.length!==expected.length)fail();
 for(let i=0;i<expected.length;i++){
  const e=entries[i];if(!exact(e,['request','response'])||!same(e.request,expected[i]))fail();
 }
 validateChain(entries[0].response,1);validateCode(entries[1].response,2);
 const bal=result(entries[2].response,3), owner=result(entries[3].response,4);
 validateChain(entries[4].response,5);
 if(bal!==one||owner!=='0x'+wallet.slice(2).padStart(64,'0'))fail();
 return Object.freeze({chain:POLICY.chain,contract:POLICY.contract,wallet,cubeId,blockHash,balance:1,owner:wallet,syntheticOnly:true});
}
