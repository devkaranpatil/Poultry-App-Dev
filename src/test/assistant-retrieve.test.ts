/** @vitest-environment node */
import { createRequire } from 'module';
import { afterEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const knowledge = require('../../backend/services/rag');
const { retrieve } = require('../../backend/services/assistant/search');

const realSearch = knowledge.search;
const realInUse = knowledge.rerankerInUse;

afterEach(() => {
  knowledge.search = realSearch;
  knowledge.rerankerInUse = realInUse;
  delete process.env.RAG_EXTRA_PASSAGES_WITHOUT_RERANK;
});

function askedFor(inUse: boolean) {
  const seen: { k?: number } = {};
  knowledge.rerankerInUse = async () => inUse;
  knowledge.search = async (_query: string, options: { k: number }) => {
    seen.k = options.k;
    return { mode: 'hybrid', reranked: inUse, passages: [] };
  };
  return seen;
}

describe('retrieve', () => {
  it('asks for the passages requested when the reranker picks them', async () => {
    const seen = askedFor(true);
    await retrieve('litter depth', {}, 4);
    expect(seen.k).toBe(4);
  });

  // Measured on the 38 fact questions: without the reranker, 4 passages held the answer 35 times and 6 held it
  // 37 times (the reranker: 38), for about 230 more prompt tokens instead of seconds of reranking.
  it('hands the model two more passages when no reranker orders them', async () => {
    const seen = askedFor(false);
    await retrieve('litter depth', {}, 4);
    expect(seen.k).toBe(6);
  });

  it('reads the extra from RAG_EXTRA_PASSAGES_WITHOUT_RERANK, where 0 turns it off', async () => {
    process.env.RAG_EXTRA_PASSAGES_WITHOUT_RERANK = '0';
    const seen = askedFor(false);
    await retrieve('litter depth', {}, 4);
    expect(seen.k).toBe(4);
  });
});
