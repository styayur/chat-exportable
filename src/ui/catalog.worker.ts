import { buildFilter } from "../core/catalog";
self.onmessage = ({ data }: MessageEvent<string>) => {
  const result = buildFilter(data);
  self.postMessage(result, { transfer: [result.bits.buffer] });
};
