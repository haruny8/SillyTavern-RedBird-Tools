import { effect, signal } from '@preact/signals';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { t } from '../i18n/i18n';
import { pickAvatar } from '../st/personas';
import { ctx, currentCharacter, toast } from '../st/st';
import { Btn } from '../ui/Btn';
import { LongField } from '../ui/LongField';
import { SearchBox, TextInput } from '../ui/Field';
import { SideRow } from '../ui/SidePanel';
import { openImport } from '../ui/ImportDialog';
import { compact, homeActive } from './Shell';
import { charsTick, createCharacter, createTag, listCharacters, openCharacter, setTagOn, toggleFavorite, duplicateCharacter, type CharItem } from './characters';
import { closeDrawer, openDrawer, openDrawers } from './drawers';
import { characterPortraitUrl, loadCharacterProfile, saveCharacterProfile, setCharacterAvatar, type CharacterProfileData } from './characterProfile';
import { CharacterLorebooks, CharacterProfileActions, CharacterTokenCount } from './CharacterProfileActions';

const selectedAvatar = signal('');
const phoneDetail = signal(false);
const requestedProfile = signal('');
const profileOverride = signal('');

function currentAvatar(): string {
  return homeActive.value ? '' : String(currentCharacter()?.avatar ?? '');
}

export function resetCharacterView(): void {
  const avatar = currentAvatar();
  const first = listCharacters().find((item) => item.kind === 'character')?.ref ?? '';
  const requested = requestedProfile.value;
  requestedProfile.value = '';
  profileOverride.value = requested;
  selectedAvatar.value = requested || avatar || first;
  phoneDetail.value = !!requested || !!avatar;
}

export function openCharacterProfile(avatar: string): void {
  closeDrawer('persona');
  if (!openDrawers.value.includes('characters')) {
    requestedProfile.value = avatar;
    openDrawer('characters');
    return;
  }
  profileOverride.value = avatar;
  selectedAvatar.value = avatar;
  phoneDetail.value = true;
}

function CharacterLibrary({ current, onPick }: { current: string; onPick: (item: CharItem) => void }) {
  void charsTick.value;
  const [query, setQuery] = useState('');
  const cards = listCharacters().filter((item) => item.kind === 'character' && item.name.toLowerCase().includes(query.trim().toLowerCase()));
  return <aside class="rbt-char-library">
    <div class="rbt-char-lib-head">
      <h2>{t('角色库')}</h2>
      <div class="rbt-char-lib-actions">
        <Btn kind="primary" onClick={createCharacter}><i class="fa-solid fa-plus" aria-hidden="true" /> {t('新建')}</Btn>
        <Btn onClick={() => { void openImport(); }}><i class="fa-solid fa-file-import" aria-hidden="true" /> {t('导入')}</Btn>
      </div>
      <SearchBox placeholder={t('搜索角色')} value={query} onInput={setQuery} />
    </div>
    <div class="rbt-char-lib-rows">
      {cards.map((item) => <SideRow key={item.ref} id={item.ref} name={item.name} img={item.thumb} selected={item.ref === current} onClick={() => onPick(item)} />)}
      {!cards.length && <div class="rbt-char-empty">{t(query ? '没有符合的角色' : '还没有角色。')}</div>}
    </div>
  </aside>;
}

function CharacterEditor({ item, onBack, phoneChat = false }: { item: CharItem; onBack?: () => void; phoneChat?: boolean }) {
  const [profile, setProfile] = useState<CharacterProfileData | null>(null);
  const [saved, setSaved] = useState<CharacterProfileData | null>(null);
  const [busy, setBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  useEffect(() => {
    let alive = true;
    setProfile(null);
    setSaved(null);
    setLoadError(false);
    void loadCharacterProfile(item.ref).then((value) => {
      if (!alive) return;
      setProfile(value);
      setSaved(value);
    }).catch(() => { if (alive) setLoadError(true); });
    return () => { alive = false; };
  }, [item.ref]);
  const dirty = !!profile && !!saved && JSON.stringify(profile) !== JSON.stringify(saved);
  const update = <Field extends keyof CharacterProfileData,>(field: Field, value: CharacterProfileData[Field]) => setProfile((old) => old ? { ...old, [field]: value } : old);
  const save = async () => {
    if (!profile || !dirty || busy || avatarBusy) return;
    const target = item.ref;
    setBusy(true);
    try {
      await saveCharacterProfile(target, profile, saved ?? undefined);
      setSaved(profile);
      toast('success', t('已保存「{name}」。', { name: profile.name || item.name }));
    } catch (error) {
      console.error('[RedBird] character profile save failed', error);
      toast('error', t('没能保存角色卡。请再试一次。'));
    } finally { setBusy(false); }
  };
  const changeAvatar = async () => {
    if (busy || avatarBusy) return;
    setAvatarBusy(true);
    try {
      const picked = await pickAvatar();
      if (!picked) return;
      try {
        await setCharacterAvatar(item.ref, picked);
      } finally { URL.revokeObjectURL(picked.url); }
    } catch (error) {
      console.error('[RedBird] character avatar update failed', error);
      toast('error', t('没能更换角色头像。请再试一次。'));
    } finally { setAvatarBusy(false); }
  };
  const fresh = listCharacters().find((entry) => entry.kind === 'character' && entry.ref === item.ref) ?? item;
  const portrait = compact.value && item.ref !== 'none' ? characterPortraitUrl(item.ref) : item.thumb;
  return <>
    <div class="rbt-char-profile">
      <header class="rbt-char-hero rbt-mobile-profile-hero">
        <div class="rbt-char-hero-bg" aria-hidden="true"><img src={item.thumb} alt="" /></div>
        <div class="rbt-char-hero-copy rbt-mobile-profile-copy">
          <h2 class="rbt-mobile-profile-name">{profile?.name || item.name}</h2>
          {profile && <CharacterTokenCount profile={profile} />}
          <div class="rbt-char-hero-actions rbt-mobile-profile-actions">
            {phoneChat && <CharacterProfileActions item={fresh} disabled={busy || avatarBusy} inChat={currentAvatar() === item.ref} profile={profile} phoneChat chatProfile onPrimary={(value) => update('primaryLorebook', value)} onExtras={(value) => update('extraLorebooks', value)} />}
            {!phoneChat && homeActive.value && <Btn kind="primary" class="rbt-mobile-profile-primary" onClick={() => { void openCharacter(item); }}><i class="fa-solid fa-comments" aria-hidden="true" /> {t('打开聊天')}</Btn>}
            {compact.value ? <>
                <button type="button" class={`rbt-mobile-profile-icon${phoneChat || homeActive.value ? ' rbt-mobile-profile-spacer' : ''}`} aria-label={fresh.fav ? t('取消置顶') : t('置顶@@角色')} onClick={() => { void toggleFavorite(fresh); }}><i class="fa-solid fa-thumbtack" aria-hidden="true" /></button>
                <button type="button" class="rbt-mobile-profile-icon" aria-label={t('复制一份')} onClick={() => { void duplicateCharacter(fresh); }}><i class="fa-regular fa-copy" aria-hidden="true" /></button>
              </> : <>
                <Btn onClick={() => { void toggleFavorite(fresh); }}><i class={`fa-solid ${fresh.fav ? 'fa-thumbtack' : 'fa-star'}`} aria-hidden="true" /> {fresh.fav ? t('取消置顶') : t('置顶@@角色')}</Btn>
                <Btn onClick={() => { void duplicateCharacter(fresh); }}><i class="fa-regular fa-copy" aria-hidden="true" /> {t('复制一份')}</Btn>
                <CharacterProfileActions item={fresh} disabled={busy || avatarBusy} inChat={currentAvatar() === item.ref} profile={profile} onPrimary={(value) => update('primaryLorebook', value)} onExtras={(value) => update('extraLorebooks', value)} />
              </>}
            {compact.value && !phoneChat && homeActive.value && <CharacterProfileActions item={fresh} disabled={busy || avatarBusy} inChat={currentAvatar() === item.ref} profile={profile} phoneChat onPrimary={(value) => update('primaryLorebook', value)} onExtras={(value) => update('extraLorebooks', value)} />}
          </div>
        </div>
        <div class="rbt-char-hero-pic rbt-mobile-profile-pic">
          <img class="rbt-char-hero-img" src={portrait} alt="" />
          {onBack && <button type="button" class="rbt-mobile-profile-icon rbt-mobile-profile-back" aria-label={t('返回')} onClick={onBack}><i class="fa-solid fa-chevron-left" aria-hidden="true" /></button>}
          {compact.value
            ? <button type="button" class="rbt-mobile-profile-icon rbt-mobile-profile-camera" aria-label={t('换头像')} disabled={busy || avatarBusy} onClick={() => { void changeAvatar(); }}><i class="fa-solid fa-camera" aria-hidden="true" /></button>
            : <Btn class="rbt-char-camera" aria-label={t('换头像')} disabled={busy || avatarBusy} onClick={() => { void changeAvatar(); }}><i class="fa-solid fa-camera" aria-hidden="true" /> {t('换头像')}</Btn>}
        </div>
      </header>
      {!compact.value && profile && <section class="rbt-char-section rbt-char-lorebook-card">
        <CharacterLorebooks profile={profile} onPrimary={(value) => update('primaryLorebook', value)} onExtras={(value) => update('extraLorebooks', value)} />
      </section>}
      {loadError ? <div class="rbt-char-empty">{t('没能读取角色卡。请刷新页面再试。')}</div>
        : !profile ? <div class="rbt-char-empty">{t('正在读取…')}</div>
          : <>
            <section class="rbt-char-section">
              <h3>{t('角色档案@@标签')}</h3>
              <CharacterTags item={fresh} />
              <label class="rbt-char-name"><span>{t('名称')}</span><TextInput value={profile.name} onInput={(event) => update('name', event.currentTarget.value)} /></label>
              <LongField title={t('角色描述')} head={<b>{t('角色描述')}</b>} value={profile.description} rows={7} onInput={(value) => update('description', value)} />
              <LongField title={t('性格')} head={<b>{t('性格')}</b>} value={profile.personality} rows={4} onInput={(value) => update('personality', value)} />
              <LongField title={t('情景')} head={<b>{t('情景')}</b>} value={profile.scenario} rows={4} onInput={(value) => update('scenario', value)} />
            </section>
            <section class="rbt-char-section">
              <h3>{t('开场白')}</h3>
              <LongField title={t('第一条消息')} head={<b>{t('第一条消息')}</b>} value={profile.first_mes} rows={5} onInput={(value) => update('first_mes', value)} />
              <LongField title={t('对话示例')} head={<b>{t('对话示例')}</b>} value={profile.mes_example} rows={5} onInput={(value) => update('mes_example', value)} />
            </section>
            <details class="rbt-char-section rbt-char-more">
              <summary>{t('高级定义')}</summary>
              <LongField title={t('系统提示词')} head={<b>{t('系统提示词')}</b>} value={profile.system_prompt ?? ''} rows={4} onInput={(value) => update('system_prompt', value)} />
              <LongField title={t('历史后指令')} head={<b>{t('历史后指令')}</b>} value={profile.post_history_instructions ?? ''} rows={4} onInput={(value) => update('post_history_instructions', value)} />
              <LongField title={t('角色卡深度提示词')} head={<b>{t('角色卡深度提示词')}</b>} value={profile.depth_prompt ?? ''} rows={4} onInput={(value) => update('depth_prompt', value)} />
            </details>
          </>}
    </div>
    {(dirty || busy) && <div class="rbt-char-savebar">
      <Btn kind="primary" small={compact.value} disabled={busy || avatarBusy} onClick={() => { void save(); }}>
        <i class="fa-solid fa-floppy-disk" aria-hidden="true" /> {busy ? t('正在保存…') : t('保存')}
      </Btn>
    </div>}
  </>;
}

function CharacterTags({ item }: { item: CharItem }) {
  void charsTick.value;
  const [query, setQuery] = useState('');
  const all = ctx().tags ?? [];
  const linked = new Set((ctx().tagMap?.[item.ref] ?? []) as string[]);
  const hits = all.filter((tag: { id: string; name: string }) => tag.name.toLowerCase().includes(query.trim().toLowerCase()));
  const selected = all.filter((tag: { id: string }) => linked.has(tag.id));
  const add = async () => {
    const existing = hits.find((tag: { name: string }) => tag.name.toLowerCase() === query.trim().toLowerCase());
    const id = existing?.id ?? await createTag(query);
    if (id) { await setTagOn([item], id, true); setQuery(''); }
  };
  return <div class="rbt-char-tags">
    <label>{t('标签')}<SearchBox placeholder={t('搜索或创建标签')} value={query} onInput={setQuery} /></label>
    <div class="rbt-char-tag-list">
      {selected.map((tag: { id: string; name: string }) => <button type="button" class="rbt-char-tag" key={tag.id} onClick={() => { void setTagOn([item], tag.id, false); }}>{tag.name}<i class="fa-solid fa-xmark" aria-hidden="true" /></button>)}
      {query.trim() && <div class="rbt-char-tag-picks">
        {hits.slice(0, 6).map((tag: { id: string; name: string }) => <button type="button" key={tag.id} disabled={linked.has(tag.id)} onClick={() => { void setTagOn([item], tag.id, true); setQuery(''); }}>{tag.name}</button>)}
        {!hits.some((tag: { name: string }) => tag.name.toLowerCase() === query.trim().toLowerCase()) && <button type="button" onClick={() => { void add(); }}><i class="fa-solid fa-plus" aria-hidden="true" /> {t('创建“{name}”', { name: query.trim() })}</button>}
      </div>}
    </div>
  </div>;
}

function CharacterPanel() {
  void charsTick.value;
  void compact.value;
  const avatar = currentAvatar();
  const selected = profileOverride.value || avatar || selectedAvatar.value;
  const item = listCharacters().find((entry) => entry.kind === 'character' && entry.ref === selected);
  const phone = compact.value;
  const chatOnly = !homeActive.value;
  const showLibrary = !chatOnly && (!phone || !phoneDetail.value || !item);
  const showProfile = !phone || !showLibrary;
  const pick = (next: CharItem) => {
    profileOverride.value = '';
    selectedAvatar.value = next.ref;
    if (phone) phoneDetail.value = true;
  };
  return <div class={`rbt-char-panel ${phone ? 'phone' : ''} ${chatOnly ? 'chat' : 'home'}`}>
    {showLibrary && <CharacterLibrary current={selected} onPick={pick} />}
    {showProfile && <main class="rbt-char-main">
      {item ? <CharacterEditor key={item.ref} item={item} phoneChat={phone && chatOnly} onBack={phone && !chatOnly ? () => { phoneDetail.value = false; } : undefined} /> : <div class="rbt-char-empty">{t('选择角色')}</div>}
    </main>}
  </div>;
}

function CharacterRoot() {
  const isOpen = openDrawers.value.includes('characters');
  const chatOnly = !homeActive.value;
  const title = chatOnly ? t('角色档案') : t('角色');
  const head = document.querySelector<HTMLElement>('#right-nav-panel > .rbt-sheet-head .rbt-titlebar-text');
  if (head && head.textContent !== title && !document.body.classList.contains('rbt-creating-char')) head.textContent = title;
  return isOpen && !document.body.classList.contains('rbt-creating-char') ? <CharacterPanel /> : null;
}

export function installCharacterPanel(): void {
  const panel = document.getElementById('right-nav-panel');
  if (!panel || document.getElementById('rbt-char-root')) return;
  const root = document.createElement('div');
  root.id = 'rbt-char-root';
  root.className = 'rbt-scope';
  panel.append(root);
  panel.classList.add('rbt-char-own');
  render(<CharacterRoot />, root);
  let wasOpen = false;
  effect(() => {
    const on = openDrawers.value.includes('characters');
    if (on && !wasOpen) resetCharacterView();
    wasOpen = on;
  });
}