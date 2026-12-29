import test from 'node:test';
import assert from 'node:assert/strict';
import { faturamentoDe, baseFreteDe } from '../src/negocio.js';

const cot = { fechado_em: '2026-01-01', valor_fechado: 10000, comissao_variavel: 1000 };

test('novas cotações: 2% sobre (frete - Profit Stractton) + Profit Stractton', () => {
  assert.equal(baseFreteDe(cot), 9000);
  assert.equal(faturamentoDe(cot), 1180);
});

test('sem Profit Stractton: 2% sobre o frete inteiro', () => {
  assert.equal(faturamentoDe({ ...cot, comissao_variavel: 0 }), 200);
});

test('histórico importado não desconta o profit de novo', () => {
  assert.equal(faturamentoDe({ ...cot, registro_historico: 'sim' }), 1200);
});
