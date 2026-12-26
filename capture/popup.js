import { readState, record } from "./read.js";
import { readScope, importPreview } from "./scope.js";
const status = document.querySelector("[role=status]"),
  area = document.querySelector("textarea"),
  scope = document.querySelector("#scope"),
  transfer = document.querySelector("#transfer");
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const storage = chrome.storage.session;
const display = (data) => {
  area.value = data?.value ?? "";
  status.textContent = data?.samples
    ? data.samples.length + " / 2+ states · 状态"
    : (data?.mode ?? "");
  transfer.disabled =
    !area.value || !tab.url?.startsWith("https://styayur.github.io/chat-exportable/");
};
let preview = (await storage.get("preview")).preview;
display(preview);
document.querySelector("#clear").onclick = async () => {
  await storage.remove("preview");
  preview = undefined;
  display();
};
document.querySelector("#take").onclick = async () => {
  try {
    const mode = scope.value;
    const [response] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: mode === "state" ? readState : readScope,
      args: mode === "state" ? [] : [mode],
    });
    if (!response.result) throw Error("No matching visible selection / 没有符合条件的可见内容");
    if (mode === "state") {
      const data = record(
        preview?.samples ? structuredClone(preview) : undefined,
        response.result,
        response.documentId,
      );
      preview = { ...data, mode, value: data.markdown, mime: "text/plain" };
    } else preview = { mode, mime: "text/html", value: response.result };
    await storage.set({ preview });
    display(preview);
  } catch (error) {
    status.textContent = error.message;
  }
};
transfer.onclick = async () => {
  try {
    if (!preview?.value || preview.value !== area.value) return;
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: importPreview,
      args: [{ mime: preview.mime, value: preview.value }],
    });
    status.textContent = result.result
      ? "已交给本地解析器 / Submitted locally"
      : "请打开空白首页 / Open the empty app";
  } catch (error) {
    status.textContent = error.message;
  }
};
