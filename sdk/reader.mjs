import { readFile } from "node:fs/promises";
import { validate, nodeEntries, connections, snapshot } from "./node.mjs";
const doc = validate(await readFile(process.argv[2], "utf8"));
for (const { id, kind, node } of nodeEntries(doc)) {
  if (kind === "interaction") console.log(id, snapshot(node.interaction));
  else if (node.layout) console.log(id, node.layout.kind, node.layout.label ?? "");
  else if (node.type === "text") console.log(id, node.value);
}
console.log(JSON.stringify(connections(doc)));
