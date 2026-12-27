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
