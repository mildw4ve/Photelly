import { afterEach, describe, expect, it } from 'vitest';
import { formatMonthYear, formatNumber, formatShortDate } from '../src/lib/format';
import { LANGUAGES, getLanguage, pluralizeKey, setLanguage, translate } from '../src/lib/i18n';
import { GENERATED_PLURALS, GENERATED_TRANSLATIONS } from '../src/lib/translations';

afterEach(() => {
  setLanguage('en');
});

describe('i18n catalogue', () => {
  it('offers 15 distinct interface languages', () => {
    expect(LANGUAGES).toHaveLength(15);
    expect(new Set(LANGUAGES.map((entry) => entry.code)).size).toBe(15);
    expect(LANGUAGES.map((entry) => entry.code)).toEqual([
      'en', 'pl', 'de', 'it', 'es', 'fr', 'pt', 'ru', 'uk', 'cs', 'sk', 'zh', 'ja', 'hi', 'ko',
    ]);
    expect(LANGUAGES.find((entry) => entry.code === 'pl')?.label).toBe('Polski');
    expect(LANGUAGES.find((entry) => entry.code === 'de')?.label).toBe('Deutsch');
    expect(LANGUAGES.find((entry) => entry.code === 'it')?.label).toBe('Italiano');
    expect(LANGUAGES.find((entry) => entry.code === 'uk')?.label).toBe('Українська');
  });

  it('translates the same UI key into every language', () => {
    for (const { code } of LANGUAGES) {
      if (code === 'en') continue;
      const settings = translate(code, 'Settings');
      expect(settings, `${code} Settings`).toBeTruthy();
      expect(settings, `${code} Settings should be localized`).not.toBe('Settings');
      expect(translate(code, 'Theme'), `${code} Theme`).toBeTruthy();
      expect(translate(code, 'Language'), `${code} Language`).toBeTruthy();
      expect(translate(code, 'System'), `${code} System`).toBeTruthy();
      expect(translate(code, 'Light'), `${code} Light`).toBeTruthy();
      expect(translate(code, 'Dark'), `${code} Dark`).toBeTruthy();
    }
  });

  it('keeps every placeholder in generated translations', () => {
    const placeholderPattern = /\{(\w+)\}/g;
    for (const [code, entries] of Object.entries(GENERATED_TRANSLATIONS)) {
      for (const [key, value] of Object.entries(entries)) {
        expect(value.trim().length, `${code}: ${key} must not be empty`).toBeGreaterThan(0);
        const expected = [...key.matchAll(placeholderPattern)].map((match) => match[1]).sort();
        const actual = [...value.matchAll(placeholderPattern)].map((match) => match[1]).sort();
        expect(actual, `${code}: ${key} -> ${value}`).toEqual(expected);
      }
    }
  });

  it('interpolates variables even when the translation reorders them', () => {
    expect(translate('pl', '{count} selected', { count: 4 })).toBe('Zaznaczono: 4');
    expect(translate('ja', 'Open {name}', { name: 'lake.jpg' })).toContain('lake.jpg');
    expect(translate('de', 'Select {name}', { name: 'foto.jpg' })).toContain('foto.jpg');
    expect(translate('uk', 'No results for “{query}”', { query: 'kot' })).toContain('kot');
    expect(translate('en', 'Unknown {value}', { value: 'x' })).toBe('Unknown x');
    expect(translate('en', 'Unknown {value}')).toBe('Unknown {value}');
  });

  it('uses language plural rules for counts', () => {
    expect(pluralizeKey('en', 'photo', 1)).toBe('1 photo');
    expect(pluralizeKey('en', 'photo', 2)).toBe('2 photos');
    expect(pluralizeKey('pl', 'photo', 1)).toBe('1 zdjęcie');
    expect(pluralizeKey('pl', 'photo', 2)).toBe('2 zdjęcia');
    expect(pluralizeKey('pl', 'photo', 5)).toBe('5 zdjęć');
    expect(pluralizeKey('pl', 'photo', 22)).toBe('22 zdjęcia');
    expect(pluralizeKey('pl', 'photo', 0)).toBe('0 zdjęć');
    expect(pluralizeKey('ru', 'photo', 1)).toBe('1 фото');
    expect(pluralizeKey('ru', 'photo', 2)).toBe('2 фотографии');
    expect(pluralizeKey('ru', 'photo', 5)).toBe('5 фотографий');
    expect(pluralizeKey('ja', 'photo', 2)).toBe('写真2枚');
    expect(pluralizeKey('de', 'item', 3)).toBe('3 Elemente');
    expect(pluralizeKey('fr', 'folder', 2)).toBe('2 dossiers');
    expect(pluralizeKey('en', 'copyFiles', 2)).toBe('Copy 2 files');
    expect(pluralizeKey('en', 'copyFiles', 1)).toBe('Copy file');
    for (const { code } of LANGUAGES) {
      for (const count of [0, 1, 2, 5, 11, 24]) {
        const text = pluralizeKey(code, 'photo', count);
        expect(text, `${code} plural ${count}`).toContain(String(count));
        expect(text, `${code} plural ${count}`).not.toContain('{count}');
        expect(text, `${code} plural ${count}`).not.toContain('undefined');
      }
    }
  });

  it('provides a complete generated plural table for every non-English language', () => {
    const keys = Object.keys(GENERATED_PLURALS.de);
    expect(keys).toEqual(expect.arrayContaining(['photo', 'video', 'folder', 'item', 'file', 'image', 'result', 'path', 'copyFiles', 'copyImages']));
    for (const code of Object.keys(GENERATED_TRANSLATIONS)) {
      for (const key of keys) {
        expect(GENERATED_PLURALS[code]?.[key]?.other, `${code}.${key}`).toContain('{count}');
      }
    }
  });
});

describe('localized formatting', () => {
  it('switches dates and numbers with the active language', () => {
    const stamp = new Date(2026, 11, 30, 14, 5).getTime();
    expect(getLanguage()).toBe('en');
    expect(formatMonthYear(stamp)).toBe('December 2026');
    expect(formatShortDate(stamp)).toBe('Dec 30, 2026');
    expect(formatNumber(7135)).toBe('7,135');

    setLanguage('pl');
    expect(getLanguage()).toBe('pl');
    expect(formatMonthYear(stamp)).toBe('grudzień 2026');
    expect(formatShortDate(stamp)).toBe('30 gru 2026');
    expect(formatNumber(1.5)).toBe('1,5');

    setLanguage('de');
    expect(formatMonthYear(stamp)).toBe('Dezember 2026');
    expect(formatShortDate(stamp)).toBe('30. Dez. 2026');

    setLanguage('ja');
    expect(formatMonthYear(stamp)).toBe('2026年12月');

    setLanguage('en');
    expect(formatMonthYear(stamp)).toBe('December 2026');
  });
});
