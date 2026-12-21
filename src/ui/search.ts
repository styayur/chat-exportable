import { LIMITS } from "../core/limits";

export interface SearchState {
  query: string;
  total: number;
  current: number;
  truncated: boolean;
}

export interface SearchHighlighter {
  setQuery(query: string): void;
  next(): void;
  prev(): void;
  clear(): void;
  state(): SearchState;
}

const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT", "SELECT", "OPTION"]);

export function createSearchHighlighter(
  root: HTMLElement,
  onChange?: (state: SearchState) => void,
): SearchHighlighter {
  let marks: HTMLElement[] = [];
  let current = -1;
  let query = "";
  let truncated = false;

  const notify = (): void => {
    onChange?.(state());
  };

  const clear = (): void => {
    if (!marks.length) {
      query = "";
      truncated = false;
      current = -1;
      return;
    }
    const parents = new Set<Node>();
    for (const mark of marks) {
      const parent = mark.parentNode;
      if (!parent) continue;
      parents.add(parent);
      parent.replaceChild(document.createTextNode(mark.textContent ?? ""), mark);
    }
    for (const parent of parents) parent.normalize();
    marks = [];
    current = -1;
    query = "";
    truncated = false;
  };

  const applyCurrent = (scroll: boolean): void => {
    marks.forEach((mark, index) => {
      mark.classList.toggle("is-current", index === current);
      if (index === current) mark.setAttribute("aria-current", "true");
      else mark.removeAttribute("aria-current");
    });
    if (scroll && current >= 0 && marks[current]) {
      marks[current].scrollIntoView({ block: "center", inline: "nearest" });
    }
    notify();
  };

  const highlight = (rawQuery: string): void => {
    clear();
    query = rawQuery;
    const needle = rawQuery.trim();
    if (!needle) {
      notify();
      return;
    }
    const lowered = needle.toLocaleLowerCase();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => {
        const text = node.nodeValue ?? "";
        if (!text.trim()) return NodeFilter.FILTER_REJECT;
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
        if (parent.closest(".ce-code-head, .ce-media-button, .ce-msg-action")) {
          return NodeFilter.FILTER_REJECT;
        }
        if (!text.toLocaleLowerCase().includes(lowered)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    const textNodes: Text[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) textNodes.push(node as Text);
    const collected: HTMLElement[] = [];
    let stop = false;
    for (const textNode of textNodes) {
      if (stop) break;
      const text = textNode.nodeValue ?? "";
      const lowerText = text.toLocaleLowerCase();
      if (lowerText.length !== text.length) continue;
      let from = 0;
      let matchIndex = lowerText.indexOf(lowered, from);
      if (matchIndex < 0) continue;
      const fragment = document.createDocumentFragment();
      let cursor = 0;
      while (matchIndex >= 0) {
        if (collected.length >= LIMITS.maxSearchHits) {
          truncated = true;
          stop = true;
          break;
        }
        if (matchIndex > cursor) {
          fragment.appendChild(document.createTextNode(text.slice(cursor, matchIndex)));
        }
        const mark = document.createElement("mark");
        mark.className = "ce-search-hit";
        mark.textContent = text.slice(matchIndex, matchIndex + needle.length);
        fragment.appendChild(mark);
        collected.push(mark);
        cursor = matchIndex + needle.length;
        from = cursor;
        matchIndex = lowerText.indexOf(lowered, from);
      }
      if (cursor < text.length) fragment.appendChild(document.createTextNode(text.slice(cursor)));
      textNode.parentNode?.replaceChild(fragment, textNode);
    }
    marks = collected;
    current = marks.length ? 0 : -1;
    if (current >= 0) applyCurrent(true);
    else notify();
  };

  const state = (): SearchState => ({
    query,
    total: marks.length,
    current,
    truncated,
  });

  return {
    setQuery(nextQuery: string) {
      if (nextQuery === query && marks.length) {
        notify();
        return;
      }
      highlight(nextQuery);
    },
    next() {
      if (!marks.length) return;
      current = (current + 1) % marks.length;
      applyCurrent(true);
    },
    prev() {
      if (!marks.length) return;
      current = (current - 1 + marks.length) % marks.length;
      applyCurrent(true);
    },
    clear() {
      clear();
      notify();
    },
    state,
  };
}
