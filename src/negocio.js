// Regras de negocio: status, fechamento automatico, faturamento, dashboard.
import { createHash } from 'node:crypto';
import { parceiros, cotacoes, convites, leads, dadosParaAssinatura } from './db.js';

export const COMERCIAIS = ['Carlos', 'Everton', 'Tiago'];
export const PERC_FIXO = 0.02; // 2% sobre o valor do frete vencedor menos o Profit Stractton
export const PERC_IR = 0.10;   // 10% do faturamento bruto, referente ao imposto de renda
export const SEM_CLIENTE = 'Sem cliente (cotação avulsa)';

export function expirada(cotacao) {
  return new Date(cotacao.prazo_resposta) < new Date();
}

// Determina o status de uma cotacao a partir dos seus dados + convites.
//  - 'fechada'     : ja tem fechado_em (vencedor definido)
//  - 'em_andamento': ainda no prazo e com >=1 proposta
//  - 'aberta'      : ainda no prazo e sem propostas
//  Quando o prazo expira sem fechamento, deve ser fechada (ver fecharSeVencido).
export function statusDe(cotacao, listaConvites) {
  if (cotacao.registro_historico === 'sim' && cotacao.situacao_historica === 'cancelada') return 'cancelada';
  if (cotacao.fechado_em) return 'fechada';
  const temResposta = listaConvites.some((v) => v.respondido_em);
  if (expirada(cotacao)) {
    // expirou: sera fechada (se houver proposta) na proxima carga; aqui rotulamos
    return temResposta ? 'fechada' : 'encerrada_sem_proposta';
  }
  return temResposta ? 'em_andamento' : 'aberta';
}

// Percentual de cada cotacao. Novas operacoes usam 2%; o historico preserva 0%, 1%, 2% ou 3% da planilha.
export function percentualFaturamentoDe(cotacao) {
  const valor = cotacao.percentual_faturamento;
  return valor == null || valor === '' ? PERC_FIXO : Number(valor);
}

// Registros importados da planilha antiga (CSV) mantem a conta antiga; o resto usa a regra atual.
export const ehImportadoDaPlanilha = (c) => c.registro_historico === 'sim' && c.lancamento_manual !== 'sim';

// Base de calculo do GANHO (percentual).
// Regra atual: valor total do frete MENOS o Profit Stractton MENOS o Profit do parceiro.
//   Ex.: 4.100 - 300 - 300 = 3.500 -> ganho de 2% = 70.
// Importado da planilha: o "frete sem Profit" ja vem sem os profits, entao nao desconta de novo.
export function baseFreteDe(cotacao) {
  const frete = Number(cotacao.valor_fechado || 0);
  if (ehImportadoDaPlanilha(cotacao)) return frete;
  return Math.max(0, frete - Number(cotacao.comissao_variavel || 0) - Number(cotacao.bonificacao || 0));
}

// Faturamento BRUTO de uma cotacao fechada = Ganho + Profit Stractton + Profit do parceiro.
//   Ex.: 70 + 300 + 300 = 670. (O Profit do parceiro entra no bruto e sai no liquido: e repassado.)
export function faturamentoDe(cotacao) {
  if (!cotacao.fechado_em || cotacao.valor_fechado == null) return 0;
  const ganho = baseFreteDe(cotacao) * percentualFaturamentoDe(cotacao);
  return ganho + Number(cotacao.comissao_variavel || 0) + Number(cotacao.bonificacao || 0);
}

// Base do imposto de renda = Ganho + Profit Stractton (o Profit do parceiro nao e renda da Stractton).
export function baseIRDe(cotacao) {
  return faturamentoDe(cotacao) - Number(cotacao.bonificacao || 0);
}

// O Profit do parceiro e repassado: sai do bruto para chegar ao liquido.
export function profitParceiroNoLiquidoDe(cotacao) {
  return Number(cotacao.bonificacao || 0);
}

// Faturamento LIQUIDO (antes do IR) = bruto - Profit do parceiro (repassado).
export function faturamentoLiquidoDe(cotacao) {
  return faturamentoDe(cotacao) - profitParceiroNoLiquidoDe(cotacao);
}

// Assinatura (hash) do estado atual dos dados. A tela consulta isto de tempos em tempos e
// recarrega sozinha quando a assinatura muda (resposta de parceiro, prazo vencido, anexos etc.).
export async function assinaturaDados() {
  const { cots, convs, sols } = await dadosParaAssinatura();
  const agora = Date.now();
  const estado = {
    cots: cots.map((c) => ({ ...c, _vencida: !c.fechado_em && new Date(c.prazo_resposta).getTime() < agora })),
    convs, sols,
  };
  return createHash('md5').update(JSON.stringify(estado)).digest('hex');
}

// Lista o que ainda esta pendente de preenchimento/informacao numa cotacao (ja processada).
export function pendenciasDe(c) {
  const p = [];
  if (c.status === 'cancelada') return ['Cancelada no histórico'];
  if (c.registro_historico === 'sim') return [];
  if (c.status === 'encerrada_sem_proposta') return ['Sem proposta recebida'];
  if (c.status === 'aberta' || c.status === 'em_andamento') {
    const faltam = c.convidados - c.respondidas;
    return [faltam > 0 ? `Aguardando ${faltam} resposta${faltam > 1 ? 's' : ''}` : 'Aguardando fim do prazo'];
  }
  // fechada
  const temVeiculo = Boolean(c.veiculo_placa);
  if (!temVeiculo) p.push('Placa e motorista');
  if (c.produto_quimico === 'sim') {
    if (!c.cnh_url) p.push('CNH');
    if (!c.mopp_url) p.push('Curso MOPP');
  }
  if (temVeiculo) {
    if (c.coletado !== 'sim') p.push('Coleta');
    if (c.entregue !== 'sim') p.push('Entrega');
    else if (!c.comprovante_url) p.push('Comprovante');
  }
  return p;
}

// Fecha automaticamente a cotacao pelo MENOR valor, se o prazo venceu e ainda
// nao foi fechada. Retorna a cotacao (possivelmente atualizada).
export async function fecharSeVencido(cotacao, convitesJaCarregados) {
  if (cotacao.registro_historico === 'sim' && cotacao.situacao_historica === 'cancelada') return cotacao;
  if (cotacao.fechado_em) return cotacao;          // ja fechada
  if (!expirada(cotacao)) return cotacao;          // ainda no prazo

  const convs = convitesJaCarregados || await convites.porCotacao(cotacao.id);
  const respostas = convs
    .filter((v) => v.respondido_em && v.valor_cotado != null)
    .sort((a, b) => Number(a.valor_cotado) - Number(b.valor_cotado));

  if (respostas.length === 0) return cotacao;      // expirou sem propostas -> nao fecha

  const vencedor = respostas[0];                   // menor valor
  return await cotacoes.fechar(cotacao.id, {
    parceiro_vencedor: vencedor.parceiro_id,
    valor_fechado: Number(vencedor.valor_cotado),
    comissao_variavel: cotacao.comissao_variavel || 0,
  });
}

// Processa todas as cotacoes vencidas (fecha as que precisam) e retorna a lista
// com status e faturamento calculados. Usado na home e no dashboard.
// Fecha (se vencida) e calcula status/respostas/faturamento de UMA cotacao.
// convitesJaCarregados (opcional): evita uma consulta por cotacao quando a lista toda ja foi buscada.
export async function processarCotacao(c, convitesJaCarregados) {
  const convs = convitesJaCarregados || await convites.porCotacao(c.id);
  c = await fecharSeVencido(c, convs);
  return {
    ...c,
    _convites: convs,
    status: statusDe(c, convs),
    convidados: convs.length,
    respondidas: convs.filter((v) => v.respondido_em).length,
    faturamento: faturamentoDe(c),
  };
}

// Agrupa os convites por cotacao
function agruparConvites(todos) {
  const mapa = new Map();
  for (const v of todos) {
    const k = Number(v.cotacao_id);
    if (!mapa.has(k)) mapa.set(k, []);
    mapa.get(k).push(v);
  }
  return mapa;
}

// 2 consultas no total (cotacoes + convites), independente da quantidade de cotacoes.
export async function carregarCotacoesProcessadas() {
  const [lista, todosConvites] = await Promise.all([cotacoes.listar(), convites.todos()]);
  const porCotacao = agruparConvites(todosConvites);
  const resultado = [];
  for (const c of lista) resultado.push(await processarCotacao(c, porCotacao.get(Number(c.id)) || []));
  return resultado;
}

// Cotacoes vinculadas a um lead (ja processadas).
export async function cotacoesDoLead(leadId) {
  const lista = await cotacoes.porLead(leadId);
  const porCotacao = agruparConvites(await convites.todos());
  const resultado = [];
  for (const c of lista) resultado.push(await processarCotacao(c, porCotacao.get(Number(c.id)) || []));
  return resultado;
}

// ---- Vencimento do contas a receber ----
// Padrao: dia 10 do mes SEGUINTE ao fechamento (historico: ao mes da operacao). Pode ser trocado por cotacao.
export const DIA_VENCIMENTO_RECEBER = 10;
const diaDe = (v) => (!v ? '' : (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10));
export function vencimentoPadraoReceber(cotacao, tz = -3) {
  let base;
  if (cotacao.registro_historico === 'sim') base = diaDe(cotacao.data_coleta) || diaDe(cotacao.fechado_em);
  else if (cotacao.fechado_em) {
    const d = new Date(cotacao.fechado_em instanceof Date ? cotacao.fechado_em : String(cotacao.fechado_em).includes('T') ? cotacao.fechado_em : String(cotacao.fechado_em).replace(' ', 'T') + 'Z');
    base = Number.isNaN(d.getTime()) ? '' : new Date(d.getTime() + tz * 3600 * 1000).toISOString().slice(0, 10);
  }
  const m = String(base || '').match(/^(\d{4})-(\d{2})/);
  if (!m) return '';
  let ano = Number(m[1]), mes = Number(m[2]) + 1;
  if (mes > 12) { mes = 1; ano += 1; }
  return `${ano}-${String(mes).padStart(2, '0')}-${String(DIA_VENCIMENTO_RECEBER).padStart(2, '0')}`;
}
export function vencimentoReceberDe(cotacao, tz = -3) {
  return diaDe(cotacao.vencimento_receber) || vencimentoPadraoReceber(cotacao, tz);
}

// Controle financeiro: cotacoes FECHADAS com situacao de recebimento e de bonificacao.
//  - A receber / recebido: sobre o faturamento total (2% + comissao)
//  - A pagar / pago: sobre a bonificacao ao parceiro (so quando > 0)
export async function calcularFinanceiro(tz = -3) {
  const hoje = new Date(Date.now() + tz * 3600 * 1000).toISOString().slice(0, 10);
  const mesAtual = hoje.slice(0, 7);
  const lista = (await carregarCotacoesProcessadas()).filter((c) => c.status === 'fechada');
  const todosParceiros = await parceiros.listar();
  const todosLeads = await leads.listar();
  const nomeParceiro = (id) => todosParceiros.find((p) => p.id === id)?.nome || '—';
  // Cliente = empresa do lead de origem da cotacao (sem lead = avulsa)
  const nomeCliente = (id) => (id ? todosLeads.find((l) => l.id === id)?.empresa : null) || SEM_CLIENTE;

  const itens = lista.map((c) => {
    const bonificacao = Number(c.bonificacao || 0);
    const recebido = Boolean(c.recebido_em);
    const temBonif = bonificacao > 0;
    const bonifPaga = temBonif && Boolean(c.bonificacao_paga_em);
    const bruto = c.faturamento;
    const ir = baseIRDe(c) * PERC_IR;
    const liquidoAposIR = bruto - ir - profitParceiroNoLiquidoDe(c);
    const vencimento = vencimentoReceberDe(c, tz);
    const atrasado = !recebido && Boolean(vencimento) && vencimento < hoje;
    const fechamentoDia = c.fechado_em ? (() => {
      const d = new Date(c.fechado_em instanceof Date ? c.fechado_em : String(c.fechado_em).includes('T') ? c.fechado_em : String(c.fechado_em).replace(' ', 'T') + 'Z');
      return Number.isNaN(d.getTime()) ? '' : new Date(d.getTime() + tz * 3600 * 1000).toISOString().slice(0, 10);
    })() : '';
    return {
      ...c, parceiroNome: nomeParceiro(c.parceiro_vencedor), clienteNome: nomeCliente(c.lead_id),
      bonificacao, recebido, temBonif, bonifPaga, bruto, ir, liquidoAposIR, vencimento, vencimentoPadrao: vencimentoPadraoReceber(c, tz), atrasado,
      diaFechamento: fechamentoDia, mesFechamento: fechamentoDia.slice(0, 7), mesRecebimento: diaDe(c.recebido_em).slice(0, 7),
    };
  });
  const t = totaisFinanceiro(itens, mesAtual);
  return { itens, totais: t };
}

// Soma os cartoes do topo da aba Contas a receber para QUALQUER lista de itens (todos ou filtrados).
// ymAlvo = mes (AAAA-MM) usado em "vence no mes".
export function totaisFinanceiro(itens, ymAlvo) {
  const t = { aReceber: 0, recebido: 0, aPagar: 0, pago: 0, bruto: 0, ir: 0, liquidoAposIR: 0, atrasado: 0, venceNoMes: 0, profitParceiro: 0, aReceberLiquido: 0, recebidoLiquido: 0 };
  for (const i of itens) {
    t.profitParceiro += Number(i.bonificacao || 0);
    if (i.recebido) { t.recebido += i.bruto; t.recebidoLiquido += i.liquidoAposIR; } else {
      t.aReceber += i.bruto; t.aReceberLiquido += i.liquidoAposIR;
      if (i.atrasado) t.atrasado += i.bruto;
      if (i.vencimento && i.vencimento.slice(0, 7) === ymAlvo) t.venceNoMes += i.bruto;
    }
    if (i.temBonif) { if (i.bonifPaga) t.pago += i.bonificacao; else t.aPagar += i.bonificacao; }
    t.bruto += i.bruto; t.ir += i.ir; t.liquidoAposIR += i.liquidoAposIR;
  }
  return t;
}

// Relatorio financeiro agrupado por 'cliente' ou 'parceiro'. filtro (opcional) = nome exato do grupo.
export async function relatorioFinanceiro(por, filtro) {
  const { itens } = await calcularFinanceiro();
  const chave = (i) => (por === 'parceiro' ? i.parceiroNome : i.clienteNome);
  const selecionados = itens.filter((i) => !filtro || chave(i) === filtro);
  const grupos = new Map();
  for (const i of selecionados) {
    const k = chave(i);
    if (!grupos.has(k)) grupos.set(k, { nome: k, qtd: 0, valorFrete: 0, bruto: 0, ir: 0, bonificacao: 0, liquidoAposIR: 0, itens: [] });
    const g = grupos.get(k);
    g.qtd++; g.valorFrete += Number(i.valor_fechado || 0); g.bruto += i.bruto; g.ir += i.ir;
    g.bonificacao += i.bonificacao; g.liquidoAposIR += i.liquidoAposIR; g.itens.push(i);
  }
  const lista = [...grupos.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const nomes = [...new Set(itens.map(chave))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return { por, filtro: filtro || '', grupos: lista, nomes, itens: selecionados };
}

// Monta os indicadores do dashboard.
export async function calcularDashboard() {
  const lista = await carregarCotacoesProcessadas();
  const todosParceiros = await parceiros.listar();
  const nomeParceiro = (id) => todosParceiros.find((p) => p.id === id)?.nome || '—';

  const contagem = { aberta: 0, em_andamento: 0, fechada: 0, encerrada_sem_proposta: 0, cancelada: 0 };
  for (const c of lista) contagem[c.status] = (contagem[c.status] || 0) + 1;

  // Tempo medio de resposta (em horas): media de (respondido_em - criado da cotacao)
  let somaHoras = 0, qtdRespostas = 0;
  for (const c of lista) {
    for (const v of c._convites) {
      if (v.respondido_em) {
        const base = new Date(c.criado_em).getTime();
        const resp = new Date(v.respondido_em).getTime();
        const horas = (resp - base) / 36e5;
        if (horas >= 0) { somaHoras += horas; qtdRespostas++; }
      }
    }
  }
  const tempoMedioHoras = qtdRespostas ? somaHoras / qtdRespostas : 0;

  // Parceiro com mais fechamentos (vitorias)
  const fechamentosPorParceiro = {};
  let faturamentoTotal = 0, bonificacoesTotal = 0;
  for (const c of lista) {
    if (c.status === 'fechada' && c.parceiro_vencedor) {
      fechamentosPorParceiro[c.parceiro_vencedor] = (fechamentosPorParceiro[c.parceiro_vencedor] || 0) + 1;
      faturamentoTotal += c.faturamento;
      bonificacoesTotal += profitParceiroNoLiquidoDe(c);
    }
  }
  const faturamentoLiquido = faturamentoTotal - bonificacoesTotal;
  let parceiroTop = null, maxFech = 0;
  for (const [pid, n] of Object.entries(fechamentosPorParceiro)) {
    if (n > maxFech) { maxFech = n; parceiroTop = Number(pid); }
  }

  // Metricas por comercial
  const porComercial = {};
  for (const nome of COMERCIAIS) porComercial[nome] = { total: 0, fechadas: 0, faturamento: 0, liquido: 0 };
  for (const c of lista) {
    const com = c.comercial;
    if (!porComercial[com]) porComercial[com] = { total: 0, fechadas: 0, faturamento: 0, liquido: 0 };
    porComercial[com].total++;
    if (c.status === 'fechada') {
      porComercial[com].fechadas++;
      porComercial[com].faturamento += c.faturamento;
      porComercial[com].liquido += (c.faturamento - profitParceiroNoLiquidoDe(c));
    }
  }

  return {
    total: lista.length,
    contagem,
    tempoMedioHoras,
    qtdRespostas,
    parceiroTop: parceiroTop ? { nome: nomeParceiro(parceiroTop), fechamentos: maxFech } : null,
    faturamentoTotal,
    faturamentoLiquido,
    bonificacoesTotal,
    porComercial,
    lista,
  };
}
