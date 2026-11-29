// Bounded OAuth parsing and injected transport; hosted configuration is server-only.
import {createHash,randomBytes} from 'node:crypto';
export const REDIRECT='https://mint.energon.app/api/discord/callback';
export const AUTHORIZE='https://discord.com/oauth2/authorize';
export const TOKEN='https://discord.com/api/v10/oauth2/token';
export const ME='https://discord.com/api/v10/users/@me';
const MAX=16384;
class Denied extends Error {constructor(code){super(code);this.name='OAuthDenied';this.code=code;}}
const need=(v,c)=>{if(!v)throw new Denied(c);};
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const exact=(x,keys)=>object(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const snow=x=>typeof x==='string'&&/^[1-9][0-9]{16,19}$/.test(x)&&BigInt(x)<=18446744073709551615n;
const stateOK=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const codeOK=x=>typeof x==='string'&&x.length<=512&&/^[A-Za-z0-9._~-]+$/.test(x)&&!x.startsWith('MOCK-');
const verifierOK=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x)&&Buffer.from(x,'base64url').toString('base64url')===x;
export const newVerifier=()=>randomBytes(32).toString('base64url');
export function challenge(v){need(verifierOK(v),'oauth_input_invalid');return createHash('sha256').update(v,'ascii').digest('base64url');}
export function configuration(x){
 need(exact(x,['mode','clientId','clientSecret','redirectUri','timeoutMs'])&&x.mode==='HOSTED_V3'&&snow(x.clientId)&&typeof x.clientSecret==='string'&&/^[A-Za-z0-9_~.-]{16,256}$/.test(x.clientSecret)&&x.redirectUri===REDIRECT&&Number.isSafeInteger(x.timeoutMs)&&x.timeoutMs>=10&&x.timeoutMs<=5000,'oauth_config_invalid');
 return Object.freeze({...x});
}
// Strict bounded JSON decoding, including duplicate decoded keys at every object depth.
export function parse(raw,limit=MAX){
 need(Buffer.isBuffer(raw)&&raw.length>0&&raw.length<=limit,'oauth_response_invalid');
 let s;try{s=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw);}catch{throw new Denied('oauth_response_invalid');}
 let i=0;const ws=()=>{while(/[ \t\r\n]/.test(s[i]??''))i++;};
 const eat=c=>{ws();need(s[i++]===c,'oauth_response_invalid');};
 const string=()=>{ws();const m=/^"(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/.exec(s.slice(i));need(m,'oauth_response_invalid');i+=m[0].length;return JSON.parse(m[0]);};
 function val(depth){need(depth<=16,'oauth_response_invalid');ws();if(s[i]==='{'){i++;const o=Object.create(null);ws();if(s[i]!=='}'){while(true){const k=string();need(!Object.hasOwn(o,k),'oauth_response_invalid');eat(':');o[k]=val(depth+1);ws();if(s[i]!==',')break;i++;}}eat('}');return o;}
 if(s[i]==='['){i++;const a=[];ws();if(s[i]!==']'){while(true){a.push(val(depth+1));ws();if(s[i]!==',')break;i++;}}eat(']');return a;}
 if(s[i]==='"')return string();const m=/^(?:true|false|null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)/.exec(s.slice(i));need(m,'oauth_response_invalid');i+=m[0].length;const x=JSON.parse(m[0]);need(typeof x!=='number'||Number.isFinite(x),'oauth_response_invalid');return x;}
 const v=val(0);ws();need(i===s.length&&object(v),'oauth_response_invalid');return v;
}
const bearer=x=>typeof x==='string'&&x.length>=1&&x.length<=4096&&/^[A-Za-z0-9._~+/-]+={0,2}$/.test(x);
function token(raw){const x=parse(raw);need(!Object.hasOwn(x,'error')&&bearer(x.access_token)&&typeof x.token_type==='string'&&/^bearer$/i.test(x.token_type)&&x.scope==='identify'&&Number.isSafeInteger(x.expires_in)&&x.expires_in>0&&x.expires_in<=31536000,'oauth_token_invalid');return x.access_token;}
function identity(raw){const x=parse(raw);need(!Object.hasOwn(x,'error')&&snow(x.id)&&(!Object.hasOwn(x,'bot')||x.bot===false)&&(!Object.hasOwn(x,'system')||x.system===false),'oauth_identity_invalid');return x.id;}
export function createGuardianOAuth(config,transport){
 const c=configuration(config);need(typeof transport==='function','oauth_config_invalid');
 async function request(spec){
  const ac=new AbortController();let timer;const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{reject(new Denied('oauth_timeout'));ac.abort();},c.timeoutMs);});
  let r;try{r=await Promise.race([Promise.resolve().then(()=>transport(Object.freeze({...spec,headers:Object.freeze(spec.headers),redirect:'error',credentials:'omit',cache:'no-store',signal:ac.signal}))).catch(()=>{throw new Denied('oauth_transport_failed');}),timeout]);}finally{clearTimeout(timer);}
  need(exact(r,['status','contentType','body'])&&Number.isInteger(r.status),'oauth_response_invalid');
  need(r.status!==429,'oauth_rate_limited');need(r.status===200,'oauth_provider_denied');
  need(typeof r.contentType==='string'&&/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(r.contentType),'oauth_response_invalid');
  need(Buffer.isBuffer(r.body)&&r.body.length<=MAX,'oauth_response_invalid');return r.body;
 }
 return Object.freeze({
  authorize(state,verifier){need(stateOK(state)&&verifierOK(verifier),'oauth_input_invalid');const p=new URLSearchParams({client_id:c.clientId,response_type:'code',redirect_uri:REDIRECT,scope:'identify',state,code_challenge:challenge(verifier),code_challenge_method:'S256'});return AUTHORIZE+'?'+p.toString();},
  async exchangeIdentity(code,verifier){need(codeOK(code)&&verifierOK(verifier),'oauth_input_invalid');const body=new URLSearchParams({client_id:c.clientId,client_secret:c.clientSecret,grant_type:'authorization_code',code,redirect_uri:REDIRECT,code_verifier:verifier}).toString();
   const t=token(await request({url:TOKEN,method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body}));
   const id=identity(await request({url:ME,method:'GET',headers:{Authorization:'Bearer '+t,Accept:'application/json'}}));return Object.freeze({identity:id});
  }
 });
}
