import { test, expect } from 'vitest';
import { csvCell, toCsv } from '../src/lib/csv.js';

test('formula-looking cells are neutralized', () => {
  expect(csvCell('=1+1')).toBe("'=1+1");
  expect(csvCell('+44 7700 900123')).toBe("'+44 7700 900123");
  expect(csvCell('-5')).toBe("'-5");
  expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
  expect(csvCell('\tcmd')).toBe("'\tcmd");
  expect(csvCell('safe text')).toBe('safe text');
  expect(csvCell(null)).toBe('');
});

test('quotes, commas and newlines stay inside one cell', () => {
  expect(csvCell('Smith, Jane')).toBe('"Smith, Jane"');
  expect(csvCell('say "hi"')).toBe('"say ""hi"""');
  expect(csvCell('line1\nline2')).toBe('"line1\nline2"');
});

test('rows are joined with CRLF and every cell is checked', () => {
  const csv = toCsv([
    ['When', 'Detail'],
    ['2026-12-02', '=HYPERLINK("http://evil.invalid")'],
  ]);
  expect(csv).toBe('When,Detail\r\n2026-12-02,"\'=HYPERLINK(""http://evil.invalid"")"');
  expect(csv).not.toContain('\r\n=HYPERLINK');
});