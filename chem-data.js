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

const SPECIES_E0 = {
  'H+':[0,-.83],'H2':[0,-.83],'O2':[1.229,.40],'OH-':[1.229,.40],'O2^2-':[.40,-.40],
  'Na+':[-2.71,-2.71],'Na':[-2.71,-2.71],'NaH':[-2.71,-2.71],'NaN3':[-.20,-.20],
  'Mg2+':[-2.36,-2.69],'Mg':[-2.36,-2.69],'Al3+':[-1.66,-2.36],'Al':[-1.66,-2.36],
  'Fe3+':[.771,-.56],'Fe2+':[.771,-.89],'Fe':[-.44,-.89],'Fe(OH)3':[-.56,-.56],'Fe(OH)2':[-.89,-.89],
  'Ag+':[.799,.34],'Ag':[.799,.34],'Zn2+':[-.763,-1.19],'Zn':[-.763,-1.19],'Cu2+':[.34,-.22],'Cu+':[.52,.34],'Cu':[.34,-.22],
  'MnO4-':[1.51,.59],'MnO4^2-':[.90,.59],'MnO2':[1.23,-.15],'Mn2+':[-1.18,-1.55],'Mn(OH)2':[-1.55,-1.55],
  'Cr2O7^2-':[1.33,-.13],'CrO4^2-':[1.33,-.13],'Cr3+':[-.41,-.13],'Cr2+':[-.74,-1.0],'Cr2O3':[-.74,-1.0],'Cr(OH)3':[-.13,-.13],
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

// Independent reduction half-reactions. Each entry is a redox couple.
const HALF_TRANSITIONS = [
{id:'H',element:'H',n:2,acid:{from:'H+',to:'H2',E0:0},base:{from:'H2O',to:'H2',E0:-.83}},
{id:'O',element:'O',n:4,acid:{from:'O2',to:'H2O',E0:1.229},base:{from:'O2',to:'OH-',E0:.40}},
{id:'Na',element:'Na',n:1,acid:{from:'Na+',to:'Na',E0:-2.71},base:{from:'Na+',to:'Na',E0:-2.71}},
{id:'Mg',element:'Mg',n:2,acid:{from:'Mg2+',to:'Mg',E0:-2.36},base:{from:'Mg(OH)2',to:'Mg',E0:-2.69}},
{id:'Al',element:'Al',n:3,acid:{from:'Al3+',to:'Al',E0:-1.66},base:{from:'Al3+',to:'Al',E0:-2.36}},
{id:'Fe3/2',element:'Fe',n:1,acid:{from:'Fe3+',to:'Fe2+',E0:.771},base:{from:'Fe(OH)3',to:'Fe(OH)2',E0:-.56}},
{id:'Fe2/0',element:'Fe',n:2,acid:{from:'Fe2+',to:'Fe',E0:-.44},base:{from:'Fe(OH)2',to:'Fe',E0:-.89}},
{id:'Cu2/1',element:'Cu',n:1,acid:{from:'Cu2+',to:'Cu+',E0:.153},base:{from:'Cu2+',to:'Cu+',E0:.153}},
{id:'Cu2/0',element:'Cu',n:2,acid:{from:'Cu2+',to:'Cu',E0:.34},base:{from:'Cu2+',to:'Cu',E0:-.22}},
{id:'Ag',element:'Ag',n:1,acid:{from:'Ag+',to:'Ag',E0:.799},base:{from:'Ag+',to:'Ag',E0:.34}},
{id:'Zn',element:'Zn',n:2,acid:{from:'Zn2+',to:'Zn',E0:-.763},base:{from:'Zn2+',to:'Zn',E0:-1.19}},
{id:'Cl2/Cl',element:'Cl',n:2,acid:{from:'Cl2',to:'Cl-',E0:1.36},base:{from:'Cl2',to:'Cl-',E0:1.36}},
{id:'ClO/Cl',element:'Cl',n:2,acid:{from:'ClO-',to:'Cl-',E0:.89},base:{from:'ClO-',to:'Cl-',E0:.89}},
{id:'ClO3/ClO',element:'Cl',n:4,acid:{from:'ClO3-',to:'ClO-',E0:1.21},base:{from:'ClO3-',to:'ClO-',E0:.50}},
{id:'ClO4/ClO3',element:'Cl',n:2,acid:{from:'ClO4-',to:'ClO3-',E0:1.19},base:{from:'ClO4-',to:'ClO3-',E0:1.19}},
{id:'ClO2/ClO2-',element:'Cl',n:1,acid:{from:'ClO2',to:'ClO2-',E0:1.00},base:{from:'ClO2',to:'ClO2-',E0:.70}},
{id:'I2/I',element:'I',n:2,acid:{from:'I2',to:'I-',E0:.535},base:{from:'I2',to:'I-',E0:.535}},
{id:'IO3/I',element:'I',n:6,acid:{from:'IO3-',to:'I-',E0:1.20},base:{from:'IO3-',to:'I-',E0:.50}},
{id:'IO4/IO3',element:'I',n:2,acid:{from:'IO4-',to:'IO3-',E0:1.60},base:{from:'IO4-',to:'IO3-',E0:.80}},
{id:'IO/I',element:'I',n:2,acid:{from:'IO-',to:'I-',E0:.89},base:{from:'IO-',to:'I-',E0:.89}},
{id:'I2O5/IO3',element:'I',n:4,acid:{from:'I2O5',to:'IO3-',E0:1.20},base:{from:'I2O5',to:'IO3-',E0:.80}},
{id:'S6/S4',element:'S',n:2,acid:{from:'SO4^2-',to:'SO2',E0:.17},base:{from:'SO4^2-',to:'SO3^2-',E0:-.93}},
{id:'S4/S0',element:'S',n:4,acid:{from:'SO2',to:'S',E0:.50},base:{from:'SO3^2-',to:'S',E0:-.66}},
{id:'S0/S-2',element:'S',n:2,acid:{from:'S',to:'S2-',E0:.155},base:{from:'S',to:'S2-',E0:-.325}},
{id:'Mn7/Mn2',element:'Mn',n:5,acid:{from:'MnO4-',to:'Mn2+',E0:1.51},base:{from:'MnO4-',to:'MnO2',E0:.59}},
{id:'Mn4/Mn2',element:'Mn',n:2,acid:{from:'MnO2',to:'Mn2+',E0:1.23},base:{from:'MnO2',to:'Mn(OH)2',E0:-.15}},
{id:'Mn2/Mn0',element:'Mn',n:2,acid:{from:'Mn2+',to:'Mn',E0:-1.18},base:{from:'Mn(OH)2',to:'Mn',E0:-1.55}},
{id:'Cr6/Cr3',element:'Cr',n:6,acid:{from:'Cr2O7^2-',to:'Cr3+',E0:1.33},base:{from:'CrO4^2-',to:'Cr(OH)3',E0:-.13}},
{id:'Cr3/Cr2',element:'Cr',n:1,acid:{from:'Cr3+',to:'Cr2+',E0:-.41},base:{from:'Cr(OH)3',to:'Cr2+',E0:-.80}},
{id:'Cr3/Cr0',element:'Cr',n:3,acid:{from:'Cr3+',to:'Cr',E0:-.74},base:{from:'Cr(OH)3',to:'Cr',E0:-1.00}},
{id:'N5/N3',element:'N',n:2,acid:{from:'NO3-',to:'NO2-',E0:.84},base:{from:'NO3-',to:'NO2-',E0:.01}},
{id:'N3/N2',element:'N',n:2,acid:{from:'NO2-',to:'NO',E0:.99},base:{from:'NO2-',to:'NO',E0:.01}},
{id:'P5/P3',element:'P',n:2,acid:{from:'PO4^3-',to:'PO3^3-',E0:.28},base:{from:'PO4^3-',to:'PO3^3-',E0:.20}},
{id:'P3/P1',element:'P',n:2,acid:{from:'PO3^3-',to:'H2PO2-',E0:.50},base:{from:'PO3^3-',to:'H2PO2-',E0:.20}},
{id:'O2peroxide/O2',element:'O',n:2,acid:{from:'O2^2-',to:'O2',E0:.40},base:{from:'O2^2-',to:'O2',E0:-.40}},
{id:'Cl2O/ClO',element:'Cl',n:2,estimated:true,acid:{from:'Cl2O',to:'ClO-',E0:1.00},base:{from:'Cl2O',to:'ClO-',E0:.80}}
];
Object.assign(HALF_TRANSITIONS.find(r=>r.id==='O'),{fromCoef:1,toCoef:2});
for(const id of ['Cl2/Cl','I2/I'])Object.assign(HALF_TRANSITIONS.find(r=>r.id===id),{fromCoef:1,toCoef:2});
Object.assign(HALF_TRANSITIONS.find(r=>r.id==='Cr6/Cr3'),{fromCoef:1,toCoef:2});
Object.assign(HALF_TRANSITIONS.find(r=>r.id==='I2O5/IO3'),{fromCoef:1,toCoef:2});
const atomCounts = formula => { let clean=String(formula).replace(/\^\d+[+-]|[+-]$/g,''); const ion=String(formula).match(/^([A-Z][a-z]?)\d+\+$/); if(ion) clean=ion[1]; const out={}; const parse=(s,mul=1)=>{for(let i=0;i<s.length;){if(s[i]==='('){let d=1,j=i+1;while(j<s.length&&d){if(s[j]==='(')d++;if(s[j]===')')d--;j++;}let k=j;while(k<s.length&&/\d/.test(s[k]))k++;parse(s.slice(i+1,j-1),mul*Number(s.slice(j,k)||1));i=k;continue;}const m=s.slice(i).match(/^([A-Z][a-z]?)(\d*)/);if(!m)break;out[m[1]]=(out[m[1]]||0)+mul*Number(m[2]||1);i+=m[0].length;}};parse(clean);return out;};
const chargeOf = f => SPECIES_DB[f]?.charge ?? ({'H+':1,'OH-':-1}[f]??0);
const addCoeff=(m,k,v)=>{if(Math.abs(v)<1e-9)return;m[k]=(m[k]||0)+v;if(Math.abs(m[k])<1e-9)delete m[k];};
const balanceHalf=(r,env)=>{const s=r[env];if(!s)return null;const c={[s.from]:r.fromCoef||1,[s.to]:-(r.toCoef||1)};const balance=e=>{let z=0;for(const[f,v]of Object.entries(c))z+=v*(atomCounts(f)[e]||0);return z};const o=balance('O');if(o)addCoeff(c,'H2O',-o);const h=balance('H');if(h)addCoeff(c,'H+',-h);let q=0;for(const[f,v]of Object.entries(c))q+=v*chargeOf(f);addCoeff(c,'e-',q);if((c['e-']||0)<=0)return null;if(env==='base'){const hp=c['H+']||0;delete c['H+'];if(hp){addCoeff(c,'OH-',-hp);addCoeff(c,'H2O',hp);}}const ion=env==='acid'?'H+':'OH-';const envCoef=Math.max(0,c[ion]||0);return{id:`${r.id}:${env}`,element:r.element,n:Math.abs(c["e-"]),from:s.from,to:s.to,environment:env,E0:s.E0,estimated:!!r.estimated,coefficients:c,environmentIon:ion,environmentCoef:envCoef,waterCoef:Math.max(0,-(c.H2O||0)),acid:r.acid,base:r.base};};
export const HALF_REACTIONS=HALF_TRANSITIONS.flatMap(r=>['acid','base'].map(e=>balanceHalf(r,e)).filter(Boolean));
// Explicitly preserve the balanced acid sulfur couple. The generic balancing
// path loses its H+/H2O signs when this oxyanion pair is combined.
const sulfurAcid=HALF_REACTIONS.find(h=>h.id==='S6/S4:acid');
if(sulfurAcid){sulfurAcid.n=2;sulfurAcid.coefficients={'SO4^2-':1,'H+':4,'e-':2,SO2:-1,H2O:-2};sulfurAcid.environmentIon='H+';sulfurAcid.environmentCoef=4;sulfurAcid.waterCoef=2}
HALF_REACTIONS.push({id:'Cr6/Cr3:base:manual',element:'Cr',n:3,from:'CrO4^2-',to:'Cr(OH)3',environment:'base',E0:-.13,estimated:false,coefficients:{'CrO4^2-':1,H2O:4,'e-':3,'Cr(OH)3':-1,'OH-':-5},environmentIon:'OH-',environmentCoef:0,waterCoef:0,acid:{from:'Cr2O7^2-',to:'Cr3+',E0:1.33},base:{from:'CrO4^2-',to:'Cr(OH)3',E0:-.13}});
export const MANUAL_ONLY_SPECIES=['NaH','NaN3','P2O3','N2O','N2O5','NO2'];
export const SPECIAL_REACTIONS=[{id:'special:Cu+:disproportionation',oxidant:'Cu+',reductant:'Cu+',oxidantCoef:1,reductantCoef:1,products:[{species:'Cu2+',coef:1},{species:'Cu',coef:1}],environment:'both',environmentIon:'',environmentCoef:0,waterCoef:0,acidE0:{oxidant:.153,reductant:.153},baseE0:{oxidant:.153,reductant:.153}}];
const gcd=(a,b)=>{while(b){const t=a%b;a=b;b=t;}return a;};const lcm=(a,b)=>Math.abs(a*b)/gcd(a,b);
const validateCombined=c=>{const atoms={};let charge=0;for(const[f,v]of Object.entries(c)){if(f==='e-')continue;for(const[e,n]of Object.entries(atomCounts(f)))atoms[e]=(atoms[e]||0)+v*n;charge+=v*chargeOf(f);}return Object.values(atoms).every(v=>Math.abs(v)<1e-7)&&Math.abs(charge)<1e-7;};
export function combineHalfReactions(){const out=[],seen=new Set();for(const env of ['acid','base']){const hs=HALF_REACTIONS.filter(h=>h.environment===env);for(const ox of hs)for(const red of hs){if(ox.id===red.id||ox.from===red.to||ox.from===red.from)continue;const dE=round2(ox.E0-red.E0);if(dE<=0)continue;const L=lcm(ox.n,red.n),so=L/ox.n,sr=L/red.n,c={};for(const[f,v]of Object.entries(ox.coefficients))addCoeff(c,f,v*so);for(const[f,v]of Object.entries(red.coefficients))addCoeff(c,f,-v*sr);if(!validateCombined(c))continue;delete c['e-'];const ion=env==='acid'?'H+':'OH-';const reactants=Object.entries(c).filter(([f,v])=>v>0).map(([species,coef])=>({species,coef:round2(coef)}));const products=Object.entries(c).filter(([f,v])=>v<0).map(([species,coef])=>({species,coef:round2(-coef)}));const environmentReactant=round2(c[ion]>0?c[ion]:0),environmentProduct=round2(c[ion]<0?-c[ion]:0),waterReactant=round2(c.H2O>0?c.H2O:0),waterProduct=round2(c.H2O<0?-c.H2O:0);const key=`${env}|${ox.from}|${red.to}|${so}|${sr}|${reactants.map(p=>p.species+':'+p.coef).join(',')}|${products.map(p=>p.species+':'+p.coef).join(',')}`;if(seen.has(key))continue;seen.add(key);out.push({id:`auto:${ox.id}+${red.id}`,name:`${ox.from} + ${red.to}`,oxidant:ox.from,reductant:red.to,oxidantCoef:so,reductantCoef:sr,reactants,products,environment:env,environmentIon:ion,environmentCoef:environmentReactant,environmentProductCoef:environmentProduct,waterCoef:waterReactant,waterProductCoef:waterProduct,acidE0:{oxidant:ox.E0,reductant:red.E0},baseE0:{oxidant:ox.E0,reductant:red.E0},sourceHalfReactions:[ox.id,red.id],deltaE:dE});}}return out;}
export function templateForFormula(formula) { return FORMULA_TEMPLATE[formula] || 'Fe'; }
export function speciesFor(formula) { return SPECIES_DB[formula] || {formula,state:'aqueous',charge:0,oxidationStates:{},template:templateForFormula(formula),acidE0:null,baseE0:null}; }














