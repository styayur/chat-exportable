import { buildConversation } from "./core/conversation";
import { compile, validateModel, type Model } from "./core/interaction/runtime";
import { parseConversationJson } from "./core/serialize/toJson";
import type { RawInput } from "./core/types";
export {
  acquire,
  splitExport,
  sourceAdapters,
  type SourceAdapter,
  type AcquisitionOptions,
} from "./core/acquisition";
export { componentGraph } from "./core/graph";
export {
  selectDocument,
  directoryArchive,
  withImages,
  fidelity,
  type Asset,
} from "./export/material";
export { importCEA, migrateCEA, exportCEA, type ArchiveOptions } from "./export/cea";
export { messageFields, editField, editMessage, redact, mergeDocuments } from "./core/workstation";
export type * from "./core/types";
export type { Model, Control, Expr } from "./core/interaction/runtime";
import { originalEvidence as evidenceIndex } from "./core/evidence";
export {
  readingEvidence,
  type Citation,
  type Reference,
  analyze,
  sections,
  sourceIndex,
  captureSHA256,
  capturedInput,
} from "./core/evidence";
export function originalEvidence(doc: Parameters<typeof evidenceIndex>[0]) {
  return structuredClone(evidenceIndex(doc));
}
export { adapters, type AdapterContract } from "./core/adapters/contract";
export { identity, nodeEntries, type Identity } from "./core/identity";
export { applyTransaction, createHistory, EditConflict, type Step } from "./core/transaction";
export { createDraft } from "./core/draft";
export {
  conversationToJson as exportJSON,
  buildConversationExport as serialize,
} from "./core/serialize/toJson";
export { conversationToMarkdown as exportMarkdown } from "./core/serialize/toMarkdown";
export { exportEPUB } from "./export/epub";
export { exportDOCX } from "./export/exportDocx";
export { buildOfflineHtml as exportHTML } from "./export/exportHtml";
export { spaces, arrows, connections, validateLayout, type Layout } from "./core/layout";
export {
  grade,
  snapshot,
  transition,
  validateModel,
  type Component,
  type Question,
  type NumericModel,
  type ComponentEvent,
} from "./core/interaction/runtime";
export { formulas } from "./core/interaction/recover";
export { LIMITS } from "./core/limits";
export {
  detectLoss,
  perceive,
  detectors,
  type Detector,
  type Finding,
  type Region,
} from "./core/perception";
export { parseQuantity } from "./core/numeric";
export {
  reconstruct,
  progressive,
  recoveryLog,
  type Options as ReconstructionOptions,
  type Candidate,
  type Reconstruction,
  type Authenticity,
} from "./core/reconstruction";
export function parse(input: string | RawInput, options?: Parameters<typeof buildConversation>[1]) {
  if (typeof document === "undefined")
    throw Error("DOM required. Use the Node entry or a browser document.");
  return buildConversation(typeof input === "string" ? { text: input, html: "" } : input, options)
    .conversation;
}
export function recover(input: RawInput) {
  return parse(input, { recoverLayout: true });
}
export function validate(json: string) {
  parseConversationJson(json);
  return parse(json);
}
export function evaluateInteraction(model: Model, values: Record<string, number> = {}) {
  const next = structuredClone(validateModel(model));
  for (const [id, value] of Object.entries(values)) {
    const c = next.controls.find((control) => control.id === id);
    if (!c) throw Error("Unknown parameter");
    c.value = value;
  }
  return Object.fromEntries(compile(next)());
}
