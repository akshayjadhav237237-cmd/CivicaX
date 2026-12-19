import { Languages } from 'lucide-react';
import { useLanguageStore } from '../../stores/languageStore';

/**
 * English ⇄ Hindi switch. The label is always written in the language you
 * would switch TO, so someone who reads only that language can find it.
 * data-no-translate keeps the page translator from rewriting the label.
 */
export function LanguageToggle({ className = '' }) {
  const language = useLanguageStore((s) => s.language);
  const toggleLanguage = useLanguageStore((s) => s.toggleLanguage);
  const toHindi = language !== 'hi';
  const label = toHindi ? 'हिंदी' : 'English';

  return (
    <button
      type="button"
      onClick={toggleLanguage}
      data-no-translate
      lang={toHindi ? 'hi' : 'en'}
      aria-label={toHindi ? 'हिंदी में देखें (Switch to Hindi)' : 'Switch to English (अंग्रेज़ी में देखें)'}
      title={toHindi ? 'हिंदी में देखें' : 'Switch to English'}
      className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold transition-colors ${className}`}
    >
      <Languages className="h-4 w-4" aria-hidden />
      <span>{label}</span>
    </button>
  );
}
