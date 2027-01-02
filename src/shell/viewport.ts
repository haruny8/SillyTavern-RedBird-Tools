interface ViewportRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface InlineValue {
  value: string;
  priority: string;
}

const originalInlineStyles = new Map<HTMLElement, Map<string, InlineValue>>();

function currentViewport(): ViewportRect {
  const viewport = window.visualViewport;
  return {
    top: viewport?.offsetTop ?? 0,
    left: viewport?.offsetLeft ?? 0,
    width: viewport?.width ?? window.innerWidth,
    height: viewport?.height ?? window.innerHeight,
  };
}

function setInline(element: HTMLElement, property: string, value: string, priority = ''): void {
  let original = originalInlineStyles.get(element);
  if (!original) {
    original = new Map();
    originalInlineStyles.set(element, original);
  }
  if (!original.has(property)) {
    original.set(property, {
      value: element.style.getPropertyValue(property),
      priority: element.style.getPropertyPriority(property),
    });
  }
  element.style.setProperty(property, value, priority);
}

function setImportant(element: HTMLElement, property: string, value: string): void {
  setInline(element, property, value, 'important');
}

function setRect(element: HTMLElement, rect: ViewportRect): void {
  setImportant(element, 'top', `${rect.top}px`);
  setImportant(element, 'left', `${rect.left}px`);
  setImportant(element, 'width', `${rect.width}px`);
  setImportant(element, 'height', `${rect.height}px`);
}

function restoreMobileStyles(): void {
  for (const [element, properties] of originalInlineStyles) {
    for (const [property, original] of properties) {
      if (original.value) element.style.setProperty(property, original.value, original.priority);
      else element.style.removeProperty(property);
    }
  }
  originalInlineStyles.clear();
}

export function syncViewportOverlays(): void {
  const rect = currentViewport();
  if (!window.matchMedia('(max-width: 1000px)').matches) {
    restoreMobileStyles();
    return;
  }

  const root = document.documentElement;
  setInline(root, '--rbt-vv-top', `${rect.top}px`);
  setInline(root, '--rbt-vv-left', `${rect.left}px`);
  setInline(root, '--rbt-vv-width', `${rect.width}px`);
  setInline(root, '--rbt-vv-height', `${rect.height}px`);

  for (const element of document.querySelectorAll<HTMLElement>(
    '.rbt-left-scrim, .rbt-sheet-backdrop, .rbt-sheet, .rbt-sheet2-wrap, .rbt-menu-portal, .rbt-imp-backdrop, .rbt-imp, #select_chat_popup, #top-settings-holder .drawer-content.openDrawer',
  )) setRect(element, rect);

  for (const wrapper of document.querySelectorAll<HTMLElement>(
    '#top-settings-holder > .drawer:has(> .drawer-content.openDrawer)',
  )) {
    setImportant(wrapper, 'position', 'fixed');
    setImportant(wrapper, 'top', `${rect.top}px`);
    setImportant(wrapper, 'left', `${rect.left}px`);
    setImportant(wrapper, 'width', `${rect.width}px`);
    setImportant(wrapper, 'height', '0px');
    setImportant(wrapper, 'grid-template', `${rect.height}px / ${rect.width}px`);
  }

  const sidebar = document.querySelector<HTMLElement>('body.rbt-shell .rbt-left');
  if (sidebar) {
    setImportant(sidebar, 'top', `${rect.top}px`);
    setImportant(sidebar, 'left', `${rect.left}px`);
    setImportant(sidebar, 'width', `${Math.min(rect.width * 0.86, 330)}px`);
    setImportant(sidebar, 'height', `${rect.height}px`);
  }

  const nav = document.querySelector<HTMLElement>('body.rbt-shell .rbt-nav');
  if (nav) {
    setImportant(nav, 'top', `${rect.top}px`);
    setImportant(nav, 'left', `${rect.left}px`);
    setImportant(nav, 'width', `${rect.width}px`);
  }

  const shell = document.querySelector<HTMLElement>('body.rbt-shell #sheld');
  if (shell) {
    const bodyStyle = getComputedStyle(document.body);
    const navHeight = Number.parseFloat(bodyStyle.getPropertyValue('--rbt-nav-h')) || 0;
    setImportant(shell, 'top', `${rect.top + navHeight}px`);
    setImportant(shell, 'left', `${rect.left}px`);
    setImportant(shell, 'width', `${rect.width}px`);
    setImportant(shell, 'height', `${Math.max(0, rect.height - navHeight)}px`);
    setImportant(shell, 'max-height', `${Math.max(0, rect.height - navHeight)}px`);
  }
}

let tracking = false;
export function startViewportTracking(): void {
  if (tracking) return;
  tracking = true;
  syncViewportOverlays();
  window.addEventListener('resize', syncViewportOverlays);
  window.visualViewport?.addEventListener('resize', syncViewportOverlays);
  window.visualViewport?.addEventListener('scroll', syncViewportOverlays);
}