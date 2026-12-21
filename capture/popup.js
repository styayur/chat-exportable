import { readState, record } from "./read.js";
const status = document.querySelector("[role=status]"),
  area = document.querySelector("textarea");
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const key = "tab" + tab.id,
  storage = chrome.storage.session;
const display = (data) => {
  area.value = data?.markdown ?? "";
  status.textContent = (data?.samples.length ?? 0) + " / 2+ states · 状态";
};
display((await storage.get(key))[key]);
document.querySelector("#clear").onclick = async () => {
  await storage.remove(key);
  display();
};
document.querySelector("#take").onclick = async () => {
  try {
    const [response] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: readState,
    });
    const data = record((await storage.get(key))[key], response.result, response.documentId);
    await storage.set({ [key]: data });
    display(data);
  } catch (error) {
    status.textContent = error.message;
  }
};
