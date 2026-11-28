import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteMyAccount, fetchMyData } from '@/services/account.service';

function response(body: string, status = 200, headers: Record<string, string> = {}) {
  return new Response(body, { status, headers });
}

afterEach(() => vi.unstubAllGlobals());

describe('account.service', () => {
  it('downloads my data with the file name the server chose', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      response('{"app":"Kukkut"}', 200, { 'content-disposition': 'attachment; filename="kukkut-my-data-2026-11-28.json"' })
    );
    vi.stubGlobal('fetch', fetchMock);
    const file = await fetchMyData('tok');
    expect(file.name).toBe('kukkut-my-data-2026-11-28.json');
    expect(file.blob.size).toBe('{"app":"Kukkut"}'.length); // jsdom's Blob cannot be read back as text
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/api\/auth\/me\/export$/);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ headers: { Authorization: 'Bearer tok' } });
  });

  it('throws the server message when the download fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response('{"success":false,"message":"Could not prepare your data."}', 500)));
    await expect(fetchMyData('tok')).rejects.toThrow('Could not prepare your data.');
  });

  it('deletes the account with the typed confirmation and returns what was removed', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response('{"success":true,"profileDeleted":true,"signInDeleted":true}'));
    vi.stubGlobal('fetch', fetchMock);
    await expect(deleteMyAccount('tok')).resolves.toEqual({ profileDeleted: true, signInDeleted: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/auth\/me$/);
    expect(init).toMatchObject({ method: 'DELETE', headers: { Authorization: 'Bearer tok' } });
    expect(JSON.parse(String(init.body))).toEqual({ confirm: 'DELETE' });
  });

  it('throws when the delete fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response('{"success":false,"message":"Could not delete the account."}', 500)));
    await expect(deleteMyAccount('tok')).rejects.toThrow('Could not delete the account.');
  });
});
