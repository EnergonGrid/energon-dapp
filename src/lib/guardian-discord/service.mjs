// Hosted port of RC01 accepted transitions. Activation gate is in composition.mjs.
import {createHash} from 'node:crypto';
import {newVerifier,createGuardianOAuth} from './oauth.mjs';
import {createGuardianAssignment} from './assignment.mjs';
import {sealVerifier,unsealVerifier} from './pkce.mjs';
import {POLICY,token,need,Denied} from './security.mjs';
import {canonicalGuardian,createGuardianVerifier} from './signature.mjs';
import {validateFresh} from './freshness.mjs';
import {performance} from 'node:perf_hooks';
export {POLICY};
export const digest=s=>createHash('sha256').update(s,'utf8').digest('hex');
const validToken=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const codeOK=x=>typeof x==='string'&&x.length<=512&&/^[A-Za-z0-9._~-]+$/.test(x)&&!x.startsWith('MOCK-');
const exact=(x,ks)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const origin=o=>need(o===POLICY.origin,'origin_invalid');
function ctxArgs(c){origin(c?.origin);need(validToken(c.cookie)&&validToken(c.csrf),'browser_invalid');return [digest(c.cookie),digest(c.csrf)];}
function binding(w,c){need(typeof w==='string'&&/^0x[0-9a-f]{40}$/.test(w)&&w!=='0x'+'0'.repeat(40)&&Number.isSafeInteger(c)&&c>=1&&c<=1000000,'binding_invalid');}
function id(s){need(validToken(s),'invalid_id');return digest(s);}
// All provider inputs are trusted server configuration.
export function createPgService({repo,secret,ethers,observe,oauthConfig,transport,assignmentConfig,assignmentTransport}={}){
  need(typeof observe==='function'&&repo&&/^[a-f0-9]{64}$/.test(secret),'service_unavailable'); const verifyProof=createGuardianVerifier(ethers);
  const oauth=createGuardianOAuth(oauthConfig,transport);
  const call=(n,a)=>repo.call(n,a), args=ctxArgs;
  const assignment=createGuardianAssignment(assignmentConfig,assignmentTransport);
  async function observation(w,c){try{const startWall=Date.now(),startMono=Math.floor(performance.now());const entries=structuredClone(await observe(w,c,startWall));const endWall=Date.now(),endMono=Math.floor(performance.now());const s=validateFresh(entries,w,c,{startWall,startMono,endWall,endMono,useWall:Date.now(),useMono:Math.floor(performance.now())});
    // SQL checks the OLDEST point, not only the end of the observation. No timestamp supplied by a browser.
    const oldest=Math.min(startWall,s.blockTimestamp*1000);return [s.chain,s.balance,s.owner,s.cubeId,s.blockNumber,s.blockNumber,s.blockNumber,new Date(oldest).toISOString()];}catch{throw new Denied('eligibility_invalid');}}
  const status=async(c,s)=>{const v=JSON.parse(await call('session_status',[...args(c),id(s)]));return v.status==='identity_ready'?{status:v.status,identity:v.identity}:{status:v.status};};
  // Explicit identity confirmation before durable dispatch.
  const svc={
    async newBrowser(o){origin(o);const cookie=token(),csrf=token();await repo.newBrowser(digest(cookie),digest(csrf));return {origin:o,cookie,csrf};},
    async cancel(c){return {status:await call('cancel_browser',[...args(c),false])};},
    async invalidate(c){return {status:await call('cancel_browser',[...args(c),true])};},
    async issue(c,w,cube){binding(w,cube);const a=args(c),g=Number(await call('lock_browser',a)),nonce=token();const ob=await observation(w,cube);const r=JSON.parse(await call('issue',[...a,g,digest(nonce),w,cube,nonce,...ob]));need(r.id===digest(nonce)&&r.message===canonicalGuardian({wallet:w,cube,nonce,issued:r.issued,expires:r.expires}),'canonical_mismatch');return {id:nonce,message:r.message,expires:r.expires};},
    async begin(c,cid,message,proof){const a=args(c),k=id(cid);need(typeof message==='string'&&message.length<2048,'proof_invalid');const v=await repo.challenge(...a,k);const record={wallet:v.wallet,cube:v.cube,nonce:cid,issued:v.issued,expires:v.expires,status:v.status,messageDigest:v.digest};need(verifyProof(record,cid,message,proof,v.now),'proof_invalid');const ob=await observation(v.wallet,v.cube),sid=token(),state=token(),verifier=newVerifier(),authorizationUrl=oauth.authorize(state,verifier),sealed=sealVerifier(secret,state,verifier);need(await call('consume',[...a,k,digest(message),id(sid),digest(state),sealed,...ob])==='pending','storage_unavailable');return {id:sid,state,authorizationUrl,expires:await repo.expiry(...a,id(sid))};},
    async callback(state,code,options={cancelled:false}){need(validToken(state)&&exact(options,['cancelled'])&&typeof options.cancelled==='boolean'&&(options.cancelled?code==='':codeOK(code)),'state_invalid');const k=digest(state),r=JSON.parse(await call('claim_oauth',[k,options.cancelled]));if(options.cancelled){need(r.status==='cancelled'&&r.sealed===null,'state_invalid');return {status:'cancelled'};}need(r.status==='claimed','state_invalid');let identity=null;try{identity=(await oauth.exchangeIdentity(code,unsealVerifier(secret,state,r.sealed))).identity;}catch{}try{const v=await call('stage_identity',[k,identity]);return {status:v==='identity_ready'?'return_to_original_browser':'failed'};}catch(e){if(e.code==='state_invalid')return {status:'failed'};throw e;}},
    status,
    async confirm(c,sid,identity){
      const a=args(c),k=id(sid),s=await repo.session(...a,k,'identity_ready');
      need(s.identity===identity,'identity_mismatch');
      await repo.prepared(...a,k);
      try{need(await call('intent',[...a,k,identity,...await observation(s.wallet,s.cube)])==='intent','storage_unavailable');}
      catch(e){if(e.code!=='eligibility_invalid')throw e;await repo.deny(...a,k,'identity_ready');return {status:'denied'};}
      let requestDigest;
      try{requestDigest=await call('g6_dispatch',[...a,k,...await observation(s.wallet,s.cube),assignmentConfig.guildId,assignmentConfig.roleId]);}
      catch(e){if(e.code!=='eligibility_invalid')throw e;await repo.deny(...a,k,'intent');return {status:'denied'};}
      const expected=digest(JSON.stringify(['PUT',`https://discord.com/api/v10/guilds/${assignmentConfig.guildId}/members/${identity}/roles/${assignmentConfig.roleId}`,k]));
      need(requestDigest===expected,'dispatch_denied');

      const result=await assignment.dispatch(assignment.registerDispatched({operationId:k,identity,status:'dispatching'}));

      const ev=result.evidence;need(ev?.operationId===k&&ev.requestDigest===expected&&ev.outcome===result.status,'evidence_invalid');
      const outcome=await call('g6_finish',[k,expected,ev.outcome,ev.reason]);
      try{const visible=await status(c,sid);return {status:visible.status===outcome?outcome:'session_invalidated'};}
      catch(e){if(['browser_invalid','session_invalid'].includes(e.code))return {status:'session_invalidated'};throw e;}
    },
    async recoverReceipt(o,sid,receipt){origin(o);return {status:await call('g6_receipt_status',[id(sid),id(receipt)])};},
    async cleanup(){await call('cleanup',[]);}
  };return {svc,repo};
}
