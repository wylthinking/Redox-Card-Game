import type {HalfReaction,CombinedReaction} from './types.ts';
import {round2} from './chem-data.ts';
import {addCoeff,balanceHalf,lcm,validateCombined,type Transition} from './formula.ts';
// Independent reduction half-reactions. Each entry is a redox couple.
const HALF_TRANSITIONS:Transition[] = [
{id:'H',element:'H',n:2,acid:{from:'H+',to:'H2',E0:0},base:{from:'H2O',to:'H2',E0:-.83}},
{id:'O',element:'O',n:4,acid:{from:'O2',to:'H2O',E0:1.229},base:{from:'O2',to:'OH-',E0:.40}},
{id:'Na',element:'Na',n:1,acid:{from:'Na+',to:'Na',E0:-2.71},base:{from:'Na+',to:'Na',E0:-2.71}},
{id:'Mg',element:'Mg',n:2,acid:{from:'Mg2+',to:'Mg',E0:-2.36},base:{from:'Mg(OH)2',to:'Mg',E0:-2.69}},
{id:'Al',element:'Al',n:3,acid:{from:'Al3+',to:'Al',E0:-1.66},base:{from:'Al(OH)4-',to:'Al',E0:-2.36}},
{id:'Fe3/2',element:'Fe',n:1,acid:{from:'Fe3+',to:'Fe2+',E0:.771},base:{from:'Fe(OH)3',to:'Fe(OH)2',E0:-.56}},
{id:'Fe2/0',element:'Fe',n:2,acid:{from:'Fe2+',to:'Fe',E0:-.44},base:{from:'Fe(OH)2',to:'Fe',E0:-.89}},
{id:'Cu2/1',element:'Cu',n:1,acid:{from:'Cu2+',to:'Cu+',E0:.153},base:null},
{id:'Cu2/0',element:'Cu',n:2,acid:{from:'Cu2+',to:'Cu',E0:.34},base:{from:'Cu(OH)2',to:'Cu',E0:-.22}},
{id:'Ag',element:'Ag',n:1,acid:{from:'Ag+',to:'Ag',E0:.799},base:{from:'Ag2O',to:'Ag',toCoef:2,E0:.34}},
{id:'Zn',element:'Zn',n:2,acid:{from:'Zn2+',to:'Zn',E0:-.763},base:{from:'Zn(OH)4^2-',to:'Zn',E0:-1.19}},
{id:'Cl2/Cl',element:'Cl',n:2,acid:{from:'Cl2',to:'Cl-',E0:1.36},base:{from:'Cl2',to:'Cl-',E0:1.36}},
{id:'ClO/Cl',element:'Cl',n:2,acid:{from:'ClO-',to:'Cl-',E0:.89},base:{from:'ClO-',to:'Cl-',E0:.89}},
{id:'ClO3/ClO',element:'Cl',n:4,acid:{from:'ClO3-',to:'ClO-',E0:1.21},base:{from:'ClO3-',to:'ClO-',E0:.50}},
{id:'ClO4/ClO3',element:'Cl',n:2,acid:{from:'ClO4-',to:'ClO3-',E0:1.19},base:{from:'ClO4-',to:'ClO3-',E0:1.19}},
{id:'ClO2/ClO2-',element:'Cl',n:1,acid:{from:'ClO2',to:'ClO2-',E0:1.00},base:{from:'ClO2',to:'ClO2-',E0:.70}},
{id:'I2/I',element:'I',n:2,acid:{from:'I2',to:'I-',E0:.535},base:{from:'I2',to:'I-',E0:.535}},
{id:'IO3/I',element:'I',n:6,acid:{from:'IO3-',to:'I-',E0:1.20},base:{from:'IO3-',to:'I-',E0:.50}},
{id:'IO4/IO3',element:'I',n:2,acid:{from:'IO4-',to:'IO3-',E0:1.60},base:{from:'IO4-',to:'IO3-',E0:.80}},
{id:'IO/I',element:'I',n:2,acid:{from:'IO-',to:'I-',E0:.89},base:{from:'IO-',to:'I-',E0:.89}},

{id:'S6/S4',element:'S',n:2,acid:{from:'SO4^2-',to:'SO2',E0:.17},base:{from:'SO4^2-',to:'SO3^2-',E0:-.93}},
{id:'S4/S0',element:'S',n:4,acid:{from:'SO2',to:'S',E0:.50},base:{from:'SO3^2-',to:'S',E0:-.66}},
{id:'S/H2S',element:'S',acid:{from:'S',to:'H2S',E0:.155}},
{id:'S0/S-2',element:'S',n:2,acid:{from:'S',to:'S2-',E0:.155},base:{from:'S',to:'S2-',E0:-.325}},
{id:'Mn7/Mn2',element:'Mn',n:5,acid:{from:'MnO4-',to:'Mn2+',E0:1.51},base:{from:'MnO4-',to:'MnO2',E0:.59}},
{id:'Mn4/Mn2',element:'Mn',n:2,acid:{from:'MnO2',to:'Mn2+',E0:1.23},base:{from:'MnO2',to:'Mn(OH)2',E0:-.15}},
{id:'Mn2/Mn0',element:'Mn',n:2,acid:{from:'Mn2+',to:'Mn',E0:-1.18},base:{from:'Mn(OH)2',to:'Mn',E0:-1.55}},
{id:'Cr6/Cr3',element:'Cr',n:6,acid:{from:'Cr2O7^2-',to:'Cr3+',toCoef:2,E0:1.33},base:{from:'CrO4^2-',to:'Cr(OH)3',E0:-.13}},
{id:'Cr3/Cr2',estimated:true,element:'Cr',n:1,acid:{from:'Cr3+',to:'Cr2+',E0:-.41},base:{from:'Cr(OH)3',to:'Cr(OH)2',E0:-.80}},
{id:'Cr3/Cr0',element:'Cr',n:3,acid:{from:'Cr3+',to:'Cr',E0:-.74},base:{from:'Cr(OH)3',to:'Cr',E0:-1.00}},
{id:'N5/N3',element:'N',n:2,acid:{from:'NO3-',to:'NO2-',E0:.84},base:{from:'NO3-',to:'NO2-',E0:.01}},
{id:'N3/N2',element:'N',n:2,acid:{from:'NO2-',to:'NO',E0:.99},base:{from:'NO2-',to:'NO',E0:.01}},
{id:'P5/P3',element:'P',n:2,acid:{from:'PO4^3-',to:'PO3^3-',E0:.28},base:{from:'PO4^3-',to:'PO3^3-',E0:.20}},
{id:'P3/P1',element:'P',n:2,acid:{from:'PO3^3-',to:'H2PO2-',E0:.50},base:{from:'PO3^3-',to:'H2PO2-',E0:.20}},
{id:'O2peroxide/O2',element:'O',n:2,acid:{from:'O2',to:'O2^2-',E0:.40},base:{from:'O2',to:'O2^2-',E0:-.40}},

];
Object.assign(HALF_TRANSITIONS.find(r=>r.id==='O'),{fromCoef:1,toCoef:2});
for(const id of ['Cl2/Cl','I2/I'])Object.assign(HALF_TRANSITIONS.find(r=>r.id===id),{fromCoef:1,toCoef:2});


export const HALF_REACTIONS=HALF_TRANSITIONS.flatMap(r=>(['acid','base'] as const).map(e=>balanceHalf(r,e)).filter((half):half is HalfReaction=>half!==null));
// Signed coefficients: positive on the left, negative on the right.
// E0 is always the tabulated reduction potential, including for the reversed half.
export function directedHalf(half:HalfReaction,reverse=false){
 const {id,n,E0,estimated}=half;
 const coefficients=Object.fromEntries(Object.entries(half.coefficients).map(([f,v])=>[f,reverse?-v:v]));
 const side=(sign:number)=>Object.entries(coefficients).filter(([,v])=>sign*v>0)
  .map(([f,v])=>(Math.abs(v)===1?'':Math.abs(v))+f).join(' + ');
 return {id,n,E0,estimated,coefficients,from:reverse?half.to:half.from,to:reverse?half.from:half.to,
  equation:side(1)+' → '+side(-1)};
}
export const SPONTANEOUS_THRESHOLD=0.20;
export const METAL_CANDIDATES:readonly string[]=['Na','Mg','Al','Cr','Mn','Fe','Ag','Zn','Cu'];

// Keep background oxidants out of the active, air and start-screen pools.
// Both paths use the same electron scaling, cancellation and conservation check.
export function combineHalfReactions(mode:'ordinary'|'spontaneous'='ordinary'){
 const out:CombinedReaction[]=[],seen=new Set();
 for(const environment of ['acid','base'] as const){
  const halves=HALF_REACTIONS.filter(h=>h.environment===environment);
  const environmentIon=environment==='acid'?'H+':'OH-';
  const background=new Set([environmentIon,'H2O']);
  for(const ox of halves)for(const red of halves){
   const oxidant=ox.from,reductant=red.to;
   if(ox.element===red.element||oxidant===reductant||background.has(reductant))continue;
   if(mode==='spontaneous'){
    if(oxidant!==(environment==='acid'?'H+':'H2O')||ox.to!=='H2'||
       reductant!==red.element||!METAL_CANDIDATES.includes(reductant))continue;
   }else if(background.has(oxidant))continue;
   const deltaE=round2(ox.E0-red.E0);
   if(deltaE<=(mode==='spontaneous'?SPONTANEOUS_THRESHOLD:0))continue;
   const electrons=lcm(ox.n,red.n),c:Record<string,number>={};
   for(const [f,v] of Object.entries(ox.coefficients))addCoeff(c,f,v*electrons/ox.n);
   for(const [f,v] of Object.entries(red.coefficients))addCoeff(c,f,-v*electrons/red.n);
   if(c['e-']||!validateCombined(c)||!(c[oxidant]>0&&c[reductant]>0))continue;
   const key=environment+JSON.stringify(Object.entries(c).sort());
   if(seen.has(key))continue;
   seen.add(key);
   const side=(sign:number)=>Object.entries(c).filter(([,v])=>sign*v>0).map(([species,v])=>({species,coef:sign*v}));
   const reactants=side(1),products=side(-1);
   const display=(parts:CombinedReaction['products'])=>parts.map(p=>(p.coef===1?'':p.coef)+p.species).join(' + ');
   const potentials={oxidant:ox.E0,reductant:red.E0};
   const totalEquation=display(reactants)+' → '+display(products);
   out.push({id:'auto:'+ox.id+'+'+red.id,name:totalEquation,totalEquation,n:electrons,
    oxHalf:directedHalf(red,true),redHalf:directedHalf(ox),
    oxidant,reductant,oxidantCoef:c[oxidant],reductantCoef:c[reductant],reactants,products,environment,environmentIon,
    environmentCoef:Math.max(0,c[environmentIon]||0),environmentProductCoef:Math.max(0,-(c[environmentIon]||0)),
    waterCoef:Math.max(0,c.H2O||0),waterProductCoef:Math.max(0,-(c.H2O||0)),
    [environment+'E0']:potentials,sourceHalfReactions:[ox.id,red.id],deltaE});
  }
 }
 return out;
}
export const REDOX_REACTIONS=combineHalfReactions();
export const SPONTANEOUS_REACTIONS=combineHalfReactions('spontaneous');
