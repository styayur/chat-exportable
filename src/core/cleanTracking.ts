import {walkBlocks} from "./ir";
import type {Conversation} from "./types";
export function removeTracking(conversation:Conversation) {
        for (const message of conversation.messages)
          walkBlocks(message.blocks, (b) => {
            if (b.type === "paragraph" || b.type === "heading")
              for (const node of b.children) {
                if (node.type !== "link" || !/^https?:/.test(node.href)) continue;
                const [base, fragment] = node.href.split(/#(.*)/s);
                const q = base.indexOf("?");
                if (q < 0) continue;
                const params = base.slice(q + 1).split("&");
                const kept = params.filter((s) => !/^utm_(?:medium|source|campaign)=/i.test(s));
                if (kept.length !== params.length)
                  node.href =
                    base.slice(0, q) +
                    (kept.length ? "?" + kept.join("&") : "") +
                    (fragment === undefined ? "" : "#" + fragment);
              }
          });
}
