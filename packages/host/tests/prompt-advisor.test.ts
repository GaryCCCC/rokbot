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
    await fetch(`${server.url}/local/suggestions/settings`, { method: 'PUT', headers: auth, body: JSON.stringify({ advisorEnhancedEnabled: true, advisorConfig: { maxContextEntries: 1, maxContextChars: 32 } }) });
    const before = Number((server.db.db.prepare('SELECT COUNT(*) AS n FROM transcript_entries').get() as { n: number }).n);
    const response = await fetch(`${server.url}/local/suggestions/enhanced`, { method: 'POST', headers: auth, body: JSON.stringify({ agentId: 'main', strategy: 'review', draft: 'echo /tmp/path --flag' }) });
    const body = await response.json() as { contextMessageCount: number; contextTruncated: boolean; draft: string };
    const after = Number((server.db.db.prepare('SELECT COUNT(*) AS n FROM transcript_entries').get() as { n: number }).n);
    expect(response.status).toBe(200);
    expect(body.contextMessageCount).toBe(0);
    expect(body.contextTruncated).toBe(false);
    expect(body.draft).toContain('/tmp/path');
    expect(after).toBe(before);
  });

  it('migrates quick phrases into shortcut buttons and keeps base prompt protected', async () => {
    const { server, token } = await host();
    const auth = { Authorization: `Bearer ${token}`, 'content-type': 'application/json' };
    await fetch(`${server.url}/local/suggestions/settings`, { method: 'PUT', headers: auth, body: JSON.stringify({ quickPhrases: [{ id: 'qp-test', text: 'Check /tmp/code' }] }) });
    const response = await fetch(`${server.url}/local/suggestions/settings`, { headers: { Authorization: `Bearer ${token}` } });
    const settings = await response.json() as { advisorConfig: { buttons: Array<{ kind: string; text?: string }> } };
    expect(settings.advisorConfig.buttons.some((button) => button.kind === 'shortcut' && button.text === 'Check /tmp/code')).toBe(true);
    expect(buildAdvisorPrompt({ protectedPrefix: 'KEEP POLICY', strategy: 'review', context: [{ role: 'user', content: 'hello' }] })).toContain('KEEP POLICY');
  });
});
