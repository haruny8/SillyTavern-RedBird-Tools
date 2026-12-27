/** 酒馆的各种时间写法 → 毫秒；认不出是 0 */
export function parseTime(v: unknown): number {
  if (typeof v === 'number') return v;
  const s = String(v ?? '');
  const n = Date.parse(s);
  if (!Number.isNaN(n)) return n;
  // ST's humanized format: "2025-12-8 @23h 24m 28s 574ms"
  const m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})\s*@\s*(\d{1,2})h\s*(\d{1,2})m(?:\s*(\d{1,2})s)?/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)).getTime();
  return 0;
}

export type ChatAge = { unit: 'now' } | { unit: 'hour' | 'day' | 'month' | 'year'; amount: number };

export function chatAge(at: number, now = Date.now()): ChatAge | null {
  if (!at) return null;
  const elapsed = Math.max(0, now - at);
  const hours = Math.floor(elapsed / 3600000);
  if (hours < 1) return { unit: 'now' };
  if (hours < 24) return { unit: 'hour', amount: hours };
  const days = Math.floor(hours / 24);
  if (days < 30) return { unit: 'day', amount: days };
  const months = Math.floor(days / 30);
  if (months < 12) return { unit: 'month', amount: months };
  return { unit: 'year', amount: Math.floor(days / 365) };
}

export function formatChatTimestamp(at: number): string {
  const date = new Date(at);
  const time = new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }).format(date);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${time}, ${day}/${month}/${date.getFullYear()}`;
}

/**
 * 这张卡（或群聊）是什么时候添加的，和酒馆角色列表的「最新」用同一个时间：create_date，导入和新建时写成当时。
 * date_added 不能先用：那是卡片文件上次被改动的时间，收藏、编辑、开新聊天都会改到。
 */
export function addedTime(x: { create_date?: unknown; date_added?: unknown }): number {
  return parseTime(x.create_date) || parseTime(x.date_added);
}
