/** Three.js form of the LPS → scene conversion; kept apart so sceneCoordinates stays three-free. */
import { Matrix4 } from 'three';
import { LPS_TO_SCENE_ROTATION } from './sceneCoordinates';

/** Matrix4 equivalent of lpsToScene, for the model group. */
export function lpsToSceneMatrix(centreLps: readonly number[]): Matrix4 {
  const [r0, r1, r2] = LPS_TO_SCENE_ROTATION;
  // prettier-ignore
  const rotation = new Matrix4().set(
    r0[0], r0[1], r0[2], 0,
    r1[0], r1[1], r1[2], 0,
    r2[0], r2[1], r2[2], 0,
    0, 0, 0, 1,
  );
  const translation = new Matrix4().makeTranslation(-centreLps[0], -centreLps[1], -centreLps[2]);
  return rotation.multiply(translation);
}
