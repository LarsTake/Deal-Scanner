import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SecureTokenStore } from './secure-token.store';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

describe('persistent desktop sessions', () => {
  const session = { accessToken: 'fixture-access', refreshToken: 'fixture-refresh' };
  beforeEach(() => {
    localStorage.clear(); sessionStorage.clear(); invoke.mockReset();
    Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
    localStorage.setItem('deal-scanner-supabase-url', 'https://project.example.test');
  });
  afterEach(() => { delete (window as unknown as Record<string, unknown>)['__TAURI_INTERNALS__']; });

  it('restores from the system credential store after recreating the service', async () => {
    invoke.mockResolvedValueOnce(undefined).mockResolvedValueOnce(JSON.stringify(session));
    await new SecureTokenStore().setSessionTokens(session);
    expect(await new SecureTokenStore().getSessionTokens()).toEqual(session);
    expect(invoke).toHaveBeenCalledWith('load_desktop_session', { project: 'https://project.example.test' });
    expect(sessionStorage.getItem('deal-scanner-access-token')).toBeNull();
    expect(Object.values(localStorage)).not.toContain(JSON.stringify(session));
  });

  it('removes the saved session when signing out', async () => {
    invoke.mockResolvedValue(undefined);
    await new SecureTokenStore().setSessionTokens(null);
    expect(invoke).toHaveBeenCalledWith('save_desktop_session', {
      project: 'https://project.example.test', session: null,
    });
  });

  it('does not fall back to plaintext when the system store is locked', async () => {
    invoke.mockRejectedValue(new Error('locked'));
    await expect(new SecureTokenStore().setSessionTokens(session)).rejects.toThrow('locked');
    expect(sessionStorage.getItem('deal-scanner-access-token')).toBeNull();
  });
});
