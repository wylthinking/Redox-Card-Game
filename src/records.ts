import type {DirectedHalf,LogRecord,Environment} from './types.js';

export const environmentName=(env:Environment)=>(env.ph==='acid'?'极酸':'极碱')+' · '+(env.atmosphere==='air'?'空气':'稀有气体');
export const amounts=(values?:Record<string,number>)=>Object.entries(values??{}).map(([k,v])=>k+' '+v.toFixed(2)).join(' / ');
export function halfText(h:DirectedHalf){
 return h.equation+'　n='+h.n+' · E° '+(h.E0>0?'+':'')+h.E0+' V'+(h.estimated?'（估算）':'');
}
export function actorName(record:LogRecord,name:(i:number)=>string){
 return record.passive?'被动':record.actor==='环境'?'环境':name(record.player);
}
const halfColumns=['方程式','from','to','n','E°(V)','环境系数(正耗负产)','估算'];
function halfValues(h?:DirectedHalf){
 if(!h)return halfColumns.map(()=>'');
 const terms=['H+','OH-','H2O'].map(f=>f+' '+(h.coefficients[f]||0)).join(' / ');
 return [h.equation,h.from,h.to,h.n,h.E0,terms,h.estimated];
}
function csvCell(value:unknown){
 let text=String(value??'');
 if(typeof value==='string'&&/^\s*[=+@-]/.test(text))text="'"+text;
 return '"'+text.replaceAll('"','""')+'"';
}
// The input is the server-filtered snapshot, never a list of all hands.
export function recordsCSV(records:LogRecord[],name:(i:number)=>string){
 const rows:unknown[][]=[['回合','轮次','时间','出牌者','动作','牌','出牌(mol)','环境',
  ...halfColumns.map(c=>'氧化'+c),...halfColumns.map(c=>'还原'+c),
  '总方程式','ΔE(V)','groups','每组电子数','转移电子(mol)','奖励(mol)','总消耗(mol)',
  '消耗明细(mol)','生成明细(mol)','爆仓','被动','功能牌','组合与抽牌明细','记录']];
 for(const r of [...records].reverse())rows.push([r.turn,r.round,r.time,actorName(r,name),r.type,r.playedCard,r.playedMol?.toFixed(2),
  environmentName(r.env),...halfValues(r.oxHalf),...halfValues(r.redHalf),r.totalEquation,r.deltaE,r.groups,r.n,
  r.electronTransfer?.toFixed(2),r.reward?.toFixed(2),r.totalConsumed?.toFixed(2),amounts(r.consumed),amounts(r.produced),!!r.burst,!!r.passive,!!r.utility,r.bomb?JSON.stringify(r.bomb):'',r.text]);
 return '\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n');
}
export function exportCSV(records:LogRecord[],name:(i:number)=>string){
 const url=URL.createObjectURL(new Blob([recordsCSV(records,name)],{type:'text/csv;charset=utf-8'}));
 const link=document.createElement('a'),d=new Date(),pad=(x:number)=>String(x).padStart(2,'0');
 link.download='redox-log-'+d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate())+'-'+pad(d.getHours())+pad(d.getMinutes())+'.csv';
 link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
