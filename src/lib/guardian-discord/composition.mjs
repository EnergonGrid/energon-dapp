// Hosted composition is explicitly disabled unless separately authorized through production-only configuration.
import * as ethers from 'ethers';
import {createHandler,HOST} from './routes.mjs';
import {createIdentityService} from './facade.mjs';
import {NeonRepository} from './repository.mjs';
import {rateKey} from './privacy.mjs';
import {Denied,need} from './security.mjs';
import {flareObserver,oauthTransport,assignmentTransport} from './providers.mjs';
const snow=x=>typeof x==='string'&&/^[1-9][0-9]{16,19}$/.test(x)&&BigInt(x)<=18446744073709551615n;
export function createHostedComposition(env){
 need(env.VERCEL==='1'&&env.VERCEL_ENV==='production'&&env.GUARDIAN_V3_ENABLE==='APPROVED_V3','service_unavailable');
 need(/^[a-f0-9]{64}$/.test(env.GUARDIAN_V3_SECRET??'')&&snow(env.DISCORD_CLIENT_ID)&&snow(env.DISCORD_GUILD_ID)&&snow(env.DISCORD_GUARDIAN_ROLE_ID)&&env.DISCORD_REDIRECT_URI==='https://mint.energon.app/api/discord/callback','service_unavailable');
 const secret=env.GUARDIAN_V3_SECRET,repo=new NeonRepository({host:env.GUARDIAN_V3_DB_HOST,runtime:env.GUARDIAN_V3_RUNTIME_URL,oauth:env.GUARDIAN_V3_OAUTH_URL,assignment:env.GUARDIAN_V3_ASSIGNMENT_URL,maintenance:env.GUARDIAN_V3_MAINTENANCE_URL});
 return bindGuardianService({repo,secret,ethers,observe:flareObserver(env.FLARE_RPC),oauthConfig:{mode:'HOSTED_V3',clientId:env.DISCORD_CLIENT_ID,clientSecret:env.DISCORD_CLIENT_SECRET,redirectUri:env.DISCORD_REDIRECT_URI,timeoutMs:5000},transport:oauthTransport,assignmentConfig:{mode:'HOSTED_V3',guildId:env.DISCORD_GUILD_ID,roleId:env.DISCORD_GUARDIAN_ROLE_ID,botToken:env.DISCORD_BOT_TOKEN,timeoutMs:5000},assignmentTransport:assignmentTransport(env.DISCORD_GUILD_ID,env.DISCORD_GUARDIAN_ROLE_ID)});
}
// Trusted internal composition; never accepts parameters from HTTP request data.
export function bindGuardianService(options){
 const {svc,repo}=createIdentityService(options),secret=options.secret;
 const key=Buffer.from(secret,'hex'),limit=async(lane,subject)=>{if(await repo.call('g10_take',[rateKey(key,lane,subject)])!=='accepted')throw new Denied('rate_limited');};
 return Object.freeze({...svc,
  async newBrowser(o,c){await limit('session','global-session');await svc.cleanup();await repo.call('g10_prune_receipts',[]);return svc.newBrowser(o,c);},
  async issue(c,w,n){await limit('challenge',c.cookie);return svc.issue(c,w,n);},
  async begin(c,...a){await limit('begin',c.cookie);return svc.begin(c,...a);},
  async callback(s,...a){await limit('callback',s);return svc.callback(s,...a);},
  async confirm(c,...a){await limit('confirm',c.cookie);return svc.confirm(c,...a);},
  async recoverReceipt(o,s,r){await limit('recovery',s);return svc.recoverReceipt(o,s,r);},
  async status(c,s){await limit('recovery',c.cookie);return svc.status(c,s);},
  async reconcile(c,s){await limit('recovery',c.cookie);return svc.status(c,s);}
 });
}
export const route=name=>async(req,res)=>{
 // Retired endpoints stay retired; preview or misconfigured deployments are inert.
 let service=null; if(req.headers?.host===HOST){try{service=createHostedComposition(process.env);}catch{}}
 return createHandler(name,service)(req,res);
};
