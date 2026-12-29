import { describe, expect, it } from 'vitest';
import { cleanStoryPreview } from './chatPreview';

describe('cleanStoryPreview', () => {
  it('skips a structured status preamble and returns the story prose', () => {
    const message = [
      '🕒 TIMELINE:',
      '├─ Time: 6:58 PM [Day 144]',
      '🗺️ LOCATION:',
      '└─ Place: Living Room',
      '',
      '---',
      '',
      'The door opened, and Keiichi turned toward the sound.',
    ].join('\n');

    expect(cleanStoryPreview(message)).toBe('The door opened, and Keiichi turned toward the sound.');
  });

  it('keeps a plain message with a markdown divider', () => {
    expect(cleanStoryPreview('A short story.\n---\nAnother paragraph.')).toBe('A short story. --- Another paragraph.');
  });

  it('hides bracketed status fields while keeping ordinary bracketed prose', () => {
    expect(cleanStoryPreview('[Time: 8:00 PM | Location: Library] [whispering] She looked up.'))
      .toBe('[whispering] She looked up.');
    expect(cleanStoryPreview('【状态：疲惫；地点：客厅】门轻轻关上。')).toBe('门轻轻关上。');
  });

  it('returns an empty preview for a status-only message', () => {
    expect(cleanStoryPreview('[Date: Friday | Mood: tired]')).toBe('');
  });
});