// G5C LOCAL ONLY: no fetch, provider, signer, transport or production composition.
export const POLICY=Object.freeze({chain:14,contract:'0x30e1076bdf2b123b54486c2721125388af2d2061'});
const fail=()=>{throw new Error('rpc_evidence_invalid');};
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const hash=x=>typeof x==='string'&&/^0x[0-9a-f]{64}$/.test(x)&&x!=='0x'+'0'.repeat(64);
const id=x=>Number.isSafeInteger(x)&&x>0;
const request=(method,params,requestId)=>{if(!id(requestId))fail();return Object.freeze({jsonrpc:'2.0',id:requestId,method,params:Object.freeze(params)});};
export function chainRequest(requestId){return request('eth_chainId',[],requestId);}
export function codeRequest(requestId,blockHash){if(!hash(blockHash))fail();return request('eth_getCode',[POLICY.contract,Object.freeze({blockHash,requireCanonical:true})],requestId);}
function result(response,requestId){if(!id(requestId)||!exact(response,['jsonrpc','id','result'])||response.jsonrpc!=='2.0'||response.id!==requestId)fail();return response.result;}
export function validateChain(response,requestId){if(result(response,requestId)!=='0xe')fail();return POLICY.chain;}
export function validateCode(response,requestId){const v=result(response,requestId);if(typeof v!=='string'||v.length>2+2*24576||!/^0x(?:[0-9a-f]{2})+$/.test(v))fail();return v;}
// Offline transcript validation. Request binding is checked, not a proof that a real RPC honored it.
export function validateTranscript(entries,blockHash){
 if(!hash(blockHash)||!Array.isArray(entries)||entries.length!==3)fail();
 const expected=[chainRequest(1),codeRequest(2,blockHash),chainRequest(3)];
 for(let i=0;i<3;i++){const entry=entries[i],q=expected[i];if(!exact(entry,['request','response'])||!exact(entry.request,['jsonrpc','id','method','params']))fail();const a=entry.request;if(a.jsonrpc!==q.jsonrpc||a.id!==q.id||a.method!==q.method||!Array.isArray(a.params)||a.params.length!==q.params.length)fail();if(i===1){const ref=a.params[1];if(a.params[0]!==POLICY.contract||!exact(ref,['blockHash','requireCanonical'])||ref.blockHash!==blockHash||ref.requireCanonical!==true)fail();}}
 validateChain(entries[0].response,1);validateCode(entries[1].response,2);validateChain(entries[2].response,3);
 return Object.freeze({chain:14,contract:POLICY.contract,blockHash,codePresent:true,syntheticOnly:true});
}
