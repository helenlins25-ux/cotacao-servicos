import test from 'node:test';
import assert from 'node:assert/strict';
import { lerLinhasPlanilha, lerDataPlanilha, lerSituacao } from '../src/lote.js';

const COM = ['Carlos', 'Everton', 'Tiago'];
const T = '\t';

test('datas: dd/mm/aaaa, dd/mm/aa, ISO e número do Excel', () => {
  assert.equal(lerDataPlanilha('05/03/2026'), '2026-03-05');
  assert.equal(lerDataPlanilha('5/3/26'), '2026-03-05');
  assert.equal(lerDataPlanilha('2026-03-05'), '2026-03-05');
  assert.equal(lerDataPlanilha('46086'), '2026-03-05');
  assert.equal(lerDataPlanilha('xx/03/2026'), '');
});

test('situação: Pago, Cancelada, Falta de pagamento e desconhecida', () => {
  assert.equal(lerSituacao('Pago').chave, 'pago');
  assert.equal(lerSituacao('Cancelada').chave, 'cancelada');
  assert.equal(lerSituacao('Falta de pagamento').chave, 'falta_pagamento');
  assert.ok(lerSituacao('Talvez').aviso);
});

test('linha colada do Excel vira os campos do lançamento (cabeçalho ignorado, comercial pelo primeiro nome)', () => {
  const texto = [
    ['Data', 'Cliente', 'Comercial', 'Parceiro', 'Origem', 'UF', 'Destino', 'UF', 'Serviço', 'Veículo', 'Valor Frete', '2%', 'Profit - Stractton', 'Profit - Parceiro', 'Status', 'Observação'].join(T),
    ['05/03/2026', 'Embravision', 'Carlos Costa', 'ELO', 'Suape', 'PE', 'Santa Rita', 'PB', 'Transporte', 'CNTR', 'R$ 4.100,00', '', 'R$ 300,00', 'R$ 300,00', 'Pago', ''].join(T),
    ['22/05/2026', 'Sullifibra', 'Carlos Costa', 'Sanco', 'Varzea Paulista', 'SP', 'Palhoça', 'SC', 'Transporte', 'Carreta Sider', 'Cancelada', '', 'Cancelada', 'Cancelada', 'Cancelada', ''].join(T),
  ].join('\n');
  const r = lerLinhasPlanilha(texto, COM);
  assert.equal(r.length, 2);
  assert.equal(r[0].erro, '');
  assert.equal(r[0].campos.comercial, 'Carlos');
  assert.equal(r[0].campos.valor_frete, 'R$ 4.100,00');
  assert.equal(r[0].campos.situacao, 'pago');
  // cancelada: valores de texto nos campos de dinheiro não geram erro
  assert.equal(r[1].erro, '');
  assert.equal(r[1].campos.situacao, 'cancelada');
  assert.equal(r[1].campos.valor_frete, '');
});

test('linha com data ruim ou comercial desconhecido aparece com erro, sem travar as outras', () => {
  const r = lerLinhasPlanilha(['xx/07/2026', 'A', 'Fulano', 'P', 'O', 'SC', 'D', 'SP', '', '', 'R$ 100,00', '', '', '', 'Pago', ''].join(T), COM);
  assert.match(r[0].erro, /data inválida/);
  assert.match(r[0].erro, /comercial não reconhecido/);
});
