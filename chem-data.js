export const round2 = x => Math.round(x * 100) / 100;

const definitions = {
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

export const TEMPLATE_COUNTS = {utility:{'通氟':4,'加钠':4,'蒸馏':8,'过滤':8,'洗气':6,'逆转':5,'铀':5},element:{Fe:8,Cu:6,Zn:6,Na:8,Ag:4,Cl:6,S:6,I:6,O:10},compound:{N_mO_n:18,S_mO_n:15,Mn_mO_n:15,Cr_mO_n:12,Cl_mO_n:15,P_mO_n:12,I_mO_n:13}};
export const ELEMENT_ORDER = ['H','N','O','Na','Mg','Al','P','S','Cl','Cr','Mn','Fe','Ag','Zn','Cu'];
export const UTILITY_CARDS = ['通氟','加钠','蒸馏','过滤','洗气','逆转','铀'];
export const SPECIES_DB = {};
export const FORMULA_TEMPLATE = {};
export const TEMPLATE_WHITELIST = {};
for (const [template, list] of Object.entries(definitions)) for (const [formula,state,charge,oxidationStates] of list) {
  SPECIES_DB[formula] = {formula,state,charge,oxidationStates,template,acidE0:null,baseE0:null};
  FORMULA_TEMPLATE[formula] = template;
  (TEMPLATE_WHITELIST[template] ||= []).push(formula);
}
// Reaction intermediates may be produced, but are deliberately excluded from draw templates.
for (const [formula,state,charge,oxidationStates,element] of [
 ['Mn2+','aqueous',2,{Mn:2},'Mn'],['Cr3+','aqueous',3,{Cr:3},'Cr'],['Cr2+','aqueous',2,{Cr:2},'Cr'],['H2S','gas',0,{H:1,S:-2},'S'],['HClO2','aqueous',0,{H:1,Cl:3,O:-2},'Cl'],
 ['Fe(OH)3','solid',0,{Fe:3},'Fe'],['Fe(OH)2','solid',0,{Fe:2},'Fe'],['Mn(OH)2','solid',0,{Mn:2},'Mn'],['Cr(OH)3','solid',0,{Cr:3},'Cr'],
 ['H2O','liquid',0,{H:1,O:-2},'H'],['OH-','aqueous',-1,{O:-2,H:1},'H'],['H+','aqueous',1,{H:1},'H'],
]) SPECIES_DB[formula]={formula,state,charge,oxidationStates,template:null,acidE0:null,baseE0:null};
export const URANIUM_SPECIES={H:'H2',N:'NO3-',O:'O2',Na:'Na+',Mg:'Mg2+',Al:'Al3+',P:'PO4^3-',S:'SO4^2-',Cl:'ClO4-',Cr:'CrO4^2-',Mn:'MnO4-',Fe:'Fe3+',Ag:'Ag+',Zn:'Zn2+',Cu:'Cu2+'};
for(const [element,formula,state,charge,oxidation] of [['H','H2','gas',0,0],['Mg','Mg2+','aqueous',2,2],['Mg','Mg','solid',0,0],['Al','Al3+','aqueous',3,3],['Al','Al','solid',0,0],['N','N2','gas',0,0],['P','P','solid',0,0]]){
 if(!SPECIES_DB[formula])SPECIES_DB[formula]={formula,state,charge,oxidationStates:{[element]:oxidation},template:null,acidE0:null,baseE0:null};
}

// Standard reduction-potential anchors from the supplied rulebook. Values are V vs SHE.
export const ELECTRODE_POTENTIALS = {
  H:{acid:[{pair:'H+/H2',e0:0}],base:[{pair:'H2O/H2',e0:-.83}]},
  O:{acid:[{pair:'O2/H2O',e0:1.229}],base:[{pair:'O2/OH-',e0:.40}]},
  Na:{acid:[{pair:'Na+/Na',e0:-2.71}],base:[{pair:'Na+/Na',e0:-2.71}]},
  Mg:{acid:[{pair:'Mg2+/Mg',e0:-2.36}],base:[{pair:'Mg(OH)2/Mg',e0:-2.69}]},
  Al:{acid:[{pair:'Al3+/Al',e0:-1.66}],base:[{pair:'AlO2-/Al',e0:-2.36}]},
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

const redox = (oxidant,reductant,oxProduct,redProduct,ratio,e0,env='both',envCoef=0,waterCoef=0,environmentIon='',productRatio=ratio) => ({id:`${oxidant}|${reductant}|${env}`,oxidant,reductant,products:[{species:oxProduct,coef:productRatio[0]},{species:redProduct,coef:productRatio[1]},...(waterCoef>0?[{species:'H2O',coef:waterCoef}]:[])],oxidantCoef:ratio[0],reductantCoef:ratio[1],oxidantAcidE0:e0,reductantAcidE0:0,oxidantBaseE0:e0,reductantBaseE0:0,acidE0:{oxidant:e0,reductant:0},baseE0:{oxidant:e0,reductant:0},environment:env,environmentIon,environmentCoef:envCoef,waterCoef});
export const REDOX_REACTIONS = [
  redox('MnO4-','Fe2+','Mn2+','Fe3+',[1,5],1.51-.771,'acid',8,4,'H+'),
  redox('MnO4-','Fe2+','MnO2','Fe3+',[1,3],.59-(-.56),'base',0,2),
  redox('MnO4-','Fe','Mn2+','Fe3+',[1,5],1.51-(-.44),'acid',8,4,'H+'),
  redox('Cr2O7^2-','Fe2+','Cr3+','Fe3+',[1,6],1.33-.771,'acid',14,7,'H+',[2,6]),
  redox('CrO4^2-','Fe','Cr2O3','Fe3+',[1,2],-.13-(-.56),'base',4,2,'OH-'),
  redox('Ag+','Cu','Ag','Cu2+',[2,1],.799-.34),
  redox('Cu2+','Fe','Cu','Fe2+',[1,1],.34-(-.44)),
  redox('Fe3+','Cu','Fe2+','Cu2+',[2,1],.771-.34),
  redox('Cl2','Fe2+','Cl-','Fe3+',[1,2],1.36-.771),
  redox('Cl2','I-','Cl-','I2',[1,2],1.36-.535,'both',0,0,'',[2,1]),
  redox('O2','Fe','H2O','Fe3+',[3,4],1.229-(-.44),'acid',12,6,'H+'),
  redox('O2','Fe','OH-','Fe3+',[3,2],.40-(-.89),'base',6,0,'OH-'),
  redox('MnO2','Fe2+','Mn2+','Fe3+',[1,2],1.23-.771,'acid',4,2,'H+'),
  redox('MnO4-','I-','Mn2+','I2',[2,10],1.51-.535,'acid',16,8,'H+',[2,5]),
  redox('ClO-','I-','Cl-','I2',[1,2],.89-.535,'base',0,0),
  redox('Ag+','Fe','Ag','Fe2+',[2,1],.799-(-.44)),
  redox('Cu2+','Zn','Cu','Zn2+',[1,1],.34-(-.763)),
  redox('SO4^2-','Fe','SO2','Fe2+',[1,1],.17-(-.44),'acid',4,2,'H+'),
  redox('SO4^2-','Fe','SO3^2-','Fe2+',[1,1],-.93-(-.89),'base'),
  redox('SO2','Fe','S','Fe2+',[1,2],.50-(-.44),'acid',0,0,''),
  redox('SO3^2-','Fe','S','Fe2+',[1,2],-.66-(-.89),'base'),
  redox('S','Fe','S2-','Fe2+',[1,1],-.325-(-.44),'base'),
  redox('ClO4-','Fe2+','ClO3-','Fe3+',[1,1],1.19-.771,'acid',2,1,'H+'),
  redox('ClO3-','Fe2+','HClO2','Fe3+',[1,1],1.21-.771,'acid',2,1,'H+'),
  redox('ClO3-','Fe2+','ClO-','Fe3+',[1,1],.50-(-.56),'base'),
  redox('Cr2O7^2-','Fe','Cr3+','Fe2+',[1,3],1.33-(-.44),'acid',14,7,'H+',[2,3]),
  redox('CrO4^2-','Fe2+','Cr(OH)3','Fe3+',[1,1],-.13-(-.56),'base',4,2,'OH-'),
  redox('MnO2','Fe','Mn2+','Fe2+',[1,1],1.23-(-.44),'acid',4,2,'H+'),
  redox('MnO4-','Fe2+','MnO4^2-','Fe3+',[1,1],.59-.771,'base'),
  redox('PO4^3-','Fe','H2PO2-','Fe2+',[1,2],.28-(-.44),'acid',4,2,'H+'),
  redox('PO4^3-','Fe','PO3^3-','Fe2+',[1,1],.2-(-.89),'base'),
  redox('IO3-','Fe2+','I-','Fe3+',[1,3],1.20-.771,'acid',6,3,'H+'),
  redox('IO4-','Fe2+','IO3-','Fe3+',[1,1],1.60-.771,'acid',2,1,'H+'),
  redox('O2^2-','Fe','O2','Fe2+',[1,1],.40-(-.44),'both'),
  redox('NO3-','Fe','NO2-','Fe2+',[1,1],.84-(-.44),'acid',2,1,'H+'),
  redox('NO2-','Fe','NO','Fe2+',[1,1],.99-(-.44),'acid',2,1,'H+'),
  redox('Fe3+','Fe','Fe2+','Fe2+',[1,1],.771-(-.44)),
  redox('Cu2+','Fe2+','Cu+','Fe3+',[1,1],.16-.771),
  redox('Ag+','Fe2+','Ag','Fe3+',[1,1],.799-.771),
];

for (const [element, pairs] of Object.entries(ELECTRODE_POTENTIALS)) for (const pair of [...pairs.acid,...pairs.base]) {
  for (const species of Object.values(SPECIES_DB)) if (species.oxidationStates[element] !== undefined) {
    if (species.acidE0 === null && pairs.acid[0]) species.acidE0 = pairs.acid[0].e0;
    if (species.baseE0 === null && pairs.base[0]) species.baseE0 = pairs.base[0].e0;
  }
}

export function templateForFormula(formula) { return FORMULA_TEMPLATE[formula] || 'Fe'; }
export function speciesFor(formula) { return SPECIES_DB[formula] || {formula,state:'aqueous',charge:0,oxidationStates:{},template:templateForFormula(formula),acidE0:null,baseE0:null}; }
