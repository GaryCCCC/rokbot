import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildAdvisorPrompt } from '@rokbot/protocol';
import { createHostServer, type HostServer } from '../src/server/app.js';

const active: Array<{ server: HostServer; dir: string }> = [];
afterEach(async () => { while (active.length) { const item = active.pop()!; await item.server.stop(); fs.rmSync(item.dir, { recursive: true, force: true }); } });

async function host() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rokbot-advisor-'));
  const server = createHostServer({ dataDir: dir, port: 0, forceDemoLlm: true });
  server.auth.setupFirstRun({ username: 'admin', displayName: 'Admin', password: 'admin-password-1' });
  await server.start(false);
  const login = server.auth.login({ deviceName: 'test', platform: 'web', username: 'admin', password: 'admin-password-1' }, server.url);
  active.push({ server, dir });
  return { server, token: login.token };
}

describe('enhanced suggestions route', () => {
  it('denies unauthenticated access', async () => {
    const { server } = await host();
    const response = await fetch(`${server.url}/local/suggestions/enhanced`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agentId: 'main', strategy: 'review' }) });
    expect(response.status).toBe(401);
  });

  it('bounds context, reports truncation, and does not write transcript rows', async () => {
    const { server, token } = await host();
    const auth = { Authorization: `Bearer ${token}`, 'content-type': 'application/json' };
    const putRes = await fetch(`${server.url}/local/suggestions/settings`, {
      method: 'PUT',
      headers: auth,
      body: JSON.stringify({
        advisorEnhancedEnabled: true,
        advisorConfig: { maxContextEntries: 1, maxContextChars: 256 },
      }),
    });
    expect(putRes.status).toBe(200);
    const before = Number((server.db.db.prepare('SELECT COUNT(*) AS n FROM transcript_entries').get() as { n: number }).n);
    const response = await fetch(`${server.url}/local/suggestions/advise`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ agentId: 'main', strategyId: 'polish', draft: 'echo /tmp/path --flag' }),
    });
    const body = await response.json() as { contextMessageCount: number; contextTruncated: boolean; draft: string };
    const after = Number((server.db.db.prepare('SELECT COUNT(*) AS n FROM transcript_entries').get() as { n: number }).n);
    expect(response.status).toBe(200);
    expect(body.contextMessageCount).toBe(0);
    expect(body.contextTruncated).toBe(false);
    expect(body.draft).toContain('/tmp/path');
    expect(after).toBe(before);
  });

  it('rejects advisorConfig when maxContextChars is below minimum 256', async () => {
    const { server, token } = await host();
    const auth = { Authorization: `Bearer ${token}`, 'content-type': 'application/json' };
    const putRes = await fetch(`${server.url}/local/suggestions/settings`, {
      method: 'PUT',
      headers: auth,
      body: JSON.stringify({
        advisorEnhancedEnabled: true,
        advisorConfig: { maxContextEntries: 1, maxContextChars: 32 },
      }),
    });
    expect(putRes.status).toBe(400);
  });

  it('returns Chinese presets and migrates quick phrases into shortcut buttons without data loss', async () => {
    const { server, token } = await host();
    const auth = { Authorization: `Bearer ${token}`, 'content-type': 'application/json' };
    const putRes = await fetch(`${server.url}/local/suggestions/settings`, {
      method: 'PUT',
      headers: auth,
      body: JSON.stringify({
        quickPhrases: [
          { id: 'qp-test-1', text: 'Check /tmp/code' },
          { id: 'qp-test-2', text: '补充回归验证' },
        ],
      }),
    });
    expect(putRes.status).toBe(200);
    const response = await fetch(`${server.url}/local/suggestions/settings`, { headers: { Authorization: `Bearer ${token}` } });
    const settings = await response.json() as {
      advisorConfig: { buttons: Array<{ id: string; kind: string; label: string; text?: string; placement: string }> };
    };
    const buttons = settings.advisorConfig.buttons;
    expect(buttons.some((b) => b.kind === 'advisor' && b.label === '打磨草稿' && b.placement === 'bar')).toBe(true);
    expect(buttons.some((b) => b.kind === 'advisor' && b.label === '卡壳诊断' && b.placement === 'bar')).toBe(true);
    expect(buttons.some((b) => b.kind === 'advisor' && b.label === '说人话' && b.placement === 'bar')).toBe(true);
    expect(buttons.some((b) => b.kind === 'advisor' && b.label === '捋进度' && b.placement === 'menu')).toBe(true);
    expect(buttons.some((b) => b.kind === 'advisor' && b.label === '挑刺把关' && b.placement === 'menu')).toBe(true);
    expect(buttons.some((b) => b.kind === 'shortcut' && b.label === 'Grill Me' && b.placement === 'bar')).toBe(true);
    expect(buttons.some((b) => b.kind === 'shortcut' && b.text === 'Check /tmp/code')).toBe(true);
    expect(buttons.some((b) => b.kind === 'shortcut' && b.text === '补充回归验证')).toBe(true);
    expect(buildAdvisorPrompt({ protectedPrefix: 'KEEP POLICY', strategy: 'review', context: [{ role: 'user', content: 'hello' }] })).toContain('KEEP POLICY');
  });
});
