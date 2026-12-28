import React from 'react';

/**
 * A value inside a sentence, such as a username, set apart from the text around it.
 * Other platform implementations: InlineValue.tsx (browser extension, mobile).
 */
const InlineValue: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <code className="rounded bg-black/5 px-1 py-0.5 font-mono font-semibold break-all dark:bg-white/10">{children}</code>
);

export default InlineValue;
