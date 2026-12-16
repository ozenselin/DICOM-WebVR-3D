import type { ImportError } from '../types/import';
import styles from './components.module.css';

const MAX_DETAILS = 8;

/** Persistent inline error (design.md §5: errors are never toast-only). */
export function ErrorBanner({ error }: { error: ImportError }) {
  const details = error.details ?? [];
  const shown = details.slice(0, MAX_DETAILS);
  return (
    <div className={styles.errorBanner} role="alert">
      <span className={styles.errorIcon} aria-hidden="true">
        !
      </span>
      <div>
        <p className={styles.errorMessage}>{error.message}</p>
        {shown.length > 0 && (
          <ul className={styles.errorDetails}>
            {shown.map((detail) => (
              <li key={detail}>{detail}</li>
            ))}
            {details.length > shown.length && <li>…and {details.length - shown.length} more.</li>}
          </ul>
        )}
      </div>
    </div>
  );
}
