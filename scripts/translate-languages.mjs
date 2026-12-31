// Generates src/lib/translations.ts for all supported languages except English and Polish.
// Polish lives in src/lib/i18n.ts and is maintained by hand; this script fetches the rest from
// the public Google Translate endpoint and caches every result under node_modules/.cache.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const i18nPath = path.join(root, 'src', 'lib', 'i18n.ts');
const cachePath = path.join(root, 'node_modules', '.cache', 'photelly-translations.json');
const outputPath = path.join(root, 'src', 'lib', 'translations.ts');

const TARGETS = {
  de: 'de',
  it: 'it',
  es: 'es',
  fr: 'fr',
  pt: 'pt',
  ru: 'ru',
  uk: 'uk',
  cs: 'cs',
  sk: 'sk',
  zh: 'zh-CN',
  ja: 'ja',
  hi: 'hi',
  ko: 'ko',
};

// Words that are ambiguous for a context-free translator but appear as UI labels.
const OVERRIDES = {
  System: {
    de: 'System', it: 'Sistema', es: 'Sistema', fr: 'Système', pt: 'Sistema', ru: 'Системная', uk: 'Системна',
    cs: 'Systémový', sk: 'Systémový', zh: '跟随系统', ja: 'システム', hi: 'सिस्टम', ko: '시스템',
  },
  Light: {
    de: 'Hell', it: 'Chiaro', es: 'Claro', fr: 'Clair', pt: 'Claro', ru: 'Светлая', uk: 'Світла',
    cs: 'Světlý', sk: 'Světlý', zh: '浅色', ja: 'ライト', hi: 'हल्का', ko: '라이트',
  },
  Dark: {
    de: 'Dunkel', it: 'Scuro', es: 'Oscuro', fr: 'Sombre', pt: 'Escuro', ru: 'Тёмная', uk: 'Темна',
    cs: 'Tmavý', sk: 'Tmavý', zh: '深色', ja: 'ダーク', hi: 'गहरा', ko: '다크',
  },
  Open: {
    de: 'Öffnen', it: 'Apri', es: 'Abrir', fr: 'Ouvrir', pt: 'Abrir', ru: 'Открыть', uk: 'Відкрити',
    cs: 'Otevřít', sk: 'Otvoriť', zh: '打开', ja: '開く', hi: 'खोलें', ko: '열기',
  },
  Change: {
    de: 'Ändern', it: 'Cambia', es: 'Cambiar', fr: 'Changer', pt: 'Alterar', ru: 'Изменить', uk: 'Змінити',
    cs: 'Změnit', sk: 'Zmeniť', zh: '更改', ja: '変更', hi: 'बदलें', ko: '변경',
  },
  Import: {
    de: 'Importieren', it: 'Importa', es: 'Importar', fr: 'Importer', pt: 'Importar', ru: 'Импортировать',
    uk: 'Імпортувати', cs: 'Importovat', sk: 'Importovať', zh: '导入', ja: 'インポート', hi: 'आयात', ko: '가져오기',
  },
  Gallery: {
    zh: '图库',
  },
  Library: {
    de: 'Bibliothek', it: 'Libreria', es: 'Biblioteca', fr: 'Bibliothèque', pt: 'Biblioteca', ru: 'Библиотека',
    uk: 'Бібліотека', cs: 'Knihovna', sk: 'Knižnica', zh: '媒体库', ja: 'ライブラリ', hi: 'लाइब्रेरी', ko: '라이브러리',
  },
  'Local library': {
    es: 'Biblioteca local', ru: 'Локальная библиотека', uk: 'Локальна бібліотека', zh: '本地图库',
    ja: 'ローカル ライブラリ', hi: 'स्थानीय लाइब्रेरी', ko: '로컬 라이브러리',
  },
  'Appearance & language': {
    fr: 'Apparence et langue', zh: '外观和语言', ja: '外観と言語',
  },
  'Photo information': {
    fr: 'Informations sur la photo',
  },
  Zoom: {
    zh: '缩放',
  },
  Done: {
    es: 'Hecho',
  },
  No: {
    uk: 'Ні',
  },
  Photo: {
    fr: 'Photo',
  },
  Theme: {
    cs: 'Téma',
  },
  'Select (Ctrl+click)': {
    de: 'Auswählen (Strg+Klick)',
  },
};

// Hand-checked plural forms for labels the generic translator tends to mistranslate.
const PLURAL_OVERRIDES = {
  item: {
    de: { one: '{count} Element', other: '{count} Elemente' },
    it: { one: '{count} elemento', other: '{count} elementi', many: '{count} elementi' },
    es: { one: '{count} elemento', other: '{count} elementos', many: '{count} elementos' },
    fr: { one: '{count} élément', other: '{count} éléments', many: '{count} éléments' },
    pt: { one: '{count} item', other: '{count} itens', many: '{count} itens' },
    ru: { one: '{count} элемент', few: '{count} элемента', many: '{count} элементов', other: '{count} элементов' },
    uk: { one: '{count} елемент', few: '{count} елементи', many: '{count} елементів', other: '{count} елементів' },
  },
  path: {
    de: { one: '{count} Pfad', other: '{count} Pfade' },
    es: { one: '{count} ruta', other: '{count} rutas', many: '{count} rutas' },
  },
  file: {
    it: { one: '{count} file', other: '{count} file', many: '{count} file' },
  },
};

const PLURAL_KEYS = {
  photo: ['{count} photo', '{count} photos'],
  video: ['{count} video', '{count} videos'],
  folder: ['{count} folder', '{count} folders'],
  item: ['{count} item', '{count} items'],
  file: ['{count} file', '{count} files'],
  image: ['{count} image', '{count} images'],
  result: ['{count} result', '{count} results'],
  path: ['{count} path', '{count} paths'],
  copyFiles: ['Copy file', 'Copy {count} files'],
  copyImages: ['Copy image', 'Copy {count} images'],
};

const SLOW_SLAVIC_MANY = new Set(['ru', 'uk', 'cs', 'sk']);

function readKeys() {
  const i18n = readFileSync(i18nPath, 'utf8');
  const start = i18n.indexOf('const PL:');
  const end = i18n.indexOf('let currentLanguage');
  const plSource = i18n.slice(start, end);
  const keys = new Set();
  const keyPattern = /^\s*(['"])((?:\\.|(?!\1).)*)\1\s*:/gm;
  let match;
  while ((match = keyPattern.exec(plSource))) {
    keys.add(Function(`return ${match[1]}${match[2]}${match[1]}`)());
  }

  // Also collect every literal key passed to t() so a new string can never be missed.
  const files = [
    path.join(root, 'src', 'App.tsx'),
    ...readdirSync(path.join(root, 'src', 'components'))
      .filter((file) => file.endsWith('.tsx'))
      .map((file) => path.join(root, 'src', 'components', file)),
    path.join(root, 'src', 'lib', 'density.ts'),
  ];
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    for (const literal of source.matchAll(/\bt\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)) {
      keys.add(Function(`return ${literal[1]}${literal[2]}${literal[1]}`)());
    }
  }
  return [...keys].sort();
}

function loadCache() {
  try {
    return JSON.parse(readFileSync(cachePath, 'utf8'));
  } catch {
    return {};
  }
}

function saveCache(cache) {
  mkdirSync(path.dirname(cachePath), { recursive: true });
  writeFileSync(cachePath, JSON.stringify(cache, null, 1), 'utf8');
}

/** Replace {placeholders} and the brand name with numeric tokens the translator won't touch. */
function protect(text) {
  const vars = [];
  let result = text
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/Photelly/g, '[[99]]');
  result = result.replace(/\{(\w+)\}/g, (_match, name) => {
    const index = vars.length;
    vars.push(`{${name}}`);
    return `[[${index}]]`;
  });
  return { text: result, vars };
}

function unprotect(text, vars) {
  return text
    .replace(/\[\s*\[\s*99\s*\]\s*\]/gi, 'Photelly')
    .replace(/\[\s*\[\s*(\d+)\s*\]\s*\]/g, (match, index) => vars[Number(index)] ?? match)
    .replace(/\s+([.,;:!?])/g, '$1');
}

function tokensOk(source, translated) {
  const needed = [...source.matchAll(/\[\[\s*(\d+)\s*\]\]/g)].map((m) => `[[${m[1]}]]`);
  const haystack = translated.replace(/\s+/g, '');
  return needed.every((token) => haystack.includes(token));
}

async function requestBatch(tl, lines) {
  const query = lines.join('\n<<<>>>\n');
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(query)}`;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const joined = (data?.[0] ?? []).map((part) => part?.[0] ?? '').join('');
      const parts = joined.split(/\n\s*<<<>>>\s*\n/);
      if (parts.length === lines.length) return parts;
      throw new Error(`Expected ${lines.length} lines, got ${parts.length}`);
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
  throw new Error('unreachable');
}

async function translateMany(tl, sources, cache) {
  const results = new Map();
  const pending = [];
  const overrideKey = tl.slice(0, 2);
  for (const source of sources) {
    const override = OVERRIDES[source]?.[tl] ?? OVERRIDES[source]?.[overrideKey];
    if (override) {
      results.set(source, override);
      continue;
    }
    const key = `${tl}\u0000${source}`;
    if (Object.prototype.hasOwnProperty.call(cache, key) && cache[key] !== source) {
      results.set(source, cache[key]);
    } else {
      pending.push(source);
    }
  }

  let batch = [];
  let batchChars = 0;
  const flush = async () => {
    if (batch.length === 0) return;
    const current = batch;
    batch = [];
    batchChars = 0;
    let parts;
    try {
      parts = await requestBatch(tl, current.map((entry) => entry.protectedText));
    } catch (error) {
      // Fall back to single requests when the delimiter was mangled.
      parts = [];
      for (const entry of current) {
        try {
          const single = await requestBatch(tl, [entry.protectedText]);
          parts.push(single[0]);
        } catch {
          parts.push('');
        }
      }
    }
    for (let i = 0; i < current.length; i += 1) {
      const entry = current[i];
      let translated = parts[i] ?? '';
      if (!translated || !tokensOk(entry.protectedText, translated)) {
        // One more try on its own, in case a long batch confused the service.
        try {
          const single = await requestBatch(tl, [entry.protectedText]);
          if (single[0] && tokensOk(entry.protectedText, single[0])) translated = single[0];
        } catch {
          // Keep whatever we had.
        }
      }
      if (!translated || !tokensOk(entry.protectedText, translated)) {
        translated = '';
      }
      const finalText = translated ? unprotect(translated, entry.vars) : entry.source;
      cache[`${tl}\u0000${entry.source}`] = finalText;
      results.set(entry.source, finalText);
    }
    saveCache(cache);
  };

  for (const source of pending) {
    if (batch.length > 0 && (batch.length >= 35 || batchChars + source.length > 3200)) {
      await flush();
    }
    const guarded = protect(source);
    batch.push({ source, protectedText: guarded.text, vars: guarded.vars });
    batchChars += source.length + 12;
  }
  await flush();
  return results;
}

async function buildPlurals(cache) {
  const output = {};
  for (const [code, tl] of Object.entries(TARGETS)) {
    output[code] = {};
    const locale = { de: 'de-DE', it: 'it-IT', es: 'es-ES', fr: 'fr-FR', pt: 'pt-BR', ru: 'ru-RU', uk: 'uk-UA', cs: 'cs-CZ', sk: 'sk-SK', zh: 'zh-CN', ja: 'ja-JP', hi: 'hi-IN', ko: 'ko-KR' }[code];
    const categories = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
    const requests = new Map(); // sample phrase -> key for cache consistency
    const plan = [];
    for (const [key, [singular, plural]] of Object.entries(PLURAL_KEYS)) {
      plan.push({ key, singular, plural, categories });
      for (const category of categories) {
        const sample = sampleFor(category, code);
        if (sample === null) continue;
        const phrase = pluralPhrase(singular, plural, sample);
        if (!requests.has(phrase)) requests.set(phrase, true);
      }
    }
    const phrases = [...requests.keys()];
    const translated = await translateMany(tl, phrases, cache);
    for (const entry of plan) {
      const forms = {};
      for (const category of entry.categories) {
        const sample = sampleFor(category, code);
        if (sample === null) continue;
        const phrase = pluralPhrase(entry.singular, entry.plural, sample);
        const target = translated.get(phrase) || phrase;
        if (phrase.includes(String(sample))) {
          const pattern = new RegExp(`(^|[^\\d])${sample}(?=$|[^\\d])`);
          if (pattern.test(target)) {
            forms[category] = target.replace(pattern, '$1{count}');
          } else {
            // The numeral did not survive translation; fall back to the English form.
            forms[category] = phrase.replace(String(sample), '{count}');
          }
        } else {
          forms[category] = target;
        }
      }
      // Fill gaps: "many" for romance languages and fractions reuse "other".
      if (entry.categories.includes('other') && !forms.other) forms.other = forms.many;
      if (entry.categories.includes('many') && !forms.many) forms.many = forms.other;
      if (!forms.other) forms.other = forms.many || forms.one || entry.plural;
      output[code][entry.key] = { ...forms, ...(PLURAL_OVERRIDES[entry.key]?.[code] ?? {}) };
    }
  }
  return output;
}

function sampleFor(category, code) {
  if (category === 'one') return 1;
  if (category === 'few') return 2;
  if (category === 'many') return SLOW_SLAVIC_MANY.has(code) ? 5 : null;
  if (category === 'other') return SLOW_SLAVIC_MANY.has(code) ? 5 : 2;
  return null;
}

function pluralPhrase(singular, plural, sample) {
  if (sample === 1) return singular.replace('{count}', '1');
  return plural.replace('{count}', String(sample));
}

function escapeString(value) {
  return JSON.stringify(value);
}

async function main() {
  const keys = readKeys();
  console.log(`Translating ${keys.length} strings into ${Object.keys(TARGETS).length} languages…`);
  const cache = loadCache();
  const translations = {};
  for (const [code, tl] of Object.entries(TARGETS)) {
    const result = await translateMany(tl, keys, cache);
    translations[code] = {};
    for (const key of keys) translations[code][key] = result.get(key) ?? key;
    const changed = keys.filter((key) => translations[code][key] !== key).length;
    console.log(`  ${code}: ${changed}/${keys.length} translated`);
  }
  const plurals = await buildPlurals(cache);

  const lines = [
    '// Generated by scripts/translate-languages.mjs. Do not edit by hand.',
    '// Polish is maintained by hand in src/lib/i18n.ts.',
    '',
    'export type GeneratedPluralForms = Partial<Record<\'one\' | \'few\' | \'many\' | \'other\', string>>;',
    '',
    'export const GENERATED_TRANSLATIONS: Record<string, Record<string, string>> = {',
  ];
  for (const [code, entries] of Object.entries(translations)) {
    lines.push(`  ${code}: {`);
    for (const [key, value] of Object.entries(entries)) {
      lines.push(`    ${escapeString(key)}: ${escapeString(value)},`);
    }
    lines.push('  },');
  }
  lines.push('};', '', 'export const GENERATED_PLURALS: Record<string, Record<string, GeneratedPluralForms>> = {');
  for (const [code, entries] of Object.entries(plurals)) {
    lines.push(`  ${code}: {`);
    for (const [key, forms] of Object.entries(entries)) {
      lines.push(`    ${key}: ${JSON.stringify(forms)},`);
    }
    lines.push('  },');
  }
  lines.push('};', '');
  writeFileSync(outputPath, lines.join('\n'), 'utf8');
  console.log(`Wrote ${path.relative(root, outputPath)} (${lines.length} lines).`);
}

await main();
