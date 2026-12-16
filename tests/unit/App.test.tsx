import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../../src/app/App';

describe('App shell', () => {
  it('shows the product title, the academic notice and the import entry point', () => {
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
    expect(screen.getByRole('button', { name: 'Choose CT ZIP' })).toBeEnabled();
    expect(screen.getByLabelText('CT ZIP file')).toHaveAttribute('accept', '.zip,application/zip');
    expect(screen.queryByRole('button', { name: 'Clear case' })).not.toBeInTheDocument();
  });

  it('reports Web Workers and WebGL 2 as unavailable in jsdom', async () => {
    render(<App />);

    expect(await screen.findByTestId('worker-status')).toHaveTextContent('Unavailable');
    expect(screen.getByTestId('webgl-status')).toHaveTextContent('Unavailable');
  });
});
