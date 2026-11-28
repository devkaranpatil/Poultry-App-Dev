/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { createRetriever } = require('../../backend/services/rag/retriever');
const { correctToken, expandQueryTokens } = require('../../backend/services/rag/text');

const chunks = [
  { id: 'siting', docId: 'a', title: 'CPCB siting rules', section: 'distance', text: 'Keep the shed at least 500 m from residential houses and 100 m from a drinking water source.' },
  { id: 'boundary', docId: 'b', title: 'Farm layout', section: 'spacing', text: 'Sheds need 10 m spacing from the farm boundary for ventilation.' },
  { id: 'vaccine', docId: 'c', title: 'TNAU broiler vaccination', section: 'schedule', text: 'Age: 21st day; Vaccine: RDV La Sota; Route of administration: Drinking water.' },
  { id: 'feed', docId: 'd', title: 'Feeding', section: 'feed', text: 'Broiler starter feed is given for the first two weeks.' },
];

describe('spelling-tolerant keyword search', () => {
  const retriever = createRetriever(chunks);
  const top = (query: string) => retriever.search(query, { k: 1 })[0]?.chunk.id;

  it('finds the 500 m rule for a badly misspelled question', () => {
    expect(top('wat is distnce from howses for big pouttry farm')).toBe('siting');
  });

  it('matches LaSota written as one word against La Sota in the document', () => {
    expect(top('When is the LaSota vaccine given?')).toBe('vaccine');
  });

  it('does not bend a short word or a word the documents already have', () => {
    const vocabulary = new Map([['distance', 3], ['house', 5], ['poultry', 9], ['feed', 4]]);
    expect(correctToken('distnce', vocabulary)).toBe('distance');
    expect(correctToken('pouttry', vocabulary)).toBe('poultry');
    expect(correctToken('fed', vocabulary)).toBeNull(); // too short to guess
    expect(correctToken('feed', vocabulary)).toBeNull(); // already a known word
    expect(correctToken('zxqvbn', vocabulary)).toBeNull(); // nothing close
  });

  it('expands lasota to the two-word spelling', () => {
    expect(expandQueryTokens(['lasota'])).toEqual(expect.arrayContaining(['lasota', 'sota']));
  });
});
