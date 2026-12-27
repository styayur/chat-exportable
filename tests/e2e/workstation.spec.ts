import {expect,test} from "@playwright/test";
import {pasteAndWait} from "./helpers";

test("opt-in recovery restores an interrupted edit and retains capture",async({page,context})=>{
 await page.goto("/");
 await pasteAndWait(page,{text:"first evidence"});
 await page.locator("#tab-edit").click();
 await page.locator("#keep-draft").check();
 await page.locator("#edit-input").fill("updated evidence");
 await expect(page.locator("#doc-article")).toContainText("updated evidence");
 await expect(page.locator("#keep-draft")).toHaveAttribute("data-persisted","true");
 await page.close();
 page=await context.newPage();
 await page.goto("/");
 await page.locator("#btn-info").click();
 await page.locator("#recover-drafts button").first().click();
 await expect(page.locator("#edit-input")).toHaveValue("updated evidence");
 await page.locator("#tab-raw").click();
 await expect(page.locator("#raw-text")).toHaveText("first evidence");
});

test("selects only requested items in a local batch",async({page})=>{
 await page.goto("/");
 await page.locator("#btn-info").click();
 await page.locator("#local-file").setInputFiles({name:"conversations.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(["alpha","beta"].map(name=>({name,chat_messages:[{sender:"human",text:name}]}))))});
 await page.locator("#import-queue input").first().uncheck();
 await page.locator("#import-queue button").last().click();
 await expect(page.locator("#import-queue output")).toContainText("1 saved");
 await page.locator("#btn-empty-sessions").click();
 await expect(page.locator(".session-item")).toHaveCount(1);
 await expect(page.locator(".session-item")).toContainText("beta");
});
