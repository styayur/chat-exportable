import { parse, analyze, exportJSON, validate } from "./node.mjs";
const doc = parse("# Reading\n\nLatency: 8 ms\n\nDelay: 3 ms");
console.log(analyze(validate(exportJSON(doc))).metrics);
