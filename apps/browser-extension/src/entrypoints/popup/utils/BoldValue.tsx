import React from 'react';

/** Placeholder to pass as the value of a translated text, where withBoldValue shows the real value in bold. */
export const BOLD_MARK = '\u0000';

/**
 * Show a translated text with `value` in bold where the text has BOLD_MARK.
 */
export function withBoldValue(text: string, value: string): React.ReactNode {
  const [before, after = ''] = text.split(BOLD_MARK);
  return <>{before}<strong>{value}</strong>{after}</>;
}
