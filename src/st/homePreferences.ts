import { toBase64Utf8 } from '../tools/diag';
import { ctx } from './st';

const FILE = 'redbird-home.json';
const FORMAT = 'redbird-home';
const deadline = () => typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(10000) : undefined;

export type HomePreferences = {
  sort?: string;
  view?: string;
  background?: Record<string, unknown> & { palette?: Record<string, string> };
};

function merge(base: HomePreferences, patch: HomePreferences): HomePreferences {
  if (!patch.background) return { ...base, ...patch };
  const background = { ...base.background, ...patch.background };
  if (patch.background.palette) {
    background.palette = { ...base.background?.palette, ...patch.background.palette };
  }
  return { ...base, ...patch, background };
}

async function read(): Promise<HomePreferences | null> {
  const response = await fetch(`/user/files/${FILE}`, { cache: 'no-store', signal: deadline() });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(String(response.status));
  const text = (await response.text()).trim();
  const json = text.startsWith('{') ? text : new TextDecoder().decode(Uint8Array.from(atob(text), (character) => character.charCodeAt(0)));
  const data = JSON.parse(json);
  if (data?.format !== FORMAT || !data.preferences || typeof data.preferences !== 'object') {
    throw new Error('Invalid homepage preferences');
  }
  return data.preferences;
}

async function write(preferences: HomePreferences): Promise<void> {
  const data = toBase64Utf8(JSON.stringify({ format: FORMAT, preferences }));
  const response = await fetch('/api/files/upload', {
    method: 'POST', headers: ctx().getRequestHeaders(), body: JSON.stringify({ name: FILE, data }),
    signal: deadline(),
  });
  if (!response.ok) throw new Error(String(response.status));
}

export function createHomeSync(initial: HomePreferences) {
  let committed = initial;
  let current = initial;
  let preview: HomePreferences | undefined;
  let pending: HomePreferences | undefined;
  let running = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<(settings: HomePreferences) => void>();

  function publish(settings: HomePreferences) {
    current = settings;
    for (const apply of listeners) apply(settings);
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(refresh, 350);
  }

  async function refresh() {
    if (running) return;
    clearTimeout(timer);
    running = true;
    let sent: HomePreferences | undefined;
    try {
      const remote = await read();
      sent = pending;
      pending = undefined;
      const settings = sent ? merge(remote ?? committed, sent) : remote ?? committed;
      if (sent) await write(settings);
      committed = pending ? merge(settings, pending) : settings;
      publish(preview ? merge(committed, preview) : committed);
      if (pending) schedule();
    } catch (error) {
      if (sent) pending = pending ? merge(sent, pending) : sent;
      console.warn('[RedBird] Could not sync homepage preferences', error);
    } finally {
      running = false;
    }
  }

  function update(patch: HomePreferences) {
    pending = merge(pending ?? {}, patch);
    committed = merge(committed, patch);
    publish(preview ? merge(committed, preview) : committed);
    schedule();
  }

  function previewUpdate(patch: HomePreferences) {
    preview = merge(preview ?? {}, patch);
    publish(merge(committed, preview));
  }

  function savePreview() {
    if (!preview) return;
    pending = merge(pending ?? {}, preview);
    committed = merge(committed, preview);
    preview = undefined;
    publish(committed);
    schedule();
  }

  function revertBackgroundPalette() {
    if (!preview?.background?.palette) return;
    const remaining = { ...preview.background };
    delete remaining.palette;
    if (Object.keys(remaining).length) preview = { ...preview, background: remaining };
    else {
      const { background: _background, ...rest } = preview;
      preview = Object.keys(rest).length ? rest : undefined;
    }
    publish(preview ? merge(committed, preview) : committed);
  }

  function revertBackgroundCardColor() {
    if (!preview?.background || !Object.hasOwn(preview.background, 'cardColor')) return;
    const remaining = { ...preview.background };
    delete remaining.cardColor;
    if (Object.keys(remaining).length) preview = { ...preview, background: remaining };
    else {
      const { background: _background, ...rest } = preview;
      preview = Object.keys(rest).length ? rest : undefined;
    }
    publish(preview ? merge(committed, preview) : committed);
  }

  function subscribe(apply: (settings: HomePreferences) => void) {
    listeners.add(apply);
    apply(current);
    return () => { listeners.delete(apply); };
  }

  return { refresh, update, preview: previewUpdate, savePreview, revertBackgroundPalette, revertBackgroundCardColor, subscribe, get: () => current };
}