import {it,expect} from "vitest";
import {buildConversation} from "../../src/core/conversation";
import {conversationToJson} from "../../src/core/serialize/toJson";
import {LIMITS} from "../../src/core/limits";

it("round trips compact JSON exceeding clipboard text budget, keeps plain input bounded",()=>{
 const c=buildConversation({text:"test",html:""}).conversation;
 c.messages[0].blocks=[{type:"code",code:"<".repeat(360000),highlight:false}];
 const text=conversationToJson(c);
 expect(text.length).toBeGreaterThan(LIMITS.maxTextChars);
 expect(buildConversation({text,html:""}).conversation.messages).toEqual(c.messages);
 expect(()=>buildConversation({text:"x".repeat(LIMITS.maxTextChars+1),html:""})).toThrow();
});

import {acquire,splitExport} from "../../src/core/acquisition";
it("chooses only explicit ancestors and records alternate nodes",()=>{
 const raw={text:JSON.stringify({mapping:{a:{message:{author:{role:"user"},content:{parts:["question"]}}},b:{parent:"a",message:{author:{role:"assistant"},content:{parts:["old"]}}},c:{parent:"a",message:{author:{role:"assistant"},content:{parts:["new"]}}}},current_node:"c"}),html:""};
 const doc=acquire(raw).conversation;
 expect(doc.lineage?.[1].active).toBe(false);
 expect(doc.messages.map(m=>m.role)).toEqual(["user","assistant"]);
 expect(JSON.stringify(doc.messages)).not.toContain("old");
 expect(acquire({text:conversationToJson(doc),html:""}).conversation.lineage).toEqual(doc.lineage);
 expect(()=>acquire({text:raw.text.replace('"current_node":"c"','"current_node":"z"'),html:""})).toThrow();
});
it("recognizes explicit vendor and local records, preserves unknown roles",()=>{
 const items=splitExport(JSON.stringify([{chat_messages:[{sender:"human",text:"hello"},{sender:"assistant",text:"hi",attachments:[{}]}]},{mapping:{a:{message:{content:{fragments:[{type:"REQUEST",content:"hi"}]}}}}},{platform:"Qwen",messages:[{role:"untrusted",content:"text"}]}]));
 const docs=items.map(i=>acquire(i).conversation);
 expect(docs.map(d=>d.source.adapter.split(" ")[0])).toEqual(["Claude","DeepSeek","Qwen"]);
 expect(docs[0].diagnostics.some(d=>d.code==="source-omitted")).toBe(true);
 expect(docs[2].messages[0].role).toBe("unknown");
 expect(acquire({html:"<user-query>Q</user-query><model-response>A</model-response>",text:""}).conversation.messages.map(m=>m.role)).toEqual(["user","assistant"]);
 expect(acquire({html:'<p>Context here</p>',text:"Context here\n\nextra"}).conversation.messages).toHaveLength(2);
 expect(acquire({html:"",text:"# header"},{platform:"Perplexity",kind:"plain"}).conversation.messages[0].blocks[0].type).toBe("paragraph");
});
