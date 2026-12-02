import { translations } from './translations';

type Language = 'nl' | 'en';
export type MessageKey = keyof typeof translations;

const preferenceKey = 'smaland.language';
const listeners = new Set<() => void>();

function loadLanguage(): Language {
  try {
    return localStorage.getItem(preferenceKey) === 'nl' ? 'nl' : 'en';
  } catch {
    return 'en';
  }
}

let language = loadLanguage();
const decimals = {
  nl: new Intl.NumberFormat('nl', { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
  en: new Intl.NumberFormat('en', { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
};

export function t(key: MessageKey, values?: Record<string, string | number>) {
  const message = translations[key][language];
  return values ? message.replace(/\{(\w+)\}/g, (token, name: string) => String(values[name] ?? token)) : message;
}

export function formatDecimal(value: number) {
  return decimals[language].format(value);
}

export function onLanguageChange(update: () => void) {
  listeners.add(update);
}

export function setLabel(node: HTMLElement, label: string) {
  const text = [...node.childNodes].find(child => child.nodeType === Node.TEXT_NODE && child.textContent?.trim());
  if (text) text.textContent = text.textContent!.replace(text.textContent!.trim(), () => label);
  else node.append(label);
}

const translatedAttributes = ['aria-label', 'title', 'placeholder', 'content'] as const;

export function translateMarkup(root: ParentNode) {
  for (const node of root.querySelectorAll<HTMLElement>('[data-i18n]')) {
    setLabel(node, t(node.dataset.i18n as MessageKey));
  }
  for (const attribute of translatedAttributes) {
    for (const node of root.querySelectorAll(`[data-i18n-${attribute}]`)) {
      const key = node.getAttribute(`data-i18n-${attribute}`) as MessageKey;
      node.setAttribute(attribute, t(key));
    }
  }
}

export function bindLanguageToggle() {
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-language-toggle]');

  function update() {
    document.documentElement.lang = language;
    translateMarkup(document);
    const next = language === 'nl' ? 'en' : 'nl';
    for (const button of buttons) {
      button.lang = next;
      button.textContent = next.toUpperCase();
      button.title = next === 'en' ? 'Switch to English' : 'Schakel over naar Nederlands';
      button.setAttribute('aria-label', button.title);
    }
  }

  update();
  function switchLanguage() {
    language = language === 'nl' ? 'en' : 'nl';
    try { localStorage.setItem(preferenceKey, language); } catch { /* Use the selection for this session. */ }
    update();
    for (const listener of listeners) listener();
  }
  for (const button of buttons) button.addEventListener('click', switchLanguage);
}
