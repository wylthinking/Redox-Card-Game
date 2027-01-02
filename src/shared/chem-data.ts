import type {Species} from './types.ts';
type SpeciesRow=[string,Species['state'],number,Record<string,number>,string?];
export const round2 = (x:number) => Math.round(x * 100) / 100;

const definitions:Record<string,SpeciesRow[]> = {
  Fe: [['Fe','solid',0,{Fe:0}],['Fe2+','aqueous',2,{Fe:2}],['Fe3+','aqueous',3,{Fe:3}]],
  Cu: [['Cu','solid',0,{Cu:0}],['Cu+','aqueous',1,{Cu:1}],['Cu2+','aqueous',2,{Cu:2}]],
  Zn: [['Zn','solid',0,{Zn:0}],['Zn2+','aqueous',2,{Zn:2}]],
  Na: [['Na','solid',0,{Na:0}],['Na+','aqueous',1,{Na:1}],['NaH','solid',0,{Na:1,H:-1}],['NaN3','solid',0,{Na:1,N:-1/3}]],
  Ag: [['Ag','solid',0,{Ag:0}],['Ag+','aqueous',1,{Ag:1}]],
  Cl: [['Cl-','aqueous',-1,{Cl:-1}],['Cl2','gas',0,{Cl:0}]],
  S: [['S','solid',0,{S:0}],['S2-','aqueous',-2,{S:-2}]],
  I: [['I-','aqueous',-1,{I:-1}],['I2','solid',0,{I:0}]],
  O: [['O2','gas',0,{O:0}],['O2^2-','aqueous',-2,{O:-1}]],
  N_mO_n: [['NO','gas',0,{N:2,O:-2}],['NO2','gas',0,{N:4,O:-2}],['N2O','gas',0,{N:1,O:-2}],['N2O5','solid',0,{N:5,O:-2}],['NO3-','aqueous',-1,{N:5,O:-2}],['NO2-','aqueous',-1,{N:3,O:-2}]],
  S_mO_n: [['SO2','gas',0,{S:4,O:-2}],['SO3','gas',0,{S:6,O:-2}],['SO4^2-','aqueous',-2,{S:6,O:-2}],['SO3^2-','aqueous',-2,{S:4,O:-2}]],
  Mn_mO_n: [['MnO2','solid',0,{Mn:4,O:-2}],['MnO4-','aqueous',-1,{Mn:7,O:-2}],['MnO4^2-','aqueous',-2,{Mn:6,O:-2}],['Mn2O7','liquid',0,{Mn:7,O:-2}]],
  Cr_mO_n: [['Cr2O3','solid',0,{Cr:3,O:-2}],['CrO3','solid',0,{Cr:6,O:-2}],['Cr2O7^2-','aqueous',-2,{Cr:6,O:-2}],['CrO4^2-','aqueous',-2,{Cr:6,O:-2}]],
  Cl_mO_n: [['Cl2O','gas',0,{Cl:1,O:-2}],['ClO2','gas',0,{Cl:4,O:-2}],['ClO-','aqueous',-1,{Cl:1,O:-2}],['ClO2-','aqueous',-1,{Cl:3,O:-2}],['ClO3-','aqueous',-1,{Cl:5,O:-2}],['ClO4-','aqueous',-1,{Cl:7,O:-2}]],
  P_mO_n: [['P2O3','solid',0,{P:3,O:-2}],['P2O5','solid',0,{P:5,O:-2}],['PO4^3-','aqueous',-3,{P:5,O:-2}],['PO3^3-','aqueous',-3,{P:3,O:-2}],['H2PO2-','aqueous',-1,{P:1,O:-2,H:1}]],
  I_mO_n: [['I2O5','solid',0,{I:5,O:-2}],['IO-','aqueous',-1,{I:1,O:-2}],['IO3-','aqueous',-1,{I:5,O:-2}],['IO4-','aqueous',-1,{I:7,O:-2}]],
};

export const TEMPLATE_COUNTS:Record<'utility'|'element'|'compound',Record<string,number>> = {utility:{'通氟':4,'加钠':4,'蒸馏':8,'过滤':8,'洗气':6,'逆转':5,'铀':5},element:{Fe:8,Cu:6,Zn:6,Na:8,Ag:4,Cl:6,S:6,I:6,O:10},compound:{N_mO_n:18,S_mO_n:15,Mn_mO_n:15,Cr_mO_n:12,Cl_mO_n:15,P_mO_n:12,I_mO_n:13}};
export const ELEMENT_ORDER = ['H','N','O','Na','Mg','Al','P','S','Cl','Cr','Mn','Fe','Cu','Zn','Ag'];
export const UTILITY_CARDS = ['通氟','加钠','蒸馏','过滤','洗气','逆转','铀'];
export const SPECIES_DB:Record<string,Species> = {};
export const FORMULA_TEMPLATE:Record<string,string> = {};
export const TEMPLATE_WHITELIST:Record<string,string[]> = {};
for (const [template, list] of Object.entries(definitions)) for (const [formula,state,charge,oxidationStates] of list) {
  SPECIES_DB[formula] = {formula,state,charge,oxidationStates,template,acidE0:null,baseE0:null};
  FORMULA_TEMPLATE[formula] = template;
  (TEMPLATE_WHITELIST[template] ||= []).push(formula);
}
// CombinedReaction intermediates may be produced, but are deliberately excluded from draw templates.
for (const [formula,state,charge,oxidationStates,element] of [
 ['K+','aqueous',1,{K:1}],['Cu2O','solid',0,{Cu:1,O:-2}],['Cr','solid',0,{Cr:0}],['Mn','solid',0,{Mn:0}],
 ['Mn2+','aqueous',2,{Mn:2},'Mn'],['Cr3+','aqueous',3,{Cr:3},'Cr'],['Cr2+','aqueous',2,{Cr:2},'Cr'],['H2S','gas',0,{H:1,S:-2},'S'],['HClO2','aqueous',0,{H:1,Cl:3,O:-2},'Cl'],
 ['Fe(OH)3','solid',0,{Fe:3},'Fe'],['Fe(OH)2','solid',0,{Fe:2},'Fe'],['Mn(OH)2','solid',0,{Mn:2},'Mn'],['Cr(OH)3','solid',0,{Cr:3},'Cr'],
 ['H2O','liquid',0,{H:1,O:-2},'H'],['OH-','aqueous',-1,{O:-2,H:1},'H'],['H+','aqueous',1,{H:1},'H'],
 ['Mg(OH)2','solid',0,{Mg:2,O:-2,H:1},'Mg'],['Cu(OH)2','solid',0,{Cu:2,O:-2,H:1},'Cu'],['Ag2O','solid',0,{Ag:1,O:-2},'Ag'],['Cr(OH)2','solid',0,{Cr:2,O:-2,H:1},'Cr'],
 ['Al(OH)4-','aqueous',-1,{Al:3,O:-2,H:1},'Al'],['Zn(OH)4^2-','aqueous',-2,{Zn:2,O:-2,H:1},'Zn'],
] satisfies SpeciesRow[]) SPECIES_DB[formula]={formula,state,charge,oxidationStates,template:null,acidE0:null,baseE0:null};
export const URANIUM_SPECIES:Record<string,string>={H:'H2',N:'NO3-',O:'O2',Na:'Na+',Mg:'Mg2+',Al:'Al3+',P:'PO4^3-',S:'SO4^2-',Cl:'ClO4-',Cr:'CrO4^2-',Mn:'MnO4-',Fe:'Fe3+',Cu:'Cu2+',Zn:'Zn2+',Ag:'Ag+'};
for(const [element,formula,state,charge,oxidation] of [['H','H2','gas',0,0],['Mg','Mg2+','aqueous',2,2],['Mg','Mg','solid',0,0],['Al','Al3+','aqueous',3,3],['Al','Al','solid',0,0],['N','N2','gas',0,0],['P','P','solid',0,0]] as const){
 if(!SPECIES_DB[formula])SPECIES_DB[formula]={formula,state,charge,oxidationStates:{[element]:oxidation},template:null,acidE0:null,baseE0:null};
}

// Standard reduction-potential anchors from the supplied rulebook. Values are V vs SHE.
export const ELECTRODE_POTENTIALS:Record<string,Record<'acid'|'base',{pair:string;e0:number}[]>> = {
  H:{acid:[{pair:'H+/H2',e0:0}],base:[{pair:'H2O/H2',e0:-.83}]},
  O:{acid:[{pair:'O2/H2O',e0:1.229}],base:[{pair:'O2/OH-',e0:.40}]},
  Na:{acid:[{pair:'Na+/Na',e0:-2.71}],base:[{pair:'Na+/Na',e0:-2.71}]},
  Mg:{acid:[{pair:'Mg2+/Mg',e0:-2.36}],base:[{pair:'Mg(OH)2/Mg',e0:-2.69}]},
  Al:{acid:[{pair:'Al3+/Al',e0:-1.66}],base:[{pair:'Al(OH)4-/Al',e0:-2.36}]},
  P:{acid:[{pair:'+5/+3',e0:.28},{pair:'+3/+1',e0:.50},{pair:'+1/0',e0:.28},{pair:'0/-3',e0:-.89}],base:[{pair:'+5/+3',e0:.2},{pair:'0/-3',e0:-.89}]},
  S:{acid:[{pair:'SO4^2-/SO2',e0:.17},{pair:'SO2/S',e0:.50},{pair:'S/H2S',e0:.155}],base:[{pair:'SO4^2-/SO3^2-',e0:-.93},{pair:'SO3^2-/S',e0:-.66},{pair:'S/S2-',e0:-.325}]},
  Cl:{acid:[{pair:'Cl2/Cl-',e0:1.36},{pair:'HClO/Cl2',e0:1.63},{pair:'ClO3-/HClO2',e0:1.21},{pair:'ClO4-/ClO3-',e0:1.19}],base:[{pair:'Cl2/Cl-',e0:1.36},{pair:'ClO-/Cl-',e0:.89},{pair:'ClO3-/ClO-',e0:.50}]},
  Cr:{acid:[{pair:'Cr2O7^2-/Cr3+',e0:1.33},{pair:'Cr3+/Cr2+',e0:-.41},{pair:'Cr3+/Cr',e0:-.74}],base:[{pair:'CrO4^2-/Cr(OH)3',e0:-.13},{pair:'Cr(OH)3/Cr',e0:-1.0}]},
  Mn:{acid:[{pair:'MnO4-/Mn2+',e0:1.51},{pair:'MnO2/Mn2+',e0:1.23},{pair:'Mn2+/Mn',e0:-1.18}],base:[{pair:'MnO4-/MnO2',e0:.59},{pair:'MnO2/Mn(OH)2',e0:-.15},{pair:'Mn(OH)2/Mn',e0:-1.55}]},
  Fe:{acid:[{pair:'Fe3+/Fe2+',e0:.771},{pair:'Fe2+/Fe',e0:-.44},{pair:'Fe3+/Fe',e0:-.04}],base:[{pair:'Fe(OH)3/Fe(OH)2',e0:-.56},{pair:'Fe(OH)2/Fe',e0:-.89}]},
  Ag:{acid:[{pair:'Ag+/Ag',e0:.799}],base:[{pair:'Ag2O/Ag',e0:.34}]},
  Zn:{acid:[{pair:'Zn2+/Zn',e0:-.763}],base:[{pair:'Zn(OH)4^2-/Zn',e0:-1.19}]},
  Cu:{acid:[{pair:'Cu2+/Cu',e0:.34}],base:[{pair:'Cu(OH)2/Cu',e0:-.22}]},
};


const SPECIES_E0:Record<string,[number,number]> = {
  'H+':[0,-.83],'H2':[0,-.83],'O2':[1.229,.40],'OH-':[1.229,.40],'O2^2-':[.40,-.40],
  'Na+':[-2.71,-2.71],'Na':[-2.71,-2.71],'NaH':[-2.71,-2.71],'NaN3':[-.20,-.20],
  'Mg2+':[-2.36,-2.69],'Mg':[-2.36,-2.69],'Mg(OH)2':[-2.36,-2.69],'Al3+':[-1.66,-2.36],'Al':[-1.66,-2.36],'Al(OH)4-':[-1.66,-2.36],
  'Fe3+':[.771,-.56],'Fe2+':[.771,-.89],'Fe':[-.44,-.89],'Fe(OH)3':[-.56,-.56],'Fe(OH)2':[-.89,-.89],
  'Ag+':[.799,.34],'Ag2O':[.799,.34],'Ag':[.799,.34],'Zn2+':[-.763,-1.19],'Zn(OH)4^2-':[-.763,-1.19],'Zn':[-.763,-1.19],'Cu2+':[.34,-.22],'Cu(OH)2':[.34,-.22],'Cu+':[.52,.34],'Cu':[.34,-.22],
  'MnO4-':[1.51,.59],'MnO4^2-':[.90,.59],'MnO2':[1.23,-.15],'Mn2+':[-1.18,-1.55],'Mn(OH)2':[-1.55,-1.55],
  'Cr2O7^2-':[1.33,-.13],'CrO4^2-':[1.33,-.13],'Cr3+':[-.41,-.13],'Cr2+':[-.74,-1.0],'Cr2O3':[-.74,-1.0],'Cr(OH)3':[-.13,-.13],'Cr(OH)2':[-.80,-.80],
  'Cl2':[1.36,1.36],'Cl-':[1.36,1.36],'ClO-':[.89,.89],'ClO2-':[1.21,.70],'ClO3-':[1.21,.50],'ClO4-':[1.19,.50],'Cl2O':[1.63,1.00],'ClO2':[1.50,1.00],
  'SO4^2-':[.17,-.93],'SO2':[.17,-.66],'SO3^2-':[-.93,-.66],'S':[.50,-.66],'S2-':[.155,-.325],'H2S':[.155,-.325],
  'PO4^3-':[.28,.20],'PO3^3-':[.50,.20],'H2PO2-':[-.89,-.89],'P2O3':[.50,.20],'P2O5':[.28,.20],
  'I-':[.535,.535],'I2':[.535,.535],'I2O5':[1.20,.80],'IO-':[.89,.89],'IO3-':[1.20,.50],'IO4-':[1.60,.80],
  'NO3-':[.84,.01],'NO2-':[.99,.01],'NO':[.96,.01],'NO2':[1.00,.01],'N2O':[.80,.01],'N2O5':[1.00,.01]
};
for (const species of Object.values(SPECIES_DB)) {
  const values=SPECIES_E0[species.formula];
  if(values){species.acidE0=values[0];species.baseE0=values[1];continue}
  const element=Object.keys(species.oxidationStates).find(x=>ELECTRODE_POTENTIALS[x]);
  const anchors=element?ELECTRODE_POTENTIALS[element]:null;
  species.acidE0=anchors?.acid?.[0]?.e0??0;
  species.baseE0=anchors?.base?.[0]?.e0??species.acidE0;
}

// No validated reduction couple or special settlement yet. Keep DB entries
// for saved cards, but exclude these species from draws and product recycling.
export const MANUAL_ONLY_SPECIES=['NaH','NaN3','P2O3','N2O','N2O5','NO2','MnO4^2-'];
for(const [key,list] of Object.entries(TEMPLATE_WHITELIST))
 TEMPLATE_WHITELIST[key]=list.filter(f=>!MANUAL_ONLY_SPECIES.includes(f));
// Acid formula -> [base formula, mol per mol of acid form].
export const REVERSIBLE_FORMS:Record<string,[string,number]>={
 'Mg2+':['Mg(OH)2',1],'Fe2+':['Fe(OH)2',1],'Fe3+':['Fe(OH)3',1],
 'Cu2+':['Cu(OH)2',1],'Cu+':['Cu2O',.5],'Mn2+':['Mn(OH)2',1],
 'Cr3+':['Cr(OH)3',1],'Cr2+':['Cr(OH)2',1],'Ag+':['Ag2O',.5],
 'Al3+':['Al(OH)4-',1],'Zn2+':['Zn(OH)4^2-',1],
 'SO2':['SO3^2-',1],'H2S':['S2-',1],'Cr2O7^2-':['CrO4^2-',2]
};
const acidForms:Record<string,[string,number]>={};
for(const [acid,[base,ratio]] of Object.entries(REVERSIBLE_FORMS)){
 acidForms[base]=[acid,1/ratio];
}
export const ENVIRONMENT_FORMS={acid:acidForms,base:REVERSIBLE_FORMS};

// Formal hydrolysis in the game's infinite acid/base bath, no redox reward.
// [aqueous/solid product, formula units per source molecule]
export const SPECIAL_REACTIONS:Record<string,[string,number]>={
 I2O5:['IO3-',2],Cl2O:['ClO-',2],SO3:['SO4^2-',1],P2O5:['PO4^3-',2],
 Cr2O3:['Cr3+',2],CrO3:['CrO4^2-',1],Mn2O7:['MnO4-',2]
};

export function templateForFormula(formula:string) { return FORMULA_TEMPLATE[formula] || 'Fe'; }
export function speciesFor(formula:string):Species { return SPECIES_DB[formula] || {formula,state:'aqueous',charge:0,oxidationStates:{},template:templateForFormula(formula),acidE0:null,baseE0:null}; }
