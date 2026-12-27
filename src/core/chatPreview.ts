/** Strip markup and bound a chat preview for compact UI surfaces. */
export function cleanPreview(text: string): string {
  const t = String(text ?? '')
    .replace(/<(thinking|think|reasoning|status_[a-z_]*|UpdateVariable|StatusPlaceHolderImpl)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]{1,200}>/g, ' ')
    .replace(/^:::.*$/gm, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_#>`~|]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > 120 ? `${t.slice(0, 120)}…` : t;
}

/** Home cards should preview prose, not a generated timeline/state block at a message's start. */
export function cleanStoryPreview(text: string): string {
  const raw = String(text ?? '');
  const dividers = [...raw.matchAll(/^[-]{3,}\s*$/gm)];
  const lastDivider = dividers.at(-1);
  const hasStatusPreamble = /^\s*(?:🕒\s*(?:TIME(?:LINE|ZONE)?|TIMELINE)|🗺️?\s*LOCATION|(?:APPEARANCE|[\p{L}' -]+['’]S STATE)\s*:)/imu.test(raw);
  const story = lastDivider && hasStatusPreamble ? raw.slice(lastDivider.index! + lastDivider[0].length).trim() : raw;
  return cleanPreview(story || raw);
}