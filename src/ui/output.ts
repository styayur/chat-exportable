import type {Conversation} from "../core/types";
import {LIMITS} from "../core/limits";
import {safeFileStem} from "../core/ir";
import {selectDocument,headings,fidelity,checkAssets,withImages,directoryArchive,type Asset} from "../export/material";
import {buildHtmlFile,buildJsonFile,buildMarkdownFile,downloadFile} from "../export/files";
import {renderConversationInto} from "../render/renderConversation";

export function outputSettings(get:()=>Conversation|null,lang:()=>"zh"|"en",feedback:(s:string)=>void){
  const byId=(id:string)=>document.getElementById(id)!;
  const field=(id:string)=>byId(id) as HTMLInputElement;
  const section=byId("export-section") as HTMLSelectElement;
  const dialog=byId("export-settings") as HTMLDialogElement;
  const picker=field("export-assets");
  let range="",index=-1,assets:Asset[]=[];
  let paper="A4",margin=18,numbers=false;
  function scope(){const doc=get();if(!doc)throw Error("Empty");return selectDocument(doc,range,index)}
  function settings(){
    const doc=get();if(!doc)return;
    section.replaceChildren(new Option("按消息 / Messages","-1"),...headings(doc).map((h,i)=>new Option(h.title.slice(0,80),String(i))));
    section.value=String(index);
    field("export-range").value=range;
    byId("settings-error").textContent="";
    byId("asset-summary").textContent=assets.map(a=>a.name).join(" · ");
    dialog.showModal();
  }
  const apply=byId("apply-export") as HTMLButtonElement;
  apply.onclick=async event=>{
    event.stopPropagation();
    const current=get();
    if(!current)return;
    apply.disabled=true;
    try{
      const spec=field("export-range").value,selected=Number(section.value);
      selectDocument(current,spec,selected);
      const files=Array.from(picker.files??[]);
      if(files.length>48||files.reduce((s,f)=>s+f.size,0)>LIMITS.maxAssetBytes)throw Error("Asset budget / 附件容量超限");
      const pending:Asset[]=[];
      for(const file of files){
        if(!/\.(png|jpe?g|txt|md)$/i.test(file.name))throw Error("Unsupported attachment");
        pending.push({name:file.name,mime:/\.png$/i.test(file.name)?"image/png":/\.jpe?g$/i.test(file.name)?"image/jpeg":"text/plain",bytes:new Uint8Array(await file.arrayBuffer())});
      }
      checkAssets(pending);
      if(get()!==current||!dialog.open)return;
      if(files.length)assets=pending;
      range=spec;index=selected;
      paper=field("paper").value==="A3"?"A3":field("paper").value==="Letter"?"Letter":"A4";
      margin=Math.max(5,Math.min(50,field("margin").valueAsNumber||18));
      numbers=field("page-number").checked;
      dialog.close();byId("btn-export").click();
    }catch(e){byId("settings-error").textContent=(e as Error).message}
    finally{apply.disabled=false}
  };
  const remove=document.createElement("button");
  remove.textContent="清除附件 / Remove files";
  remove.onclick=()=>{assets=[];picker.value="";byId("asset-summary").textContent=""};
  byId("asset-summary").after(remove);
  function report(format:string){
    const out=byId("export-fidelity");
    if(!get())return;
    try{
      const doc=scope();
      out.textContent=[String(doc.messages.length)+(lang()==="zh"?" 条消息":" messages"),...fidelity(doc,format,assets)].join(" · ");
    }catch(e){out.textContent=(e as Error).message}
  }
  for(const type of ["focusin","pointerover"])byId("export-menu").addEventListener(type,e=>{
    const format=(e.target as Element).closest<HTMLElement>("[data-export]")?.dataset.export;
    if(format)report(format);
  });
  async function print(doc:Conversation){
    const style=document.createElement("style");
    style.textContent="@page {size:"+paper+";margin:"+margin+"mm;"+(numbers?"@bottom-center {content:counter(page)}":"")+"}";
    const article=document.createElement("article");
    if(doc!==get()){
      article.id="print-copy";article.className="ce-article";
      await renderConversationInto(article,doc,{mode:"export",locale:lang()});
      document.body.append(article);
    }
    document.head.append(style);
    const cleanup=()=>{style.remove();article.remove()};
    window.addEventListener("afterprint",cleanup,{once:true});
    try{window.print()}catch(e){cleanup();throw e}
  }
  async function send(action:string){
    if(action==="settings"){settings();return}
    const selected=scope(),locale=lang();
    const stem=safeFileStem(selected.title,"conversation");
    const doc=withImages(selected,assets);
    if(action==="cea"){
      const {exportCEA}=await import("../export/cea");
      const includeOriginal=field("original-material").checked;
      if(includeOriginal&&selected!==get())throw Error("Cannot include originals with a selection / 部分导出不能包含原件");
      const content=await exportCEA(selected,{assets,locale,includeOriginal});
      downloadFile({filename:stem+".cea",mime:"application/zip",content});
    }
    else if(action==="html"||action==="interactive")downloadFile((await buildHtmlFile(doc,locale,{interactive:action==="interactive",assets})).file);
    else if(action==="bundle")downloadFile({filename:stem+".zip",mime:"application/zip",content:await directoryArchive(selected,assets,locale)});
    else if(action==="json")downloadFile(buildJsonFile(selected));
    else if(action==="markdown")downloadFile(buildMarkdownFile(doc,locale));
    else if(action==="docx"){
      const {exportDOCX}=await import("../export/exportDocx");
      downloadFile({filename:stem+".docx",content:exportDOCX(doc,{locale}),mime:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
    }else if(action==="pdf"){await print(doc);return}
    else throw Error("Unknown format");
    feedback(locale==="zh"?"已导出 "+action:"Exported "+action);
  }
  return {send,scope,reset(files:Asset[]=[]){field("original-material").checked=false;assets=files;range="";index=-1;picker.value=""},files:()=>assets};
}
