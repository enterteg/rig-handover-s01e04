import { describe, expect, it } from 'vitest';
import { digest, parseLine, readNight } from '../src/digest/read.js';

describe('readNight on runs/2026-10-28.jsonl', () => {
  const d = readNight('runs', '2026-10-28')!;

  it('has 5 jobs and 1 bad line', () => {
    expect(d.rows.map((r) => r.job)).toEqual([
      'digest/render',
      'fixtures/refresh',
      'lane/sync',
      'notes/backup',
      'rig/rotate-logs',
    ]);
    expect(d.badLines).toBe(1);
  });

  it('rolls retries, last status and last error up per job', () => {
    const f = d.rows.find((r) => r.job === 'fixtures/refresh')!;
    expect(f).toMatchObject({ runs: 4, retries: 3, lastStatus: 'ok', lastError: 'upstream 503' });
    expect(f.firstAt).toBe('2026-10-29T01:30:00+01:00');
    expect(f.lastAt).toBe('2026-10-29T01:37:00+01:00');
    const n = d.rows.find((r) => r.job === 'notes/backup')!;
    expect(n).toMatchObject({ lastStatus: 'fail', lastError: 'quota exceeded', owner: 'lane-07' });
  });

  it('keeps a row with a null owner', () => {
    expect(d.rows.find((r) => r.job === 'digest/render')!.owner).toBeNull();
  });

  it('counts lines per status', () => {
    expect(d.counts).toEqual({ ok: 10, retry: 4, fail: 1 });
  });
});

describe('edges', () => {
  it('returns null for a night with no file or a bad night', () => {
    expect(readNight('runs', '1999-01-01')).toBeNull();
    expect(readNight('runs', '../package')).toBeNull();
  });

  it('an empty night has no rows', () => {
    expect(digest('2026-10-30', '')).toMatchObject({ rows: [], badLines: 0 });
  });

  it('rejects lines that are JSON but not run lines', () => {
    expect(parseLine('{"at":"x","job":"a","status":"maybe","owner":null}')).toBeNull();
    expect(parseLine('[]')).toBeNull();
    expect(parseLine('{"at":"x","job":"a","status":"ok","owner":null}')).not.toBeNull();
  });
});
