import {
  acquire,
  platforms,
  splitExport,
  type AcquisitionOptions,
  type InputKind,
  type Platform,
} from "../core/acquisition";
import { LIMITS } from "../core/limits";
import type { ParseResult, RawInput } from "../core/types";

import type { Asset } from "../export/material";
interface Job {
  name: string;
  raw: RawInput;
  kind: InputKind;
  archive?: File;
}
export function importQueue(
  element: HTMLElement,
  options: () => AcquisitionOptions,
  open: (r: ParseResult, assets?: Asset[]) => Promise<boolean>,
  save: (r: ParseResult, assets?: Asset[]) => Promise<boolean>,
  failure: (s: string) => void,
) {
  const picker = document.querySelector<HTMLInputElement>("#local-file")!;
  const platform = document.querySelector<HTMLSelectElement>("#platform")!;
  const kind = document.querySelector<HTMLSelectElement>("#input-kind")!;
  for (const name of platforms) platform.add(new Option(name, name));
  document.getElementById("btn-file")!.onclick = () => picker.click();
  const settings = () => ({
    platform: (platform.value as Platform) || undefined,
    kind: kind.value as InputKind,
  });
  let epoch = 0;
  async function queue(files: File[]) {
    const token = ++epoch;
    if (!files.length) return;
    if (
      files.length > LIMITS.maxQueueFiles ||
      files.reduce((sum, f) => sum + f.size, 0) > LIMITS.maxQueueBytes
    ) {
      failure("Queue limit / 超出队列容量");
      return;
    }
    document.querySelector<HTMLDialogElement>("#info-dialog")?.showModal();
    document.getElementById("info-tab-guide")?.click();
    const status = document.createElement("output"),
      cancel = document.createElement("button");
    cancel.textContent = "取消 / Cancel";
    cancel.onclick = () => {
      epoch++;
      element.replaceChildren();
    };
    element.replaceChildren(status, cancel);
    const jobs: Job[] = [];
    const inputKind = settings().kind;
    for (const file of files) {
      try {
        if (jobs.length >= LIMITS.maxQueueFiles) throw Error("Queue full");
        if (/\.cea$/i.test(file.name)) {
          if (file.size > LIMITS.maxArchiveBytes) throw Error("CEA limit");
          jobs.push({ name: file.name, raw: { html: "", text: "" }, kind: "auto", archive: file });
          continue;
        }
        if (file.size > LIMITS.maxFileBytes) throw Error("File too large / 文件过大");
        const content = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
        if (epoch !== token) return;
        const type =
          inputKind !== "auto"
            ? inputKind
            : /\.html?$/i.test(file.name)
              ? "html"
              : /\.json$/i.test(file.name)
                ? "json"
                : "auto";
        const items =
          type === "json"
            ? splitExport(content)
            : [type === "html" ? { html: content, text: "" } : { html: "", text: content }];
        if (jobs.length + items.length > LIMITS.maxQueueFiles) throw Error("Queue full / 队列已满");
        items.forEach((raw, i) => {
          let name = file.name;
          if (items.length > 1) {
            const data = JSON.parse(raw.text);
            name += " · " + (i + 1) + " " + String(data?.title ?? data?.name ?? "").slice(0, 100);
          }
          jobs.push({ raw, name, kind: type === "html" && inputKind === "auto" ? "auto" : type });
        });
      } catch (error) {
        status.append(file.name + " · " + (error as Error).message + "\n");
      }
    }
    if (token !== epoch) return;
    async function run(job: Job, store: boolean) {
      if (job.archive) {
        const { importCEA } = await import("../export/cea");
        const { result, assets } = await importCEA(new Uint8Array(await job.archive.arrayBuffer()));
        if (token !== epoch) return false;
        return store ? save(result, assets) : open(result, assets);
      }
      const result = acquire(job.raw, {
        ...options(),
        platform: settings().platform,
        kind: job.kind,
      });
      return store ? save(result) : open(result);
    }
    const selected = new Set(jobs);
    for (const job of jobs) {
      const row = document.createElement("div"),
        label = document.createElement("label"),
        check = document.createElement("input"),
        button = document.createElement("button");
      check.type = "checkbox";
      check.checked = true;
      check.onchange = () => {
        if (check.checked) selected.add(job);
        else selected.delete(job);
      };
      label.append(check, job.name);
      button.textContent = "打开 / Open";
      button.onclick = async () => {
        try {
          await run(job, false);
        } catch (e) {
          status.textContent = (e as Error).message;
        }
      };
      row.append(label, button);
      element.append(row);
    }
    if (!jobs.length) return;
    if (files.length === 1 && jobs.length === 1) {
      try {
        if (await run(jobs[0], false)) element.replaceChildren();
      } catch (e) {
        status.textContent = (e as Error).message;
      }
      return;
    }
    const batch = document.createElement("button");
    batch.textContent = "保存选中到本地 / Save selected locally";
    batch.onclick = async () => {
      batch.disabled = true;
      let ok = 0;
      for (const job of jobs) {
        if (token !== epoch) break;
        if (!selected.has(job)) continue;
        try {
          if (!(await run(job, true))) break;
          selected.delete(job);
          const row = element.children[jobs.indexOf(job) + 2];
          const check = row?.querySelector("input");
          if (check) check.checked = false;
          status.textContent = String(++ok) + " saved / 已保存";
        } catch (e) {
          status.textContent = job.name + " · " + (e as Error).message;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      batch.disabled = false;
    };
    element.append(batch);
  }
  picker.onchange = () => {
    const files = Array.from(picker.files ?? []);
    picker.value = "";
    void queue(files);
  };
  window.addEventListener("dragover", (e) => {
    if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
  });
  window.addEventListener("drop", (e) => {
    if (!e.dataTransfer?.files.length) return;
    e.preventDefault();
    void queue(Array.from(e.dataTransfer.files));
  });
  return settings;
}
