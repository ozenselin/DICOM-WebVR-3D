import { describe, expect, it } from 'vitest';
import { handlePing } from '../../src/workers/pingHandler';

describe('handlePing', () => {
  it('echoes the job ID so stale responses can be ignored', () => {
    expect(handlePing({ type: 'ping', jobId: 'job-42' })).toEqual({
      type: 'pong',
      jobId: 'job-42',
    });
  });
});
