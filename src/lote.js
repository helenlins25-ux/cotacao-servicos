// Leitura de linhas coladas direto do Excel (colunas na ORDEM da planilha de controle):
// Data | Cliente | Comercial | Parceiro | Origem | UF | Destino | UF | Serviço | Veículo | Valor Frete | 2% | Profit Stractton | Profit Parceiro | Status | Observação
// A coluna "2%" é ignorada: o percentual usado é sempre 2% (padrão do sistema).

const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export const COLUNAS_LOTE = ['Data', 'Cliente', 'Comercial', 'Parceiro', 'Origem', 'UF', 'Destino', 'UF', 'Serviço', 'Veículo', 'Valor Frete', '2%', 'Profit Stractton', 'Profit Parceiro', 'Status', 'Observação'];

// "05/03/2026", "5/3/26", "2026-03-05" ou número de série do Excel -> "2026-03-05" (ou '')
export function lerDataPlanilha(v) {
  const t = String(v ?? '').trim();
  if (!t) return '';
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m) {
    let ano = Number(m[3]); if (ano < 100) ano += 2000;
    const mes = Number(m[2]), dia = Number(m[1]);
    if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return '';
    return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  }
  if (/^\d{5}(\.\d+)?$/.test(t)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(t)) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  return '';
}

export function lerComercial(v, lista) {
  const p = semAcento(v).split(/\s+/)[0];
  return lista.find((c) => semAcento(c) === p) || '';
}

export function lerSituacao(v) {
  const t = semAcento(v);
  if (!t) return { chave: 'a_receber', aviso: 'Status em branco: lançado como "A receber".' };
  if (t.startsWith('cancel')) return { chave: 'cancelada' };
  if (t.startsWith('pago') || t === 'recebido') return { chave: 'pago' };
  if (t.includes('falta')) return { chave: 'falta_pagamento' };
  if (t.includes('receber') || t.includes('aguard') || t.includes('pendente')) return { chave: 'a_receber' };
  return { chave: 'a_receber', aviso: `Status "${String(v).trim()}" não reconhecido: lançado como "A receber".` };
}

// Divide o texto colado em linhas de celulas (Excel cola com TAB; aceita ; como plano B)
export function dividirLinhas(texto) {
  const linhas = String(texto || '').replace(/\r/g, '').split('\n').filter((l) => l.trim() !== '');
  const sep = linhas.some((l) => l.includes('\t')) ? '\t' : (linhas.some((l) => l.includes(';')) ? ';' : '\t');
  return linhas.map((l) => l.split(sep).map((c) => c.replace(/\u00a0/g, ' ').trim()));
}

const ehNumeroDinheiro = (t) => /^(R\$)?\s*-?[\d.]+(,\d+)?$/.test(String(t).replace(/\s/g, '')) || /^(R\$)?-?\d+(\.\d+)?$/.test(String(t).replace(/\s/g, ''));

// Converte as linhas coladas em objetos no formato do formulario de lancamento.
// Devolve [{ n, campos, avisos, erro }]
export function lerLinhasPlanilha(texto, comerciais) {
  const resultado = [];
  const linhas = dividirLinhas(texto);
  linhas.forEach((c, i) => {
    // ignora cabecalho (primeira celula nao e data) ou linha totalmente vazia
    if (c.every((x) => !x)) return;
    if (i === 0 && !lerDataPlanilha(c[0]) && /data/i.test(c[0])) return;
    const n = i + 1;
    const avisos = [];
    const sit = lerSituacao(c[14]);
    if (sit.aviso) avisos.push(sit.aviso);
    const cancelada = sit.chave === 'cancelada';
    const dinheiro = (txt, nome) => {
      const t = String(txt || '').trim();
      if (cancelada || !t || t === '-' || /^r\$\s*-?$/i.test(t)) return { v: '' };
      if (!ehNumeroDinheiro(t)) return { erro: `${nome} inválido: "${t}"` };
      return { v: t };
    };
    const frete = dinheiro(c[10], 'Valor do frete'), ps = dinheiro(c[12], 'Profit Stractton'), pp = dinheiro(c[13], 'Profit do parceiro');
    const erro = [frete.erro, ps.erro, pp.erro].filter(Boolean)[0] || '';
    const data = lerDataPlanilha(c[0]);
    const comercial = lerComercial(c[2], comerciais);
    const campos = {
      data, cliente: c[1] || '', comercial, parceiro: c[3] || '', origem: c[4] || '', uf_origem: (c[5] || '').toUpperCase().slice(0, 2),
      destino: c[6] || '', uf_destino: (c[7] || '').toUpperCase().slice(0, 2), servico: c[8] || '', veiculo: c[9] || '',
      valor_frete: frete.v, percentual: '2', profit_stractton: ps.v, profit_parceiro: pp.v, situacao: sit.chave,
      observacoes: c.slice(15).join(' ').trim(),
    };
    const faltas = [];
    if (!data) faltas.push(`data inválida ("${c[0] || ''}")`);
    if (!comercial) faltas.push(`comercial não reconhecido ("${c[2] || ''}")`);
    resultado.push({ n, campos, avisos, erro: erro || (faltas.length ? `Verifique: ${faltas.join(', ')}.` : '') });
  });
  return resultado;
}
