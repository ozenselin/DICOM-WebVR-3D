import { describe, expect, it } from 'vitest';
import rawCases from '../../../src/data/demo-patients.json';
import rawMedications from '../../../src/data/demo-medications.json';
import {
  DEMO_CONTEXT,
  buildDemoContext,
  parseDemoCases,
  parseDemoMedications,
} from '../../../src/features/case-context/caseContext';

const validCase = {
  id: 'c1',
  displayName: 'Synthetic Case Z',
  ageYears: 40,
  sex: 'Not specified',
  studyLabel: 'Synthetic CT',
  modality: 'CT',
  indication: 'Teaching',
  synthetic: true,
  notice: 'Fictional.',
};
const validMedication = {
  id: 'm1',
  caseId: 'c1',
  displayName: 'Demo Medication Z',
  mockCategory: 'Mock category',
  status: 'Active',
  synthetic: true,
};

describe('bundled synthetic fixtures', () => {
  it('load completely: every shipped entry passes validation', () => {
    expect(parseDemoCases(rawCases)).toHaveLength(rawCases.length);
    expect(parseDemoMedications(rawMedications, parseDemoCases(rawCases))).toHaveLength(
      rawMedications.length,
    );
    expect(DEMO_CONTEXT.demoCase?.displayName).toBe('Synthetic Case A');
    expect(DEMO_CONTEXT.medications.map((m) => m.displayName)).toEqual([
      'Demo Medication A',
      'Demo Medication B',
    ]);
  });

  it('contain no identity or prescribing fields and no digits in medication names', () => {
    const keys = [...rawCases, ...rawMedications].flatMap((entry) => Object.keys(entry));
    expect(keys.filter((k) => /patient|birth|dose|strength|ingredient/i.test(k))).toEqual([]);
    for (const medication of rawMedications) {
      expect(medication.displayName).toMatch(/^Demo Medication [A-Z]$/);
    }
  });
});

describe('validation', () => {
  it('drops entries that are not explicitly synthetic', () => {
    expect(parseDemoCases([{ ...validCase, synthetic: false }])).toEqual([]);
    expect(parseDemoCases([{ ...validCase, synthetic: 'true' }])).toEqual([]);
    const unmarked: Record<string, unknown> = { ...validCase };
    delete unmarked.synthetic;
    expect(parseDemoCases([unmarked])).toEqual([]);
  });

  it('drops entries carrying identity or prescribing fields', () => {
    expect(parseDemoCases([{ ...validCase, patientName: 'x' }])).toEqual([]);
    expect(parseDemoCases([{ ...validCase, PatientID: 'x' }])).toEqual([]);
    expect(parseDemoCases([{ ...validCase, birthDate: 'x' }])).toEqual([]);
    const cases = parseDemoCases([validCase]);
    expect(parseDemoMedications([{ ...validMedication, doseMg: 5 }], cases)).toEqual([]);
    expect(parseDemoMedications([{ ...validMedication, strength: 'x' }], cases)).toEqual([]);
    expect(parseDemoMedications([{ ...validMedication, activeIngredient: 'x' }], cases)).toEqual(
      [],
    );
  });

  it('drops malformed entries and medications for unknown cases', () => {
    expect(parseDemoCases('nope')).toEqual([]);
    expect(parseDemoCases([null, 3, { ...validCase, modality: 'MR' }])).toEqual([]);
    expect(parseDemoCases([{ ...validCase, displayName: '  ' }])).toEqual([]);
    const cases = parseDemoCases([validCase]);
    expect(parseDemoMedications([{ ...validMedication, caseId: 'other' }], cases)).toEqual([]);
    expect(parseDemoMedications([{ ...validMedication, status: 'Paused' }], cases)).toEqual([]);
  });

  it('builds the context from the first valid case and only its medications', () => {
    const context = buildDemoContext(
      [{ ...validCase, synthetic: false, id: 'bad' }, validCase, { ...validCase, id: 'c2' }],
      [validMedication, { ...validMedication, id: 'm2', caseId: 'c2' }],
    );
    expect(context.demoCase?.id).toBe('c1');
    expect(context.medications.map((m) => m.id)).toEqual(['m1']);
    expect(buildDemoContext([], [validMedication])).toEqual({ demoCase: null, medications: [] });
  });
});
