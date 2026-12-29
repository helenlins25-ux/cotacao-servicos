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

import { vencimentoPadraoReceber, vencimentoReceberDe } from '../src/negocio.js';

test('vencimento padrão: dia 10 do mês seguinte ao fechamento (fuso de Brasília)', () => {
  assert.equal(vencimentoPadraoReceber({ fechado_em: '2026-03-15T14:00:00.000Z' }), '2026-04-10');
  assert.equal(vencimentoPadraoReceber({ fechado_em: '2026-12-31T23:30:00.000Z' }), '2027-01-10');
  // 01:00 UTC de 01/04 ainda é 31/03 em Brasília -> vence em 10/04
  assert.equal(vencimentoPadraoReceber({ fechado_em: '2026-04-01T01:00:00.000Z' }), '2026-04-10');
});

test('vencimento do histórico usa o mês da operação; data manual tem prioridade', () => {
  assert.equal(vencimentoPadraoReceber({ registro_historico: 'sim', data_coleta: '2026-01-20', fechado_em: '2026-02-05T10:00:00Z' }), '2026-02-10');
  assert.equal(vencimentoReceberDe({ fechado_em: '2026-03-15T14:00:00.000Z', vencimento_receber: '2026-04-25' }), '2026-04-25');
  assert.equal(vencimentoPadraoReceber({}), '');
});

import { totaisFinanceiro } from '../src/negocio.js';

test('cartões do Contas a receber somam só a lista recebida (geral ou filtrada)', () => {
  const itens = [
    { bruto: 100, ir: 10, liquidoAposIR: 85, recebido: true, atrasado: false, vencimento: '2026-04-10', temBonif: true, bonificacao: 5, bonifPaga: true },
    { bruto: 40, ir: 4, liquidoAposIR: 36, recebido: false, atrasado: true, vencimento: '2026-05-10', temBonif: false, bonificacao: 0, bonifPaga: false },
  ];
  const geral = totaisFinanceiro(itens, '2026-05');
  assert.deepEqual([geral.bruto, geral.recebido, geral.aReceber, geral.atrasado, geral.venceNoMes, geral.pago], [140, 100, 40, 40, 40, 5]);
  const soAbril = totaisFinanceiro([itens[0]], '2026-04');
  assert.deepEqual([soAbril.bruto, soAbril.aReceber, soAbril.atrasado], [100, 0, 0]);
});
