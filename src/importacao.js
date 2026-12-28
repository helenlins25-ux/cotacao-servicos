// Importacao segura do historico "Controle Stractton".
// Este modulo nao grava dados: apenas interpreta e valida o CSV enviado pelo ADM.
import { createHash } from 'node:crypto';

const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const normalizarTexto = (s) => semAcento(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');

// Mapeamento confirmado pela responsavel do projeto em 28/12/2026.
const CLIENTES = new Map([
  ['embravision', ['Embravision', 'Carlos']],
  ['sulfibra', ['Sulfibra', 'Carlos']],
  ['airfluide', ['Airfluide', 'Carlos']],
  ['linkmex', ['LINKMEX', 'Carlos']],
  ['timbro', ['Timbro', 'Tiago']],
  ['green', ['Green', 'Tiago']],
  ['venturi', ['Venturi', 'Tiago']],
  ['sao jose', ['São José Metais', 'Tiago']],
  ['sao jose metais', ['São José Metais', 'Tiago']],
  ['metalonh', ['Metalonh', 'Tiago']],
  ['wineoclock', ['Wineoclock', 'Tiago']],
  ['brilha', ['Brilha', 'Tiago']],
  ['bsg', ['BSG', 'Tiago']],
  ['meu rodape', ['Meu Rodapé', 'Tiago']],
  ['tools world', ['Tools World', 'Tiago']],
  ['cennabras', ['Cennabras', 'Tiago']],
  ['grizzin', ['Grizzin', 'Everton']],
  ['grizzibn', ['Grizzin', 'Everton']],
  ['multivisao', ['Multivisão', 'Tiago']],
  ['axport', ['Axport', 'Everton']],
  ['cometa', ['Cometa', 'Everton']],
  ['brancotex', ['Brancotex', 'Everton']],
  ['brascase', ['Brascase', 'Everton']],
  ['fise', ['Fise', 'Tiago']],
  ['diretto', ['Diretto', 'Everton']],
  ['hidrometer', ['Hidrometer', 'Everton']],
]);

const COMERCIAIS_ARQUIVO = new Map([
  ['carlos', 'Carlos'], ['carlos costa', 'Carlos'],
  ['everton', 'Everton'], ['everton prazeres', 'Everton'],
  ['tiago', 'Tiago'], ['tiago santana', 'Tiago'],
]);

const PARCEIROS_ALIAS = new Map([
  ['elo', 'ELO'],
  ['sanco', 'Sanco'],
  ['abalog', 'Abalog'],
  ['vci', 'VCI'],
  ['gold', 'Gold'],
  ['gold cargo', 'Gold Cargo'],
  ['kamai', 'Kamai'],
  ['akamai', 'Kamai'],
  ['transkumpel', 'Transkumpel'],
  ['trankumpel', 'Transkumpel'],
  ['brs', 'BRS'],
  ['gh', 'GH'],
]);

export function interpretarCsv(texto, delimitador = ',') {
  const linhas = [];
  let linha = [], campo = '', aspas = false;
  const textoLimpo = String(texto ?? '').replace(/^\uFEFF/, '');
  for (let i = 0; i < textoLimpo.length; i++) {
    const ch = textoLimpo[i];
    if (aspas) {
      if (ch === '"' && textoLimpo[i + 1] === '"') { campo += '"'; i++; }
      else if (ch === '"') aspas = false;
      else campo += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === delimitador) { linha.push(campo); campo = ''; }
    else if (ch === '\n') {
      linha.push(campo.replace(/\r$/, '')); linhas.push(linha); linha = []; campo = '';
    } else campo += ch;
  }
  if (campo || linha.length) { linha.push(campo.replace(/\r$/, '')); linhas.push(linha); }
  if (aspas) throw new Error('O CSV tem um campo entre aspas que não foi fechado. Exporte a planilha novamente como CSV UTF-8.');
  return linhas;
}

function numeroMonetario(valor) {
  const original = String(valor ?? '').trim();
  if (!original || /^[-?]$/.test(original) || /cancel/i.test(original)) return null;
  const negativo = /-\s*\d/.test(original);
  const s = original.replace(/R\$/gi, '').replace(/\s/g, '').replace(/[^\d.,]/g, '');
  if (!s) return null;
  const separadores = [...s].filter((ch) => ch === ',' || ch === '.').length;
  const ultimaVirgula = s.lastIndexOf(','), ultimoPonto = s.lastIndexOf('.');
  const sep = Math.max(ultimaVirgula, ultimoPonto);
  const casas = sep >= 0 ? s.length - sep - 1 : 0;
  let normalizado;
  // Uma ou duas casas indicam decimal (10,5; 6863.86). Com vários separadores,
  // o último é o decimal e os anteriores são milhares (1,400,00 -> 1400.00).
  if (sep >= 0 && (casas === 1 || casas === 2)) {
    normalizado = s.slice(0, sep).replace(/[^\d]/g, '') + '.' + s.slice(sep + 1).replace(/[^\d]/g, '');
  } else if (separadores) normalizado = s.replace(/[^\d]/g, '');
  else normalizado = s;
  const n = Number(normalizado);
  return Number.isFinite(n) ? (negativo ? -n : n) : null;
}

function percentual(valor) {
  const original = String(valor ?? '').trim();
  if (!original || original === '-') return { valor: 0, informado: false };
  const limpo = original.replace(/%/g, '').replace(',', '.').replace(/[^\d.-]/g, '');
  if (!limpo || !/^-?\d+(?:\.\d+)?$/.test(limpo)) return { erro: `percentual inválido: “${original}”` };
  const n = Number(limpo);
  if (!Number.isFinite(n)) return { erro: `percentual inválido: “${original}”` };
  // A planilha mistura 2 (2%) e 0.02 (2%). O valor 1 também significa 1%, não 100%.
  const fracao = n >= 1 ? n / 100 : n;
  if (fracao < 0 || fracao > 0.10) return { erro: `percentual fora do limite esperado (0% a 10%): “${original}”` };
  return { valor: fracao, informado: true };
}

function dataValidaISO(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

function dataExcel(valor) {
  const s = String(valor ?? '').trim();
  if (!s) return null;
  if (/^\d+(?:\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial < 1 || serial > 100000) return null;
    const iso = new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000).toISOString().slice(0, 10);
    return dataValidaISO(iso) ? iso : null;
  }
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return dataValidaISO(s) ? s : null;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return dataValidaISO(iso) ? iso : null;
  }
  return null;
}

const cidadeUf = (cidade, uf) => {
  const c = String(cidade ?? '').trim();
  const u = String(uf ?? '').trim().replace(/^'+|'+$/g, '');
  if (!c) return 'Não informado';
  return u && u !== '-' ? `${c} - ${u}` : c;
};

function cancelada(row) {
  const texto = normalizarTexto([row.status, row.valorFreteRaw, row.valorClienteRaw, row.profitParceiroRaw, row.observacoes].join(' '));
  return /cancel|fake news|carga perdida/.test(texto);
}

export function baseIdentidadeHistorica(r) {
  return [r.data, r.cliente, r.parceiro, r.origem, r.destino, r.servico, r.veiculo]
    .map((v) => normalizarTexto(v)).join('|');
}

export function chaveIdentidadeHistorica(r, ocorrencia = 1) {
  return createHash('sha256').update(`${baseIdentidadeHistorica(r)}|${ocorrencia}`).digest('hex');
}

function assinaturaExata(r) {
  const partes = [baseIdentidadeHistorica(r), r.comercial, r.valorFrete, r.valorFreteCliente,
    r.valorFreteAposPercentual, r.percentual, r.profitTotal, r.profitStractton, r.profitParceiro,
    r.statusOriginal, r.observacoesOriginais];
  return createHash('sha256').update(partes.map((v) => normalizarTexto(v)).join('|')).digest('hex');
}

function localizarCabecalho(linhas) {
  return linhas.findIndex((r) => {
    const n = r.map(normalizarTexto);
    return n.includes('cliente') && n.includes('parceiro') && n.includes('origem') && n.includes('destino')
      && n.some((x) => x === 'valor frete');
  });
}

const achar = (cab, predicado) => cab.findIndex((x) => predicado(x));

export function analisarControleStractton(texto) {
  let linhas, h = -1;
  // Excel em português costuma gerar CSV com ponto e vírgula; Google Planilhas usa vírgula.
  // Também aceitamos tabulação para arquivos copiados de uma planilha.
  for (const candidato of [',', ';', '\t']) {
    const tentativa = interpretarCsv(texto, candidato);
    const cabecalho = localizarCabecalho(tentativa);
    if (cabecalho >= 0) { linhas = tentativa; h = cabecalho; break; }
  }
  if (h < 0) throw new Error('Não encontrei o cabeçalho do “Controle Stractton”. Confirme que o arquivo contém as colunas Data, Cliente, Parceiro, Origem, Destino e Valor Frete.');
  const cabRaw = linhas[h].map((x) => String(x ?? '').trim());
  const cab = cabRaw.map(normalizarTexto);
  const idx = {
    data: achar(cab, (x) => x === 'data'),
    cliente: achar(cab, (x) => x === 'cliente'),
    comercial: achar(cab, (x) => x === 'comercial'),
    parceiro: achar(cab, (x) => x === 'parceiro'),
    origem: achar(cab, (x) => x === 'origem'),
    destino: achar(cab, (x) => x === 'destino'),
    servico: achar(cab, (x) => x === 'sevico' || x === 'servico'),
    veiculo: achar(cab, (x) => x === 'veiculo'),
    valorFrete: achar(cab, (x) => x === 'valor frete'),
    valorSemProfit: achar(cab, (x) => x.includes('frete sem') && x.includes('profit')),
    valorAposPercentual: cabRaw.findIndex((x, i) => /^(0[,.]0?2|2%)$/.test(x.replace(/\s/g, '')) || cab[i].includes('frete apos percentual')),
    perc: cabRaw.findIndex((x, i) => x === '%' || cab[i] === 'percentual'),
    profitTotal: achar(cab, (x) => x.includes('profit') && x.includes('total')),
    profitParceiro: achar(cab, (x) => x.includes('profit') && (x.includes('parceiro') || x.includes('parcero'))),
    profitStractton: achar(cab, (x) => x.includes('profit') && x.includes('stractton')),
    status: achar(cab, (x) => x === 'status' || x === 'satatus'),
  };
  const obrigatorios = ['data', 'cliente', 'parceiro', 'origem', 'destino', 'valorFrete', 'profitParceiro', 'status'];
  const ausentes = obrigatorios.filter((k) => idx[k] < 0);
  if (ausentes.length) throw new Error(`Colunas obrigatórias não encontradas: ${ausentes.join(', ')}.`);
  const ufs = cab.map((x, i) => x === 'uf' ? i : -1).filter((i) => i >= 0);
  idx.ufOrigem = ufs.find((i) => i > idx.origem && i < idx.destino) ?? -1;
  idx.ufDestino = ufs.find((i) => i > idx.destino) ?? -1;

  const registros = [], erros = [], avisos = [];
  const assinaturas = new Set(), ocorrencias = new Map();
  let duplicadasArquivo = 0, ignoradas = 0;
  for (let i = h + 1; i < linhas.length; i++) {
    const row = linhas[i];
    const junto = normalizarTexto(row.join(' '));
    if (junto.includes('financeiro stractton')) break;
    if (!junto || row.every((x) => !String(x).trim() || String(x).trim() === '-')) { ignoradas++; continue; }

    const get = (k) => idx[k] >= 0 ? String(row[idx[k]] ?? '').trim() : '';
    const data = dataExcel(get('data'));
    const clienteRaw = get('cliente');
    const clienteInfo = CLIENTES.get(normalizarTexto(clienteRaw));
    const comercialRaw = get('comercial');
    const comercialArquivo = COMERCIAIS_ARQUIVO.get(normalizarTexto(comercialRaw));
    const cliente = clienteInfo?.[0] || clienteRaw.replace(/\s+/g, ' ').trim();
    const comercial = comercialArquivo || clienteInfo?.[1] || '';
    const pRaw = get('parceiro');
    const parceiro = PARCEIROS_ALIAS.get(normalizarTexto(pRaw)) || pRaw.replace(/\s+/g, ' ').trim();
    const formatoCompleto = idx.valorSemProfit >= 0;
    const valorClienteRaw = get('valorFrete');
    const valorFreteRaw = formatoCompleto ? get('valorSemProfit') : valorClienteRaw;
    const valorAposRaw = get('valorAposPercentual');
    const profitTotalRaw = get('profitTotal');
    const profitParceiroRaw = get('profitParceiro');
    const status = get('status');
    const ultimaColuna = Math.max(...Object.values(idx));
    const extras = row.slice(ultimaColuna + 1).map((x) => String(x).trim()).filter(Boolean).join(' | ');
    const base = { status, valorFreteRaw, valorClienteRaw, profitParceiroRaw, observacoes: extras };
    const ehCancelada = cancelada(base);
    const valorClienteNumero = numeroMonetario(valorClienteRaw);
    const valorFreteNumero = numeroMonetario(valorFreteRaw);
    const valorAposNumero = numeroMonetario(valorAposRaw);
    const profitTotalNumero = numeroMonetario(profitTotalRaw);
    const valorClienteInformado = valorClienteRaw !== '' && valorClienteNumero != null;
    const valorFreteInformado = valorFreteRaw !== '' && valorFreteNumero != null;
    const statusInformado = status.trim() !== '';
    const observacoesInformadas = statusInformado || extras.trim() !== '';
    // Na planilha completa, o cabeçalho "0.02" identifica o valor líquido após a taxa; a taxa é 2%.
    const pct = idx.perc >= 0 ? percentual(get('perc'))
      : idx.valorAposPercentual >= 0 ? { valor: 0.02, informado: true }
        : { valor: 0, informado: false };
    const profitParceiroNumero = numeroMonetario(profitParceiroRaw);
    const profitParceiro = profitParceiroNumero ?? 0;
    const profitStrRaw = get('profitStractton');
    const profitStracttonNumero = numeroMonetario(profitStrRaw);
    const profitStractton = profitStracttonNumero ?? 0;
    const problemas = [];
    if (!data) problemas.push(`data inválida: “${get('data')}”`);
    if (!cliente) problemas.push('cliente não informado');
    if (comercialRaw && !comercialArquivo) problemas.push(`comercial inválido: “${comercialRaw}”`);
    if (!comercial) problemas.push(`cliente sem comercial definido: “${clienteRaw}”`);
    if (!parceiro || parceiro === '-') problemas.push('parceiro não informado');
    if (!ehCancelada && valorFreteRaw && (valorFreteNumero == null || valorFreteNumero < 0)) problemas.push(`valor do frete sem Profit inválido: “${valorFreteRaw}”`);
    if (!ehCancelada && formatoCompleto && valorClienteRaw && (valorClienteNumero == null || valorClienteNumero < 0)) problemas.push(`Valor Frete inválido: “${valorClienteRaw}”`);
    if (!ehCancelada && valorAposRaw && valorAposNumero == null) problemas.push(`valor após percentual inválido: “${valorAposRaw}”`);
    if (!ehCancelada && profitTotalRaw && profitTotalNumero == null) problemas.push(`Profit total inválido: “${profitTotalRaw}”`);
    if (!ehCancelada && profitParceiroNumero != null && profitParceiroNumero < 0) problemas.push(`Profit do parceiro não pode ser negativo: “${profitParceiroRaw}”`);
    if (!ehCancelada && profitStrRaw && profitStrRaw !== '-' && profitStracttonNumero == null) problemas.push(`Profit Stractton inválido: “${profitStrRaw}”`);
    if (!ehCancelada && profitStracttonNumero != null && profitStracttonNumero < 0) problemas.push(`Profit Stractton não pode ser negativo: “${profitStrRaw}”`);
    if (pct.erro && !ehCancelada) problemas.push(pct.erro);
    if (problemas.length) {
      erros.push({ linha: i + 1, texto: problemas.join('; '), dados: row.slice(0, 15).join(' | ') });
      continue;
    }

    const servico = get('servico') || 'Transporte';
    const veiculo = get('veiculo') || 'Não informado';
    const observacoes = [
      'Registro histórico importado do Controle Stractton 2026.',
      `Situação original: ${status || 'não informada'}.`,
      extras ? `Observação original: ${extras}` : '',
      profitParceiro > 0 ? 'Pagamento do Profit do parceiro não confirmado no histórico.' : '',
      profitStrRaw ? '' : 'Profit Stractton ainda não informado na planilha original.',
    ].filter(Boolean).join('\n');
    const r = {
      linha: i + 1, data,
      cliente, comercial, parceiro,
      origem: cidadeUf(get('origem'), idx.ufOrigem >= 0 ? row[idx.ufOrigem] : ''),
      destino: cidadeUf(get('destino'), idx.ufDestino >= 0 ? row[idx.ufDestino] : ''),
      servico, veiculo, formatoCompleto,
      valorFrete: valorFreteNumero, valorFreteInformado,
      valorFreteCliente: valorClienteNumero, valorClienteInformado,
      valorFreteSemProfit: formatoCompleto ? valorFreteNumero : null,
      valorFreteAposPercentual: valorAposNumero,
      profitTotal: profitTotalNumero,
      percentual: pct.erro ? 0 : pct.valor, percentualInformado: pct.erro ? false : pct.informado,
      profitParceiro, profitParceiroInformado: Boolean(profitParceiroRaw && profitParceiroNumero != null),
      profitStractton, profitStracttonInformado: Boolean(profitStrRaw && profitStracttonNumero != null),
      statusOriginal: status || 'Não informado', statusInformado, observacoesOriginais: extras, observacoesInformadas,
      recebido: normalizarTexto(status) === 'pago', cancelada: ehCancelada,
      observacoes,
    };
    const assinatura = assinaturaExata(r);
    if (assinaturas.has(assinatura)) { duplicadasArquivo++; continue; }
    assinaturas.add(assinatura);
    const baseIdentidade = baseIdentidadeHistorica(r);
    const ocorrencia = (ocorrencias.get(baseIdentidade) || 0) + 1;
    ocorrencias.set(baseIdentidade, ocorrencia);
    r.chave = chaveIdentidadeHistorica(r, ocorrencia);
    if (get('destino').trim() === '') avisos.push({ linha: i + 1, texto: 'Destino vazio; será gravado como “Não informado”.' });
    if (!ehCancelada && profitParceiroRaw && profitParceiro === 0 && !/^[-0]+([,.]0+)?$/.test(profitParceiroRaw)) avisos.push({ linha: i + 1, texto: `Profit do parceiro não reconhecido (“${profitParceiroRaw}”); será R$ 0,00.` });
    if (!ehCancelada && formatoCompleto && profitTotalNumero != null) {
      const somaProfits = profitStractton + profitParceiro;
      if (Math.abs(profitTotalNumero - somaProfits) > 0.02) avisos.push({ linha: i + 1, texto: `Profit total (${profitTotalNumero}) difere da soma Stractton + parceiro (${somaProfits}). Os valores da planilha serão preservados.` });
      if (valorClienteNumero != null && valorFreteNumero != null && Math.abs((valorClienteNumero - valorFreteNumero) - profitTotalNumero) > 0.02) {
        avisos.push({ linha: i + 1, texto: 'Valor Frete menos frete sem Profit difere do Profit total. Confira esta operação na prévia.' });
      }
    }
    if (!ehCancelada && formatoCompleto && valorAposNumero != null && valorFreteNumero != null) {
      const esperado = valorFreteNumero * (1 - Number(r.percentual || 0));
      if (Math.abs(valorAposNumero - esperado) > 0.02) avisos.push({ linha: i + 1, texto: 'A coluna de valor após 2% não confere com o frete sem Profit. O valor original será preservado.' });
    }
    registros.push(r);
  }
  if (!registros.length && !erros.length) throw new Error('Nenhuma operação foi encontrada abaixo do cabeçalho.');
  return { registros, erros, avisos, resumo: { encontradas: registros.length, erros: erros.length, avisos: avisos.length, duplicadasArquivo, ignoradas } };
}

export const MAPEAMENTO_CLIENTES = [...CLIENTES.entries()].map(([chave, [cliente, comercial]]) => ({ chave, cliente, comercial }));

// ---------------------------------------------------------------------------
// Contas a pagar da empresa: secao "Financeiro Stractton - 2026" da mesma planilha.
// Layout: Servico | Valor | Frequencia | Data (dia do vencimento) | Julho ... Dezembro | Observacao
// Cada celula de mes com valor vira UMA conta a pagar (vencimento = dia da coluna Data, naquele mes).
// ---------------------------------------------------------------------------
const MESES_NOME = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const CATEGORIAS_CONTAS = [
  [/contabilidade.*(inss|prolabore)|inss|prolabore|pro labore/, 'Salários / Encargos'],
  [/contabilidade|contador/, 'Contador'],
  [/dominio|e mail|email|internet|telefone/, 'Internet / Telefone'],
  [/simples|imposto|das\b|darf/, 'Impostos'],
  [/aluguel/, 'Aluguel'],
  [/emprestimo/, 'Empréstimo'],
  [/viagem|pedagio|estacionamento|airbnb|multa|portoex|cartao de credito/, 'Viagem'],
];
const categoriaDaConta = (nome) => {
  const n = normalizarTexto(nome);
  for (const [re, cat] of CATEGORIAS_CONTAS) if (re.test(n)) return cat;
  return 'Outros';
};

const ultimoDiaDoMes = (ano, mes) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();

export function analisarContasAPagar(texto) {
  let linhas = null, h = -1;
  for (const delim of [',', ';', '\t']) {
    const tentativa = interpretarCsv(texto, delim);
    const achou = tentativa.findIndex((r) => {
      const n = r.map(normalizarTexto);
      return n.includes('servico') && n.includes('frequencia') && n.some((x) => MESES_NOME.includes(x));
    });
    if (achou >= 0) { linhas = tentativa; h = achou; break; }
  }
  if (h < 0) return null; // arquivo sem a secao de contas a pagar

  // Ano: vem do titulo "Financeiro Stractton - 2026" logo acima do cabecalho
  let ano = null;
  for (let i = h; i >= Math.max(0, h - 4) && !ano; i--) {
    const t = normalizarTexto(linhas[i].join(' '));
    if (t.includes('financeiro')) ano = Number((t.match(/\b(20\d\d)\b/) || [])[1]) || null;
  }
  if (!ano) throw new Error('Não encontrei o ano no título “Financeiro Stractton - 2026” acima da tabela de contas a pagar.');

  const cab = linhas[h].map(normalizarTexto);
  const col = {
    servico: cab.indexOf('servico'), freq: cab.indexOf('frequencia'), data: cab.indexOf('data'),
    obs: cab.findIndex((x) => x.startsWith('observ')),
  };
  const mesesCols = cab.map((x, i) => ({ i, mes: MESES_NOME.indexOf(x) + 1 })).filter((m) => m.mes > 0);

  const registros = [], avisos = [], erros = [];
  const somaPorMes = new Map(); let totalLinha = null;
  for (let i = h + 1; i < linhas.length; i++) {
    const row = linhas[i];
    const primeira = normalizarTexto(row[col.servico]);
    if (!row.some((x) => String(x).trim())) { if (registros.length || somaPorMes.size) break; continue; }
    if (primeira === 'total') { totalLinha = row; break; }
    if (!primeira) continue;

    const servico = String(row[col.servico]).replace(/\s+/g, ' ').trim();
    const freqTxt = normalizarTexto(row[col.freq]);
    const obs = col.obs >= 0 ? String(row[col.obs] ?? '').trim() : '';
    const diaTxt = String(row[col.data] ?? '').trim();
    let dia = /^\d{1,2}$/.test(diaTxt) ? Number(diaTxt) : null;
    if (!dia || dia < 1 || dia > 31) {
      avisos.push({ linha: i + 1, texto: `“${servico}” sem dia de vencimento válido (“${diaTxt || 'vazio'}”); será usado o dia 1 de cada mês.` });
      dia = 1;
    }
    const celulas = mesesCols.map((m) => ({ mes: m.mes, valor: numeroMonetario(row[m.i]) })).filter((c) => c.valor != null && c.valor > 0);
    if (!celulas.length) { avisos.push({ linha: i + 1, texto: `“${servico}” não tem valor em nenhum mês e foi ignorada.` }); continue; }

    const nVezes = Number((freqTxt.match(/(\d+)\s*vez/) || [])[1]) || 0;
    if (nVezes && nVezes !== celulas.length) avisos.push({ linha: i + 1, texto: `“${servico}” indica ${nVezes} vezes, mas há ${celulas.length} mês(es) com valor. Serão importados os meses preenchidos.` });
    const quitado = /quitad/.test(normalizarTexto(obs));
    celulas.forEach((c, idx) => {
      const diaReal = Math.min(dia, ultimoDiaDoMes(ano, c.mes));
      const vencimento = `${ano}-${String(c.mes).padStart(2, '0')}-${String(diaReal).padStart(2, '0')}`;
      const descricao = nVezes > 1 ? `${servico} (${idx + 1}/${celulas.length})` : servico;
      registros.push({
        linha: i + 1, servico, descricao, categoria: categoriaDaConta(servico), valor: c.valor, vencimento, mes: c.mes,
        quitado, observacao: obs,
        chave: createHash('sha256').update(`conta|${normalizarTexto(servico)}|${ano}-${c.mes}`).digest('hex'),
      });
      somaPorMes.set(c.mes, (somaPorMes.get(c.mes) || 0) + c.valor);
    });
  }
  if (!registros.length) throw new Error('A tabela de contas a pagar foi encontrada, mas nenhuma linha tem valor.');

  // Confere com a linha "Total" da planilha (detecta valor lido errado)
  const totaisPlanilha = [];
  if (totalLinha) {
    for (const m of mesesCols) {
      const t = numeroMonetario(totalLinha[m.i]);
      const calc = Math.round((somaPorMes.get(m.mes) || 0) * 100) / 100;
      if (t != null) totaisPlanilha.push({ mes: m.mes, planilha: t, calculado: calc });
      if (t != null && Math.abs(t - calc) > 0.02) avisos.push({ linha: 0, texto: `Total de ${MESES_NOME[m.mes - 1]}: a planilha mostra ${t.toFixed(2)} e a soma das linhas lidas é ${calc.toFixed(2)}. Confira antes de importar.` });
    }
  }
  const porMes = [...somaPorMes.entries()].sort((a, b) => a[0] - b[0]).map(([mes, total]) => ({ mes, nome: MESES_NOME[mes - 1], total: Math.round(total * 100) / 100 }));
  return {
    ano, registros, avisos, erros, porMes, totaisPlanilha,
    resumo: { encontradas: registros.length, total: Math.round(registros.reduce((s, r) => s + r.valor, 0) * 100) / 100, avisos: avisos.length, quitadas: registros.filter((r) => r.quitado).length },
  };
}
