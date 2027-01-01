import {crc32,deflateSync,inflateSync} from 'node:zlib';
import {spawn} from 'node:child_process';
import {join} from 'node:path';

const signature=Buffer.from('89504e470d0a1a0a','hex');
const size=128;
function check(ok:unknown){
 if(!ok)throw Error('头像需为完整的 128×128 PNG、JPEG 或 WebP 图片，且类型与内容一致');
}
function chunk(type:string,data:Buffer){
 const output=Buffer.alloc(data.length+12);
 output.writeUInt32BE(data.length);
 output.write(type,4,'ascii');
 data.copy(output,8);
 output.writeUInt32BE(crc32(output.subarray(4,-4)),data.length+8);
 return output;
}

// Accept the non-interlaced RGB/RGBA PNG produced by canvas. Rebuild the
// file from bounded scanlines, discarding metadata and trailing payloads.
function png(input:Buffer){
 check(input.subarray(0,8).equals(signature));
 const data:Buffer[]=[];
 let header:Buffer,offset=8,ended=false;
 while(offset<input.length){
  const length=input.readUInt32BE(offset);
  const end=offset+8+length;
  check(end+4<=input.length);
  const tag=input.toString('latin1',offset+4,offset+8);
  const block=input.subarray(offset+8,end);
  check(crc32(input.subarray(offset+4,end))===input.readUInt32BE(end));
  if(tag==='IHDR'){
   check(offset===8&&length===13&&block.readUInt32BE(0)===size&&block.readUInt32BE(4)===size);
   check(block[8]===8&&[2,6].includes(block[9])&&!block[10]&&!block[11]&&!block[12]);
   header=block;
  }else if(tag==='IDAT')data.push(block);
  else if(tag==='IEND'){
   check(length===0&&end+4===input.length);
   ended=true;
  }else check(/^[a-z][A-Za-z]{3}$/.test(tag)&&tag!=='acTL');
  offset=end+4;
 }
 check(header&&ended&&data.length);
 const stride=1+size*(header[9]===6?4:3);
 const raw=inflateSync(Buffer.concat(data),{maxOutputLength:stride*size});
 check(raw.length===stride*size);
 for(let row=0;row<size;row++)check(raw[row*stride]<=4);
 return Buffer.concat([signature,chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}

function jpegSize(b:Buffer){
 check(b.readUInt16BE()===0xffd8&&b.readUInt16BE(b.length-2)===0xffd9);
 for(let pos=2;pos<b.length;){
  check(b[pos++]===255);
  while(b[pos]===255)pos++;
  const marker=b[pos++],length=b.readUInt16BE(pos);
  check(length>=2&&pos+length<=b.length&&marker!==0xda);
  if([0xc0,0xc1,0xc2].includes(marker)){
   check(length>=8&&b.readUInt16BE(pos+3)===size&&b.readUInt16BE(pos+5)===size);
   return;
  }
  pos+=length;
 }
 check(false);
}
function webpSize(b:Buffer){
 check(b.toString('latin1',0,4)==='RIFF'&&b.toString('latin1',8,12)==='WEBP'&&b.readUInt32LE(4)+8===b.length);
 let images=0;
 for(let i=12;i<b.length;){
  const tag=b.toString('latin1',i,i+4),length=b.readUInt32LE(i+4),p=i+8;
  check(p+length<=b.length);
  if(tag==='VP8X'){
   check(length===10&&!(b[p]&2)&&b.readUIntLE(p+4,3)===127&&b.readUIntLE(p+7,3)===127);
  }else if(tag==='VP8 '){
   check(length>=10&&(b.readUInt16LE(p+6)&16383)===size&&(b.readUInt16LE(p+8)&16383)===size);
   images++;
  }else if(tag==='VP8L'){
   const bits=b.readUInt32LE(p+1);
   check(length>=5&&b[p]===47&&(bits&16383)===127&&((bits>>>14)&16383)===127);
   images++;
  }else check(tag!=='ANIM'&&tag!=='ANMF');
  i=p+length+(length%2);
 }
 check(images===1);
}

// Direct JPEG/WebP API uploads use Windows' system codecs. The browser
// always submits PNG, including when the user's original is JPEG or WebP.
const convert=[
 "$ErrorActionPreference='Stop'",
 "Add-Type -AssemblyName PresentationCore",
 "$bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd())",
 "$stream=[IO.MemoryStream]::new($bytes)",
 "$decoder=[Windows.Media.Imaging.BitmapDecoder]::Create($stream,0,2)",
 "$frame=$decoder.Frames[0]",
 "if($decoder.Frames.Count -ne 1 -or $frame.PixelWidth -ne 128 -or $frame.PixelHeight -ne 128){exit 1}",
 "$pixels=[Windows.Media.Imaging.FormatConvertedBitmap]::new($frame,[Windows.Media.PixelFormats]::Bgra32,$null,0)",
 "$encoder=[Windows.Media.Imaging.PngBitmapEncoder]::new()",
 "$encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($pixels))",
 "$output=[IO.MemoryStream]::new()",
 "$encoder.Save($output)",
 "[Console]::Write([Convert]::ToBase64String($output.ToArray()))"
].join(';');
let decoding=0;
async function convertToPng(b:Buffer){
 if(process.platform!=='win32'||decoding>=2)throw Error('请使用页面上传或提交 PNG 图片');
 decoding++;
 try{
  return await new Promise<Buffer>((resolve,reject)=>{
   const fail=()=>reject(Error('系统无法解码该图片，请转为 PNG 后上传'));
   const program=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
   const child=spawn(program,['-NoProfile','-NonInteractive','-Command',convert],{
    windowsHide:true,timeout:8000,stdio:['pipe','pipe','ignore'],
    env:{SystemRoot:process.env.SystemRoot,TEMP:process.env.TEMP,TMP:process.env.TMP}
   });
   let result='';
   child.on('error',fail);
   child.stdout.on('data',part=>{result+=part;if(result.length>200000)child.kill()});
   child.on('close',code=>code===0?resolve(Buffer.from(result,'base64')):fail());
   child.stdin.on('error',fail);
   child.stdin.end(b.toString('base64'));
  });
 }finally{decoding--}
}
export async function decodeAvatar(mime:string,b:Buffer){
 check(b.length>=24&&b.length<=512*1024);
 if(mime==='image/png')return png(b);
 if(mime==='image/jpeg')jpegSize(b);
 else if(mime==='image/webp')webpSize(b);
 else check(false);
 return png(await convertToPng(b));
}
