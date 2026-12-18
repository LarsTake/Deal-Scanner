import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';
import type { SecureTokenStore } from './secure-token.store';

const auth = vi.hoisted(() => ({
  setSession: vi.fn(), getSession: vi.fn(), signOut: vi.fn(),
  onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
}));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ auth }) }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async () => [] }));

beforeEach(() => {
  localStorage.clear(); vi.clearAllMocks();
  Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
  localStorage.setItem('deal-scanner-supabase-url', 'https://project.example.test');
  localStorage.setItem('deal-scanner-supabase-key', 'public-fixture');
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('server offline'); }));
});
afterEach(() => {
  delete (window as unknown as Record<string, unknown>)['__TAURI_INTERNALS__'];
  vi.unstubAllGlobals();
});

it('restores and saves refreshed tokens before startup finishes, even with the scanner offline', async () => {
  const tokens = {
    getSessionTokens: vi.fn(async () => ({ accessToken: 'old-access', refreshToken: 'refresh' })),
    setSessionTokens: vi.fn(async () => undefined),
  };
  auth.setSession.mockResolvedValue({ error: null });
  auth.getSession.mockResolvedValue({ data: { session: {
    access_token: 'new-access', refresh_token: 'new-refresh', user: { email: 'test@example.test' },
  } } });
  const service = new AuthService(tokens as unknown as SecureTokenStore);
  await service.initializeFromServer();
  expect(auth.setSession).toHaveBeenCalledWith({ access_token: 'old-access', refresh_token: 'refresh' });
  expect(tokens.setSessionTokens).toHaveBeenCalledWith({ accessToken: 'new-access', refreshToken: 'new-refresh' });
  expect(service.userEmail()).toBe('test@example.test');
});

it('keeps saved tokens on transient refresh failure', async () => {
  const tokens = {
    getSessionTokens: vi.fn(async () => ({ accessToken: 'old-access', refreshToken: 'refresh' })),
    setSessionTokens: vi.fn(),
  };
  auth.setSession.mockResolvedValue({ error: new Error('offline') });
  const service = new AuthService(tokens as unknown as SecureTokenStore);
  await service.initializeFromServer();
  expect(tokens.setSessionTokens).not.toHaveBeenCalled();
});

it('logs out only this device and deletes its saved session', async () => {
  localStorage.clear();
  const tokens = { setSessionTokens: vi.fn(async () => undefined) };
  const service = new AuthService(tokens as unknown as SecureTokenStore);
  service.configure('https://project.example.test', 'public-fixture');
  await service.signOut();
  expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  expect(tokens.setSessionTokens).toHaveBeenCalledWith(null);
});
