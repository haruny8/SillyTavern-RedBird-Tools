import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createHomeSync, type HomePreferences } from './homePreferences';

vi.mock('./st', () => ({ ctx: () => ({ getRequestHeaders: () => ({}) }) }));
vi.mock('../tools/diag', () => ({ toBase64Utf8: (text: string) => Buffer.from(text, 'utf8').toString('base64') }));

let saved: HomePreferences | undefined;
let blockWrite: Promise<void> | undefined;
let failRead: boolean;
let failWrite: boolean;
let storeBase64: boolean;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  saved = blockWrite = undefined;
  failRead = failWrite = storeBase64 = false;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/user/files/redbird-home.json') {
      if (failRead) return new Response(null, { status: 500 });
      if (!saved) return new Response(null, { status: 404 });
      const json = JSON.stringify({ format: 'redbird-home', preferences: saved });
      return new Response(storeBase64 ? Buffer.from(json, 'utf8').toString('base64') : json);
    }
    expect(url).toBe('/api/files/upload');
    const upload = JSON.parse(String(init.body));
    expect(upload.name).toBe('redbird-home.json');
    await blockWrite;
    if (failWrite) return new Response(null, { status: 500 });
    saved = JSON.parse(Buffer.from(upload.data, 'base64').toString('utf8')).preferences;
    return new Response(null, { status: 200 });
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each([false, true])('migrates legacy preferences and syncs in both directions (base64 storage: %s)', async (encoded) => {
  storeBase64 = encoded;
  const wallpaper = 'data:image/jpeg;base64,AA==';
  const desktop = createHomeSync({ background: { image: wallpaper, mode: 'image' }, view: 'grid' });
  const mobile = createHomeSync({ background: { mode: 'solid' }, view: 'list' });
  await desktop.refresh();
  await mobile.refresh();
  expect(mobile.get()).toEqual(desktop.get());

  desktop.update({ background: { cardOpacity: 50, palette: { cardTop: '#123456' } } });
  await vi.advanceTimersByTimeAsync(350);
  mobile.update({ view: 'list', sort: 'name', background: { palette: { cardBorder: '#abcdef' } } });
  await vi.advanceTimersByTimeAsync(350);
  await desktop.refresh();

  const expected = {
    view: 'list', sort: 'name', background: {
      image: wallpaper, mode: 'image', cardOpacity: 50, palette: { cardTop: '#123456', cardBorder: '#abcdef' },
    },
  };
  expect(desktop.get()).toEqual(expected);
  expect(mobile.get()).toEqual(expected);
});

it('keeps a newer local edit made during a failed write and retries it', async () => {
  saved = { view: 'grid', background: { dim: 15 } };
  const desktop = createHomeSync({});
  const listeners = vi.fn();
  const unsubscribe = desktop.subscribe(listeners);
  let unblockWrite!: () => void;
  blockWrite = new Promise<void>((resolve) => { unblockWrite = resolve; });
  desktop.update({ background: { cardOpacity: 30 } });
  const writing = desktop.refresh();
  await vi.advanceTimersByTimeAsync(0);
  desktop.update({ background: { cardOpacity: 60 } });
  failWrite = true;
  unblockWrite();
  await writing;
  expect(desktop.get().background?.cardOpacity).toBe(60);

  failWrite = false;
  await desktop.refresh();
  expect(saved).toEqual({ view: 'grid', background: { dim: 15, cardOpacity: 60 } });
  expect(listeners).toHaveBeenLastCalledWith(saved);
  unsubscribe();
});

it('leaves the account file intact after a failed read', async () => {
  saved = { view: 'list' };
  const mobile = createHomeSync({ view: 'grid' });
  mobile.update({ sort: 'chats' });
  failRead = true;
  await mobile.refresh();
  expect(saved).toEqual({ view: 'list' });

  failRead = false;
  await mobile.refresh();
  expect(saved).toEqual({ view: 'list', sort: 'chats' });
});