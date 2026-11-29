// Proposed hosted domain-separated challenge; review required.
import {createHash} from 'node:crypto';
export const POLICY=Object.freeze({domain:'guardian.energon.app',chain:14,contract:'0x30e1076bdf2b123b54486c2721125388af2d2061',ttl:300});
const token=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const wallet=x=>typeof x==='string'&&/^0x[0-9a-f]{40}$/.test(x)&&x!=='0x'+'0'.repeat(40);
const integer=x=>Number.isSafeInteger(x)&&x>=0;
export const digest=x=>createHash('sha256').update(x,'utf8').digest('hex');
export function canonicalGuardian({wallet:w,cube,nonce,issued,expires}) {
  if(!wallet(w)||!Number.isSafeInteger(cube)||cube<1||cube>1000000||!token(nonce)||!integer(issued)||!integer(expires)||expires-issued!==POLICY.ttl)throw Error('binding_invalid');
  return ['Energon Guardian Discord Verification V3','Domain: '+POLICY.domain,'Wallet: '+w,'Chain ID: '+POLICY.chain,'Contract: '+POLICY.contract,'Cube: '+cube,'Purpose: Verify eligibility and authorize a Discord Guardian role request','Nonce: '+nonce,'Issued: '+issued,'Expires: '+expires,'Message only. No transaction, asset approval or transfer. Confirm Discord identity separately.'].join('\n');
}
const ORDER=0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
export function signatureShape(sig){
  if(typeof sig!=='string'||!/^0x(?:[0-9a-fA-F]{128}|[0-9a-fA-F]{130})$/.test(sig))return false;
  const r=BigInt('0x'+sig.slice(2,66)); let s=BigInt('0x'+sig.slice(66,130));
  if(sig.length===132){if(!['1b','1c'].includes(sig.slice(130).toLowerCase()))return false;}
  else s &= (1n<<255n)-1n;
  return r>0n&&r<ORDER&&s>0n&&s<=ORDER/2n;
}
// record must be obtained from trusted server-side storage, never the HTTP request.
// Preflight is not consumption: atomic generation/expiry/single-use CAS remains external.
export function preflight(record,id,message,sig,now){
  try{
    if(!record||record.status!=='issued'||!token(id)||id!==record.nonce||!integer(now)||!integer(record.issued)||!integer(record.expires)||now<record.issued||now>=record.expires||!signatureShape(sig))return false;
    const expected=canonicalGuardian(record);
    return typeof message==='string'&&message===expected&&token(record.messageDigest)&&digest(expected)===record.messageDigest;
  }catch{return false;}
}
// Dependency is wired only by the local harness using the reviewed installed ethers package.
export function createGuardianVerifier(ethers){
  if(typeof ethers?.verifyMessage!=='function')throw Error('missing_ethers');
  return (record,id,message,sig,now)=>{
    if(!preflight(record,id,message,sig,now))return false;
    try{return ethers.verifyMessage(message,sig).toLowerCase()===record.wallet;}catch{return false;}
  };
}
