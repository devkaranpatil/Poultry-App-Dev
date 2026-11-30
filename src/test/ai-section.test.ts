/** @vitest-environment node */
import { createRequire } from 'module';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { streamChat } from '@/services/ai.service';
import { DEFAULT_CONFIG } from '@/types/farm';

const require = createRequire(import.meta.url);
const { sectionId } = require('../../backend/validators/requestSchemas');
const { conversationSystem, LANGUAGES } = require('../../backend/services/assistant/prompt');

afterEach(() => vi.unstubAllGlobals());

describe('section the farmer is reading', () => {
  it('accepts the seven sections and drops anything else', () => {
    expect(sectionId.parse('water')).toBe('water');
    expect(sectionId.parse('garden')).toBeUndefined();
    expect(sectionId.parse(undefined)).toBeUndefined();
  });

  it('tells the model which section to answer for first', () => {
    const language = Object.values(LANGUAGES)[0];
    expect(conversationSystem({ language, facts: { focusSection: 'water' } })).toContain('"water" section');
    expect(conversationSystem({ language, facts: {} })).not.toContain('section of their farm plan');
  });

  it('sends the section with the question', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('Answer', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await streamChat('token', { config: DEFAULT_CONFIG, locale: 'en', section: 'water' }, [{ role: 'user', content: 'How much water?' }], () => {});
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body.section).toBe('water');
  });
});
