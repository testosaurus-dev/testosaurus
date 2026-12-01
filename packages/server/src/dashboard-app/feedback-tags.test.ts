import { describe, expect, it } from 'vitest';
import { splitFeedbackTags } from './feedback-tags';

describe('splitFeedbackTags', () => {
  it('strips the trailing tags suffix the widget appends and returns the tags', () => {
    expect(splitFeedbackTags('The save button does nothing.\n\n[tags: bug]')).toEqual({ text: 'The save button does nothing.', tags: ['bug'] });
    expect(splitFeedbackTags('Slow page\n\n[tags: bug, ux idea ,  performance]')).toEqual({ text: 'Slow page', tags: ['bug', 'ux idea', 'performance'] });
  });

  it('leaves text without the suffix untouched', () => {
    expect(splitFeedbackTags('Nothing special here')).toEqual({ text: 'Nothing special here', tags: [] });
    expect(splitFeedbackTags('Mentions [tags: bug] in the middle and goes on')).toEqual({ text: 'Mentions [tags: bug] in the middle and goes on', tags: [] });
  });

  it('keeps a message that is only tags readable', () => {
    expect(splitFeedbackTags('[tags: bug]')).toEqual({ text: '', tags: ['bug'] });
  });

  it('drops a suffix cut off by the 240 character preview without inventing tags', () => {
    expect(splitFeedbackTags('Checkout fails\n\n[tags: bu')).toEqual({ text: 'Checkout fails', tags: [] });
  });

  it('ignores empty tag entries', () => {
    expect(splitFeedbackTags('x\n\n[tags: , ,]')).toEqual({ text: 'x', tags: [] });
  });
});
