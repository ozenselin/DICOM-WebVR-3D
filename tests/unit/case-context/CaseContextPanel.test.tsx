import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CaseContextPanel } from '../../../src/features/case-context/CaseContextPanel';

describe('CaseContextPanel', () => {
  it('shows the synthetic case and mock medications, clearly marked and read-only', () => {
    render(<CaseContextPanel />);
    const panel = screen.getByRole('region', { name: 'Case context' });
    expect(within(panel).getByTestId('synthetic-notice')).toHaveTextContent(
      'Synthetic data — demonstration only',
    );
    expect(within(panel).getByTestId('case-facts')).toHaveTextContent('Synthetic Case A');
    expect(within(panel).getByText('Fictional teaching record; not a real patient.')).toBeVisible();
    const rows = within(panel).getAllByTestId('mock-medication');
    expect(rows.map((r) => r.textContent)).toEqual([
      'Demo Medication AMock controlled category AActive',
      'Demo Medication BMock reference category BHistorical',
    ]);
    expect(within(panel).queryAllByRole('textbox')).toEqual([]);
    expect(within(panel).queryAllByRole('button')).toEqual([]);
    // No dose quantities or identity fields (the disclaimer itself mentions "doses").
    expect(panel.textContent).not.toMatch(/\d\s*(mg|ml|mcg|µg|units?)\b|patient name|patient id/i);
  });

  it('says so when no valid case is bundled', () => {
    render(<CaseContextPanel context={{ demoCase: null, medications: [] }} />);
    expect(screen.getByText('Synthetic case context unavailable.')).toBeVisible();
    expect(screen.getByTestId('synthetic-notice')).toBeVisible();
  });
});
