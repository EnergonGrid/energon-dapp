// Hosted role assignment. SQL authorization is the durable dispatch boundary.
// registerDispatched is a trusted fixture handoff, NOT an API or authorization check.
import {createHash} from 'node:crypto';
const BASE='https://discord.com/api/v10/guilds/';
const MAX=16384, CAP=256;
const snow=x=>typeof x==='string'&&/^[1-9][0-9]{16,19}$/.test(x)&&BigInt(x)<=18446744073709551615n;
const tok=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const exact=(x,ks)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const need=(x,c)=>{if(!x){const e=new Error(c);e.code=c;throw e;}};
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
export function configuration(c){need(exact(c,['mode','guildId','roleId','botToken','timeoutMs'])&&c.mode==='HOSTED_V3'&&snow(c.guildId)&&snow(c.roleId)&&c.guildId!==c.roleId&&typeof c.botToken==='string'&&/^[A-Za-z0-9_.-]{20,512}$/.test(c.botToken)&&Number.isSafeInteger(c.timeoutMs)&&c.timeoutMs>=10&&c.timeoutMs<=5000,'assignment_config_invalid');return Object.freeze({...c});}
// Only a correlated empty 204 is a success; explicit HTTP denials are not retried.
// Malformed replies, redirects, 5xx and other ambiguous statuses are unknown.
function classify(r){
 if(!exact(r,['status','body'])||!Number.isInteger(r.status)||!Buffer.isBuffer(r.body)||r.body.length>MAX)return ['uncertain','invalid_response'];
 if(r.status===204)return r.body.length===0?['assigned','acknowledged_204']:['uncertain','invalid_response'];
 if([400,401,403,404,429].includes(r.status))return ['failed',r.status===429?'rate_limited':'provider_denied'];
 return ['uncertain','ambiguous_response'];
}
export function createGuardianAssignment(config,transport){
 const c=configuration(config);need(typeof transport==='function','assignment_config_invalid');const records=new Map(), handles=new WeakMap();
 const publicResult=r=>Object.freeze({operationId:r.id,status:r.status,evidence:r.evidence});
 function registerDispatched(x){
  need(exact(x,['operationId','identity','status'])&&tok(x.operationId)&&snow(x.identity)&&x.status==='dispatching','dispatch_invalid');
  need(!records.has(x.operationId),'duplicate_dispatch');need(records.size<CAP,'fixture_capacity');
  const url=BASE+c.guildId+'/members/'+x.identity+'/roles/'+c.roleId;
  const requestDigest=hash(JSON.stringify(['PUT',url,x.operationId]));
  const r={id:x.operationId,identity:x.identity,url,requestDigest,status:'dispatching',evidence:null,started:false};
  const capability=Object.freeze({});records.set(r.id,r);handles.set(capability,r);return capability;
 }
 async function dispatch(capability){
  const r=handles.get(capability);need(r&&!r.started&&r.status==='dispatching','dispatch_denied');r.started=true;
  const ac=new AbortController();let timer;let result;
  const timeout=new Promise(resolve=>{timer=setTimeout(()=>{resolve(['uncertain','timeout']);ac.abort();},c.timeoutMs);});
  const request=Object.freeze({url:r.url,method:'PUT',headers:Object.freeze({Authorization:'Bot '+c.botToken}),body:null,redirect:'error',credentials:'omit',cache:'no-store',signal:ac.signal});
  try{result=await Promise.race([Promise.resolve().then(()=>transport(request)).then(classify).catch(()=>['uncertain','transport_failed']),timeout]);}finally{clearTimeout(timer);}
  const [status,reason]=result;r.status=status;r.evidence=Object.freeze({operationId:r.id,requestDigest:r.requestDigest,outcome:status,reason});return publicResult(r);
 }
 // Internal only. No browser exposure, no supplied evidence, no provider lookup, no redispatch.
 function recover(operationId){need(tok(operationId)&&records.has(operationId),'operation_invalid');return publicResult(records.get(operationId));}
 return Object.freeze({registerDispatched,dispatch,recover});
}
