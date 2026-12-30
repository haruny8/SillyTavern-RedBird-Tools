import { useEffect, useState } from 'preact/hooks';
import { t } from '../i18n/i18n';
import { loaded, toast } from '../st/st';
import { worldNames } from '../tools/cards/cards';
import { Btn } from '../ui/Btn';
import { SearchBox } from '../ui/Field';
import { Sheet } from '../ui/Sheet';
import { deleteCharacters, exportCharacters, type CharItem } from './characters';
import { countCharacterTokens, type CharacterProfileData } from './characterProfile';

type LorebookPickerMode = 'primary' | 'additional';

function LorebookPicker({ mode, names, selected, onPrimary, onExtras, onClose, onBack }: {
  mode: LorebookPickerMode;
  names: string[];
  selected: string | string[];
  onPrimary: (name: string) => void;
  onExtras: (names: string[]) => void;
  onClose: () => void;
  onBack?: () => void;
}) {
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState(selected);
  const multi = mode === 'additional';
  const selectedNames = new Set(multi ? draft as string[] : [draft as string]);
  const filtered = names.filter((name) => name.toLowerCase().includes(query.trim().toLowerCase()));
  const done = () => {
    if (multi) onExtras(draft as string[]);
    else onPrimary(draft as string);
    onClose();
  };
  const choose = (name: string) => {
    if (!multi) { setDraft(name); return; }
    setDraft((current) => {
      const values = current as string[];
      return values.includes(name) ? values.filter((value) => value !== name) : [...values, name];
    });
  };
  return <Sheet
    title={t(multi ? '附加世界书' : '主世界书')}
    sub={t(multi ? '可选择多项' : '选择一项')}
    onClose={onClose}
    onBack={onBack}
    foot={<Btn class="rbt-char-lore-done" kind="primary" large onClick={done}>{t('完成')}</Btn>}
  >
    <SearchBox placeholder={t('搜世界书')} value={query} onInput={setQuery} />
    <div class="rbt-char-lore-options" role={multi ? 'group' : 'radiogroup'}>
      {!multi && <button type="button" class="rbt-char-lore-option" aria-pressed={!draft} onClick={() => choose('')}>
        <i class={`fa-regular ${!draft ? 'fa-circle-dot' : 'fa-circle'}`} aria-hidden="true" /> <span>{t('无')}</span>
      </button>}
      {filtered.map((name) => {
        const checked = selectedNames.has(name);
        return <button key={name} type="button" class="rbt-char-lore-option" aria-pressed={checked} onClick={() => choose(name)}>
          <i class={`fa-regular ${checked ? (multi ? 'fa-square-check' : 'fa-circle-dot') : (multi ? 'fa-square' : 'fa-circle')}`} aria-hidden="true" />
          <span>{name}</span>
        </button>;
      })}
      {!filtered.length && <div class="rbt-char-lore-empty">{t('没有符合的世界书')}</div>}
    </div>
  </Sheet>;
}

export function CharacterLorebooks({ profile, onPrimary, onExtras }: {
  profile: CharacterProfileData;
  onPrimary: (name: string) => void;
  onExtras: (names: string[]) => void;
}) {
  const [picker, setPicker] = useState<LorebookPickerMode | null>(null);
  const primary = profile.primaryLorebook ?? '';
  const extras = profile.extraLorebooks ?? [];
  const names = [...new Set([...worldNames(), primary, ...extras].filter(Boolean))];
  const additionalNames = names.filter((name) => name !== primary);
  return <section class="rbt-char-more-group">
    <h3>{t('世界书')}</h3>
    <button type="button" class="rbt-char-lore-row" onClick={() => setPicker('primary')}>
      <span><b>{t('主世界书')}</b><small>{primary || t('无')}</small></span><i class="fa-solid fa-chevron-right" aria-hidden="true" />
    </button>
    <button type="button" class="rbt-char-lore-row" onClick={() => setPicker('additional')}>
      <span><b>{t('附加世界书')}</b><small>{extras.length ? t('已选 {n} 条', { n: extras.length }) : t('无')}</small></span><i class="fa-solid fa-chevron-right" aria-hidden="true" />
    </button>
    {picker === 'primary' && <LorebookPicker mode="primary" names={names} selected={primary} onPrimary={onPrimary} onExtras={onExtras} onClose={() => setPicker(null)} />}
    {picker === 'additional' && <LorebookPicker mode="additional" names={additionalNames} selected={extras} onPrimary={onPrimary} onExtras={onExtras} onClose={() => setPicker(null)} />}
  </section>;
}

export function CharacterTokenCount({ profile }: { profile: CharacterProfileData }) {
  const [counts, setCounts] = useState<Awaited<ReturnType<typeof countCharacterTokens>> | 'unavailable' | null>(null);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void countCharacterTokens(profile).then((result) => {
        if (active) setCounts(Number.isFinite(result.total) ? result : 'unavailable');
      }).catch(() => { if (active) setCounts('unavailable'); });
    }, 500);
    return () => { active = false; clearTimeout(timer); };
  }, [profile]);
  return <output class="rbt-char-tokens">
    {counts === 'unavailable' ? t('Token 数不可用')
      : counts ? t('{total} tokens · 常驻 {perm}', { total: counts.total, perm: counts.constant })
        : t('正在计算 Token…')}
  </output>;
}

function SheetAction({ label, sub, danger, disabled, onClick }: { label: string; sub?: string; danger?: boolean; disabled?: boolean; onClick: () => void }) {
  return <button type="button" class={`rbt-char-sheet-action${danger ? ' danger' : ''}`} disabled={disabled} onClick={onClick}>
    <span>{label}{sub && <small>{sub}</small>}</span><i class="fa-solid fa-chevron-right" aria-hidden="true" />
  </button>;
}

export function CharacterProfileActions({ item, disabled, inChat, profile, onPrimary, onExtras, phoneChat = false, chatProfile = false }: { item: CharItem; disabled: boolean; inChat: boolean; profile: CharacterProfileData | null; onPrimary: (name: string) => void; onExtras: (names: string[]) => void; phoneChat?: boolean; chatProfile?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [picker, setPicker] = useState<LorebookPickerMode | null>(null);
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      console.error('[RedBird] character action failed', error);
      toast('error', t('没能完成角色操作。请再试一次。'));
    } finally {
      setBusy(false);
    }
  };
  if (phoneChat) {
    const names = [...new Set([...worldNames(), profile?.primaryLorebook ?? '', ...(profile?.extraLorebooks ?? [])].filter(Boolean))];
    const additionalNames = names.filter((name) => name !== profile?.primaryLorebook);
    return <>
      <button type="button" class={`rbt-char-more-trigger${chatProfile ? ' rbt-char-more-trigger-chat' : ''}`} aria-label={t('更多')} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <i class="fa-solid fa-ellipsis" aria-hidden="true" />
        {chatProfile && <span>{t('更多')}</span>}
      </button>
      {open && <Sheet title={t('更多')} cls="rbt-char-actions-sheet" onClose={() => setOpen(false)}>
        <div class="rbt-char-sheet-actions">
          <SheetAction label={t('已关联的人设')} onClick={() => { void run(() => loaded.personas.showCharConnections()); }} />
          <SheetAction label={t('聊天统计')} onClick={() => document.querySelector<HTMLElement>('#result_info .rm_stats_button')?.click()} />
          <SheetAction label={t('主世界书')} sub={profile?.primaryLorebook || t('无')} disabled={!profile} onClick={() => { setOpen(false); setPicker('primary'); }} />
          <SheetAction label={t('附加世界书')} sub={profile?.extraLorebooks?.length ? t('已选 {n} 条', { n: profile.extraLorebooks.length }) : t('无')} disabled={!profile} onClick={() => { setOpen(false); setPicker('additional'); }} />
          <SheetAction label={t('导出 PNG')} disabled={disabled || busy} onClick={() => { setOpen(false); void run(() => exportCharacters([item], 'png')); }} />
          <SheetAction label={t('导出 JSON')} disabled={disabled || busy} onClick={() => { setOpen(false); void run(() => exportCharacters([item], 'json')); }} />
          <SheetAction label={t('删除')} danger disabled={disabled || busy} onClick={() => { setOpen(false); void run(() => deleteCharacters([item])); }} />
        </div>
      </Sheet>}
      {picker && profile && <LorebookPicker mode={picker} names={picker === 'primary' ? names : additionalNames} selected={picker === 'primary' ? profile.primaryLorebook ?? '' : profile.extraLorebooks ?? []} onPrimary={onPrimary} onExtras={onExtras} onClose={() => setPicker(null)} onBack={() => { setPicker(null); setOpen(true); }} />}
    </>;
  }
  return <details class="rbt-char-section rbt-char-more">
    <summary>{t('更多')}</summary>
    <div class="rbt-char-more-body">
      {inChat && <div class="rbt-char-hero-actions rbt-char-chat-actions">
        <Btn disabled={busy} onClick={() => { void run(() => loaded.personas.showCharConnections()); }}>
          <i class="fa-solid fa-face-smile" aria-hidden="true" /> {t('已关联的人设')}
        </Btn>
        <Btn onClick={() => document.querySelector<HTMLElement>('#result_info .rm_stats_button')?.click()}>
          <i class="fa-solid fa-ranking-star" aria-hidden="true" /> {t('聊天统计')}
        </Btn>
      </div>}
      {profile && <CharacterLorebooks profile={profile} onPrimary={onPrimary} onExtras={onExtras} />}
      <div class="rbt-char-more-group rbt-char-file-group">
        <h3>{t('文件')}</h3>
        <div class="rbt-char-hero-actions">
          <Btn disabled={disabled || busy} onClick={() => { void run(() => exportCharacters([item], 'png')); }}>
            <i class="fa-solid fa-file-export" aria-hidden="true" /> {t('导出 PNG')}
          </Btn>
          <Btn disabled={disabled || busy} onClick={() => { void run(() => exportCharacters([item], 'json')); }}>
            <i class="fa-solid fa-file-export" aria-hidden="true" /> {t('导出 JSON')}
          </Btn>
          <Btn kind="danger" disabled={disabled || busy} onClick={() => { void run(() => deleteCharacters([item])); }}>
            <i class="fa-solid fa-trash" aria-hidden="true" /> {t('删除')}
          </Btn>
        </div>
      </div>
    </div>
  </details>;
}