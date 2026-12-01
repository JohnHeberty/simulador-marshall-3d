import { MarshallEngine } from './src/engine.js';
import { MATERIALS } from './src/materials.js';
function finalH(mat){ const e=new MarshallEngine({mat,golpesFace:75,faces:2,bpm:60}); e.iniciar(); let g=0; while(e.running&&g++<9999) e.avancar(0.5); return e.esp.H; }
for (const k of Object.keys(MATERIALS)) {
  const m0 = MATERIALS[k]; const ratio = m0.kappa/m0.lambda;
  let lo=0.004, hi=0.4; const tgt=0.0635;
  for (let i=0;i<14;i++){ const mid=Math.sqrt(lo*hi); const m={...m0,lambda:mid,kappa:mid*ratio,zeta:0.97}; const H=finalH(m); if(H>tgt) lo=mid; else hi=mid; }
  const l=Math.sqrt(lo*hi); console.log(k,'lambda',l.toFixed(4),'kappa',(l*ratio).toFixed(5),'H',(finalH({...m0,lambda:l,kappa:l*ratio,zeta:0.97})*1000).toFixed(2));
}
