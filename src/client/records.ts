import type {RecordEvent} from '../shared/types.ts';
import {recordsCSV} from '../shared/records.ts';
export function exportCSV(records:RecordEvent[],name:(i:number)=>string){
 const url=URL.createObjectURL(new Blob([recordsCSV(records,name)],{type:'text/csv;charset=utf-8'}));
 const link=document.createElement('a'),d=new Date(),pad=(x:number)=>String(x).padStart(2,'0');
 link.download='redox-log-'+d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate())+'-'+pad(d.getHours())+pad(d.getMinutes())+'.csv';
 link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
