import {randomBytes} from 'node:crypto';
export const POLICY=Object.freeze({origin:'https://guardian.energon.app',chain:14,contract:'0x30e1076bdf2b123b54486c2721125388af2d2061'});
export class Denied extends Error{constructor(code){super(code);this.code=code;}}
export function need(ok,code){if(!ok)throw new Denied(code);}
export const token=()=>randomBytes(32).toString('hex');
