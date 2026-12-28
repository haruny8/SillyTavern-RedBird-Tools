/**
 * API、设置、背景三个面板没有重做，只整理了样子（分块、主按钮、加大点击区、藏掉重复的标题）。
 * 标题栏里同样给一个「原版界面 / 红鸟版界面」切换：切到原版，这些整理全部不生效，面板和酒馆的一样。
 * 整理都写在 CSS 里，跟着 body 上的 rbt-tidy-<面板> 走；这里只管这个 class、按钮和记住选择。
 * 选择记在工具箱设置里（panelTidy），每个面板各记各的，默认红鸟版。
 */
import { h, render } from 'preact';
import { saveSettings, settings } from '../st/st';
import { ModeBtn } from '../ui/TitleBtn';
import { t } from '../i18n/i18n';
import { activeConnection, apiConnected } from '../tools/model';

type Key = 'api' | 'settings' | 'backgrounds';
const PANELS: { key: Key; id: string }[] = [
  { key: 'api', id: 'rm_api_block' },
  { key: 'settings', id: 'user-settings-block' },
  { key: 'backgrounds', id: 'Backgrounds' },
];
type Store = { panelTidy?: Partial<Record<Key, 'red' | 'st'>> };
const apiPositions = new Map<HTMLElement, { parent: Node; next: Node | null }>();

export function tidyOn(key: Key): boolean {
  return (settings() as Store).panelTidy?.[key] !== 'st';
}

function draw(key: Key, slot: HTMLElement): void {
  const red = tidyOn(key);
  document.body.classList.toggle(`rbt-tidy-${key}`, red);
  render(h(ModeBtn, { red, title: red ? t('酒馆原来的样子') : t('换回红鸟版界面'), onClick: () => {
    const s = settings() as Store;
    s.panelTidy = { ...s.panelTidy, [key]: red ? 'st' : 'red' };
    saveSettings();
    draw(key, slot);
  } }), slot);
  if (key === 'api') installApiLayout(red);
}

function installApiLayout(red = tidyOn('api')): boolean {
  const panel = document.getElementById('rm_api_block');
  const api = document.getElementById('openai_api');
  const title = document.getElementById('title_api');
  const modeSelector = document.getElementById('main-API-selector-block');
  const test = document.getElementById('test_api_button');
  const connect = document.getElementById('api_button_openai');
  const status = api?.querySelector<HTMLElement>(':scope > .online_status');
  const post = document.getElementById('prompt_post_processing_form');
  const extra = document.getElementById('customize_additional_parameters');
  if (!panel || !api || !title || !modeSelector || !test || !connect || !post || !extra) return false;

  if (!red) {
    for (const [element, position] of apiPositions) {
      position.parent.insertBefore(element, position.next?.parentNode === position.parent ? position.next : null);
    }
    panel.querySelector(':scope > .rbt-api-hero')?.remove();
    panel.querySelector(':scope > .rbt-api-selector-card')?.remove();
    api.querySelector(':scope > .rbt-api-advanced')?.remove();
    return true;
  }

  for (const element of [title, modeSelector, test, connect, post, extra]) {
    if (!apiPositions.has(element)) apiPositions.set(element, { parent: element.parentNode!, next: element.nextSibling });
  }

  let selectorCard = panel.querySelector<HTMLElement>(':scope > .rbt-api-selector-card');
  if (!selectorCard) {
    selectorCard = document.createElement('section');
    selectorCard.className = 'rbt-api-selector-card';
    panel.insertBefore(selectorCard, title);
  }
  if (title.parentElement !== selectorCard) selectorCard.append(title);
  if (modeSelector.parentElement !== selectorCard) selectorCard.append(modeSelector);

  let hero = panel.querySelector<HTMLElement>(':scope > .rbt-api-hero');
  if (!hero) {
    hero = document.createElement('section');
    hero.className = 'rbt-api-hero';
    hero.setAttribute('aria-live', 'polite');
    hero.innerHTML = '<div class="rbt-api-hero-copy"><strong class="rbt-api-model"></strong><span class="rbt-api-connected"></span><span class="rbt-api-source"></span></div><div class="rbt-api-hero-actions"></div>';
    const profile = panel.querySelector<HTMLElement>('#connection_profiles')?.closest<HTMLElement>('.wide100p');
    const formStack = panel.querySelector<HTMLElement>(':scope > .flex-container.flexFlowColumn');
    if (profile) panel.insertBefore(hero, profile);
    else if (formStack) panel.insertBefore(hero, formStack);
    else panel.insertBefore(hero, api);
  }

  const actions = hero.querySelector<HTMLElement>('.rbt-api-hero-actions');
  if (actions && connect.parentElement !== actions) actions.append(connect);
  if (actions && test.parentElement !== actions) actions.append(test);

  let advanced = api.querySelector<HTMLElement>(':scope > .rbt-api-advanced');
  if (!advanced) {
    advanced = document.createElement('section');
    advanced.className = 'rbt-api-advanced';
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'rbt-api-advanced-toggle';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.innerHTML = '<i class="fa-solid fa-chevron-right" aria-hidden="true"></i><span></span><small></small>';
    toggle.querySelector('span')!.textContent = t('高级');
    toggle.querySelector('small')!.textContent = t('提示词后处理和附加参数');
    const content = document.createElement('div');
    content.className = 'rbt-api-advanced-content';
    toggle.addEventListener('click', () => {
      const expanded = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', String(expanded));
      content.hidden = !expanded;
    });
    advanced.append(toggle, content);
    api.insertBefore(advanced, post);
  }

  const content = advanced.querySelector<HTMLElement>('.rbt-api-advanced-content');
  if (content) {
    if (post.parentElement !== content) content.append(post);
    if (extra.parentElement !== content) content.append(extra);
  }

  const update = () => {
    const connection = activeConnection();
    const model = hero!.querySelector<HTMLElement>('.rbt-api-model')!;
    const source = hero!.querySelector<HTMLElement>('.rbt-api-source')!;
    const label = hero!.querySelector<HTMLElement>('.rbt-api-connected')!;
    const statusText = status?.querySelector<HTMLElement>('.online_status_text')?.textContent?.trim() ?? '';
    const error = /(?:invalid|error|failed|failure|unauthori[sz]ed|forbidden)/i.test(statusText)
      || !!status?.classList.contains('error')
      || !!status?.querySelector('.online_status_indicator.error');
    const connected = apiConnected() && !error;
    model.textContent = connection.model || t('尚未选择模型');
    source.textContent = connection.api;
    label.textContent = error ? statusText : connected ? t('已连上') : t('未连接');
    label.classList.toggle('on', connected);
    label.classList.toggle('error', error);
    hero!.classList.toggle('rbt-api-online', connected);
    hero!.classList.toggle('rbt-api-hidden', document.querySelector<HTMLSelectElement>('#main_api')?.value !== 'openai');
  };
  update();

  if (hero.dataset.rbtWatching) return true;
  hero.dataset.rbtWatching = 'true';
  for (const selector of ['#main_api', '#chat_completion_source', '#custom_model_id', '#model_custom_select']) {
    document.querySelector(selector)?.addEventListener('change', update);
    document.querySelector(selector)?.addEventListener('input', update);
  }
  const observer = new MutationObserver(update);
  const observedStatus = panel.querySelector('.online_status');
  if (observedStatus) observer.observe(observedStatus, { subtree: true, childList: true, characterData: true, attributes: true });
  const c = (window as unknown as { SillyTavern?: { getContext?: () => { eventSource?: { on: (event: string, fn: () => void) => void }; eventTypes?: Record<string, string> } } }).SillyTavern?.getContext?.();
  for (const key of ['ONLINE_STATUS_CHANGED', 'CHATCOMPLETION_MODEL_CHANGED', 'CHATCOMPLETION_SOURCE_CHANGED', 'MAIN_API_CHANGED', 'CONNECTION_PROFILE_LOADED']) {
    const event = c?.eventTypes?.[key];
    if (event) c?.eventSource?.on(event, update);
  }

  return true;
}

export function installTidy(): void {
  for (const { key, id } of PANELS) {
    const head = document.querySelector<HTMLElement>(`#${id} > .rbt-sheet-head`);
    const title = head?.querySelector('.rbt-titlebar-title');
    if (!head || !title || head.querySelector(':scope > .rbt-titlebar-left')) { document.body.classList.toggle(`rbt-tidy-${key}`, tidyOn(key)); continue; }
    const slot = document.createElement('span');
    slot.className = 'rbt-titlebar-left rbt-scope';
    title.after(slot);
    draw(key, slot);
  }
  const retryApiLayout = () => {
    if (installApiLayout(tidyOn('api'))) observer.disconnect();
  };
  const observer = new MutationObserver(retryApiLayout);
  observer.observe(document.body, { childList: true, subtree: true });
  retryApiLayout();
}
