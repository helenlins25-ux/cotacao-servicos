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
  assert.equal(geral.aReceberLiquido, 36);
  assert.equal(geral.recebidoLiquido, 85);
  const soAbril = totaisFinanceiro([itens[0]], '2026-04');
  assert.deepEqual([soAbril.bruto, soAbril.aReceber, soAbril.atrasado], [100, 0, 0]);
});

test('bruto − IR − profit do parceiro = líquido nos totais', () => {
  const itens = [
    { bruto: 1000, ir: 100, bonificacao: 300, liquidoAposIR: 600, recebido: false, atrasado: false, vencimento: '2026-05-10', temBonif: true, bonifPaga: false },
    { bruto: 500, ir: 50, bonificacao: 0, liquidoAposIR: 450, recebido: true, atrasado: false, vencimento: '2026-05-10', temBonif: false, bonifPaga: false },
  ];
  const t = totaisFinanceiro(itens, '2026-05');
  assert.equal(t.profitParceiro, 300);
  assert.equal(t.bruto - t.ir - t.profitParceiro, t.liquidoAposIR);
});

test('operação lançada no sistema: % sobre (frete − Profit Stractton) + Profit Stractton', () => {
  const c = { fechado_em: '2026-05-05T12:00:00.000Z', valor_fechado: 4100, comissao_variavel: 300, registro_historico: 'sim', lancamento_manual: 'sim', percentual_faturamento: 0.02 };
  assert.equal(baseFreteDe(c), 3800);
  assert.equal(faturamentoDe(c), 376);
  // histórico importado da planilha continua sem descontar de novo
  assert.equal(baseFreteDe({ ...c, lancamento_manual: null }), 4100);
});

import { profitParceiroNoLiquidoDe, faturamentoLiquidoDe, baseIRDe } from '../src/negocio.js';

test('exemplo da Helen: frete 4.100, Profit Stractton 300, Profit do parceiro 300 -> base 3.500, ganho 70, bruto 370', () => {
  const c = { fechado_em: '2026-03-05T12:00:00.000Z', valor_fechado: 4100, comissao_variavel: 300, bonificacao: 300, registro_historico: 'sim', lancamento_manual: 'sim', percentual_faturamento: 0.02 };
  assert.equal(baseFreteDe(c), 3500);
  // bruto = ganho 70 + Profit Stractton 300 + Profit do parceiro 300
  assert.equal(faturamentoDe(c), 670);
  assert.equal(baseIRDe(c), 370);
  assert.equal(profitParceiroNoLiquidoDe(c), 300);
  // liquido = 670 - IR 37 - 300 = 333
  assert.equal(faturamentoDe(c) - baseIRDe(c) * 0.10 - profitParceiroNoLiquidoDe(c), 333);
});

test('cotação normal usa a mesma base; importado da planilha mantém a conta antiga', () => {
  const normal = { fechado_em: '2026-03-05T12:00:00.000Z', valor_fechado: 4100, comissao_variavel: 300, bonificacao: 300 };
  assert.equal(baseFreteDe(normal), 3500);
  const antigo = { ...normal, registro_historico: 'sim' };
  assert.equal(baseFreteDe(antigo), 4100);
  assert.equal(profitParceiroNoLiquidoDe(antigo), 300);
});
