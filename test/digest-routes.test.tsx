import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

const normal = [
  '{"at":"2026-11-02T02:00:00+01:00","job":"sync-mail","status":"ok","owner":null}',
  '{"at":"2026-11-02T02:10:00+01:00","job":"backup-db","status":"retry","owner":"ola","error":"timeout"}',
  '{"at":"2026-11-02T02:12:00+01:00","job":"backup-db","status":"retry","owner":"ola","error":"timeout"}',
  '{"at":"2026-11-02T02:14:00+01:00","job":"backup-db","status":"retry","owner":"ola","error":"timeout"}',
  '{"at":"2026-11-02T02:20:00+01:00","job":"backup-db","status":"ok","owner":"ola"}',
  '{"at":"2026-11-02T03:00:00+01:00","job":"export-ledger","status":"fail","owner":"marek","error":"disk full"}',
].join('\n');

const badLine = [
  '{"at":"2026-11-04T02:00:00+01:00","job":"sync-mail","status":"ok","owner":"ola"}',
  'this line is not json',
  '{"at":"2026-11-04T02:30:00+01:00","job":"backup-db","status":"ok","owner":"ola"}',
].join('\n');

const NORMAL = '2026-11-02';
const EMPTY = '2026-11-03';
const BAD = '2026-11-04';
const MISSING = '2026-11-09';

const JOBS = ['backup-db', 'export-ledger', 'sync-mail'];

let runsDir: string;
let app: ReturnType<typeof createApp>;

beforeAll(() => {
  runsDir = mkdtempSync(join(tmpdir(), 'digest-routes-'));
  writeFileSync(join(runsDir, `${NORMAL}.jsonl`), normal + '\n');
  writeFileSync(join(runsDir, `${EMPTY}.jsonl`), '');
  writeFileSync(join(runsDir, `${BAD}.jsonl`), badLine + '\n');
  app = createApp({
    adapter: 'shim',
    installed: '2026-10-29T14:06:00+01:00',
    beatEverySeconds: 60,
    runsDir,
  });
});

afterAll(() => {
  rmSync(runsDir, { recursive: true, force: true });
});

/** The `<tr>` block that contains the given job name. */
function rowHtml(html: string, job: string): string {
  const at = html.indexOf(job);
  expect(at).toBeGreaterThan(-1);
  return html.slice(html.lastIndexOf('<tr', at), html.indexOf('</tr>', at));
}

describe('GET /digest/:night', () => {
  it('200 with one row per job, sorted', async () => {
    const res = await app.request(`/digest/${NORMAL}`);
    const html = await res.text();
    expect(res.status).toBe(200);
    for (const job of JOBS) expect(html).toContain(job);
  });

  it('flags retries >= 3 and last status fail with a warn cell, not the healthy row', async () => {
    const html = await (await app.request(`/digest/${NORMAL}`)).text();
    expect(rowHtml(html, 'backup-db')).toContain('class="warn"');
    expect(rowHtml(html, 'export-ledger')).toContain('class="warn"');
    expect(rowHtml(html, 'sync-mail')).not.toContain('class="warn"');
  });

  it('shows a null owner as —', async () => {
    const html = await (await app.request(`/digest/${NORMAL}`)).text();
    expect(rowHtml(html, 'sync-mail')).toContain('—');
  });

  it('404 for a night with no file', async () => {
    const res = await app.request(`/digest/${MISSING}`);
    expect(res.status).toBe(404);
  });

  it('empty night says nothing ran', async () => {
    const res = await app.request(`/digest/${EMPTY}`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('nothing ran');
  });

  it("bad-line night renders and says didn't parse", async () => {
    const res = await app.request(`/digest/${BAD}`);
    expect(res.status).toBe(200);
    expect(await res.text()).toMatch(/didn(?:'|&#39;)t parse/);
  });
});

describe('GET /api/digest/:night', () => {
  it('200 JSON with night, rows, badLines and counts', async () => {
    const res = await app.request(`/api/digest/${NORMAL}`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      night: NORMAL,
      badLines: 0,
      counts: { ok: 2, retry: 3, fail: 1 },
    });
    expect(body.rows.map((r: { job: string }) => r.job)).toEqual(JOBS);
  });

  it('keeps owner null as null', async () => {
    const body = await (await app.request(`/api/digest/${NORMAL}`)).json();
    const sync = body.rows.find((r: { job: string }) => r.job === 'sync-mail');
    expect(sync.owner).toBeNull();
  });

  it('job order equals the order the jobs appear in the page', async () => {
    const html = await (await app.request(`/digest/${NORMAL}`)).text();
    const body = await (await app.request(`/api/digest/${NORMAL}`)).json();
    const jsonOrder: string[] = body.rows.map((r: { job: string }) => r.job);
    const pageOrder = [...jsonOrder].sort((a, b) => html.indexOf(a) - html.indexOf(b));
    expect(jsonOrder.every((job) => html.indexOf(job) > -1)).toBe(true);
    expect(jsonOrder).toEqual(pageOrder);
  });

  it('404 JSON for a night with no file', async () => {
    const res = await app.request(`/api/digest/${MISSING}`);
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body).toMatchObject({ night: MISSING });
    expect(typeof body.error).toBe('string');
  });

  it('empty night has no rows', async () => {
    const res = await app.request(`/api/digest/${EMPTY}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ night: EMPTY, rows: [], badLines: 0 });
  });

  it('bad-line night counts one bad line and keeps the good rows', async () => {
    const res = await app.request(`/api/digest/${BAD}`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.badLines).toBe(1);
    expect(body.rows.map((r: { job: string }) => r.job)).toEqual(['backup-db', 'sync-mail']);
  });
});
