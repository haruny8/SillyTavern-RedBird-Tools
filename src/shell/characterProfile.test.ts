import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  context: {
    characterId: 0,
    characters: [
      { avatar: 'active.png', name: 'Active', data: {}, json_data: '{"data":{}}' },
      { avatar: 'profile.png', name: 'Profile', data: {}, json_data: '{"data":{}}' },
    ],
    getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
    getTokenCountAsync: vi.fn(async (text: string) => text.split(' ').length),
    saveSettingsDebounced: vi.fn(),
  },
  worldInfo: { world_info: { charLore: [] as { name: string; extraBooks: string[] }[] } },
  requests: [] as { url: string; body: string }[],
}));

vi.mock('../st/st', () => ({
  ctx: () => h.context,
  charaFileName: (avatar: string) => avatar.replace(/\.png$/, ''),
  loaded: { worldInfo: h.worldInfo },
}));
vi.mock('./characters', () => ({ charsTick: { value: 0 } }));

import { countCharacterTokens, loadCharacterProfile, saveCharacterProfile, type CharacterProfileData } from './characterProfile';

const profile: CharacterProfileData = {
  name: 'Edited profile', description: 'Description', personality: '', scenario: '', first_mes: '', mes_example: '',
};

it('loads multiline text with the same line endings as the editor', async () => {
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ data: { description: 'First\r\nSecond\rThird' } }) }));
  await expect(loadCharacterProfile('profile.png')).resolves.toMatchObject({ description: 'First\nSecond\nThird' });
});

describe('saveCharacterProfile', () => {
  beforeEach(() => {
    h.requests = [];
    h.context.saveSettingsDebounced.mockClear();
    h.worldInfo.world_info.charLore = [{ name: 'active', extraBooks: ['Active lore'] }];
    vi.stubGlobal('document', { getElementById: () => null });
    h.context.characters = [
      { avatar: 'active.png', name: 'Active', data: {}, json_data: '{"data":{}}' },
      { avatar: 'profile.png', name: 'Profile', data: {}, json_data: '{"data":{}}' },
    ];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      h.requests.push({ url, body: String(init.body) });
      return { ok: true };
    });
  });

  it('saves to the chosen avatar, not the currently selected character', async () => {
    await saveCharacterProfile('profile.png', profile);

    expect(h.requests).toHaveLength(1);
    expect(h.requests[0].url).toBe('/api/characters/merge-attributes');
    expect(JSON.parse(h.requests[0].body)).toEqual({ avatar: 'profile.png', data: { data: profile } });
    expect(h.context.characters[0].name).toBe('Active');
    expect(h.context.characters[0].data).toEqual({});
    expect(h.context.characters[0].json_data).toBe('{"data":{}}');
    expect(h.context.characters[1].name).toBe('Edited profile');
    expect(h.context.characters[1].data).toEqual(profile);
    expect(JSON.parse(h.context.characters[1].json_data).data).toEqual(profile);
  });

  it('clears the primary link and updates additional lorebooks for only the chosen card', async () => {
    const previous = { ...profile, primaryLorebook: 'Old primary', extraLorebooks: [] };
    await saveCharacterProfile('profile.png', { ...previous, primaryLorebook: '', extraLorebooks: ['New lore'] }, previous);

    expect(JSON.parse(h.requests[0].body)).toEqual({ avatar: 'profile.png', data: { data: { extensions: { world: '' } } } });
    expect(h.worldInfo.world_info.charLore).toEqual([
      { name: 'active', extraBooks: ['Active lore'] },
      { name: 'profile', extraBooks: ['New lore'] },
    ]);
    expect(h.context.saveSettingsDebounced).toHaveBeenCalledOnce();
  });
});

it('counts the depth prompt as constant and greetings, examples and prompt overrides as total only', async () => {
  await expect(countCharacterTokens({
    ...profile, depth_prompt: 'Depth prompt', first_mes: 'First message', mes_example: 'Example',
    system_prompt: 'System prompt', post_history_instructions: 'Post history instructions',
  })).resolves.toEqual({ constant: 5, total: 13 });
});