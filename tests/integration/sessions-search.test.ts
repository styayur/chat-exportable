import { describe, expect, it } from "vitest";
import { buildConversation } from "../../src/core/conversation";
import { LIMITS } from "../../src/core/limits";
import {
  deleteAllSessions,
  deleteSession,
  loadSessions,
  restoreSession,
  saveSession,
  storageAvailable,
} from "../../src/ui/sessions";
import { createSearchHighlighter } from "../../src/ui/search";
import { fixture } from "../helpers";

describe("sessions persistence", () => {
  it("detects storage availability", () => {
    expect(storageAvailable()).toBe(true);
  });

  it("saves, lists, restores and deletes sessions", () => {
    const { conversation } = buildConversation({ html: fixture("chatgpt-mixed.html"), text: "" });
    const saved = saveSession(conversation);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.session.title.length).toBeGreaterThan(0);
    expect(saved.session.messageCount).toBe(conversation.messages.length);
    expect(saved.dropped).toBe(0);
    expect(loadSessions()).toHaveLength(1);

    const restored = restoreSession(saved.session);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.rawHtmlMissing).toBe(true);
    expect(restored.result.conversation.source.format).toBe("conversation-json");
    expect(restored.result.conversation.source.raw.html).toBe("");
    expect(restored.result.conversation.messages).toEqual(conversation.messages);
    expect(restored.result.conversation.stats).toEqual(conversation.stats);

    const afterDelete = deleteSession(saved.session.id);
    expect(afterDelete).toHaveLength(0);
    expect(loadSessions()).toHaveLength(0);
  });

  it("refuses excess saves, preserving every existing session in order", () => {
    const { conversation } = buildConversation({ html: "", text: "短对话" });
    const total = LIMITS.maxLocalSessions + 3;
    let lastDropped = 0;
    const ids: string[]=[];
    for (let i = 0; i < total; i += 1) {
      const result = saveSession(conversation);
      expect(result.ok).toBe(i<LIMITS.maxLocalSessions);
      if (result.ok) {lastDropped+=result.dropped; ids.unshift(result.session.id)}
      else expect(result.reason).toBe("quota");
    }
    const sessions = loadSessions();
    expect(sessions.length).toBe(LIMITS.maxLocalSessions);
    expect(lastDropped).toBe(0);
    expect(sessions.map(s=>s.id)).toEqual(ids);
  });

  it("does not overwrite unreadable data",()=>{
    const key="chat-exportable:sessions:v1";
    localStorage.setItem(key,"{");
    expect(saveSession(buildConversation({text:"test",html:""}).conversation).ok).toBe(false);
    expect(localStorage.getItem(key)).toBe("{");
  });

  it("clears all local sessions", () => {
    const { conversation } = buildConversation({ html: "", text: "会话" });
    saveSession(conversation);
    saveSession(conversation);
    expect(loadSessions()).toHaveLength(2);
    deleteAllSessions();
    expect(loadSessions()).toHaveLength(0);
  });

  it("rejects tampered sessions on restore without throwing", () => {
    const { conversation } = buildConversation({ html: "", text: "会话" });
    const saved = saveSession(conversation);
    if (!saved.ok) throw new Error("save failed");
    const tampered = JSON.parse(JSON.stringify(saved.session));
    tampered.ir.conversation.messages[0].role = "root";
    expect(restoreSession(tampered)).toEqual({ ok: false, reason: "invalid" });
  });

  it("ignores corrupted localStorage payloads", () => {
    localStorage.setItem("chat-exportable:sessions:v1", "{not valid json");
    expect(loadSessions()).toEqual([]);
    localStorage.setItem("chat-exportable:sessions:v1", JSON.stringify([{ id: 1 }, null]));
    expect(loadSessions()).toEqual([]);
  });
});

describe("in-page search highlighter", () => {
  function makeRoot(html: string): HTMLElement {
    const root = document.createElement("div");
    root.innerHTML = html;
    document.body.appendChild(root);
    return root;
  }

  it("highlights matches, tracks current index and wraps around", () => {
    const root = makeRoot("<p>alpha beta alpha</p><p>ALPHA gamma</p>");
    const search = createSearchHighlighter(root);
    search.setQuery("alpha");
    expect(search.state()).toMatchObject({ total: 3, current: 0, truncated: false });
    const marks = [...root.querySelectorAll("mark.ce-search-hit")];
    expect(marks).toHaveLength(3);
    expect(marks[0].classList.contains("is-current")).toBe(true);
    expect(marks[0].getAttribute("aria-current")).toBe("true");
    search.next();
    expect(search.state().current).toBe(1);
    expect(marks[1].classList.contains("is-current")).toBe(true);
    search.next();
    search.next();
    expect(search.state().current).toBe(0);
    search.prev();
    expect(search.state().current).toBe(2);
    search.clear();
    expect(search.state()).toMatchObject({ total: 0, current: -1 });
    expect(root.querySelectorAll("mark")).toHaveLength(0);
    expect(root.textContent).toBe("alpha beta alphaALPHA gamma");
  });

  it("is case-insensitive and supports Chinese text", () => {
    const root = makeRoot("<p>梯度下降与梯度裁剪</p>");
    const search = createSearchHighlighter(root);
    search.setQuery("梯度");
    expect(search.state().total).toBe(2);
    search.setQuery("不存在的词");
    expect(search.state().total).toBe(0);
    expect(root.querySelectorAll("mark")).toHaveLength(0);
  });

  it("skips code headers, action buttons and non-content UI", () => {
    const root = makeRoot(
      '<p>needle here</p><div class="ce-code-head">needle</div><button class="ce-msg-action">needle</button>',
    );
    const search = createSearchHighlighter(root);
    search.setQuery("needle");
    expect(search.state().total).toBe(1);
  });

  it("truncates search results at the configured hit limit", () => {
    const words = Array.from({ length: LIMITS.maxSearchHits + 10 }, () => "hit").join(" ");
    const root = makeRoot(`<p>${words}</p>`);
    const search = createSearchHighlighter(root);
    search.setQuery("hit");
    const state = search.state();
    expect(state.truncated).toBe(true);
    expect(state.total).toBe(LIMITS.maxSearchHits);
  });

  it("notifies listeners and clears cleanly on repeated queries", () => {
    const root = makeRoot("<p>abc abc</p>");
    const states: number[] = [];
    const search = createSearchHighlighter(root, (s) => states.push(s.total));
    search.setQuery("abc");
    search.setQuery("bc");
    expect(search.state().total).toBe(2);
    search.clear();
    expect(states.length).toBeGreaterThan(0);
    expect(root.textContent).toBe("abc abc");
  });
});
