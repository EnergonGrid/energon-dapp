// Server-only Neon HTTP adapter. No DATABASE_URL fallback, SQL interpolation from a request, or owner credential.
import {neon} from '@neondatabase/serverless';
import {need,Denied} from './security.mjs';
const S='guardian_discord_v3',D=S+'.digest64',W=S+'.guardian_wallet',F=S+'.discord_identity',I='integer',L='bigint',T='text',B='boolean',TS='timestamptz';
const OBS=[I,I,W,I,L,L,L,TS];
const funcs=Object.freeze({rc_generation:[D,D],rc_challenge:[D,D,D],rc_session:[D,D,D,T],rc_expiry:[D,D,D],rc_prepared:[D,D,D],rc_deny:[D,D,D,T],g8_new_browser:[D,D],g10_take:[D],g10_prune_receipts:[],g10_prune_rate:[],rotate_browser:[D,D,D,D],prepare_receipt:[D,D,D,D],issue:[D,D,L,D,W,I,D,...OBS],consume:[D,D,D,D,D,D,T,...OBS],claim_oauth:[D,B],stage_identity:[D,F],session_status:[D,D,D],intent:[D,D,D,F,...OBS],g6_dispatch:[D,D,D,...OBS,F,F],g6_finish:[D,D,T,T],g6_receipt_status:[D,D],cancel_browser:[D,D,B],cleanup:[]});
const known=new Set(['browser_invalid','session_invalid','challenge_invalid','state_invalid','generation_changed','eligibility_invalid','identity_mismatch','dispatch_denied','operation_invalid','evidence_invalid','nonce_invalid']);
const roleFor=n=>['claim_oauth','stage_identity'].includes(n)?'oauth':['g6_dispatch','g6_finish'].includes(n)?'assignment':['cleanup','g10_prune_receipts','g10_prune_rate'].includes(n)?'maintenance':'runtime';
const keys=['runtime','oauth','assignment','maintenance'];
export class NeonRepository {
 #clients;
 constructor(config,makeClient=neon){
  const clients={};need(config&&typeof config.host==='string'&&/^[a-z0-9.-]+\.neon\.tech$/.test(config.host),'storage_unavailable');
  for(const k of keys){let u;try{u=new URL(config[k]);}catch{throw new Denied('storage_unavailable');}
   need(u.protocol==='postgresql:'&&u.hostname===config.host&&u.port===''&&u.username==='egd_v3_'+k&&u.password&&u.pathname==='/neondb'&&!u.hash&&u.searchParams.get('sslmode')==='require'&&[...u.searchParams.keys()].every(x=>['sslmode','channel_binding'].includes(x))&&u.searchParams.getAll('sslmode').length===1,'storage_unavailable');
   clients[k]=makeClient(config[k]);
  }this.#clients=Object.freeze(clients);
 }
 async call(name,values){
  if(name==='lock_browser')name='rc_generation';need(Object.hasOwn(funcs,name)&&Array.isArray(values)&&funcs[name].length===values.length,'invalid_transition');
  need(values.every(v=>v===null||typeof v==='boolean'||Number.isSafeInteger(v)||typeof v==='string'&&v.length<=4096&&!v.includes('\0')),'invalid_parameter');
  const lane=roleFor(name),role='egd_v3_'+lane,sql=this.#clients[lane],casts=funcs[name].map((t,i)=>`$${i+1}::${t}`).join(',');
  // CASE guard makes the protected function unreachable if the database or login is wrong. The function name and types come only from the closed table above.
  const statement=`SELECT CASE WHEN current_user = $${values.length+1}::text AND session_user = $${values.length+1}::text AND current_database()='neondb' THEN ${S}.${name}(${casts})::text ELSE NULL END AS value`;
  try{
   const result=await sql.transaction([sql.query("SET LOCAL statement_timeout='5s'",[]),sql.query("SET LOCAL lock_timeout='2s'",[]),sql.query(statement,[...values,role])],{fetchOptions:{signal:AbortSignal.timeout(7000)}});
   const value=result?.[2]?.[0]?.value;need(typeof value==='string','storage_unavailable');return value;
  }catch(e){if(known.has(e?.message))throw new Denied(e.message);if(e?.code==='23505'&&['one_unresolved_wallet','one_unresolved_identity'].includes(e?.constraint))throw new Denied('conflicting_operation');throw new Denied('storage_unavailable');}
 }
 async newBrowser(key,csrf){need(await this.call('g8_new_browser',[key,csrf])==='created','storage_unavailable');}
 async challenge(key,csrf,id){return JSON.parse(await this.call('rc_challenge',[key,csrf,id]));}
 async session(key,csrf,id,status){return JSON.parse(await this.call('rc_session',[key,csrf,id,status]));}
 async expiry(key,csrf,id){return Number(await this.call('rc_expiry',[key,csrf,id]));}
 async deny(key,csrf,id,status){await this.call('rc_deny',[key,csrf,id,status]);}
 async prepared(key,csrf,id){need(await this.call('rc_prepared',[key,csrf,id])==='prepared','session_invalid');}
}
