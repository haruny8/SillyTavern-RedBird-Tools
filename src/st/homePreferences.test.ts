import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createHomeSync, type HomePreferences } from './homePreferences';

vi.mock('./st', () => ({ ctx: () => ({ getRequestHeaders: () => ({}) }) }));
vi.mock('../tools/diag', () => ({ toBase64Utf8: (text: string) => Buffer.from(text, 'utf8').toString('base64') }));

let saved: HomePreferences | undefined;
let blockWrite: Promise<void> | undefined;
let failRead: boolean;
let failWrite: boolean;
let storeBase64: boolean;
let uploadCalls: number;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  saved = blockWrite = undefined;
  failRead = failWrite = storeBase64 = false;
  uploadCalls = 0;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/user/files/redbird-home.json') {
      if (failRead) return new Response(null, { status: 500 });
      if (!saved) return new Response(null, { status: 404 });
      const json = JSON.stringify({ format: 'redbird-home', preferences: saved });
      return new Response(storeBase64 ? Buffer.from(json, 'utf8').toString('base64') : json);
    }
    expect(url).toBe('/api/files/upload');
    uploadCalls++;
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
  desktop.preview({ background: { image: wallpaper, mode: 'image' }, view: 'grid' });
  desktop.savePreview();
  await vi.advanceTimersByTimeAsync(350);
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

it('previews homepage settings locally and uploads only after save', async () => {
  const desktop = createHomeSync({ background: { mode: 'theme' } });
  const mobile = createHomeSync({});
  await desktop.refresh();
  const initialUploads = uploadCalls;
  expect(saved).toBeUndefined();

  desktop.preview({ background: { dim: 30, palette: { actionStart: '#abcdef' } } });
  await vi.advanceTimersByTimeAsync(1000);
  expect(uploadCalls).toBe(initialUploads);
  expect(saved).toBeUndefined();

  desktop.savePreview();
  await vi.advanceTimersByTimeAsync(350);
  expect(uploadCalls).toBe(initialUploads + 1);
  await mobile.refresh();
  expect(mobile.get().background).toEqual({ mode: 'theme', dim: 30, palette: { actionStart: '#abcdef' } });
});

it('reverts only the uncommitted palette preview to the last saved palette', async () => {
  const home = createHomeSync({ background: { mode: 'theme', dim: 10, palette: { cardBorder: '#111111', title: '#222222' } } });
  home.preview({ background: { dim: 35, palette: { cardBorder: '#abcdef', title: '#fedcba' } } });
  home.revertBackgroundPalette();

  expect(home.get().background).toEqual({ mode: 'theme', dim: 35, palette: { cardBorder: '#111111', title: '#222222' } });
  expect(uploadCalls).toBe(0);
});

it('reverts only the uncommitted list background color to the last saved color', () => {
  const home = createHomeSync({ background: { mode: 'theme', cardColor: '#123456', dim: 10 } });
  home.preview({ background: { cardColor: '#abcdef', dim: 35 } });
  home.revertBackgroundCardColor();

  expect(home.get().background).toEqual({ mode: 'theme', cardColor: '#123456', dim: 35 });
  expect(uploadCalls).toBe(0);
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