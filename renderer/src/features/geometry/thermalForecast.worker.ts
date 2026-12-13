import { heatedEdge, type HeatingScenarioId } from './heatedEdge';
import { decideLoop, type LoopRequest } from '../heatfield/loopPolicy';
import type { HeatfieldArtifact } from '../heatfield/types';

// D-058: the forecasts run at the view's heating choice (default: W7-X today).
type Request = { art: HeatfieldArtifact; scenario?: HeatingScenarioId } | { request: LoopRequest };
let model: ReturnType<typeof heatedEdge>;

// The visible simulation keeps stepping while this worker evolves independent snapshots of it: the controller's
// look-ahead with the coils as they are now, and the release look-ahead (loopPolicy.ts).
self.onmessage = ({data}: MessageEvent<Request>) => {
  if ('art' in data) {
    model = heatedEdge(data.art, data.scenario);
    return;
  }
  self.postMessage(decideLoop(model, data.request));
};
