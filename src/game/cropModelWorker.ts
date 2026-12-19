import { buildCropVertices } from './cropModelGeometry';
import type { CropModelPlot } from './cropModels';

export interface CropMeshRequest {
  plot: CropModelPlot;
  textured: boolean;
}

export type CropMeshResult = ReturnType<typeof buildCropVertices>;

self.addEventListener('message', (event: MessageEvent<CropMeshRequest>) => {
  const { plot, textured } = event.data;
  const result = buildCropVertices(plot, textured);
  self.postMessage(result, { transfer: [result.vertices.buffer] });
});
