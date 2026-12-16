import styles from '../measurement/panels.module.css';
import { DEMO_CONTEXT, SYNTHETIC_NOTICE, type DemoContext } from './caseContext';

/**
 * Read-only synthetic case context (design.md §6, PRD FR-14/FR-15). Shows the
 * bundled fictional case and mock medication records; nothing here comes from
 * the imported DICOM, and nothing is editable or used by the imaging pipeline.
 */
export function CaseContextPanel({ context = DEMO_CONTEXT }: { context?: DemoContext }) {
  const { demoCase, medications } = context;
  return (
    <section className={styles.section} aria-label="Case context">
      <h2 className={styles.title}>Case context</h2>
      <p className={styles.syntheticBadge} data-testid="synthetic-notice">
        {SYNTHETIC_NOTICE}
      </p>
      {demoCase ? (
        <>
          <dl className={styles.facts} data-testid="case-facts">
            <dt>Case</dt>
            <dd>{demoCase.displayName}</dd>
            <dt>Age</dt>
            <dd>{demoCase.ageYears} years</dd>
            <dt>Sex</dt>
            <dd>{demoCase.sex}</dd>
            <dt>Study</dt>
            <dd>{demoCase.studyLabel}</dd>
            <dt>Scenario</dt>
            <dd>{demoCase.indication}</dd>
          </dl>
          <p className={styles.helper}>{demoCase.notice}</p>

          <h3 className={styles.subTitle}>Mock medication list</h3>
          {medications.length === 0 ? (
            <p className={styles.helper}>No mock medication records.</p>
          ) : (
            <table className={styles.table} aria-label="Mock medication list">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Mock category</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {medications.map((medication) => (
                  <tr key={medication.id} data-testid="mock-medication">
                    <td>{medication.displayName}</td>
                    <td>{medication.mockCategory}</td>
                    <td>{medication.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className={styles.helper}>
            Invented labels for interface demonstration. No ingredients, doses or prescribing
            information; not linked to the imaging analysis.
          </p>
        </>
      ) : (
        <p className={styles.helper}>Synthetic case context unavailable.</p>
      )}
    </section>
  );
}
