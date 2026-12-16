# Sample data (local only)

Dataset ZIPs live here on the developer's machine and are **ignored by Git**. Only this README is tracked. All datasets are synthetic phantoms authored in code. They contain no real patient and are not for diagnostic use.

The local ZIPs were re-compressed with macOS Finder, so they also contain `__MACOSX/._*` AppleDouble entries. The importer must ignore these by content (they have no `DICM` marker).

## Primary: synthetic head and neck CT angiogram (7 mm aneurysm)

| Field | Value |
|---|---|
| Local file | `sample-data/CTA_HEAD_PHANTOM.zip` |
| Size | 7,926,484 bytes |
| SHA-256 (local ZIP) | `fad82f5dd32b0db7b5440702218ca62d9dbb51e84bf508dc2c320e557fe6536e` |
| Source page | https://www.innerscene.com/tools/library/3d-parts/head-and-neck-ct-angiogram-phantom-with-a-7-mm-aneurysm-at-t-760e55a2 |
| Direct download | https://www.innerscene.com/api/library/head-and-neck-ct-angiogram-phantom-with-a-7-mm-aneurysm-at-t-760e55a2/download |
| Technical manifest | https://www.innerscene.com/samples/SOURCES.md |
| Licence | CC0 1.0 Universal (stated by source) |

Expected series (verified 2026-12-16 with pydicom 3.0.2):

- 200 DICOM Part 10 instances in one series, plus `CTA_HEAD_PHANTOM/README.txt`
- Modality `CT`, SOP Class CT Image Storage `1.2.840.10008.5.1.4.1.1.2`
- Transfer syntax Explicit VR Little Endian `1.2.840.10008.1.2.1`
- Rows 232 × Columns 192, Pixel Spacing 0.9 \ 0.9 mm
- Image Orientation Patient `1\0\0\0\1\0` (axial)
- Bits Allocated 16, Bits Stored 12, High Bit 11, Pixel Representation 0 (unsigned)
- MONOCHROME2, Samples per Pixel 1
- Rescale Slope 1, Rescale Intercept −1024, Rescale Type `HU`
- Slice Thickness 1 mm. Positions projected on the normal run from −89.5 to 109.5 mm with uniform 1.0 mm gaps.
- Filename order is the reverse of spatial order: `IM0001` has the highest position and `IM0200` the lowest.
- Series description: `Head CTA arterial phase, axial 0.9 mm`

## Secondary: synthetic chest and abdomen CT angiogram

| Field | Value |
|---|---|
| Local file | `sample-data/CT_CHEST_ABDOMEN_PHANTOM.zip` |
| Size | 8,488,322 bytes |
| SHA-256 (local ZIP) | `96740c1e0886bc95072363312ff23173e4795ff60e94f451e099db0184fd26c7` |
| Source page | https://www.innerscene.com/tools/library/3d-parts/chest-and-abdomen-ct-angiogram-phantom-132-slices-2-5-mm-apa-5d78c301 |
| Direct download | https://www.innerscene.com/api/library/chest-and-abdomen-ct-angiogram-phantom-132-slices-2-5-mm-apa-5d78c301/download |
| Licence | CC0 1.0 Universal (stated by source) |

Expected series (verified 2026-12-16 with pydicom 3.0.2):

- 132 instances in one series, plus `CT_CHEST_ABDOMEN_PHANTOM/README.txt`
- Same SOP class, transfer syntax, bit layout, photometric interpretation and rescale values as the primary dataset
- Rows 256 × Columns 256, Pixel Spacing 1.5 \ 1.5 mm, axial orientation
- Slice Thickness 2.5 mm. Positions from −328.75 to −1.25 mm with uniform 2.5 mm gaps.
- `IM0001` has the highest position.
- Series description: `Chest abdomen arterial phase, axial 2.5 mm`

## GitHub Pages samples

`npm run samples:fetch` downloads the original (not Finder re-compressed) ZIPs from the direct-download links above into `public/samples/`, where they are ignored by Git. The GitHub Pages build then publishes them as one-click samples. Pinned SHA-256 values (upstream files, checked 2026-12-16):

| File | Size | SHA-256 |
|---|---|---|
| `CTA_HEAD_PHANTOM.zip` | 7,719,093 bytes | `1e2b2c7c42b94e37ff89f02d83335af3d286c518e60c34ad16a0ba23217054e5` |
| `CT_CHEST_ABDOMEN_PHANTOM.zip` | 8,273,300 bytes | `ac4509e52fa61c2fc5c8083ffb21b224da546cabc9189e1f6a02f91e57be685d` |

Both upstream ZIPs pass the fixture integration test (`DICOM_PRIMARY_ZIP` / `DICOM_SECONDARY_ZIP`). If the source changes a file, the script stops; review the new file, then update the hash in `scripts/fetch-samples.sh` and here.

## Tests

The local-fixture integration test (`tests/integration/sampleFixtures.test.ts`) reads these ZIPs. Override the paths with `DICOM_PRIMARY_ZIP` / `DICOM_SECONDARY_ZIP`. When a ZIP is missing, its test is skipped, not failed, so a fresh clone still passes. Download the ZIPs from the links above to run them.
