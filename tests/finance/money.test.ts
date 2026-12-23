import { expect, it } from 'vitest';
import { fmtK, fmtVnd, parseAmount, parseSigned } from '../../src/finance/ui/money';

it('FIN-MONEY đọc số tiền kiểu Việt Nam', () => {
  expect(parseAmount('45')).toBe(45);
  expect(parseAmount('45,5')).toBe(45.5);
  expect(parseAmount('45.5')).toBe(45.5);
  expect(parseAmount(' 1 200 ')).toBe(1200);
  for (const bad of ['0', '-5', 'abc', '1,2,3', '', '1.000,5', ',5']) {
    expect(parseAmount(bad)).toBeNull();
  }
  expect(parseSigned('-12,5')).toBe(-12.5);
  expect(parseSigned('0')).toBe(0);
  expect(parseSigned('x')).toBeNull();
});

it('FIN-MONEY hiện số tiền', () => {
  expect(fmtVnd(45)).toBe('45.000 đ');
  expect(fmtVnd(45.5)).toBe('45.500 đ');
  expect(fmtK(2950)).toBe('2.950');
  expect(fmtK(-45.5)).toBe('−45,5');
});
