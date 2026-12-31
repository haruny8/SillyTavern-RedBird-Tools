/**
 * 首页：角色画廊。图片是视觉中心——竖版大卡片，立绘铺满，底部用图片自己的颜色渐变 + 模糊托住名字。
 * 左栏只放最近的聊天；挑角色、新建 / 导入都在这里。
 */
import { sharpImage, sharpNow, sharpRev } from './sharpImg';
import type { ComponentChildren, ComponentType, JSX } from 'preact';
import { t } from '../i18n/i18n';
import { matchSearch } from '../core/text';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { openCardUpdate, openImport } from '../ui/ImportDialog';
import { Menu } from '../ui/Menu';
import { Empty, ManageBar, ManageBtn, pickState, useBatch } from '../ui/common';
import { createHomeSync, type HomePreferences } from '../st/homePreferences';
import { mark } from '../st/perf';
import { ctx } from '../st/st';
import { openDrawer } from './drawers';
import { openRecentChat, recentChats, recentFailed, recentLoading, prettyChatName, type RecentChat } from './recent';
import { apiOnline, compact } from './Shell';
import { Popup } from '../ui/pages/setupParts';
import {
  allTags,
  charsTick,
  createCharacter,
  createGroup,
  deleteCharacters,
  duplicateCharacter,
  editCharacter,
  exportCharacters,
  setFavorite,
  listCharacters,
  openCharacter,
  openSaves,
  createTag,
  setTagOn,
  openTagManager,
  tagState,
  sortCharacters,
  toggleFavorite,
  lastChatCompactText,
  lastChatDetailText,
  lastChatRelativeText,
  type CharItem,
  type CharSort,
} from './characters';
import { Btn } from '../ui/Btn';
import { SearchBox, TextInput } from '../ui/Field';
import { hideHomeFloaters } from './homeFloaters';

const SORT_KEY = 'rbt-shell-char-sort';
/** 首页怎么排：大图（默认）或列表（一屏看到更多卡，找卡快）。两种用同一个卡片，只是样式不同（shell.css「列表」） */
const VIEW_KEY = 'rbt-shell-char-view';
type HomeView = 'grid' | 'list';
const HOME_BG_KEY = 'rbt-shell-home-background';
type HomePalette = { cardBorder: string; pinnedBorder: string; portraitFade: string; actionStart: string; actionEnd: string; actionText: string; button: string; buttonBorder: string; pinned: string; moreDots: string; title: string; meta: string; preview: string; homeTitleStart: string; homeTitleEnd: string };
const DEFAULT_HOME_PALETTE: HomePalette = {
  cardBorder: '#4a3858', pinnedBorder: '#e3a3ba', portraitFade: '#160e20',
  actionStart: '#f2b4cb', actionEnd: '#c9a2f0', actionText: '#23101f', button: '#2a2038', buttonBorder: '#5a4468',
  pinned: '#f2b4cb', moreDots: '#ffd7e5', title: '#ffd7e5', meta: '#cdb4ff', preview: '#e4d9ee', homeTitleStart: '#f2b4cb', homeTitleEnd: '#c9a2f0',
};
const HOME_PALETTE_FIELDS: { key: keyof HomePalette; label: string }[] = [
  { key: 'cardBorder', label: '卡片边框' }, { key: 'pinnedBorder', label: '置顶卡片边框' },
  { key: 'pinned', label: '置顶标记底色' }, { key: 'moreDots', label: '更多按钮颜色' },
  { key: 'portraitFade', label: '立绘底部渐隐颜色' }, { key: 'title', label: '标题文字' },
  { key: 'meta', label: '时间和消息数' }, { key: 'preview', label: '聊天预览' },
  { key: 'homeTitleStart', label: '首页标题渐变（起点）' }, { key: 'homeTitleEnd', label: '首页标题渐变（终点）' },
  { key: 'button', label: '普通按钮底色' }, { key: 'buttonBorder', label: '普通按钮边框' },
  { key: 'actionStart', label: '强调渐变（起点）' }, { key: 'actionEnd', label: '强调渐变（终点）' },
  { key: 'actionText', label: '强调文字' },
];
type HomeBackground = { mode: 'theme' | 'solid' | 'image'; color: string; image: string; dim: number; blur: number; cardColor: string; cardOpacity: number; palette: HomePalette };
type HomeBackgroundPatch = Partial<Omit<HomeBackground, 'palette'>> & { palette?: Partial<HomePalette> };
const DEFAULT_HOME_BG: HomeBackground = { mode: 'theme', color: '#171522', image: '', dim: 0, blur: 0, cardColor: '', cardOpacity: 92, palette: DEFAULT_HOME_PALETTE };
type PickerElement = HTMLElement & { opened: boolean };
type PickerProps = JSX.HTMLAttributes<PickerElement> & {
  color: string;
  'popup-position'?: 'left' | 'right';
  'button-width'?: string;
  'button-height'?: string;
  'button-padding'?: string;
};
const ToolcoolColorPicker = 'toolcool-color-picker' as unknown as ComponentType<PickerProps>;

function HomePickerSwatch({ color, label, popupPosition = 'left', onChange, onOpen, buttonSize = '32px' }: {
  color: string;
  label: string;
  popupPosition?: 'left' | 'right';
  onChange: (color: string) => void;
  onOpen?: () => void;
  buttonSize?: string;
}) {
  const pickerRef = useRef<PickerElement>(null);
  const portalRef = useRef<HTMLElement | null>(null);
  const stopTrackingRef = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    pickerRef.current?.setAttribute('color', color);
  }, [color]);
  useEffect(() => () => {
    stopTrackingRef.current?.();
    portalRef.current?.remove();
  }, []);
  useEffect(() => {
    const picker = pickerRef.current;
    if (!picker) return;
    const changed = (event: Event) => {
      const hex = (event as CustomEvent<{ hex?: string }>).detail?.hex;
      if (/^#[\da-f]{6}$/i.test(hex ?? '')) onChange(hex!.toUpperCase());
    };
    picker.addEventListener('change', changed);
    return () => picker.removeEventListener('change', changed);
  }, [onChange]);
  const keepPopupVisible = () => {
    window.setTimeout(() => {
      const picker = pickerRef.current;
      if (!picker) return;
      if (!picker.opened) {
        portalRef.current?.remove();
        portalRef.current = null;
        stopTrackingRef.current?.();
        stopTrackingRef.current = undefined;
        picker.style.removeProperty('position');
        picker.style.removeProperty('z-index');
        return;
      }
      onOpen?.();
      const panel = picker.closest<HTMLElement>('.rbt-home-bg-popover');
      const popupHost = picker.shadowRoot?.querySelector<HTMLElement>('toolcool-color-picker-popup');
      if (!panel || !popupHost) return;
      if (!popupHost.shadowRoot?.querySelector<HTMLElement>('.popup')) return;
      const EyeDropperApi = (window as Window & {
        EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> };
      }).EyeDropper;
      if (portalRef.current !== popupHost) {
        portalRef.current?.remove();
        portalRef.current = popupHost;
        for (const variable of ['--tool-cool-color-picker-popup-bg', '--tool-cool-color-picker-popup-border-color', '--tool-cool-color-picker-popup-width', '--tool-cool-color-picker-field-border-color', '--tool-cool-color-picker-field-label-color']) {
          const value = getComputedStyle(picker).getPropertyValue(variable);
          if (value) popupHost.style.setProperty(variable, value);
        }
        document.body.append(popupHost);
        const popup = popupHost.shadowRoot?.querySelector<HTMLElement>('.popup');
        if (EyeDropperApi && !window.matchMedia('(pointer: coarse)').matches && popup && !popup.querySelector('.rbt-home-eyedropper')) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'rbt-home-eyedropper';
          button.textContent = t('从屏幕取色');
          button.style.cssText = 'display:block;width:100%;min-height:30px;margin-top:6px;border:1px solid var(--tool-cool-color-picker-popup-border-color,#888);border-radius:4px;background:var(--tool-cool-color-picker-popup-bg,#fff);color:inherit;font:inherit;cursor:pointer;';
          button.addEventListener('click', () => {
            void new EyeDropperApi().open()
              .then(({ sRGBHex }) => picker.setAttribute('color', sRGBHex))
              .catch(() => {});
          });
          popup.append(button);
        }
        const closeOutside = (event: MouseEvent) => {
          const target = event.target as Node;
          if (picker.contains(target) || popupHost.contains(target)) return;
          picker.opened = false;
          popupHost.remove();
          portalRef.current = null;
          stopTrackingRef.current?.();
          stopTrackingRef.current = undefined;
        };
        const closeEscape = (event: KeyboardEvent) => {
          if (event.key !== 'Escape') return;
          picker.opened = false;
          popupHost.remove();
          portalRef.current = null;
          stopTrackingRef.current?.();
          stopTrackingRef.current = undefined;
        };
        const place = () => {
          if (portalRef.current !== popupHost || !picker.opened || !picker.isConnected) return;
          const popup = popupHost.shadowRoot?.querySelector<HTMLElement>('.popup');
          if (!popup) return;
          const viewport = window.visualViewport;
          const viewportLeft = viewport?.offsetLeft ?? 0;
          const viewportTop = viewport?.offsetTop ?? 0;
          const panelRect = panel.getBoundingClientRect();
          const anchor = picker.getBoundingClientRect();
          const minLeft = Math.max(panelRect.left + panel.clientLeft + 8, viewportLeft + 8);
          const maxRight = Math.min(panelRect.right - panel.clientLeft - 8, viewportLeft + (viewport?.width ?? window.innerWidth) - 8);
          const minTop = Math.max(panelRect.top + panel.clientTop + 8, viewportTop + 8);
          const maxBottom = Math.min(panelRect.bottom - panel.clientTop - 8, viewportTop + (viewport?.height ?? window.innerHeight) - 8);
          const popupWidth = Math.min(232, maxRight - minLeft);
          if (popupWidth <= 0) return;
          popupHost.style.setProperty('position', 'fixed', 'important');
          popupHost.style.setProperty('display', 'block', 'important');
          popupHost.style.setProperty('z-index', '9999', 'important');
          popupHost.style.setProperty('right', 'auto', 'important');
          popup.style.setProperty('position', 'relative', 'important');
          popup.style.setProperty('top', '0', 'important');
          popup.style.setProperty('left', '0', 'important');
          popup.style.setProperty('right', 'auto', 'important');
          popup.style.setProperty('box-sizing', 'content-box', 'important');
          popup.style.setProperty('width', '214px', 'important');
          popup.style.setProperty('max-height', 'none', 'important');
          popup.style.setProperty('overflow', 'visible', 'important');
          popup.style.setProperty('z-index', '9999', 'important');
          const naturalWidth = popup.offsetWidth;
          const naturalHeight = popup.offsetHeight;
          const availableHeight = Math.max(1, maxBottom - minTop);
          const scaleX = Math.min(1, popupWidth / naturalWidth);
          const scaleY = Math.min(1, availableHeight / naturalHeight);
          const renderedWidth = naturalWidth * scaleX;
          const popupHeight = naturalHeight * scaleY;
          popupHost.style.setProperty('width', `${naturalWidth}px`, 'important');
          popupHost.style.setProperty('height', `${naturalHeight}px`, 'important');
          popupHost.style.setProperty('transform-origin', 'top left', 'important');
          popupHost.style.setProperty('transform', `scale(${scaleX}, ${scaleY})`, 'important');
          const preferredLeft = anchor.left + anchor.width / 2 > (minLeft + maxRight) / 2 ? anchor.right - renderedWidth : anchor.left;
          const left = Math.max(minLeft, Math.min(preferredLeft, maxRight - renderedWidth));
          const below = anchor.bottom;
          const above = anchor.top - popupHeight;
          const top = below + popupHeight <= maxBottom ? below
            : above >= minTop ? above
              : Math.max(minTop, Math.min(below, maxBottom - popupHeight));
          popupHost.style.setProperty('left', `${left}px`, 'important');
          popupHost.style.setProperty('top', `${top}px`, 'important');
        };
        const viewportEvents = window.visualViewport;
        stopTrackingRef.current = () => {
          document.removeEventListener('mousedown', closeOutside, true);
          document.removeEventListener('keydown', closeEscape, true);
          panel.removeEventListener('scroll', place);
          window.removeEventListener('resize', place);
          viewportEvents?.removeEventListener('resize', place);
          viewportEvents?.removeEventListener('scroll', place);
        };
        document.addEventListener('mousedown', closeOutside, true);
        document.addEventListener('keydown', closeEscape, true);
        panel.addEventListener('scroll', place, { passive: true });
        window.addEventListener('resize', place);
        viewportEvents?.addEventListener('resize', place);
        viewportEvents?.addEventListener('scroll', place);
        place();
      }
    }, 0);
  };
  return <ToolcoolColorPicker
    ref={pickerRef}
    color={color}
    aria-label={label}
    title={label}
    class="rbt-home-color-picker"
    popup-position={popupPosition}
    button-width={buttonSize}
    button-height={buttonSize}
    button-padding="3px"
    onClick={keepPopupVisible}
  />;
}

function readHomePalette(value: unknown): HomePalette {
  const stored = value && typeof value === 'object' ? value as Partial<HomePalette> : {};
  return Object.fromEntries(HOME_PALETTE_FIELDS.map(({ key }) => [
    key, /^#[\da-f]{6}$/i.test(stored[key] ?? '') ? stored[key] : DEFAULT_HOME_PALETTE[key],
  ])) as HomePalette;
}

function readHomeBackground(value: unknown): HomeBackground {
  if (!value || typeof value !== 'object') return DEFAULT_HOME_BG;
  const stored = value as Partial<HomeBackground>;
  return {
    mode: stored.mode === 'solid' || stored.mode === 'image' ? stored.mode : 'theme',
    color: /^#[\da-f]{6}$/i.test(stored.color ?? '') ? stored.color! : DEFAULT_HOME_BG.color,
    image: typeof stored.image === 'string' ? stored.image : '',
    dim: Math.max(0, Math.min(80, Number(stored.dim) || 0)),
    blur: Math.max(0, Math.min(24, Number(stored.blur) || 0)),
    cardColor: /^#[\da-f]{6}$/i.test(stored.cardColor ?? '') ? stored.cardColor! : '',
    cardOpacity: Math.max(0, Math.min(100, Number.isFinite(Number(stored.cardOpacity)) ? Number(stored.cardOpacity) : DEFAULT_HOME_BG.cardOpacity)),
    palette: readHomePalette(stored.palette),
  };
}

function readLegacyHomePreferences(): HomePreferences {
  const preferences: HomePreferences = {};
  try {
    const sort = localStorage.getItem(SORT_KEY);
    const view = localStorage.getItem(VIEW_KEY);
    const background = localStorage.getItem(HOME_BG_KEY);
    if (sort) preferences.sort = sort;
    if (view) preferences.view = view;
    if (background) preferences.background = readHomeBackground(JSON.parse(background));
  } catch { /* browser storage may be unavailable */ }
  return preferences;
}

async function compressHomeImage(file: File): Promise<string> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 2200 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
  if (!blob) throw new Error('Image could not be processed');
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// -------------------------------------------------------------- bits ---

/**
 * 卡片用哪张图：先用酒馆的缩略图（很小，马上出来），卡片出现在屏幕上后，换成存在浏览器里的清晰图（见 sharpImg.ts）。
 * 群组没有原图，一直用缩略图。
 */
function useCardImage(it: CharItem): { src: string; ref: (el: HTMLElement | null) => void } {
  const avatar = it.kind === 'character' ? it.key.slice(2) : '';
  const rev = sharpRev(avatar);
  const [src, setSrc] = useState(() => (avatar && sharpNow(avatar)) || it.thumb);
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setSrc((avatar && sharpNow(avatar)) || it.thumb);
    if (!avatar || !el || sharpNow(avatar)) return;
    let alive = true;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      void sharpImage(avatar, it.thumb).then((url) => {
        if (!url || !alive) return;
        // 先在后台解码好再换，换的时候不闪
        const img = new Image();
        img.src = url;
        img.decode().catch(() => undefined).then(() => { if (alive) setSrc(url); });
      });
    }, { rootMargin: '200px' });
    io.observe(el);
    return () => { alive = false; io.disconnect(); };
  }, [avatar, it.thumb, el, rev]);
  return { src, ref: setEl };
}

/** 「＋ 新建」：新建角色、新建群组收在一个次要按钮里。 */
function NewMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { const t = e.target as Node; if (!ref.current?.contains(t) && !menuRef.current?.contains(t)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc); };
  }, [open]);
  const run = (fn: () => void) => () => { setOpen(false); fn(); };
  return (
    <div class="rbt-home-new" ref={ref}>
      <button type="button" class={'rbt-home-btn rbt-home-new-action' + (open ? ' active' : '')} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <i class="fa-solid fa-plus" /> {t('新建')} <i class="fa-solid fa-chevron-down rbt-home-new-chev" />
      </button>
      {open && (
        <Menu title={t('新建')} cls="rbt-home-newmenu" menuRef={menuRef} onClose={() => setOpen(false)}>
          <button type="button" role="menuitem" onClick={run(createCharacter)}><i class="fa-solid fa-user-plus fa-fw" /> {t('新建角色')}</button>
          <button type="button" role="menuitem" onClick={run(createGroup)}><i class="fa-solid fa-users fa-fw" /> {t('新建群组')}</button>
        </Menu>
      )}
    </div>
  );
}

function HomeOverflowMenu({ children }: { children: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { const target = e.target as Node; if (!ref.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div class="rbt-home-overflow" ref={ref} onClick={(e) => { if ((e.target as HTMLElement).closest('[role="menuitem"]')) setOpen(false); }}>
      <button type="button" class="rbt-home-overflow-trigger" title={t('更多')} aria-label={t('更多')} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <i class="fa-solid fa-ellipsis" aria-hidden="true" />
      </button>
      {open && <Menu title={t('更多')} cls="rbt-home-overflow-menu" menuRef={menuRef} onClose={() => setOpen(false)} mobilePopover>{children}</Menu>}
    </div>
  );
}

/** 「⋯」菜单：卡片上唯一的按钮，电脑和手机一样（置顶、编辑、更新、所有存档、导出、复制、删除）。 */
function CardMenu({ it, anchor, onClose }: { it: CharItem; anchor: HTMLElement | null; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc); };
  }, []);
  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu || !anchor) return;
    const button = anchor.getBoundingClientRect();
    const size = menu.getBoundingClientRect();
    const viewport = window.visualViewport;
    const leftEdge = viewport?.offsetLeft ?? 0;
    const topEdge = viewport?.offsetTop ?? 0;
    const rightEdge = leftEdge + (viewport?.width ?? window.innerWidth);
    const bottomEdge = topEdge + (viewport?.height ?? window.innerHeight);
    const left = Math.max(leftEdge + 8, Math.min(button.right - size.width, rightEdge - size.width - 8));
    const below = button.bottom + 4;
    const above = button.top - size.height - 4;
    const top = below + size.height <= bottomEdge - 8 || above < topEdge + 8
      ? Math.max(topEdge + 8, Math.min(below, bottomEdge - size.height - 8))
      : above;
    menu.style.position = 'fixed';
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    menu.style.right = 'auto';
    menu.style.bottom = 'auto';
    const placed = menu.getBoundingClientRect();
    if (Math.abs(placed.left - left) > 1) menu.style.left = `${parseFloat(menu.style.left) + left - placed.left}px`;
    if (Math.abs(placed.top - top) > 1) menu.style.top = `${parseFloat(menu.style.top) + top - placed.top}px`;
  }, [anchor, onClose]);
  const run = (fn: () => unknown) => () => { onClose(); void fn(); };
  if (it.kind === 'group') return (
    <Menu title={it.name} cls="rbt-hcard-menu" menuRef={ref} onClose={onClose} mobilePopover>
      <button type="button" role="menuitem" onClick={run(() => editCharacter(it))}><i class="fa-solid fa-pen fa-fw" aria-hidden="true" /> {t('编辑群组')}</button>
    </Menu>
  );
  return (
    <Menu title={it.name} cls="rbt-hcard-menu" menuRef={ref} onClose={onClose} mobilePopover>
      <button type="button" role="menuitem" onClick={run(() => toggleFavorite(it))}><i class="fa-solid fa-thumbtack fa-fw" /> {it.fav ? t('取消置顶') : t('置顶')}</button>
      <button type="button" role="menuitem" onClick={run(() => editCharacter(it))}><i class="fa-solid fa-address-card fa-fw" /> {t('编辑角色')}</button>
      <button type="button" role="menuitem" onClick={run(() => openCardUpdate(it))}><i class="fa-solid fa-arrows-rotate fa-fw" /> {t('更新角色卡')}</button>
      <button type="button" role="menuitem" onClick={run(() => openSaves(it))}><i class="fa-solid fa-clock-rotate-left fa-fw" /> {t('所有存档')}</button>
      <button type="button" role="menuitem" onClick={run(() => exportCharacters([it], 'png'))}><i class="fa-solid fa-file-image fa-fw" /> {t('导出 PNG')}</button>
      <button type="button" role="menuitem" onClick={run(() => exportCharacters([it], 'json'))}><i class="fa-solid fa-file-code fa-fw" /> {t('导出 JSON')}</button>
      <button type="button" role="menuitem" onClick={run(() => duplicateCharacter(it))}><i class="fa-solid fa-clone fa-fw" /> {t('复制一份')}</button>
      <button type="button" role="menuitem" class="danger" onClick={run(() => deleteCharacters([it]))}><i class="fa-solid fa-trash-can fa-fw" /> {t('删除')}</button>
    </Menu>
  );
}

function Card({ it, chat, list, managing, selected, onSelect }: { it: CharItem; chat?: RecentChat; list?: boolean; managing?: boolean; selected?: boolean; onSelect?: (it: CharItem) => void }) {
  const { src, ref: imgRef } = useCardImage(it);
  const [broken, setBroken] = useState(false);
  const [menu, setMenu] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const selectable = it.kind === 'character';
  const cls = 'rbt-hcard' + (it.fav && !list ? ' pinned' : '') + (managing ? ' managing' : '') + (selected ? ' selected' : '') + (managing && !selectable ? ' disabled' : '') + (menu ? ' menu-open' : '');
  const open = () => {
    if (managing) {
      if (selectable) onSelect?.(it);
    } else if (!list && chat) {
      void openRecentChat(chat);
    } else {
      void openCharacter(it);
    }
  };
  return (
    <article class={cls}>
      <button
        type="button" class="rbt-hcard-hit"
        title={managing ? (selectable ? (selected ? t('取消选择') : t('选择')) : t('群组不能在这里管理')) : t('和「{name}」聊天', { name: it.name })}
        aria-pressed={managing ? !!selected : undefined}
        onClick={open}
      >
        <span class="rbt-hcard-visual">
          {!broken
            ? <img ref={imgRef} class="rbt-hcard-img" src={src} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} />
            : <img class="rbt-hcard-img" src={it.thumb} alt="" loading="lazy" decoding="async" />}
          {!list && it.fav && <span class="rbt-hcard-pinned"><i class="fa-solid fa-thumbtack" aria-hidden="true" /> {t('已置顶')}</span>}
          {!list && <span class="rbt-hcard-art-title">
            <span class="rbt-hcard-title-name">{it.name}{it.kind === 'group' && <small class="rbt-hcard-aux">{t('群组')}</small>}</span>
            {chat?.storyPreview && <span class="rbt-hcard-preview">{chat.storyPreview}</span>}
            <span class="rbt-hcard-grid-meta">
              <span>{lastChatRelativeText(chat?.time ?? 0)}</span>
              <span>{t('{n} 条消息', { n: chat?.messages ?? 0 })}</span>
            </span>
          </span>}
          {it.problems.length > 0 && <span class="rbt-hcard-warning" title={it.problems.join(t('、'))}><i class="fa-solid fa-triangle-exclamation" /> {it.problems.length}</span>}
        </span>
        {list && <span class="rbt-hcard-content">
          <span class="rbt-hcard-title"><span class="rbt-hcard-title-name">{it.fav && <i class="fa-solid fa-thumbtack rbt-hcard-namefav" aria-label={t('已置顶')} />}{it.name}{it.kind === 'group' && <small class="rbt-hcard-aux">{t('群组')}</small>}</span>{chat && <small class="rbt-hcard-compact-time">{lastChatCompactText(chat.time)}</small>}</span>
          {chat && <>
            <span class="rbt-hcard-preview">{chat.storyPreview}</span>
            <span class="rbt-hcard-chatname">{prettyChatName(chat.chatId, it.name)}</span>
          </>}
        </span>}
      </button>
      {managing ? (
        selectable && <span class="rbt-hcard-check" aria-hidden="true">{selected && <i class="fa-solid fa-check" />}</span>
      ) : (
        <span class="rbt-hcard-acts">
          {list && chat && <span class="rbt-hcard-chatmeta"><span>{t('{n} 条消息', { n: chat.messages })}</span><span>{lastChatDetailText(chat.time)}</span></span>}
          {list && it.kind === 'group' && <button type="button" class="rbt-hcard-act rbt-hcard-act-edit" title={t('编辑群组')} onClick={() => { void editCharacter(it); }}>
            <i class="fa-solid fa-pen" />
          </button>}
          {(!list || it.kind === 'character') && <button type="button" class="rbt-hcard-act rbt-hcard-act-more rbt-hcard-grid-more" title={list ? t('置顶、编辑、更新、所有存档、导出、复制、删除') : t('更多')} aria-label={list ? undefined : t('更多')} aria-haspopup="menu" aria-expanded={menu} onClick={(e) => { setMenuAnchor(e.currentTarget as HTMLElement); setMenu(!menu); }}><i class="fa-solid fa-ellipsis" aria-hidden="true" /></button>}
        </span>
      )}
      {menu && !managing && <CardMenu it={it} anchor={menuAnchor} onClose={() => setMenu(false)} />}
    </article>
  );
}

function HomeBackgroundSettings({ value, onChange: update, onSave, onRevert, onRevertCardColor }: { value: HomeBackground; onChange: (patch: HomeBackgroundPatch) => void; onSave: () => void; onRevert: () => void; onRevertCardColor: () => void }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const [selectedPalette, setSelectedPalette] = useState<keyof HomePalette>('cardBorder');
  const fileRef = useRef<HTMLInputElement>(null);
  const updatePalette = (key: keyof HomePalette, color: string) => update({ palette: { [key]: color } });
  return <div class="rbt-home-bg-settings">
    <button type="button" class="rbt-home-btn rbt-home-bg-toggle" aria-label={t('首页设置')} aria-expanded={open} title={t('首页设置')} onClick={() => setOpen(!open)}><i class="fa-solid fa-sliders" /> {t('首页设置')}</button>
    {open && <section class="rbt-home-bg-popover" aria-label={t('首页设置')}>
      <label>{t('背景样式')}<select value={value.mode} onChange={(e) => update({ mode: (e.currentTarget as HTMLSelectElement).value as HomeBackground['mode'] })}>
        <option value="theme">{t('跟随主题')}</option><option value="solid">{t('纯色')}</option><option value="image">{t('自定义图片')}</option>
      </select></label>
      {value.mode === 'solid' && <label>{t('背景颜色')}<HomePickerSwatch color={value.color} label={t('背景颜色')} popupPosition="right" buttonSize="40px" onChange={(color) => update({ color })} /></label>}
      {value.mode === 'image' && <div class="rbt-home-bg-file">
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={async (e) => {
          const file = (e.currentTarget as HTMLInputElement).files?.[0];
          if (!file) return;
          try { update({ image: await compressHomeImage(file) }); setError(false); }
          catch { setError(true); }
        }} />
        <button type="button" class="rbt-home-btn" onClick={() => fileRef.current?.click()}><i class="fa-regular fa-image" /> {value.image ? t('更换图片') : t('选择图片')}</button>
        {value.image && <button type="button" class="rbt-home-bg-clear" title={t('移除图片')} onClick={() => update({ image: '' })}><i class="fa-solid fa-xmark" /></button>}
        {error && <small>{t('图片无法保存，请选择较小的图片。')}</small>}
      </div>}
      <label>{t('变暗')} <span>{value.dim}%</span><input type="range" min="0" max="80" value={value.dim} onInput={(e) => update({ dim: Number((e.currentTarget as HTMLInputElement).value) })} /></label>
      <label>{t('模糊')} <span>{value.blur}px</span><input type="range" min="0" max="24" value={value.blur} onInput={(e) => update({ blur: Number((e.currentTarget as HTMLInputElement).value) })} /></label>
      <label>{t('列表底色')}<span class="rbt-home-card-color"><HomePickerSwatch color={value.cardColor || '#171522'} label={t('列表底色')} popupPosition="right" buttonSize="32px" onChange={(color) => update({ cardColor: color })} /><button type="button" title={t('还原到上次保存的颜色')} aria-label={t('跟随主题')} onClick={onRevertCardColor}><i class="fa-solid fa-rotate-left" /></button></span></label>
      <label>{t('列表底色不透明度')} <span>{value.cardOpacity}%</span><input type="range" min="0" max="100" value={value.cardOpacity} onInput={(e) => update({ cardOpacity: Number((e.currentTarget as HTMLInputElement).value) })} /></label>
      <details class="rbt-home-palette-details">
        <summary>{t('首页配色')}</summary>
        <div class="rbt-home-palette-grid">
          {HOME_PALETTE_FIELDS.map(({ key, label }, index) => <div class={`rbt-home-palette-swatch${selectedPalette === key ? ' selected' : ''}`} key={key}>
            <button type="button" class="rbt-home-palette-name" aria-pressed={selectedPalette === key} onClick={() => setSelectedPalette(key)}>{t(label)}</button>
            <HomePickerSwatch color={value.palette[key]} label={t(label)} popupPosition={index % 2 ? 'right' : 'left'} onOpen={() => setSelectedPalette(key)} onChange={(color) => {
              setSelectedPalette(key);
              updatePalette(key, color);
            }} />
          </div>)}
        </div>
      </details>
      <div class="rbt-home-settings-actions">
        <button type="button" class="rbt-home-settings-save" onClick={onSave}><i class="fa-solid fa-floppy-disk" aria-hidden="true" /> {t('保存首页设置')}</button>
        <button type="button" class="rbt-home-palette-reset" onClick={onRevert}>
          <i class="fa-solid fa-rotate-left" aria-hidden="true" /> {t('还原首页配色')}
        </button>
      </div>
    </section>}
  </div>;
}

/** 「标签」：给选中的卡一起加、减标签。每个标签前的勾选框：全都有 / 有的有 / 都没有，点一下全加或全去掉。 */
function TagMenu({ picked, onClose }: { picked: CharItem[]; onClose: () => void }) {
  void charsTick.value;
  const ref = useRef<HTMLDivElement>(null);
  const [name, setName] = useState('');
  useEffect(() => {
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('.rbt-tag-anchor')) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc); };
  }, []);
  const all = [...(ctx().tags ?? [])].sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh-Hans-CN'));
  const add = async () => {
    const id = await createTag(name);
    if (id) { await setTagOn(picked, id, true); setName(''); }
  };
  return (
    <Menu title={t('给 {n} 张卡加减标签', { n: picked.length })} cls="rbt-tag-menu" menuRef={ref} onClose={onClose} closeLabel={t('完成')}>
      <div class="rbt-tag-new">
        <TextInput  placeholder={t('新标签')} value={name} onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === 'Enter') void add(); }} />
        <Btn small disabled={!name.trim()} onClick={() => { void add(); }}>{t('添加')}</Btn>
      </div>
      <div class="rbt-tag-list">
        {all.map((t) => {
          const st = tagState(picked, t.id);
          return (
            <button key={t.id} type="button" role="menuitemcheckbox" aria-checked={st === 'all' ? 'true' : st === 'some' ? 'mixed' : 'false'} class={`rbt-tag-row ${st}`} onClick={() => { void setTagOn(picked, t.id, st !== 'all'); }}>
              <i class={`fa-solid ${st === 'all' ? 'fa-square-check' : st === 'some' ? 'fa-square-minus' : 'fa-square'} fa-fw rbt-tag-box`} />
              <span>{t.name}</span>
            </button>
          );
        })}
        {!all.length && <small class="rbt-muted">{t('还没有标签，在上面输入一个。')}</small>}
      </div>
      {/* 标签本身的改名、改颜色、删除：用酒馆自带的窗口 */}
      <button type="button" class="rbt-tag-row rbt-tag-manage" onClick={() => { onClose(); openTagManager(); }}>
        <i class="fa-solid fa-pen fa-fw rbt-tag-box" aria-hidden="true" /><span>{t('编辑或删除标签')}</span><i class="fa-solid fa-chevron-right rbt-menu-next" aria-hidden="true" />
      </button>
    </Menu>
  );
}

/** 管理模式底部的操作条（和全局工具箱同一个组件） */
function HomeManageBar({ picked, total, onAll, onDone }: { picked: CharItem[]; total: number; onAll: () => void; onDone: () => void }) {
  const n = picked.length;
  const allFav = n > 0 && picked.every((x) => x.fav);
  const [tagsOpen, setTagsOpen] = useState(false);
  return (
    <ManageBar label={t('批量管理')} all={{ state: pickState(n, total), disabled: !total, onClick: onAll }} onExit={onDone}>
      <ManageBtn icon="fa-thumbtack" disabled={!n} onClick={() => { void setFavorite(picked, !allFav); }}>{allFav ? t('取消置顶') : t('置顶')}</ManageBtn>
      <span class="rbt-tag-anchor">
        <ManageBtn icon="fa-tags" disabled={!n} pressed={tagsOpen} onClick={() => setTagsOpen(!tagsOpen)}>{t('标签')}</ManageBtn>
        {tagsOpen && n > 0 && <TagMenu picked={picked} onClose={() => setTagsOpen(false)} />}
      </span>
      <ManageBtn icon="fa-download" disabled={!n} onClick={() => { void exportCharacters(picked, 'png'); }}>{t('导出')}</ManageBtn>
      <ManageBtn icon="fa-trash-can" danger disabled={!n} onClick={() => { void deleteCharacters(picked).then((ok) => { if (ok) onDone(); }); }}>{n ? t('删除 ({n})', { n }) : t('删除')}</ManageBtn>
    </ManageBar>
  );
}

type Filter = 'all' | 'fav' | 'problem' | 'group' | `tag:${string}`;

const SORT_TEXT: Record<CharSort, string> = { recent: t('最近聊过'), chats: t('聊得最多'), name: t('名称'), added: t('最近添加') };

/**
 * 筛选、排序：一个按钮，点开是工具箱自己的选择菜单（电脑上在按钮下面，手机上从底部弹出）。
 * 不用浏览器自带的下拉框：有的手机浏览器（比如火狐）把选项贴在按钮下面、和按钮一样窄，标签名被截断。
 */
export function IconPicker({ icon, label, title, name, value, options, onChange, active, dot, placeholder }: { icon: string; label: string; title: string; name: string; value: string; options: { value: string; text: string; group?: string }[]; onChange: (v: string) => void; active?: boolean; dot?: boolean; placeholder?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Popup title={name} placeholder={placeholder} open={open} onClose={() => setOpen(false)} cls="rbt-home-pop"
      options={options.map((o) => ({ key: o.value || '-', title: o.text, group: o.group, selected: o.value === value, onPick: () => { setOpen(false); onChange(o.value); } }))}>
      <button type="button" class={'rbt-home-select rbt-home-picker' + (active ? ' active' : '')} title={title} aria-label={t('{name}：{value}', { name, value: label })} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
        {/* 有卡出问题时，「筛选」前面一个琥珀色小点，和卡片上的提醒同色 */}
        {dot && <span class="rbt-home-dot" aria-hidden="true" />}
        <i class={`fa-solid ${icon} fa-fw`} aria-hidden="true" />
        <span class="rbt-home-picker-text">{label}</span>
        <i class="fa-solid fa-chevron-down rbt-home-picker-chev" aria-hidden="true" />
      </button>
    </Popup>
  );
}

/** 这张卡在不在这个筛选里 */
function inFilter(f: Filter, it: CharItem): boolean {
  if (f === 'fav') return it.fav;
  if (f === 'group') return it.kind === 'group';
  if (f === 'problem') return it.problems.length > 0;
  if (f.startsWith('tag:')) return it.tags.some((x) => x.id === f.slice(4));
  return true;
}

// 进卡再退回首页时，回到原来的筛选和滚动位置。只记在内存里：刷新页面后从头开始
let keptFilter: Filter = 'all';
let keptScroll = 0;
/** 卡片一次画多少张，快滑到底再加这么多（见 useBatch）。回首页时按上次画到的数量画，才能回到原来的位置 */
const HOME_STEP = 60;
let keptCount = HOME_STEP;
let homeSync: ReturnType<typeof createHomeSync> | undefined;

export function HomeGallery() {
  void charsTick.value;
  void recentChats.value;
  const [q, setQ] = useState('');
  const [chosenFilter, setFilterState] = useState<Filter>(keptFilter);
  const setFilter = (v: Filter) => { keptFilter = v; setFilterState(v); setN(HOME_STEP); };
  const mainRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => { if (mainRef.current) mainRef.current.scrollTop = keptScroll; }, []);
  useEffect(() => hideHomeFloaters(), []);
  useEffect(() => { mark('首页画出来了'); return () => mark('首页撤掉'); }, []);
  const sync = homeSync ??= createHomeSync(readLegacyHomePreferences());
  const [preferences, setPreferences] = useState(sync.get);
  useEffect(() => {
    const unsubscribe = sync.subscribe(setPreferences);
    const refresh = () => { if (!document.hidden) void sync.refresh(); };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [sync]);
  const storedSort = preferences.sort;
  const sort = storedSort === 'name' || storedSort === 'added' || storedSort === 'chats' ? storedSort : 'recent';
  const view = preferences.view === 'list' ? 'list' : 'grid';
  const homeBackground = useMemo(() => readHomeBackground(preferences.background), [preferences.background]);
  const setSort = (value: CharSort) => { sync.preview({ sort: value }); setN(HOME_STEP); };
  const setView = (value: HomeView) => sync.preview({ view: value });
  const updateHomeBackground = (background: HomeBackgroundPatch) => sync.preview({ background });
  const [managing, setManaging] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  // 整理角色列表要把每张卡看一遍；搜索框每打一个字都会重画，所以只在角色数据变了时重算
  const chars = ctx().characters;
  const all = useMemo(() => listCharacters(), [charsTick.value, chars, chars?.length, ctx().groups?.length]);
  const latestChats = useMemo(() => {
    const latest = new Map<string, RecentChat>();
    for (const chat of recentChats.value) {
      const key = chat.group ? `g:${chat.group}` : `c:${chat.avatar}`;
      const previous = latest.get(key);
      if (!previous || chat.time > previous.time) latest.set(key, chat);
    }
    return latest;
  }, [recentChats.value]);
  const tags = useMemo(() => allTags(all), [all]);
  // 记住的筛选已经没有卡了（问题修好了、取消了置顶、删了标签）：菜单里也没有这一项了，当成「全部」
  const filter: Filter = all.some((it) => inFilter(chosenFilter, it)) ? chosenFilter : 'all';
  const query = q.trim().toLowerCase();
  const shown = sortCharacters(all.filter((it) => inFilter(filter, it) && matchSearch(q, it.name, it.note, ...it.tags.map((t) => t.name))), sort);
  // 换了搜索词、筛选或排序：从头画起
  const [n, setN, more] = useBatch(mainRef, shown.length, HOME_STEP, keptCount);
  keptCount = n;
  const nFav = all.filter((x) => x.fav).length;
  const nProblem = all.filter((x) => x.problems.length).length;
  const nGroup = all.filter((x) => x.kind === 'group').length;
  const filterText = filter === 'all' ? t('筛选') : filter === 'problem' ? t('有问题') : filter === 'fav' ? t('置顶@@状态') : filter === 'group' ? t('群组')
    : (tags.find((x) => 'tag:' + x.tag.id === filter)?.tag.name ?? t('筛选'));
  // 管理模式：只能选角色（群组不在这里管）；选中的里面被删掉 / 筛掉的不算
  const selectable = shown.filter((x) => x.kind === 'character');
  const pickedItems = selectable.filter((x) => picked.has(x.key));
  const toggle = (it: CharItem) => {
    const next = new Set(picked);
    if (next.has(it.key)) next.delete(it.key); else next.add(it.key);
    setPicked(next);
  };
  const toggleAll = () => setPicked(pickedItems.length === selectable.length ? new Set() : new Set(selectable.map((x) => x.key)));
  const stopManaging = () => { setManaging(false); setPicked(new Set()); };

  const phone = compact.value;
  const searchBox = <SearchBox class="rbt-home-search" placeholder={t('搜索角色、备注、标签')} value={q} onInput={(v) => { setQ(v); setN(HOME_STEP); }} />;
  const viewSwitch = <div class="rbt-home-view" role="group" aria-label={t('显示方式')}>
    <button type="button" class={view === 'grid' ? 'active' : ''} aria-pressed={view === 'grid'} title={t('大图')} aria-label={t('大图')} onClick={() => setView('grid')}><i class="fa-solid fa-table-cells-large" /></button>
    <button type="button" class={view === 'list' ? 'active' : ''} aria-pressed={view === 'list'} title={t('列表')} aria-label={t('列表')} onClick={() => setView('list')}><i class="fa-solid fa-list" /></button>
  </div>;
  const filterPicker = <IconPicker icon="fa-filter" name={t('筛选')} label={filterText} title={t('只看有问题的、置顶的、群组，或带某个标签的角色')} active={filter !== 'all'} dot={nProblem > 0 && filter !== 'problem'}
    placeholder={t('搜标签名字')} value={filter} onChange={(v) => setFilter(v as Filter)}
    options={[
      { value: 'all', text: t('全部（{n}）', { n: all.length }) },
      ...(nProblem > 0 ? [{ value: 'problem', text: t('有问题（{n}）', { n: nProblem }) }] : []),
      ...(nFav > 0 ? [{ value: 'fav', text: t('置顶（{n}）', { n: nFav }) }] : []),
      ...(nGroup > 0 ? [{ value: 'group', text: t('群组（{n}）', { n: nGroup }) }] : []),
      ...tags.map(({ tag, count }) => ({ value: 'tag:' + tag.id, text: t('{name}（{n}）', { name: tag.name, n: count }), group: t('标签') })),
    ]} />;
  const sortPicker = <IconPicker icon="fa-arrow-down-wide-short" name={t('排序')} label={SORT_TEXT[sort]} title={t('排序方式')} value={sort} onChange={(v) => setSort(v as CharSort)}
    options={(Object.keys(SORT_TEXT) as CharSort[]).map((key) => ({ value: key, text: SORT_TEXT[key] }))} />;
  const manageAction = <button type="button" role={phone ? 'menuitem' : undefined} class={'rbt-home-select rbt-home-manage' + (managing ? ' active' : '')} aria-pressed={managing} title={t('多选：批量置顶、加减标签、导出、删除')} onClick={() => (managing ? stopManaging() : setManaging(true))}>
    <i class={`fa-solid ${managing ? 'fa-xmark' : 'fa-list-check'} fa-fw`} /> <span class="rbt-home-picker-text">{managing ? t('退出管理') : t('管理')}</span>
  </button>;
  const importAction = <button type="button" role={phone ? 'menuitem' : undefined} class="rbt-home-btn accent rbt-home-import" onClick={() => { void openImport(); }}><i class="fa-solid fa-file-import" /> {t('导入文件')}</button>;

  return (
    <main ref={mainRef} class="rbt-home-gallery" aria-label={t('角色')} data-home-bg={homeBackground.mode} style={{
      '--home-dim': `${homeBackground.dim}%`,
      '--home-blur': `${homeBackground.blur}px`,
      '--home-solid': homeBackground.color,
      '--home-image': homeBackground.image ? `url("${homeBackground.image}")` : 'none',
      '--home-card-color': homeBackground.cardColor || 'var(--rbd-bg1)',
      '--home-card-opacity': `${homeBackground.cardOpacity}%`,
      '--rbt-home-final-card-border': homeBackground.palette.cardBorder,
      '--rbt-home-final-pinned-border': homeBackground.palette.pinnedBorder,
      '--rbt-home-final-action': `linear-gradient(135deg, ${homeBackground.palette.actionStart}, ${homeBackground.palette.actionEnd})`,
      '--rbt-home-final-title-gradient': `linear-gradient(90deg, ${homeBackground.palette.homeTitleStart}, ${homeBackground.palette.homeTitleEnd})`,
      '--rbt-home-final-action-text': homeBackground.palette.actionText,
      '--rbt-home-final-button': homeBackground.palette.button,
      '--rbt-home-final-button-border': homeBackground.palette.buttonBorder,
      '--rbt-home-final-pinned': homeBackground.palette.pinned,
      '--rbt-home-final-more-dots': homeBackground.palette.moreDots,
      '--rbt-home-final-title': homeBackground.palette.title,
      '--rbt-home-final-meta': homeBackground.palette.meta,
      '--rbt-home-final-preview': homeBackground.palette.preview,
      '--rbt-home-portrait-fade-color': homeBackground.palette.portraitFade.toLowerCase() === DEFAULT_HOME_PALETTE.portraitFade
        ? undefined
        : homeBackground.palette.portraitFade,
    }} data-lint-spacing="ok" onScroll={(e) => { keptScroll = e.currentTarget.scrollTop; }}>
      <div class="rbt-home-bg-layer" aria-hidden="true" />
      <div class="rbt-home-inner">
      <header class="rbt-home-head">
        <div class="rbt-home-title-row">
          <h1><span class="rbt-home-title-text">{t('角色')}</span> <small>{all.length}</small></h1>
          {!managing && <div class="rbt-home-actions">
            <HomeBackgroundSettings value={homeBackground} onChange={updateHomeBackground} onSave={sync.savePreview} onRevert={sync.revertBackgroundPalette} onRevertCardColor={sync.revertBackgroundCardColor} />
            {!phone && importAction}
            <NewMenu />
          </div>}
        </div>
        {!managing && (phone ? (
          <div class="rbt-home-toolbar phone">
            <div class="rbt-home-phone-search">{searchBox}{filterPicker}</div>
            <div class="rbt-home-phone-controls">{sortPicker}{viewSwitch}<HomeOverflowMenu>{importAction}{manageAction}</HomeOverflowMenu></div>
          </div>
        ) : (
          <div class="rbt-home-toolbar desktop">{searchBox}{filterPicker}{sortPicker}{viewSwitch}{manageAction}</div>
        ))}
        {managing && <>
          <div class="rbt-home-toolbar managing-search">{searchBox}{viewSwitch}</div>
          <div class="rbt-home-filters managing"><div class="rbt-home-tools">{filterPicker}{sortPicker}{manageAction}</div></div>
        </>}
      </header>
      {!apiOnline.value && !recentLoading.value && !recentFailed.value && !recentChats.value.length && (
        <div class="rbt-home-note rbt-home-api"><span>{t('还没连上 API，AI 不能回复。')}</span><Btn onClick={() => openDrawer('api')}>{t('API 设置')} <i class="fa-solid fa-chevron-right" aria-hidden="true" /></Btn></div>
      )}
      {filter === 'problem' && (
        <div class="rbt-home-note">{t('这些卡缺扩展或世界书文件，打开卡也补不上。点进去，在「聊天工具箱 › 角色档案」里看缺什么。')}</div>
      )}
      <div class={'rbt-home-grid' + (view === 'list' ? ' list' : '')}>
        {shown.slice(0, n).map((it) => <Card key={it.key} it={it} chat={latestChats.get(it.key)} list={view === 'list'} managing={managing} selected={picked.has(it.key)} onSelect={toggle} />)}
      </div>
      {more}
      {!shown.length && (query || filter !== 'all'
        ? <Empty>{t('没有符合的角色')}</Empty>
        // 不写按钮在哪（手机和电脑位置不一样），直接把按钮放在这里
        : <Empty>
            <p>{t('还没有角色。')}</p>
            <div class="rbt-empty-actions">
              <Btn kind="primary" onClick={() => { void openImport(); }}><i class="fa-solid fa-file-import" /> {t('导入文件')}</Btn>
              <Btn onClick={() => createCharacter()}><i class="fa-solid fa-user-plus" /> {t('新建角色')}</Btn>
            </div>
          </Empty>)}
      {managing && <HomeManageBar picked={pickedItems} total={selectable.length} onAll={toggleAll} onDone={stopManaging} />}
      </div>
    </main>
  );
}
