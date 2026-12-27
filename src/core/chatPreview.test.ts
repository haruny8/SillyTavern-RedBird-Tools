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
});