// Fixed provider destinations. No caller-supplied URLs, redirects, credentials in logs or automatic retry.
import {TOKEN,ME,parse} from './oauth.mjs';
import {chainRequest} from './chain.mjs';
import {requests} from './eligibility.mjs';
import {headerRequest} from './freshness.mjs';
import {need} from './security.mjs';
const MAX=16384;
async function read(response,limit){
 if(!response.body)return Buffer.alloc(0);
 const r=response.body.getReader(),parts=[];let n=0;
 try{for(;;){const {done,value}=await r.read();if(done)break;n+=value.length;need(n<=limit,'provider_response_invalid');parts.push(Buffer.from(value));}return Buffer.concat(parts,n);}finally{try{await r.cancel()}catch{}}
}
async function fetchBound(url,options,max){
 const r=await fetch(url,{...options,redirect:'error',credentials:'omit',cache:'no-store'});
 const length=r.headers.get('content-length');need(length===null||(/^\d+$/.test(length)&&Number(length)<=max),'provider_response_invalid');
 return {status:r.status,contentType:r.headers.get('content-type')??'',body:await read(r,max)};
}
export async function oauthTransport(spec){need((spec.url===TOKEN&&spec.method==='POST')||(spec.url===ME&&spec.method==='GET'),'provider_denied');return fetchBound(spec.url,{method:spec.method,headers:spec.headers,body:spec.body,signal:spec.signal},MAX);}
export function assignmentTransport(guild,role){return async spec=>{need(spec.method==='PUT'&&new RegExp('^https://discord\\.com/api/v10/guilds/'+guild+'/members/[1-9][0-9]{16,19}/roles/'+role+'$').test(spec.url),'provider_denied');const {status,body}=await fetchBound(spec.url,{method:'PUT',headers:spec.headers,signal:spec.signal},MAX);return {status,body};};}
export function flareObserver(url){
 let u;try{u=new URL(url);}catch{throw Error('rpc_config_invalid');}need(u.protocol==='https:'&&!u.username&&!u.password&&!u.hash&&u.port==='','rpc_config_invalid');
 return async (wallet,cube)=>{
  const signal=AbortSignal.timeout(8500);
  const req=async request=>{const r=await fetchBound(u.href,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(request),signal},1024*1024);need(r.status===200&&/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(r.contentType),'rpc_response_invalid');const response=parse(r.body,1024*1024);need(response&&response.id===request.id&&response.jsonrpc==='2.0'&&!Object.hasOwn(response,'error'),'rpc_response_invalid');return {request,response};};
  const first=await req(headerRequest(6,'latest'));
  const h=first.response.result;need(h&&typeof h.number==='string'&&typeof h.hash==='string','rpc_response_invalid');
  // Parallel independent calls, all bound to the same canonical block hash. No mutation, no fallback to latest.
  const middle=await Promise.all(requests(wallet,cube,h.hash).map(req));
  const last=await Promise.all([headerRequest(7,h.number),headerRequest(8,'latest'),chainRequest(9)].map(req));
  return [first,...middle,...last];
 };
}
