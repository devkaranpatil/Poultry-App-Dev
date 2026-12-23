import { describe, expect, it } from 'vitest';
import { numbersIn, placeIn, readAnswer } from '@/lib/spokenAnswers';
import { EMPTY_ANSWERS } from '@/lib/startAnswers';

const read = (ask: Parameters<typeof readAnswer>[0], said: string) => readAnswer(ask, said, EMPTY_ANSWERS);

describe('numbers as farmers say them', () => {
  it.each([
    ['five thousand birds', 5000],
    ['1,00,000', 100000],
    ['10 lakh', 1000000],
    ['50k', 50000],
    ['twenty five hundred', 2500],
    ['पाँच हज़ार मुर्गियाँ', 5000],
    ['५००० पक्षी', 5000],
    ['डेढ़ लाख', 150000],
    ['साडे तीन लाख', 350000],
    ['अडीच हजार', 2500],
    ['one lakh fifty thousand', 150000],
    ['पाचशे', undefined],
  ])('%s', (said, value) => expect(numbersIn(said)[0]?.value).toBe(value));
});

describe('answers to the setup questions', () => {
  it.each([
    ['bird', 'I want to sell eggs', { goal: 'eggs' }],
    ['bird', 'eggs, in cages', { goal: 'eggs', layerHousing: 'cage' }],
    ['bird', 'desi chicken', { goal: 'desi' }],
    ['bird', 'मांस के लिए', { goal: 'meat' }],
    ['bird', 'अंडी', { goal: 'eggs' }],
    ['housing', 'पिंजऱ्यात', { layerHousing: 'cage' }],
    ['housing', 'on the floor', { layerHousing: 'floor' }],
    ['goals', '5000 birds and 10 lakh', { birds: '5000', budget: '1000000' }],
    ['goals', 'I have 15 lakh rupees and want to earn 50 thousand a month', { budget: '1500000', income: '50000' }],
    ['goals', 'दो हज़ार', { birds: '2000' }],
    ['goals', '500 मुर्गियां कर दो', { birds: '500' }],
    ['goals', '500 birds in ek shed', { birds: '500' }],
    ['goals', 'महिन्याला 25 हजार मिळाले पाहिजेत', { income: '25000' }],
    ['loan', 'yes', { loan: 'yes' }],
    ['loan', 'without a loan', { loan: 'no' }],
    ['loan', 'पता नहीं', { loan: 'unsure' }],
    ['loan', 'माहीत नाही', { loan: 'unsure' }],
    ['loan', 'हो', { loan: 'yes' }],
    ['loan', 'नको', { loan: 'no' }],
    ['land', 'two acres', { landUnit: 'acres', landAcres: '2' }],
    ['land', '20 गुंठे', { landUnit: 'guntha', landGuntha: '20' }],
    ['land', '5000 square feet', { landUnit: 'sqft', landSqft: '5000' }],
  ] as const)('%s: %s', (ask, said, patch) => expect(read(ask, said)).toMatchObject({ patch }));

  it.each([
    ['land', "I don't know", 'skip'],
    ['goals', 'not sure', 'skip'],
    ['bird', 'say that again', 'repeat'],
    ['loan', 'go back', 'back'],
    ['goals', 'next', 'next'],
  ] as const)('%s: "%s" is a command', (ask, said, command) => expect(read(ask, said)).toEqual({ command }));

  it('asks again rather than guess', () => {
    for (const ask of ['bird', 'housing', 'goals', 'loan', 'place', 'land'] as const) expect(read(ask, 'the weather is nice')).toEqual({ missed: true });
  });
});

describe('places', () => {
  it.each([
    ['Pune', 'Pune', 'Maharashtra'],
    ['my farm is in Nashik district', 'Nashik', 'Maharashtra'],
    ['पुणे', 'Pune', 'Maharashtra'],
    ['नाशिक', 'Nashik', 'Maharashtra'],
    ['कोल्हापूर', 'Kolhapur', 'Maharashtra'],
    ['सातारा महाराष्ट्र', 'Satara', 'Maharashtra'],
    ['लखनऊ', 'Lucknow', 'Uttar Pradesh'],
    ['Namakkal Tamil Nadu', 'Namakkal', 'Tamil Nadu'],
  ])('%s', (said, district, state) => expect(placeIn(said)).toEqual({ state, district }));

  it('keeps the state when only that was said, then takes the district in it', () => {
    expect(placeIn('Maharashtra')).toEqual({ state: 'Maharashtra', district: '' });
    // Aurangabad and Bilaspur are in more than one state.
    expect(placeIn('Bilaspur', 'Himachal Pradesh')).toEqual({ state: 'Himachal Pradesh', district: 'Bilaspur' });
    expect(placeIn('Bilaspur', 'Chhattisgarh')).toEqual({ state: 'Chhattisgarh', district: 'Bilaspur' });
  });

  it('finds every district by its own name', async () => {
    const { INDIAN_DISTRICTS } = await import('@/types/farm');
    const wrong = Object.entries(INDIAN_DISTRICTS).flatMap(([state, names]) => names.filter((name) => placeIn(name, state)?.district !== name).map((name) => `${name}, ${state}`));
    expect(wrong).toEqual([]);
  });
});
