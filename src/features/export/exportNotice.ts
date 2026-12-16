/** Text stamped into every export (PRD §4: exported views identify the academic simulation). */
export const EXPORT_NOTICE =
  'DICOM-WebVR/3D · Academic simulation · Synthetic data · Not for clinical use';

/** File names carry no case, patient or study identifiers. */
export const PNG_FILENAME = 'dicom-webvr-3d-view-synthetic.png';
export const stlFilename = (presetId: string) => `dicom-webvr-3d-${presetId}-surface-synthetic.stl`;
