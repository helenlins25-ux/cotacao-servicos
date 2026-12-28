import test from 'node:test';
import assert from 'node:assert/strict';
import { analisarControleStractton, interpretarCsv } from '../src/importacao.js';

const cab = 'data,Cliente,Parceiro,Origem,UF,Destino,UF,Seviço,Veiculo,Frete abalog,Valor Frete,%,Profit - Parceiro,Satatus,Observação';
const csv = (...linhas) => `,,,Controle Stractton - 2026\n${cab}\n${linhas.join('\n')}\n,Financeiro Stractton- 2026\n`;

test('le a planilha completa com comercial e divisao dos Profits', () => {
  const texto = `,,,,,,,Controle Stractton - 2026
,Data,Cliente,Comercial,Parceiro,Origem,UF,Destino,UF,Seviço,Veiculo,Valor Frete,vl. Frete sem o Profit,0.02,Profit - Total,Profit - Stractton,Profit - Parcero,Satatus,Observação
,46086,Embravision,Carlos Costa,ELO,Suape,PE,Santa Rita,PB,Transporte,CNTR,"R$ 4.100,00",3500,3430,"R$ 600,00",300,300,Pago,
,46186,Multivisão,Tiago Santana,Abalog,Itajai,SC,Vargem Grande Paulista,SP,Transporte,CNTR,11000,9800,9604,1200,600,600,Pago,"R$1.200,00 para o Caio"
,46373,Tools World,Tiago Santana,Abalog,Itajai,SC,Aruja,SP,Transporte,Truck bau,0,0,0,500,250,250,Aguardando pagamento,
,,,Financeiro Stractton- 2026
`;
  const r = analisarControleStractton(texto);
  assert.equal(r.erros.length, 0);
  assert.equal(r.registros.length, 3);
  const op = r.registros[0];
  assert.equal(op.comercial, 'Carlos');
  assert.equal(op.valorFreteCliente, 4100);
  assert.equal(op.valorFrete, 3500);
  assert.equal(op.valorFreteSemProfit, 3500);
  assert.equal(op.valorFreteAposPercentual, 3430);
  assert.equal(op.percentual, 0.02);
  assert.equal(op.profitTotal, 600);
  assert.equal(op.profitStractton, 300);
  assert.equal(op.profitParceiro, 300);
  assert.equal(r.registros[1].comercial, 'Tiago');
  assert.equal(r.registros[2].valorFrete, 0);
});

test('aceita CSV do Excel separado por ponto e vírgula', () => {
  const texto = `;;;Controle Stractton - 2026\ndata;Cliente;Parceiro;Origem;UF;Destino;UF;Serviço;Veiculo;Frete abalog;Valor Frete;%;Profit - Parceiro;Status\n46086;Embravision;ELO;Suape;PE;Santa Rita;PB;Transporte;CNTR;;4100;2;600;Pago\n`;
  const r = analisarControleStractton(texto);
  assert.equal(r.registros.length, 1);
  assert.equal(r.registros[0].valorFrete, 4100);
  assert.equal(r.registros[0].percentual, 0.02);
});

test('interpreta aspas, virgulas e quebras do CSV', () => {
  assert.deepEqual(interpretarCsv('a,"b,b","c""d"\r\n'), [['a', 'b,b', 'c"d']]);
});

test('converte data Excel, moeda brasileira e percentual da planilha', () => {
  const r = analisarControleStractton(csv(
    '46086,Embravision,ELO,Suape,PE,Santa Rita,PB,Transporte,CNTR,,"R$ 4.100,00",2,"R$ 600,00",Pago,'
  ));
  assert.equal(r.registros.length, 1);
  const op = r.registros[0];
  assert.equal(op.data, '2026-03-05');
  assert.equal(op.cliente, 'Embravision');
  assert.equal(op.comercial, 'Carlos');
  assert.equal(op.parceiro, 'ELO');
  assert.equal(op.valorFrete, 4100);
  assert.equal(op.percentual, 0.02);
  assert.equal(op.profitParceiro, 600);
  assert.equal(op.recebido, true);
});

test('preserva 0%, 1% e 3% sem aplicar 2% automaticamente', () => {
  const r = analisarControleStractton(csv(
    '46086,Embravision,ELO,A,SC,B,SP,Transporte,CNTR,,1000,0,0,Pago,',
    '46087,Embravision,ELO,A,SC,C,SP,Transporte,CNTR,,1000,0.01,0,Pago,',
    '46088,Embravision,ELO,A,SC,D,SP,Transporte,CNTR,,1000,1%,0,Pago,',
    '46089,Embravision,ELO,A,SC,E,SP,Transporte,CNTR,,1000,3,0,Pago,',
    '46090,Embravision,ELO,A,SC,F,SP,Transporte,CNTR,,1000,,0,Pago,'
  ));
  assert.deepEqual(r.registros.map((x) => x.percentual), [0, 0.01, 0.01, 0.03, 0]);
});

test('mantem cancelada fora do fechamento e detecta percentual suspeito', () => {
  const r = analisarControleStractton(csv(
    '46204,Embravision,Abalog,Navegantes,SC,Betim,MG,Transporte,Carreta,,Cancelada,Cancelada,Cancelada,Cancelada,',
    '46160,Embravision,Abalog,Navegantes,SC,Ibitinga,SP,Transporte,Carreta,,9300,186,200,Pago,'
  ));
  assert.equal(r.registros[0].cancelada, true);
  assert.equal(r.erros.length, 1);
  assert.match(r.erros[0].texto, /percentual fora do limite/);
});

test('ignora duplicata exata e rejeita cliente sem comercial', () => {
  const linha = '46218,Grizzin,Abalog,Garuva,SC,Anapolis,GO,Transporte,Carreta,,16500,0.02,100,Aguardando pagamento,';
  const r = analisarControleStractton(csv(linha, linha,
    '46219,Cliente Novo,Abalog,Garuva,SC,Anapolis,GO,Transporte,Carreta,,1000,0.02,0,Pago,'
  ));
  assert.equal(r.registros.length, 1);
  assert.equal(r.resumo.duplicadasArquivo, 1);
  assert.match(r.erros[0].texto, /cliente sem comercial definido/);
});

test('mantem a identidade ao completar valores ou corrigir a situação', () => {
  const antigo = analisarControleStractton(csv(
    '46086,Embravision,ELO,Suape,PE,Santa Rita,PB,Transporte,CNTR,,4100,2,300,Aguardando pagamento,'
  )).registros[0];
  const completo = analisarControleStractton(`,Data,Cliente,Comercial,Parceiro,Origem,UF,Destino,UF,Seviço,Veiculo,Valor Frete,vl. Frete sem o Profit,0.02,Profit - Total,Profit - Stractton,Profit - Parcero,Satatus,Observação\n,46086,Embravision,Carlos Costa,ELO,Suape,PE,Santa Rita,PB,Transporte,CNTR,4100,3500,3430,600,300,300,Pago,\n`).registros[0];
  assert.equal(antigo.chave, completo.chave);
});

test('nao confunde operacoes iguais com valores financeiros diferentes', () => {
  const r = analisarControleStractton(csv(
    '46218,Grizzin,Abalog,Garuva,SC,Anapolis,GO,Transporte,Carreta,,16500,0.02,100,Aguardando pagamento,',
    '46218,Grizzin,Abalog,Garuva,SC,Anapolis,GO,Transporte,Carreta,,16500,0.03,200,Pago,'
  ));
  assert.equal(r.registros.length, 2);
  assert.equal(r.resumo.duplicadasArquivo, 0);
  assert.notEqual(r.registros[0].chave, r.registros[1].chave);
});

test('rejeita data impossível, percentual textual e valores negativos', () => {
  const r = analisarControleStractton(csv(
    '31/02/2026,Embravision,ELO,A,SC,B,SP,Transporte,CNTR,,1000,2,0,Pago,',
    '46086,Embravision,ELO,A,SC,C,SP,Transporte,CNTR,,1000,abc,0,Pago,',
    '46087,Embravision,ELO,A,SC,D,SP,Transporte,CNTR,,R$ -10,2,0,Pago,'
  ));
  assert.equal(r.registros.length, 0);
  assert.equal(r.erros.length, 3);
  assert.match(r.erros[0].texto, /data inválida/);
  assert.match(r.erros[1].texto, /percentual inválido/);
  assert.match(r.erros[2].texto, /valor do frete.*inválido/i);
});

test('rejeita Profit Stractton explícito inválido', () => {
  const texto = `data,Cliente,Parceiro,Origem,UF,Destino,UF,Seviço,Veiculo,Frete abalog,Valor Frete,%,Profit - Parceiro,Profit Stractton,Satatus\n46086,Embravision,ELO,A,SC,B,SP,Transporte,CNTR,,1000,2,0,abc,Pago\n`;
  const r = analisarControleStractton(texto);
  assert.equal(r.registros.length, 0);
  assert.match(r.erros[0].texto, /Profit Stractton inválido/);
});

test('interpreta uma casa decimal sem aumentar o valor em dez vezes', () => {
  const r = analisarControleStractton(csv(
    '46086,Embravision,ELO,A,SC,B,SP,Transporte,CNTR,,"10,5",2,0,Pago,'
  ));
  assert.equal(r.registros[0].valorFrete, 10.5);
});

test('marca células vazias como não informadas para atualização segura', () => {
  const texto = `,Data,Cliente,Comercial,Parceiro,Origem,UF,Destino,UF,Seviço,Veiculo,Valor Frete,vl. Frete sem o Profit,0.02,Profit - Total,Profit - Stractton,Profit - Parcero,Satatus,Observação\n,46086,Embravision,Carlos Costa,ELO,Suape,PE,Santa Rita,PB,Transporte,CNTR,,,,,,,,\n`;
  const op = analisarControleStractton(texto).registros[0];
  assert.equal(op.valorFreteInformado, false);
  assert.equal(op.profitStracttonInformado, false);
  assert.equal(op.profitParceiroInformado, false);
  assert.equal(op.statusInformado, false);
  assert.equal(op.observacoesInformadas, false);
});

test('nao interpreta quadros financeiros depois da tabela de operacoes', () => {
  const r = analisarControleStractton(csv(
    '46086,Timbro,Sanco,A,SC,B,SP,Transporte,Truck,,1000,0.02,100,Pago,'
  ) + 'Serviço,Valor,Frequencia\nContabilidade,200,Mensal\n');
  assert.equal(r.registros.length, 1);
});

import { analisarContasAPagar } from '../src/importacao.js';

const tabelaContas = `,Financeiro Stractton- 2026,,,,,,,,,
Serviço,Valor,Frequencia,Data,Julho,Agosto,Setembro,Observação
Contabilidade,"R$ 200,00",Mensal,10,"R$ 200,00","R$ 200,00","R$ 200,00",
Emprestimo Nubank viagem,"R$ 923,71",2 vezes,31,-,"R$ 923,71","R$ 923,71",Emprestimo quitado
Porta da PortoEx,"R$ 350,00",Uma vez,-,-,"R$ 350,00",-,
Total,,,,"R$ 200,00","R$ 1.473,71","R$ 1.123,71",
`;

test('contas a pagar: um lançamento por mês, vencimento pelo dia da coluna Data', () => {
  const r = analisarContasAPagar(tabelaContas);
  assert.equal(r.ano, 2026);
  assert.equal(r.registros.length, 6);
  const cont = r.registros.filter((x) => x.servico === 'Contabilidade').map((x) => x.vencimento);
  assert.deepEqual(cont, ['2026-07-10', '2026-08-10', '2026-09-10']);
  assert.equal(r.avisos.filter((a) => /Total de/.test(a.texto)).length, 0);
});

test('contas a pagar: dia 31 respeita o fim do mês, parcelas numeradas e quitado pela observação', () => {
  const r = analisarContasAPagar(tabelaContas);
  const emp = r.registros.filter((x) => /Emprestimo/.test(x.servico));
  assert.deepEqual(emp.map((x) => x.descricao), ['Emprestimo Nubank viagem (1/2)', 'Emprestimo Nubank viagem (2/2)']);
  assert.deepEqual(emp.map((x) => x.vencimento), ['2026-08-31', '2026-09-30']);
  assert.ok(emp.every((x) => x.quitado));
  assert.equal(emp[0].categoria, 'Empréstimo');
});

test('contas a pagar: sem dia vira dia 1 com aviso; total divergente é avisado; chave é estável', () => {
  const r = analisarContasAPagar(tabelaContas.replace('"R$ 1.473,71"', '"R$ 9,99"'));
  assert.ok(r.avisos.some((a) => /sem dia de vencimento/.test(a.texto)));
  assert.ok(r.avisos.some((a) => /Total de agosto/.test(a.texto)));
  assert.equal(r.registros.find((x) => x.servico === 'Porta da PortoEx').vencimento, '2026-08-01');
  const outra = analisarContasAPagar(tabelaContas);
  assert.deepEqual(r.registros.map((x) => x.chave), outra.registros.map((x) => x.chave));
});

test('contas a pagar: arquivo sem a tabela devolve null', () => {
  assert.equal(analisarContasAPagar(',Data,Cliente,Parceiro,Origem,Destino,Valor Frete\n'), null);
});
