import {computeStats,inlineToPlainText,walkBlocks} from "../core/ir";
import {LIMITS} from "../core/limits";
import {restoredSession} from "../core/evidence";
import {conversationToMarkdown} from "../core/serialize/toMarkdown";
import {buildOfflineHtml} from "./exportHtml";
import {storeZip} from "./zip";
import type {Conversation,Inline,Message} from "../core/types";

export interface Asset {name:string; bytes:Uint8Array; mime:"image/png"|"image/jpeg"|"text/plain"}
export function checkAssets(assets:Asset[]){
  if(assets.length>48||assets.reduce((s,a)=>s+a.bytes.length,0)>LIMITS.maxAssetBytes)throw Error("Asset budget / 附件超过容量");
  for(const {mime,name,bytes} of assets){
    if(!name||name.length>250||/[/\\\p{Cc}]/u.test(name)||!bytes.length)throw Error("Invalid asset name or empty file");
    if(mime==="text/plain"){new TextDecoder("utf-8",{fatal:true}).decode(bytes);continue}
    if(bytes.length>1800000)throw Error("Image exceeds 1.8 MB");
    if(mime==="image/png"&&[137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b))continue;
    if(mime==="image/jpeg"&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)continue;
    throw Error("PNG, JPEG or UTF-8 text only");
  }
}
export function base64(bytes:Uint8Array){
  let s="";
  for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return btoa(s);
}
export function headings(doc:Conversation){
  return doc.messages.flatMap((m,index)=>m.blocks.flatMap((b,block)=>b.type==="heading"?[{index,block,level:b.level,title:inlineToPlainText(b.children)}]:[]));
}
export function selectDocument(doc:Conversation,spec="",section=-1){
  if(!spec.trim()&&section<0)return doc;
  const numbers=new Set<number>();
  if(section<0){
    for(const part of spec.split(",")){
      const match=/^\s*(\d+)(?:\s*-\s*(\d+))?\s*$/.exec(part);
      if(!match)throw Error("Invalid range / 范围无效");
      const a=Number(match[1]),b=Number(match[2]??a);
      if(a<1||b<a||b>doc.messages.length)throw Error("Invalid range / 范围无效");
      for(let i=a;i<=b;i++)numbers.add(i);
    }
  }
  const sections=headings(doc),h=sections[section];
  if(section>=0&&!h)throw Error("Invalid section");
  const end=h&&sections.slice(section+1).find(s=>s.index===h.index&&s.level<=h.level);
  const messages=doc.messages.flatMap((m,i)=>{
    if(h?i!==h.index:!numbers.has(i+1))return [];
    return [{...m,blocks:h?m.blocks.slice(h.block,end?.block):m.blocks}];
  });
  return derived(doc,messages,h?.title??doc.title);
}
export function derived(doc:Conversation,parts:Message[],title:string):Conversation{
  const messages=parts.map((m,i)=>({...m,id:"m"+(i+1)}));
  if(!messages.length||messages.length>LIMITS.maxMessages)throw Error("Message count limit");
  const result:Conversation={...doc,title,messages,diagnostics:[],stats:computeStats(messages),lineage:undefined,source:{...doc.source,format:"conversation-json",adapter:"derived",raw:{html:"",text:""},hasHtml:false,hasText:false,htmlChars:0,textChars:0}};
  if(result.stats.blockCount>LIMITS.maxBlocks)throw Error("Document limit");
  restoredSession(result);
  return result;
}
export function withImages(doc:Conversation,assets:Asset[]){
  checkAssets(assets);
  const images=assets.filter(a=>a.mime!=="text/plain");
  if(!images.length)return doc;
  const messages=doc.messages.slice(),last=messages.at(-1)!;
  messages[messages.length-1]={...last,blocks:[...last.blocks,...images.map(a=>({type:"paragraph" as const,children:[{type:"image" as const,kind:"data" as const,alt:a.name,src:"data:"+a.mime+";base64,"+base64(a.bytes)}]}))]};
  return derived(doc,messages,doc.title);
}
export function fidelity(doc:Conversation,format:string,assets:Asset[]=[]){
  let widgets=0,external=0,layouts=0;
  const inline=(items:Inline[])=>{for(const n of items){
    if(n.type==="image"&&n.kind!=="data")external++;
    if("children" in n)inline(n.children);
  }};
  for(const m of doc.messages)walkBlocks(m.blocks,b=>{
    if(b.type==="semantic"){if(b.interaction)widgets++;if(b.layout||b.geometry)layouts++}
    if("children" in b)inline(b.children);
  });
  const warnings:string[]=[];
  if(external)warnings.push("外部图片仅占位 / external images · "+external);
  if(widgets&&!["interactive","json","cea"].includes(format))warnings.push("交互转快照 / snapshots · "+widgets);
  if(layouts&&["markdown","docx"].includes(format))warnings.push("布局简化 / flattened layout · "+layouts);
  if(format==="markdown"&&doc.stats.tableCount)warnings.push("合并单元格展开 / flat tables");
  if(format==="docx"&&doc.stats.mathCount)warnings.push("不支持的公式保留 TeX / TeX fallback");
  if(assets.length&&format==="json")warnings.push("不含文件 / no files");
  if(assets.some(a=>a.mime==="text/plain")&&["pdf","markdown","docx"].includes(format))warnings.push("不含文本附件 / text files omitted");
  if(format!=="cea")warnings.push("无原始材料 / no raw source");
  return warnings;
}
export async function directoryArchive(doc:Conversation,assets:Asset[],locale:"zh"|"en"){
  checkAssets(assets);
  const parts:Record<string,string|Uint8Array>={};
  const withMedia=withImages(doc,assets);
  parts["index.html"]=(await buildOfflineHtml(withMedia,{locale,assets})).html;
  let n=0;
  function rewrite(items:Inline[]){
    for(const item of items){
      if(item.type==="image"&&item.kind==="data"){
        const m=/^data:image\/(png|jpe?g|gif|webp|avif);base64,([a-z0-9+/=]+)$/i.exec(item.src);
        if(!m)continue;
        item.src="assets/images/"+(++n)+"."+m[1].toLowerCase();
        parts[item.src]=Uint8Array.from(atob(m[2]),c=>c.charCodeAt(0));
      }
      if("children" in item)rewrite(item.children);
    }
  }
  const copy=structuredClone(withMedia);
  for(const msg of copy.messages)walkBlocks(msg.blocks,b=>{if("children"in b)rewrite(b.children)});
  let md=conversationToMarkdown(copy,{locale});
  for(const a of assets)if(a.mime==="text/plain"){
    const path="assets/attachments/"+(++n)+".txt";
    parts[path]=a.bytes;
    md+="\n\n["+a.name.replace(/[^\p{L}\p{N}_. -]/gu,"_")+"]("+path+")\n";
  }
  parts["conversation.md"]=md;
  return storeZip(parts);
}
