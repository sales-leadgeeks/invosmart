import { describe, expect, it } from 'vitest';

import { formatCurrency, getCurrencySymbol } from '@/lib/currency';

describe('currency formatting', () => {
  it('formats stored IDR totals without a minor-unit conversion', () => {
    expect(formatCurrency(1_000_000, 'IDR')).toContain('1.000.000');
  });

  it('formats nominal foreign-currency amounts with decimals', () => {
    expect(formatCurrency(125.5, 'USD')).toContain('125.50');
  });

  it('defaults omitted currency values to IDR', () => {
    expect(formatCurrency(50_000)).toContain('50.000');
  });

  it.each([
    ['IDR', 'Rp 1.234.567'],
    ['USD', '$1,234,567.00'],
    ['SGD', 'S$1,234,567.00'],
    ['AUD', 'A$1,234,567.00'],
    ['EUR', '1.234.567,00 €'],
    ['JPY', '¥1,234,567'],
  ])('prints %s with its own symbol', (currency, expected) => {
    expect(formatCurrency(1_234_567, currency).replace(/\u00a0/g, ' ')).toBe(expected);
  });

  it('never shows an unknown currency as rupiah', () => {
    expect(formatCurrency(1_234.5, 'chf')).toBe('CHF 1,234.50');
  });

  it('normalizes currency codes for symbol lookup', () => {
    expect(getCurrencySymbol('usd')).toBe('$');
  });
});
