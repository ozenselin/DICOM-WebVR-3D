/**
 * Synthetic case context (schema.md §3, PRD §9). The bundled JSON is fictional
 * teaching data; it is never derived from DICOM Patient Name / ID / Birth Date.
 * Entries are validated at load: anything not explicitly marked synthetic, or
 * carrying identity or prescribing fields, is dropped rather than displayed.
 */
import rawCases from '../../data/demo-patients.json';
import rawMedications from '../../data/demo-medications.json';

export interface DemoCase {
  id: string;
  displayName: string;
  ageYears: number;
  sex: string;
  studyLabel: string;
  modality: 'CT';
  indication: string;
  synthetic: true;
  notice: string;
}

export interface DemoMedication {
  id: string;
  caseId: string;
  displayName: string;
  mockCategory: string;
  status: 'Active' | 'Historical';
  synthetic: true;
}

export const SYNTHETIC_NOTICE = 'Synthetic data — demonstration only';

/** Field names that must never appear in the demo fixtures (rules.md §2, §10). */
const FORBIDDEN_KEY =
  /patient.?(name|id)|birth|dob|mrn|address|phone|ingredient|strength|dose|dosage|schedule|route|frequency|interaction|prescri/i;

const CASE_STRING_FIELDS = ['id', 'displayName', 'sex', 'studyLabel', 'indication', 'notice'];
const MEDICATION_STRING_FIELDS = ['id', 'caseId', 'displayName', 'mockCategory'];

type Entry = Record<string, unknown>;

const isEntry = (value: unknown): value is Entry =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const hasForbiddenKey = (entry: Entry) => Object.keys(entry).some((key) => FORBIDDEN_KEY.test(key));

const hasStrings = (entry: Entry, fields: string[]) =>
  fields.every((field) => typeof entry[field] === 'string' && entry[field].trim() !== '');

export function parseDemoCases(raw: unknown): DemoCase[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (entry): entry is DemoCase =>
      isEntry(entry) &&
      entry.synthetic === true &&
      !hasForbiddenKey(entry) &&
      hasStrings(entry, CASE_STRING_FIELDS) &&
      entry.modality === 'CT' &&
      typeof entry.ageYears === 'number' &&
      Number.isInteger(entry.ageYears) &&
      entry.ageYears >= 0,
  );
}

export function parseDemoMedications(raw: unknown, cases: readonly DemoCase[]): DemoMedication[] {
  if (!Array.isArray(raw)) return [];
  const caseIds = new Set(cases.map((c) => c.id));
  return raw.filter(
    (entry): entry is DemoMedication =>
      isEntry(entry) &&
      entry.synthetic === true &&
      !hasForbiddenKey(entry) &&
      hasStrings(entry, MEDICATION_STRING_FIELDS) &&
      (entry.status === 'Active' || entry.status === 'Historical') &&
      caseIds.has(entry.caseId as string),
  );
}

export interface DemoContext {
  demoCase: DemoCase | null;
  medications: DemoMedication[];
}

export function buildDemoContext(cases: unknown, medications: unknown): DemoContext {
  const parsedCases = parseDemoCases(cases);
  const demoCase = parsedCases[0] ?? null;
  return {
    demoCase,
    medications: demoCase
      ? parseDemoMedications(medications, parsedCases).filter((m) => m.caseId === demoCase.id)
      : [],
  };
}

/** The single V1 demo case shown with every imported volume (the narrative, not the DICOM). */
export const DEMO_CONTEXT: DemoContext = buildDemoContext(rawCases, rawMedications);
