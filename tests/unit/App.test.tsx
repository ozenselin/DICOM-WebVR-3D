import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../../src/app/App';

describe('App shell', () => {
  it('shows the product title and the academic-use notice', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'DICOM-WebVR/3D' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Academic demonstration only. Synthetic data. Not for diagnosis or clinical decisions.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Academic simulation only · No real patient data · Not for clinical use'),
    ).toBeInTheDocument();
  });

  it('reports Web Workers as unavailable when the environment has no Worker (jsdom)', async () => {
    render(<App />);

    expect(await screen.findByText('Unavailable')).toBeInTheDocument();
  });
});
