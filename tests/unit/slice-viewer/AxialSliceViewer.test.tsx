import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AxialSliceViewer } from '../../../src/features/slice-viewer/AxialSliceViewer';
import type { CtVolume } from '../../../src/types/volume';

function volume(): CtVolume {
  const huData = new Float32Array(3 * 4 * 5);
  huData.forEach((_, i) => (huData[i] = i));
  return {
    id: 'v',
    seriesInstanceUid: '2.25.1',
    geometry: {
      dimensions: [3, 4, 5],
      spacingMm: [0.5, 0.5, 2],
      originLpsMm: [0, 0, -10],
      columnAxisLps: [1, 0, 0],
      rowAxisLps: [0, 1, 0],
      sliceDirectionLps: [0, 0, 1],
      indexConvention: 'x + columns * (y + rows * z)',
      coordinateSystem: 'DICOM-LPS',
    },
    huData,
    minimumHu: 0,
    maximumHu: 59,
    photometricInterpretation: 'MONOCHROME2',
    createdAtIso: '2026-01-01T00:00:00.000Z',
    sourceInstanceCount: 5,
  };
}

function setup(sliceIndex = 2) {
  const onSliceChange = vi.fn();
  const onSliceStep = vi.fn();
  const onWindowLevelChange = vi.fn();
  render(
    <AxialSliceViewer
      volume={volume()}
      sliceIndex={sliceIndex}
      windowLevel={{ window: 400, level: 40 }}
      onSliceChange={onSliceChange}
      onSliceStep={onSliceStep}
      onWindowLevelChange={onWindowLevelChange}
    />,
  );
  return { onSliceChange, onSliceStep, onWindowLevelChange };
}

describe('AxialSliceViewer', () => {
  it('labels the slice with its 1-based index and position along the normal', () => {
    setup(2);
    expect(screen.getByTestId('slice-label')).toHaveTextContent('Slice 3 / 5 · -6.0 mm');
    expect(screen.getByTestId('axial-canvas')).toHaveAttribute('width', '3');
    expect(screen.getByTestId('axial-canvas')).toHaveAttribute('height', '4');
  });

  it('steps one slice per wheel notch', () => {
    const { onSliceStep } = setup(2);
    const canvas = screen.getByTestId('axial-canvas');
    fireEvent.wheel(canvas, { deltaY: 120 });
    fireEvent.wheel(canvas, { deltaY: -120 });
    fireEvent.wheel(canvas, { deltaY: 0 });
    expect(onSliceStep.mock.calls).toEqual([[1], [-1]]);
  });

  it('changes slice with the slider', () => {
    const { onSliceChange } = setup(2);
    fireEvent.change(screen.getByTestId('slice-slider'), { target: { value: '4' } });
    expect(onSliceChange).toHaveBeenCalledWith(4);
  });

  it('applies a window preset', async () => {
    const { onWindowLevelChange } = setup();
    await userEvent.selectOptions(screen.getByLabelText('Window preset'), 'bone');
    expect(onWindowLevelChange).toHaveBeenCalledWith({ window: 1800, level: 400 });
  });

  it('clamps the window width to at least 1 HU', () => {
    const { onWindowLevelChange } = setup();
    fireEvent.change(screen.getByLabelText('Window (HU)'), { target: { value: '-50' } });
    expect(onWindowLevelChange).toHaveBeenCalledWith({ window: 1, level: 40 });
  });

  it('shows the HU value under the cursor from the quantitative volume', () => {
    setup(2);
    const canvas = screen.getByTestId('axial-canvas');
    canvas.getBoundingClientRect = () => new DOMRect(0, 0, 30, 40);
    fireEvent.mouseMove(canvas, { clientX: 25, clientY: 15 }); // x = 2, y = 1
    // index = 2 + 3 * (1 + 4 * 2) = 29
    expect(screen.getByTestId('hu-readout')).toHaveTextContent('29 HU @ 2, 1');
    fireEvent.mouseLeave(canvas);
    expect(screen.getByTestId('hu-readout')).toHaveTextContent('HU —');
  });

  describe('landmarks', () => {
    const landmark = (id: string, sliceIndex: number) => ({
      id,
      label: `Point ${id}`,
      sliceIndex,
      pixelColumn: 1,
      pixelRow: 2,
      worldLpsMm: [0, 0, 0] as [number, number, number],
      createdAtIso: '2026-01-01T00:00:00.000Z',
    });

    function renderWith(landmarkMode: boolean) {
      const onPlaceLandmark = vi.fn();
      render(
        <AxialSliceViewer
          volume={volume()}
          sliceIndex={2}
          windowLevel={{ window: 400, level: 40 }}
          onSliceChange={vi.fn()}
          onSliceStep={vi.fn()}
          onWindowLevelChange={vi.fn()}
          landmarks={[landmark('A', 2), landmark('B', 3)]}
          selectedLandmarkIds={['A', null]}
          landmarkMode={landmarkMode}
          onPlaceLandmark={onPlaceLandmark}
        />,
      );
      const canvas = screen.getByTestId('axial-canvas');
      canvas.getBoundingClientRect = () => new DOMRect(0, 0, 30, 40);
      return { onPlaceLandmark, canvas };
    }

    it('places a landmark at the clicked pixel only in add-landmark mode', () => {
      const placing = renderWith(true);
      fireEvent.click(placing.canvas, { clientX: 25, clientY: 15 });
      expect(placing.onPlaceLandmark).toHaveBeenCalledWith(2, 1);
    });

    it('ignores clicks outside add-landmark mode', () => {
      const viewing = renderWith(false);
      fireEvent.click(viewing.canvas, { clientX: 25, clientY: 15 });
      expect(viewing.onPlaceLandmark).not.toHaveBeenCalled();
    });

    it('marks only the landmarks on the current slice', () => {
      renderWith(false);
      const markers = screen.getAllByTestId('slice-landmark-marker');
      expect(markers).toHaveLength(1);
      expect(markers[0]).toHaveTextContent('Point A');
    });
  });
});
