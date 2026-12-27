import { describe, expect, it } from 'vitest';
import ORDERS from '../../datasets/eval/farm-orders.json';
import { farmAsked, farmsNamed, readPart, wantsAnotherFarm } from '@/lib/spokenFarms';

describe('starting another farm', () => {
  it.each([
    'Start another farm', 'plan a new farm', 'I want a new farm', 'new farm', 'please make a new broiler farm', 'start a farm', 'open a new farm',
    'नया फार्म बनाओ', 'मुझे नया फार्म चाहिए', 'एक और फार्म शुरू करो', 'दूसरा फार्म बनाओ', 'नवीन फार्म सुरू करा', 'मला दुसरा फार्म बनवायचा आहे', 'naya farm banao', 'dusra farm shuru karo',
  ])('"%s"', (said) => expect(wantsAnotherFarm(said)).toBe(true));

  it.each([
    'make the shed longer', 'build a bigger shed', 'make the farm cheaper', 'show me another farm', 'another one', 'start over', 'open another farm', 'how do I start a new farm?', "I don't want a new farm", 'make a new door',
    'दूसरा दिखाओ', 'दूसरा फार्म दिखाओ', 'नया शेड बनाओ', 'नया फार्म कैसे बनाएं', 'दुसरा दाखवा',
  ])('not "%s"', (said) => expect(wantsAnotherFarm(said)).toBe(false));
});

describe('opening a saved farm', () => {
  it.each([
    ['open my Nagpur farm', 'nagpur'], ['Open the farm in Nagpur', 'nagpur'], ['open my farm called Green Acres', 'green acres'], ['switch to my Nagpur farm', 'nagpur'], ['go to my nagpur chicken farm', 'nagpur'], ['open the Nagpur 2 farm', 'nagpur 2'],
    ['मेरा नागपुर वाला फार्म खोलो', 'नागपुर'], ['नागपुर का फार्म खोल दो', 'नागपुर'], ['माझा नागपूरचा फार्म उघडा', 'नागपूर'], ['nagpur wala farm kholo', 'nagpur'],
    ['open my farms', ''], ['show my farms', ''], ['open another farm', ''], ['open my other farm', ''], ['मेरे फार्म दिखाओ', ''], ['दूसरा फार्म खोलो', ''], ['माझे फार्म दाखवा', ''], ['दुसरा फार्म उघडा', ''],
  ])('"%s" asks for "%s"', (said, name) => expect(farmAsked(said)).toBe(name));

  it.each([
    'open the farm', 'show me the farm', 'open my farm', 'फार्म खोलो', 'फार्म दिखाओ', 'open the farm report', 'go to the farm water', 'open this farm', 'show me a cheaper farm', 'switch to contract farming', 'switch to a contract farm', 'open sided shed', 'open the roof', 'पानी खोलो', 'why open a farm in Nagpur?',
  ])('not "%s"', (said) => expect(farmAsked(said)).toBeNull());

  const farm = (id: string, name: string, district: string) => ({ id, name, config: { district } });
  const farms = [farm('a', 'Broiler farm, Nagpur', 'Nagpur'), farm('b', 'Broiler farm, Nagpur 2', 'Nagpur'), farm('c', 'Green Acres', 'Pune'), farm('d', 'देसी फार्म, Nashik', 'Nashik')];
  it.each([
    ['nagpur', 'ab'], ['nagpur 2', 'b'], ['नागपुर', 'ab'], ['नागपूर', 'ab'], ['green acres', 'c'], ['pune', 'c'], ['पुणे', 'c'], ['देसी', 'd'], ['broiler farm nagpur', 'a'], ['nagpur 3', ''], ['satara', ''], ['', ''],
  ])('"%s" fits %s', (name, ids) => expect(farmsNamed(farms, name).map((each) => each.id).join('')).toBe(ids));
});

describe('opening a part of the shed', () => {
  it.each([
    ['show me the roof', 'roof'], ['show me the roof sheet', 'roofSheet'], ['open the side walls', 'sideWalls'], ['show the curtains', 'sideWalls'], ['show me the door', 'entry'], ['show me the frame', 'frame'], ['open the size', 'size'], ['show me the shed type', 'housing'],
    ['छत दिखाओ', 'roof'], ['छत की शीट दिखाओ', 'roofSheet'], ['दीवार दिखाओ', 'sideWalls'], ['दरवाज़ा दिखाओ', 'entry'], ['छप्पर दाखवा', 'roof'], ['भिंती दाखवा', 'sideWalls'], ['सांगाडा दाखवा', 'frame'],
  ])('"%s"', (said, part) => expect(readPart(said)).toBe(part));

  it.each(['make the roof monitor', 'show me a cheaper roof', 'raise the roof', 'show me the water', 'show me the roof with cement sheets please now', 'open sided shed', 'why is the roof open'])('not "%s"', (said) => expect(readPart(said)).toBeNull());
});

it('leaves every order of the request set to the server', () => {
  const all = [...ORDERS.requests, ...ORDERS.harder].map((each) => each.say);
  expect(all.length).toBeGreaterThan(90);
  expect(all.filter((text) => wantsAnotherFarm(text) || farmAsked(text) !== null || readPart(text) !== null)).toEqual([]);
});

describe('the land and the space for birds, opened by name', () => {
  it.each([
    ['open land', 'land'], ['show me the land', 'land'], ['show the space for each bird', 'space'], ['show land size', 'land'], ['ज़मीन दिखाओ', 'land'], ['मेरी जमीन खोलो', 'land'], ['जमीन दाखवा', 'land'], ['zameen dikhao', 'land'], ['jamin dakhva', 'land'],
    ['show space for birds', 'space'], ['open space', 'space'], ['जगह दिखाओ', 'space'], ['जागा दाखवा', 'space'], ['पक्षियों की जगह दिखाओ', 'space'], ['jagah dikhao', 'space'], ['jaga dakhva', 'space'],
  ])('"%s"', (said, part) => expect(readPart(said)).toBe(part));

  it.each([
    'how much land do I need', 'add space', 'more space', 'show more space', 'increase the space', 'जगह बढ़ाओ', 'और जगह चाहिए', 'जागा वाढवा', 'जमीन कशी दाखवायची काय', 'zameen 2 acre hai',
    'ज़मीन 2 एकड़ है', 'open Green Land farm', 'मेरा ज़मीन वाला फार्म खोलो', 'show me the landscape', 'show me the spacing', 'zyada jagah dikhao', 'aur zameen dikhao', 'chhat dikhao',
    'show the land cost', 'जमीन का खर्च दिखाओ', 'जमिनीचे कर्ज दाखवा', 'show the land report', 'पानी की जगह दिखाओ', 'show the feed space', 'show the land loan', 'climate of my land दिखाओ', 'खाद की जगह दिखाओ', 'show manure space', 'जमीन का जोखिम दिखाओ', 'जागेचा अहवाल दाखवा', 'show me the जमीन का जोखिम', 'show me the पानी की जगह', 'show the weather on my land',
  ])('not "%s"', (said) => expect(readPart(said)).toBeNull());
});
