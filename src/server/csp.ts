import type {IncomingMessage,ServerResponse} from 'node:http';
import {object} from '../shared/protocol.ts';
import {ApiError,readBody,reply} from './http.ts';
import {appendLog} from './store.ts';

export const reportPolicy="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; report-uri /api/csp-report";
const directives=new Set(reportPolicy.split('; ').map(d=>d.split(' ')[0]).concat(['script-src-attr','script-src-elem','style-src-attr','style-src-elem','font-src','worker-src','frame-src']));
export async function cspReport(req:IncomingMessage,res:ServerResponse){
 const bytes=await readBody(req);
 let raw:unknown;
 try{raw=JSON.parse(bytes.toString('utf8'))}catch{throw new ApiError('报告格式错误')}
 const first=Array.isArray(raw)?raw[0]:raw;
 const body=object(first)&&(first['csp-report']??first.body);
 if(!object(body))throw new ApiError('报告格式错误');
 // Do not keep URLs, samples, raw directive text or request headers.
 const value=body['effective-directive']??body.effectiveDirective;
 const directive=typeof value==='string'&&directives.has(value)?value:'other';
 const source=body['blocked-uri']??body.blockedURL;
 appendLog('csp-reports',{directive,source:source==='inline'||source==='eval'?source:'resource'});
 reply(res,null,204);
}
