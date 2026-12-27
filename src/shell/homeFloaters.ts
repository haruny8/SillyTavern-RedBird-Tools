const SELECTOR = [
  '#scp-dock-icon',
  '#hs-launcher',
  '#pose_peek_panel',
  '.pose_peek_panel',
  '#ext-folder-btn',
  '#ext-folder-dropdown',
  '#author-folder-icon',
  '#ls-folder-icon',
  '#author-style-panel',
  '#ls-panel',
  '[id*="heart-folder" i]',
  '[class*="heart-folder" i]',
  '[id*="heartfolder" i]',
  '[class*="heartfolder" i]',
  '[title*="heart folder" i]',
  '[aria-label*="heart folder" i]',
].join(',');

/** Hide launchers owned by other extensions while the RedBird Home surface is mounted. */
export function hideHomeFloaters(): () => void {
  const saved = new Map<HTMLElement, string>();
  let active = true;
  const hide = () => {
    if (!active) return;
    for (const el of document.querySelectorAll<HTMLElement>(SELECTOR)) {
      if (!saved.has(el)) saved.set(el, el.getAttribute('style') ?? '');
      if (el.style.getPropertyValue('display') !== 'none' || el.style.getPropertyPriority('display') !== 'important') el.style.setProperty('display', 'none', 'important');
      if (el.style.getPropertyValue('visibility') !== 'hidden' || el.style.getPropertyPriority('visibility') !== 'important') el.style.setProperty('visibility', 'hidden', 'important');
      if (el.style.getPropertyValue('pointer-events') !== 'none' || el.style.getPropertyPriority('pointer-events') !== 'important') el.style.setProperty('pointer-events', 'none', 'important');
    }
  };
  hide();
  const observer = new MutationObserver(hide);
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['id', 'class', 'title', 'aria-label', 'style'] });
  return () => {
    active = false;
    observer.disconnect();
    for (const [el, style] of saved) {
      if (style) el.setAttribute('style', style);
      else el.removeAttribute('style');
    }
  };
}
