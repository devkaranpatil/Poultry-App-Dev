/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { detectLanguage, replyLanguage, answerMatchesLanguage, REPLY } = require('../../backend/services/assistant/language');

describe('the language an answer is written in', () => {
  it.each([
    ['How much floor space does a broiler need?', 'en'],
    ['What is the main cost in my shed?', 'en'],
    ['Is 5000 birds ok for me to start?', 'en'],
    ['ब्रॉयलर को दाना कितनी बार देना चाहिए?', 'hi'],
    ['डीप लिटर पर एक ब्रॉयलर को कितनी जगह चाहिए?', 'hi'],
    ['किती पक्ष्यांपेक्षा जास्त असल्यास प्रदूषण नियंत्रण मंडळाची परवानगी लागते?', 'mr'],
    ['माझ्या शेडसाठी किती खर्च लागेल?', 'mr'],
    ['deep litter pe ek broiler ko kitni jagah chahiye?', 'hinglish'],
    ['NLM yojana mein murgi palan ke liye kitni subsidy milti hai?', 'hinglish'],
    ['broiler kitne din?', 'hinglish'],
    ['majha shed sathi kiti kharch lagel?', 'mr-latn'],
  ])('reads %s as %s', (question, key) => {
    expect(detectLanguage(question).key).toBe(key);
  });

  it('cannot tell from a bare figure', () => {
    expect(detectLanguage('12000')).toBeNull();
  });

  it('follows the latest message, not the app setting, and looks back past a bare figure', () => {
    expect(replyLanguage([{ role: 'user', content: 'mera shed kitna bada hona chahiye?' }]).key).toBe('hinglish');
    expect(
      replyLanguage([
        { role: 'user', content: 'मेरे शेड में कितनी मुर्गियां आएंगी?' },
        { role: 'assistant', content: '1,054' },
        { role: 'user', content: '2000?' },
      ]).key,
    ).toBe('hi');
    expect(replyLanguage([{ role: 'user', content: '42' }]).key).toBe('en');
  });

  it('keeps only answers written the way the question asked', () => {
    expect(answerMatchesLanguage('Each broiler needs 1 sq ft.', REPLY.en)).toBe(true);
    expect(answerMatchesLanguage('हर ब्रॉयलर को 1 वर्ग फुट जगह चाहिए।', REPLY.hi)).toBe(true);
    expect(answerMatchesLanguage('Each broiler needs 1 sq ft.', REPLY.hi)).toBe(false);
    expect(answerMatchesLanguage('Har broiler ko 1 sq ft jagah chahiye.', REPLY.hinglish)).toBe(true);
    expect(answerMatchesLanguage('Each broiler needs 1 sq ft of floor.', REPLY.hinglish)).toBe(false);
    expect(answerMatchesLanguage('हर ब्रॉयलर को 1 वर्ग फुट', REPLY.hinglish)).toBe(false);
  });

  it('does not keep Marathi that slipped into Hindi', () => {
    expect(answerMatchesLanguage('५,००० पेक्षा जास्त पक्षी असल्यास परवानगी लागते आणि तुमच्या फार्मसाठी ती आवश्यक नाही.', REPLY.mr)).toBe(true);
    expect(answerMatchesLanguage('तुम्हारी फार्म में पक्षी संख्या कम है, इसलिए परवानगी की जरूरत नहीं है।', REPLY.mr)).toBe(false);
  });

  it('tells a hosted model which Hindi words to avoid in Marathi', () => {
    expect(REPLY.mr.instruction).toContain('आहे not है');
  });
});
