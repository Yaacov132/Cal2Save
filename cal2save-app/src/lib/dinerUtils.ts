/**
 * Smart parser for free-text diner names in Hebrew & English
 * Handles: "יעקב אביעד ואיתיאל", "יעקב, אביעד, איתיאל", "יעקב ואביעד", "דניאל", etc.
 */
export function parseDinerNames(input: string): string[] {
  if (!input || !input.trim()) return [];
  const raw = input.trim();
  const hasComma = raw.includes(',') || raw.includes(';') || raw.includes('\n');
  let tokens: string[] = [];

  if (hasComma) {
    const parts = raw.split(/[,;\n\r\t/\\+&]+/).map(p => p.trim()).filter(Boolean);
    for (const part of parts) {
      const subParts = part.split(/\s+ו(?=[\u0590-\u05FF\w])|\s+and\s+/i);
      for (const sp of subParts) {
        let trimmed = sp.trim();
        if (trimmed.length > 2 && trimmed.startsWith('ו') && !trimmed.startsWith('וו')) {
          trimmed = trimmed.substring(1).trim();
        }
        if (trimmed) tokens.push(trimmed);
      }
    }
  } else {
    const withDelimiter = raw
      .replace(/\s+ו(?=[\u0590-\u05FF\w])/g, ' __SEP__ ')
      .replace(/\s+and\s+/gi, ' __SEP__ ');

    const words = withDelimiter.split(/\s+/).filter(Boolean);
    for (const word of words) {
      if (word === '__SEP__') continue;
      let trimmed = word.trim();
      if (trimmed.length > 2 && trimmed.startsWith('ו') && !trimmed.startsWith('וו')) {
        trimmed = trimmed.substring(1).trim();
      }
      if (trimmed) tokens.push(trimmed);
    }
  }

  const unique: string[] = [];
  for (const t of tokens) {
    const clean = t.trim();
    if (clean && !unique.includes(clean)) {
      unique.push(clean);
    }
  }

  return unique;
}
