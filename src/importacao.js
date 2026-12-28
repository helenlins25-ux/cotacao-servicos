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
  ['multivisao', ['Multivisão', 'Everton']],
  ['axport', ['Axport', 'Everton']],
  ['cometa', ['Cometa', 'Everton']],
  ['brancotex', ['Brancotex', 'Everton']],
  ['brascase', ['Brascase', 'Everton']],
  ['fise', ['Fise', 'Everton']],
  ['diretto', ['Diretto', 'Everton']],
  ['hidrometer', ['Hidrometer', 'Everton']],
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
  const texto = normalizarTexto([row.status, row.valorFreteRaw, row.profitParceiroRaw, row.observacoes].join(' '));
  return /cancel|fake news|carga perdida/.test(texto);
}

function chaveEstavel(r) {
  // Profit Stractton fica fora da chave porque será enviado depois e deve atualizar a mesma operação.
  // Os demais campos financeiros entram para não confundir duas operações logisticamente iguais.
  const partes = [r.data, r.cliente, r.parceiro, r.origem, r.destino, r.servico, r.veiculo, r.valorFrete,
    r.percentual, r.profitParceiro, r.statusOriginal, r.observacoesOriginais]
    .map((v) => normalizarTexto(v));
  return createHash('sha256').update(partes.join('|')).digest('hex');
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
    parceiro: achar(cab, (x) => x === 'parceiro'),
    origem: achar(cab, (x) => x === 'origem'),
    destino: achar(cab, (x) => x === 'destino'),
    servico: achar(cab, (x) => x === 'sevico' || x === 'servico'),
    veiculo: achar(cab, (x) => x === 'veiculo'),
    valorFrete: achar(cab, (x) => x === 'valor frete'),
    perc: cabRaw.findIndex((x, i) => x === '%' || cab[i] === 'percentual'),
    profitParceiro: achar(cab, (x) => x.includes('profit') && x.includes('parceiro')),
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
  const chaves = new Set();
  let duplicadasArquivo = 0, ignoradas = 0;
  for (let i = h + 1; i < linhas.length; i++) {
    const row = linhas[i];
    const junto = normalizarTexto(row.join(' '));
    if (junto.includes('financeiro stractton')) break;
    if (!junto || row.every((x) => !String(x).trim() || String(x).trim() === '-')) { ignoradas++; continue; }

    const get = (k) => idx[k] >= 0 ? String(row[idx[k]] ?? '').trim() : '';
    const data = dataExcel(get('data'));
    const clienteInfo = CLIENTES.get(normalizarTexto(get('cliente')));
    const pRaw = get('parceiro');
    const parceiro = PARCEIROS_ALIAS.get(normalizarTexto(pRaw)) || pRaw.replace(/\s+/g, ' ').trim();
    const valorFreteRaw = get('valorFrete');
    const profitParceiroRaw = get('profitParceiro');
    const status = get('status');
    const extras = row.slice(Math.max(idx.status, idx.profitStractton) + 1).map((x) => String(x).trim()).filter(Boolean).join(' | ');
    const base = { status, valorFreteRaw, profitParceiroRaw, observacoes: extras };
    const ehCancelada = cancelada(base);
    const valorFrete = numeroMonetario(valorFreteRaw);
    const pct = percentual(get('perc'));
    const profitParceiroNumero = numeroMonetario(profitParceiroRaw);
    const profitParceiro = profitParceiroNumero ?? 0;
    const profitStrRaw = get('profitStractton');
    const profitStracttonNumero = numeroMonetario(profitStrRaw);
    const profitStractton = profitStracttonNumero ?? 0;
    const problemas = [];
    if (!data) problemas.push(`data inválida: “${get('data')}”`);
    if (!clienteInfo) problemas.push(`cliente sem comercial definido: “${get('cliente')}”`);
    if (!parceiro || parceiro === '-') problemas.push('parceiro não informado');
    if (!ehCancelada && !(valorFrete > 0)) problemas.push(`valor do frete inválido: “${valorFreteRaw || 'vazio'}”`);
    if (profitParceiroNumero != null && profitParceiroNumero < 0) problemas.push(`Profit do parceiro não pode ser negativo: “${profitParceiroRaw}”`);
    if (profitStrRaw && profitStrRaw !== '-' && profitStracttonNumero == null) problemas.push(`Profit Stractton inválido: “${profitStrRaw}”`);
    if (profitStracttonNumero != null && profitStracttonNumero < 0) problemas.push(`Profit Stractton não pode ser negativo: “${profitStrRaw}”`);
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
      cliente: clienteInfo[0], comercial: clienteInfo[1], parceiro,
      origem: cidadeUf(get('origem'), idx.ufOrigem >= 0 ? row[idx.ufOrigem] : ''),
      destino: cidadeUf(get('destino'), idx.ufDestino >= 0 ? row[idx.ufDestino] : ''),
      servico, veiculo, valorFrete: valorFrete || 0,
      percentual: pct.erro ? 0 : pct.valor, percentualInformado: pct.erro ? false : pct.informado,
      profitParceiro, profitStractton, profitStracttonInformado: Boolean(profitStrRaw && profitStracttonNumero != null),
      statusOriginal: status || 'Não informado', observacoesOriginais: extras,
      recebido: normalizarTexto(status) === 'pago', cancelada: ehCancelada,
      observacoes,
    };
    r.chave = chaveEstavel(r);
    if (chaves.has(r.chave)) { duplicadasArquivo++; continue; }
    chaves.add(r.chave);
    if (get('destino').trim() === '') avisos.push({ linha: i + 1, texto: 'Destino vazio; será gravado como “Não informado”.' });
    if (!ehCancelada && profitParceiroRaw && profitParceiro === 0 && !/^[-0]+([,.]0+)?$/.test(profitParceiroRaw)) avisos.push({ linha: i + 1, texto: `Profit do parceiro não reconhecido (“${profitParceiroRaw}”); será R$ 0,00.` });
    registros.push(r);
  }
  if (!registros.length && !erros.length) throw new Error('Nenhuma operação foi encontrada abaixo do cabeçalho.');
  return { registros, erros, avisos, resumo: { encontradas: registros.length, erros: erros.length, avisos: avisos.length, duplicadasArquivo, ignoradas } };
}

export const MAPEAMENTO_CLIENTES = [...CLIENTES.entries()].map(([chave, [cliente, comercial]]) => ({ chave, cliente, comercial }));
