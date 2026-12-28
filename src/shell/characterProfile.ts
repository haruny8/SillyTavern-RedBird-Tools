import { charsTick, type CharItem } from './characters';
import type { PickedAvatar } from '../st/personas';
import { charaFileName, ctx, loaded, type Any } from '../st/st';

export interface CharacterProfileData {
  name: string;
  description: string;
  personality: string;
  scenario: string;
  first_mes: string;
  mes_example: string;
  system_prompt?: string;
  post_history_instructions?: string;
  depth_prompt?: string;
  primaryLorebook?: string;
  extraLorebooks?: string[];
}

const CONSTANT_FIELDS = ['name', 'description', 'personality', 'scenario', 'depth_prompt'] as const;
const OTHER_TOKEN_FIELDS = ['first_mes', 'mes_example', 'system_prompt', 'post_history_instructions'] as const;
const PROFILE_FIELDS = ['name', 'description', 'personality', 'scenario', ...OTHER_TOKEN_FIELDS] as const;

interface LorebookLink { name: string; extraBooks: string[] }

export async function countCharacterTokens(profile: CharacterProfileData): Promise<{ total: number; constant: number }> {
  const context = ctx();
  const count = async (fields: readonly ((typeof CONSTANT_FIELDS)[number] | (typeof OTHER_TOKEN_FIELDS)[number])[]) => {
    const counts = await Promise.all(fields.map(async (field) => {
      const text = profile[field];
      if (!text) return 0;
      const resolved = context.substituteParams?.(text, { name2Override: profile.name, replaceCharacterCard: false }) ?? text;
      return Number(await context.getTokenCountAsync(resolved));
    }));
    return counts.reduce((sum, value) => sum + value, 0);
  };
  const [constant, other] = await Promise.all([count(CONSTANT_FIELDS), count(OTHER_TOKEN_FIELDS)]);
  return { total: constant + other, constant };
}

export function characterPortraitUrl(avatar: string): string {
  return `/characters/${encodeURIComponent(avatar)}`;
}

export async function setCharacterAvatar(avatar: string, { file, crop }: PickedAvatar): Promise<void> {
  const context = ctx();
  const form = new FormData();
  form.set('avatar', file);
  form.set('avatar_url', avatar);
  const url = `/api/characters/edit-avatar${crop ? `?crop=${encodeURIComponent(JSON.stringify(crop))}` : ''}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: context.getRequestHeaders({ omitContentType: true }),
    body: form,
  });
  if (!response.ok) throw new Error(`${response.status}`);

  const thumbnail = context.getThumbnailUrl('avatar', avatar);
  const portrait = characterPortraitUrl(avatar);
  await Promise.all([thumbnail, portrait].map((src) => fetch(src, { cache: 'reload' }).catch(() => null)));
  for (const image of document.querySelectorAll<HTMLImageElement>(`img[src="${thumbnail}"], img[src^="${thumbnail}&"], img[src="${portrait}"]`)) {
    const src = image.src;
    image.src = '';
    image.src = src;
  }
}

export async function loadCharacterProfile(avatar: string): Promise<CharacterProfileData> {
  const c = ctx();
  const response = await fetch('/api/characters/get', {
    method: 'POST',
    headers: c.getRequestHeaders(),
    body: JSON.stringify({ avatar_url: avatar }),
  });
  if (!response.ok) throw new Error(`${response.status}`);
  const character = await response.json() as Any;
  const data = character.data ?? character;
  const text = (value: unknown) => String(value ?? '').replace(/\r\n?/g, '\n');
  return {
    name: String(data.name ?? character.name ?? ''),
    description: text(data.description ?? character.description),
    personality: text(data.personality ?? character.personality),
    scenario: text(data.scenario ?? character.scenario),
    first_mes: text(data.first_mes ?? character.first_mes),
    mes_example: text(data.mes_example ?? character.mes_example),
    system_prompt: text(data.system_prompt),
    post_history_instructions: text(data.post_history_instructions),
    depth_prompt: text(data.extensions?.depth_prompt?.prompt),
    primaryLorebook: String(data.extensions?.world ?? ''),
    extraLorebooks: [...(loaded.worldInfo?.world_info?.charLore?.find((entry: LorebookLink) => entry.name === charaFileName(avatar))?.extraBooks ?? [])],
  };
}

export async function saveCharacterProfile(avatar: string, profile: CharacterProfileData, previous?: CharacterProfileData): Promise<void> {
  const c = ctx();
  const character = (c.characters ?? []).find((item: Any) => String(item.avatar) === avatar);
  if (!character) throw new Error('Character no longer exists');

  const changedFields = PROFILE_FIELDS.filter((field) => profile[field] !== undefined && profile[field] !== previous?.[field]);
  const update: Record<string, unknown> = Object.fromEntries(changedFields.map((field) => [field, profile[field]]));
  const extensions: Record<string, unknown> = {};
  const primaryChanged = profile.primaryLorebook !== undefined && profile.primaryLorebook !== previous?.primaryLorebook;
  if (primaryChanged) extensions.world = profile.primaryLorebook;
  if (profile.depth_prompt !== undefined && profile.depth_prompt !== previous?.depth_prompt) extensions.depth_prompt = { prompt: profile.depth_prompt };
  if (Object.keys(extensions).length) update.extensions = extensions;
  const extrasChanged = profile.extraLorebooks && JSON.stringify(profile.extraLorebooks) !== JSON.stringify(previous?.extraLorebooks);
  const worldInfo = loaded.worldInfo?.world_info;
  if (extrasChanged && !worldInfo) throw new Error('Lorebook settings unavailable');
  const data = { data: update };
  const response = await fetch('/api/characters/merge-attributes', {
    method: 'POST',
    headers: c.getRequestHeaders(),
    body: JSON.stringify({ avatar, data }),
  });
  if (!response.ok) throw new Error(`${response.status}`);

  character.data ??= {};
  for (const field of changedFields) {
    character.data[field] = profile[field];
    character[field] = profile[field];
  }
  const mergeExtensions = (existing: Any) => ({
    ...existing,
    ...extensions,
    ...(extensions.depth_prompt ? { depth_prompt: { ...existing?.depth_prompt, prompt: profile.depth_prompt } } : {}),
  });
  if (update.extensions) character.data.extensions = mergeExtensions(character.data.extensions);
  if (character.json_data) {
    try {
      const json = JSON.parse(character.json_data);
      const existing = json.data?.extensions;
      json.data = { ...json.data, ...update };
      if (update.extensions) json.data.extensions = mergeExtensions(existing);
      character.json_data = JSON.stringify(json);
      if ((document.getElementById('avatar_url_pole') as HTMLInputElement | null)?.value === avatar || c.characters?.[Number(c.characterId)]?.avatar === avatar) {
        const input = document.getElementById('character_json_data') as HTMLTextAreaElement | null;
        if (input) input.value = character.json_data;
      }
    } catch (error) {
      console.warn('[RedBird] could not update cached character JSON', error);
    }
  }
  if (primaryChanged && (document.getElementById('avatar_url_pole') as HTMLInputElement | null)?.value === avatar) {
    const input = document.getElementById('character_world') as HTMLInputElement | null;
    if (input) input.value = profile.primaryLorebook ?? '';
  }
  if (extrasChanged && worldInfo) {
    const name = charaFileName(avatar);
    const otherLinks = (worldInfo.charLore ?? []).filter((entry: LorebookLink) => entry.name !== name);
    worldInfo.charLore = profile.extraLorebooks?.length ? [...otherLinks, { name, extraBooks: profile.extraLorebooks }] : otherLinks;
    c.saveSettingsDebounced();
  }
  charsTick.value++;
}