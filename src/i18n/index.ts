import type { Language } from '../types';
import { useApp } from '../context/AppContext';

type Dict = Record<string, string>;
export interface StringModule {
  en: Dict;
  th: Dict;
}

// Every file in ./strings contributes keys, namespaced by screen (e.g. "home.start").
const modules = import.meta.glob<{ default: StringModule }>('./strings/*.ts', {
  eager: true,
});

const dictionaries: Record<Language, Dict> = { en: {}, th: {} };
for (const mod of Object.values(modules)) {
  Object.assign(dictionaries.en, mod.default.en);
  Object.assign(dictionaries.th, mod.default.th);
}

export type TParams = Record<string, string | number>;
export type TFn = (key: string, params?: TParams) => string;

/**
 * Translate a key. If params.n is provided, "<key>_one" / "<key>_other" are
 * preferred (Thai uses the same forms), falling back to "<key>".
 */
export function translate(lang: Language, key: string, params?: TParams): string {
  const dict = dictionaries[lang] ?? dictionaries.en;
  let template: string | undefined;
  if (params && typeof params.n === 'number') {
    const suffix = params.n === 1 ? '_one' : '_other';
    template = dict[key + suffix] ?? dictionaries.en[key + suffix];
  }
  template = template ?? dict[key] ?? dictionaries.en[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) =>
    params[name] !== undefined ? String(params[name]) : `{${name}}`
  );
}

export function useT(): { t: TFn; lang: Language } {
  const { settings } = useApp();
  const lang = settings.language;
  const t: TFn = (key, params) => translate(lang, key, params);
  return { t, lang };
}

/** Localized display name for exercises and routines (falls back to English). */
export function localName(
  item: { name: string; nameTh?: string } | null | undefined,
  lang: Language,
  fallback = ''
): string {
  if (!item) return fallback;
  return lang === 'th' && item.nameTh ? item.nameTh : item.name;
}

export function missingKeys(): string[] {
  return Object.keys(dictionaries.en).filter((k) => !(k in dictionaries.th));
}
