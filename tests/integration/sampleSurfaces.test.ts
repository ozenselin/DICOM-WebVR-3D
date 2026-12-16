// @vitest-environment node
/**
 * M3 acceptance: Arteries and Bone presets produce distinct, non-empty,
 * valid surfaces from the local primary phantom (sample-data/README.md).
 * Skipped when the local ZIP is absent (it is never committed).
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { scanDicomZip } from '../../src/features/dicom-import/importPipeline';
import { extractSurface } from '../../src/features/surface-extraction/extractSurface';
import { toSurfaceParams } from '../../src/features/surface-extraction/surfaceParams';
import { thresholdSettingsFor } from '../../src/features/surface-extraction/thresholdPresets';
import { assembleCtVolume } from '../../src/features/volume-processing/assembleVolume';

const primaryZip = resolve(process.env.DICOM_PRIMARY_ZIP ?? 'sample-data/CTA_HEAD_PHANTOM.zip');

describe('primary phantom surfaces', () => {
  it.skipIf(!existsSync(primaryZip))(
    'Arteries and Bone presets give distinct, non-empty, valid meshes',
    () => {
      const scan = scanDicomZip(new Uint8Array(readFileSync(primaryZip)));
      const [instances] = [...scan.instancesBySeries.values()];
      const assembly = assembleCtVolume(instances);
      if (!assembly.ok) throw new Error(assembly.reason);
      const { volume } = assembly;

      const run = (presetId: 'arteries' | 'bone') => {
        const result = extractSurface(volume, toSurfaceParams(thresholdSettingsFor(presetId)));
        if (!result.ok) throw new Error(result.message);
        return result.mesh;
      };
      const arteries = run('arteries');
      const bone = run('bone');

      for (const mesh of [arteries, bone]) {
        expect(mesh.triangleCount).toBeGreaterThan(1000);
        expect(mesh.indices.length).toBe(mesh.triangleCount * 3);
        let maxIndex = 0;
        for (const index of mesh.indices) if (index > maxIndex) maxIndex = index;
        expect(maxIndex).toBeLessThan(mesh.vertexCount);
        expect(mesh.positions.every(Number.isFinite)).toBe(true);
      }

      // Bone: the skull spans almost the whole scan; arteries are a much smaller structure.
      expect(bone.maskVoxelCount).toBeGreaterThan(20 * arteries.maskVoxelCount);
      expect(arteries.maskVolumeMm3 / 1000).toBeGreaterThan(5);
      expect(arteries.maskVolumeMm3 / 1000).toBeLessThan(40);
      // Arteries stay below the skull vertex (they end at the circle of Willis).
      expect(arteries.boundsMm.max[2]).toBeLessThan(bone.boundsMm.max[2] - 30);

      // Bone exclusion and the vessel filter remove the bone edges, thin bone
      // and marrow that would otherwise dominate the arterial HU range.
      const unguarded = extractSurface(volume, {
        ...toSurfaceParams(thresholdSettingsFor('arteries')),
        excludeBone: false,
        tubularOnly: false,
        minimumComponentVoxels: 0,
      });
      if (!unguarded.ok) throw new Error(unguarded.message);
      expect(unguarded.mesh.maskVoxelCount).toBeGreaterThan(10 * arteries.maskVoxelCount);
    },
    120_000,
  );
});
