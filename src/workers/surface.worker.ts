/**
 * Surface worker: HU band masks and vtk.js Marching Cubes run here so the UI
 * thread stays responsive (TRD §6 Stage D).
 */
import type { SurfaceWorkerRequest } from './messages';
import { createSurfaceSession } from './surfaceWorkerHandler';

const scope = self as unknown as DedicatedWorkerGlobalScope;
const session = createSurfaceSession();

scope.addEventListener('message', (event: MessageEvent<SurfaceWorkerRequest>) => {
  session.handle(event.data, (message, transfer = []) => scope.postMessage(message, transfer));
});
