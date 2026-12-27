import { reconstruct } from "../core/reconstruction";
self.onmessage = (event: MessageEvent<string>) => {
  self.postMessage(reconstruct(event.data));
};
