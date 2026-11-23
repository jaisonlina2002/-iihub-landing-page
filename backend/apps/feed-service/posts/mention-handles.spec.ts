import { describe, expect, it } from '@jest/globals';

import { mentionHandles } from './engagement.service';

describe('mentionHandles', () => {
  it('finds @usernames at the start, after spaces and after punctuation', () => {
    expect(mentionHandles('@asha great work, (@ravi.k) and @meera_s!')).toEqual(['asha', 'ravi.k', 'meera_s']);
  });

  it('is case-insensitive and lists each person once', () => {
    expect(mentionHandles('@Asha and @asha again')).toEqual(['asha']);
  });

  it('ignores email addresses and handles glued to a word', () => {
    expect(mentionHandles('write to me@example.com or team@iihub.in')).toEqual([]);
    expect(mentionHandles('word@asha')).toEqual([]);
  });

  it('ignores handles that cannot be usernames', () => {
    expect(mentionHandles('@ab @1abc @_abc')).toEqual([]);
  });

  it('drops a full stop that ends the sentence, keeps dots inside the name', () => {
    expect(mentionHandles('Thanks @ravi.k.')).toEqual(['ravi.k']);
  });
});
