// G05E.6G.2 production-shaped boundary. Provider implementation intentionally absent.
export const ORIGIN='https://guardian.energon.app';
export const HOST='mint.energon.app';
export const COOKIE='__Host-energon_guardian_v2';
const fields={session:[], 'reset-browser':[],challenge:['wallet','cubeId'],'begin-guardian':['challengeId','message','signature'],status:['sessionId'],confirm:['sessionId','identity'],cancel:[],reconcile:['sessionId'],'prepare-recovery':['sessionId'],'recover-operation':['sessionId','receipt']};
const retired=new Set(['login','verify-guardian']);
const statuses=new Set(['pending','claimed','identity_ready','intent','dispatching','assigned','failed','uncertain','unknown','denied','cancelled','expired','session_invalidated','return_to_original_browser']);
const tok=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const str=(x,n)=>typeof x==='string'&&x.length>0&&x.length<=n;
const identity=x=>typeof x==='string'&&/^[1-9][0-9]{16,19}$/.test(x)&&BigInt(x)<=18446744073709551615n;
const exact=(o,keys)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&[null,Object.prototype].includes(Object.getPrototypeOf(o))&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const err=(res,status,code)=>res.status(status).json({ok:false,code});
function common(res){for(const [k,v] of Object.entries({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Vary':'Origin'}))res.setHeader(k,v);}
function cookies(h){if(h===undefined)return [];if(typeof h!=='string'||h.length>8192)return [null];return h.split(';').map(s=>s.trim()).filter(s=>s.split('=',1)[0]===COOKIE).map(s=>s.slice(COOKIE.length+1));}
// All POST inputs are flat objects with string or numeric values. Reject duplicate decoded keys,
// nested objects, invalid UTF-8, overlong bodies and non-JSON before invoking the service.
export function parseFlat(text){let p=0;const ws=()=>{while(/[ \t\r\n]/.test(text[p]??''))p++;};const eat=c=>{ws();if(text[p++]!==c)throw Error('syntax');};const value=()=>{ws();const m=/^(?:"(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)/.exec(text.slice(p));if(!m)throw Error('syntax');p+=m[0].length;return JSON.parse(m[0]);};const out=Object.create(null);eat('{');ws();if(text[p]!=='}'){while(true){const k=value();if(typeof k!=='string'||Object.hasOwn(out,k))throw Error('duplicate or invalid key');eat(':');out[k]=value();ws();if(text[p]!==',')break;p++;}}eat('}');ws();if(p!==text.length)throw Error('trailing data');return out;}
async function readBody(req){let n=0;const parts=[];for await(const chunk of req){const b=Buffer.from(chunk);n+=b.length;if(n>8192)throw Error('size');parts.push(b);}return parseFlat(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts)));}
function valid(n,b){if(!exact(b,fields[n]))return false;switch(n){case 'challenge':return /^0x[a-f0-9]{40}$/.test(b.wallet??'')&&typeof b.wallet==='string'&&Number.isSafeInteger(b.cubeId)&&b.cubeId>=1&&b.cubeId<=1000000;case 'begin-guardian':return tok(b.challengeId)&&str(b.message,2048)&&b.message!=='Verify Energon Guardian'&&typeof b.signature==='string'&&/^0x(?:[a-fA-F0-9]{128}|[a-fA-F0-9]{130})$/.test(b.signature);case 'confirm':return tok(b.sessionId)&&identity(b.identity);case 'recover-operation':return tok(b.sessionId)&&tok(b.receipt);case 'status':case 'reconcile':case 'prepare-recovery':return tok(b.sessionId);default:return true;}}
function status(v,showIdentity=false){if(!v||!statuses.has(v.status))throw Error('status');const r={status:v.status};if(showIdentity&&v.status==='identity_ready'){if(!identity(v.identity))throw Error('identity');r.identity=v.identity;}return r;}
function map(e){if(e?.code==='rate_limited')return [429,'RATE_LIMITED'];if(['origin_invalid','browser_invalid','session_invalid','session_expired','identity_mismatch','not_coherent','owner_mismatch','eligibility_invalid','snapshot_invalid','proof_invalid','state_invalid','challenge_invalid','binding_invalid'].includes(e?.code))return [403,'VERIFICATION_DENIED'];if(['generation_changed','conflicting_operation','session_not_ready','dispatch_denied','operation_invalid','not_reconcilable'].includes(e?.code))return [409,'TRANSITION_DENIED'];return [503,'SERVICE_UNAVAILABLE'];}
function query(req){const u=new URL(req.url,'https://'+HOST);if(u.origin!=='https://'+HOST)throw Error('url');const q=Object.create(null);for(const [k,v] of u.searchParams){if(Object.hasOwn(q,k))throw Error('duplicate query');q[k]=v;}return q;}
export function createHandler(name,service=null){if(!retired.has(name)&&name!=='callback'&&!Object.hasOwn(fields,name))throw Error('route');return async(req,res)=>{
 common(res);if(retired.has(name))return err(res,410,'LEGACY_ENDPOINT_RETIRED');
 // Inert until explicit server-side production activation.
 if(service===null)return err(res,503,'GUARDIAN_SECURITY_NOT_CONFIGURED');
 const h=req.headers??{};if(h.host!==HOST)return err(res,403,'HOST_DENIED');
 if(name==='callback'){
  // JSON fetch handoff: exact origin, no credentialed CORS. Originless state-bound navigation is retained.
  if(h.origin!==undefined&&h.origin!==ORIGIN)return err(res,403,'ORIGIN_DENIED');
  if(h.origin===ORIGIN)res.setHeader('Access-Control-Allow-Origin',ORIGIN);
  if(cookies(h.cookie).length||h['x-guardian-csrf']!==undefined)return err(res,403,'CALLBACK_CREDENTIALS_DENIED');
  if(req.method!=='GET'){res.setHeader('Allow','GET');return err(res,405,'METHOD_NOT_ALLOWED');}
  let q;try{q=query(req);}catch{return err(res,400,'INVALID_CALLBACK');}
  const cancelled=exact(q,['state','error'])&&q.error==='access_denied';if(!(cancelled||exact(q,['state','code']))||!tok(q.state)||(!cancelled&&(!str(q.code,512)||!/^[A-Za-z0-9._~-]+$/.test(q.code)||q.code.startsWith('MOCK-'))))return err(res,400,'INVALID_CALLBACK');
  try{const v=status(await service.callback(q.state,cancelled?'':q.code,{cancelled}));if(!['return_to_original_browser','cancelled','failed'].includes(v.status))throw Error('callback');if(h.origin===undefined){res.setHeader('Location',ORIGIN+'/leave-record.html#discord-return');return res.status(303).end();}return res.status(200).json({ok:true,status:v.status});}catch(e){return err(res,...map(e));}
 }
 if(h.origin!==ORIGIN)return err(res,403,'ORIGIN_DENIED');res.setHeader('Access-Control-Allow-Origin',ORIGIN);res.setHeader('Access-Control-Allow-Credentials','true');
 if(req.method==='OPTIONS'){const rh=h['access-control-request-headers']??'';if(h['access-control-request-method']!=='POST'||typeof rh!=='string'||rh.split(',').some(s=>!['','content-type','x-guardian-csrf'].includes(s.trim().toLowerCase())))return err(res,403,'PREFLIGHT_DENIED');res.setHeader('Vary','Origin, Access-Control-Request-Method, Access-Control-Request-Headers');res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type, X-Guardian-CSRF');return res.status(204).end();}
 if(req.method!=='POST'){res.setHeader('Allow','POST, OPTIONS');return err(res,405,'METHOD_NOT_ALLOWED');}
 if(typeof h['content-type']!=='string'||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(h['content-type']))return err(res,415,'JSON_REQUIRED');
 let b;try{b=await readBody(req);}catch{return err(res,400,'INVALID_REQUEST');}if(!valid(name,b))return err(res,400,'INVALID_REQUEST');
 const hits=cookies(h.cookie),csrf=h['x-guardian-csrf'];const ctx={origin:ORIGIN,cookie:hits[0],csrf};
 try{
 if(name==='reset-browser'){if(hits.length>1||csrf!==undefined)return err(res,403,'BROWSER_DENIED');res.setHeader('Set-Cookie',`${COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0`);return res.status(200).json({ok:true,status:'cancelled'});}
 if(name==='session'){if(hits.length>1||(hits.length===1&&(!tok(hits[0])||!tok(csrf)))||(hits.length===0&&csrf!==undefined))return err(res,403,'BROWSER_DENIED');const v=await service.newBrowser(ORIGIN,hits.length?ctx:null);if(!tok(v.cookie)||!tok(v.csrf))throw Error('capability');res.setHeader('Set-Cookie',`${COOKIE}=${v.cookie}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=1800`);return res.status(200).json({ok:true,csrf:v.csrf});}
 if(name==='recover-operation'){if(hits.length||csrf!==undefined)return err(res,403,'RECOVERY_CREDENTIALS_ONLY');const v=status(await service.recoverReceipt(ORIGIN,b.sessionId,b.receipt));if(!['assigned','failed','denied','cancelled','intent','dispatching','uncertain','unknown'].includes(v.status))throw Error('recovery status');return res.status(200).json({ok:true,...v});}
 if(hits.length!==1||!tok(hits[0])||!tok(csrf))return err(res,403,'BROWSER_DENIED');let v;
 switch(name){
 case 'challenge':v=await service.issue(ctx,b.wallet,b.cubeId);if(!tok(v.id)||!str(v.message,2048)||!Number.isSafeInteger(v.expires))throw Error('challenge');return res.status(200).json({ok:true,challengeId:v.id,message:v.message,expires:v.expires});
 case 'begin-guardian':v=await service.begin(ctx,b.challengeId,b.message,b.signature);if(!tok(v.id)||!tok(v.state)||!Number.isSafeInteger(v.expires))throw Error('session');if(typeof v.authorizationUrl!=='string'||v.authorizationUrl.length>2048)throw Error('oauth url');const u=new URL(v.authorizationUrl);if(u.origin!=='https://discord.com'||u.pathname!=='/oauth2/authorize'||u.username||u.password||u.hash||u.searchParams.get('state')!==v.state||u.searchParams.get('redirect_uri')!=='https://mint.energon.app/api/discord/callback'||u.searchParams.get('scope')!=='identify'||u.searchParams.get('code_challenge_method')!=='S256')throw Error('oauth url');return res.status(200).json({ok:true,sessionId:v.id,state:v.state,expires:v.expires,authorizationUrl:v.authorizationUrl});
 case 'prepare-recovery':v=await service.prepare(ctx,b.sessionId);if(!tok(v.receipt))throw Error('receipt');return res.status(200).json({ok:true,receipt:v.receipt});
 case 'status':v=status(await service.status(ctx,b.sessionId),true);break;
 case 'confirm':v=status(await service.confirm(ctx,b.sessionId,b.identity));break;
 case 'cancel':v=status(await service.cancel(ctx));break;
 case 'reconcile':v=status(await service.reconcile(ctx,b.sessionId));break;
 default:throw Error('route');}
 return res.status(200).json({ok:true,...v});
 }catch(e){return err(res,...map(e));}
};}
