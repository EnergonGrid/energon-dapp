// Local-only facade. No assignment or HTTP handler.
import {createPgService,digest} from './service.mjs';
import {POLICY,need,token} from './security.mjs';
const tok=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const args=c=>{need(c?.origin===POLICY.origin&&tok(c.cookie)&&tok(c.csrf),'browser_invalid');return [digest(c.cookie),digest(c.csrf)];};
export function createIdentityService(options){
 const {svc,repo}=createPgService(options);
 return {svc:Object.freeze({...svc,
 async newBrowser(origin,old=null){need(origin===POLICY.origin,'origin_invalid');if(old===null)return svc.newBrowser(origin);const cookie=token(),csrf=token();need(await repo.call('rotate_browser',[...args(old),digest(cookie),digest(csrf)])==='rotated','storage_unavailable');return {origin,cookie,csrf};},
 async prepare(c,sid){need(tok(sid),'session_invalid');const receipt=token();need(await repo.call('prepare_receipt',[...args(c),digest(sid),digest(receipt)])==='prepared','storage_unavailable');return {receipt};}
 }),repo};
}
