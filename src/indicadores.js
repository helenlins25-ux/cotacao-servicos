// Indicadores financeiros (funcao pura: recebe os dados ja carregados e devolve os numeros).
export const PERIODOS = [
  { id: 'mes', nome: 'Este mês', meses: 1 },
  { id: '3m', nome: 'Últimos 3 meses', meses: 3 },
  { id: '6m', nome: 'Últimos 6 meses', meses: 6 },
  { id: '12m', nome: 'Últimos 12 meses', meses: 12 },
  { id: 'todos', nome: 'Todo o período', meses: 0 },
];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

// "YYYY-MM" do mes que esta n meses antes de ym (n pode ser 0)
function mesAnterior(ym, n) {
  const [a, m] = ym.split('-').map(Number);
  const t = a * 12 + (m - 1) - n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}
export const rotuloMes = (ym) => `${MESES[Number(ym.slice(5, 7)) - 1]}/${ym.slice(2, 4)}`;

const soma = (lista, f) => lista.reduce((s, x) => s + f(x), 0);
const dia = (d) => (!d ? '' : (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10));

// itens: cotacoes fechadas (calcularFinanceiro().itens) com fechado_em
// listaDespesas: despesas ({valor, vencimento, pago_em, categoria}); null para quem nao pode ver
// hoje: "YYYY-MM-DD" (Brasilia); tz: deslocamento em horas
export function calcularIndicadores({ itens, listaDespesas, hoje, periodo, tz }) {
  const per = PERIODOS.find((p) => p.id === periodo) || PERIODOS.find((p) => p.id === '12m');
  const mesAtual = hoje.slice(0, 7);
  const inicioMes = per.meses ? mesAnterior(mesAtual, per.meses - 1) : '';
  const diaFechamento = (i) => new Date(new Date(i.fechado_em).getTime() + tz * 3600 * 1000).toISOString().slice(0, 10);
  const mesDe = (i) => diaFechamento(i).slice(0, 7);

  const noPeriodo = itens.filter((i) => !inicioMes || mesDe(i) >= inicioMes);
  const qtd = noPeriodo.length;
  const bruto = soma(noPeriodo, (i) => i.bruto);
  const ir = soma(noPeriodo, (i) => i.ir);
  const profit = soma(noPeriodo, (i) => i.bonificacao);
  const liquido = soma(noPeriodo, (i) => i.liquidoAposIR);
  const movimentado = soma(noPeriodo, (i) => Number(i.valor_fechado || 0));
  const recebido = soma(noPeriodo.filter((i) => i.recebido), (i) => i.bruto);
  const aReceber = bruto - recebido;
  const profitPago = soma(noPeriodo.filter((i) => i.bonifPaga), (i) => i.bonificacao);

  const ind = {
    periodo: per.id, periodoNome: per.nome, inicioMes,
    qtd, bruto, ir, profit, liquido, movimentado,
    margem: bruto > 0 ? (liquido / bruto) * 100 : 0,
    ticketLiquido: qtd ? liquido / qtd : 0,
    ticketFrete: qtd ? movimentado / qtd : 0,
    recebido, aReceber, pctRecebido: bruto > 0 ? (recebido / bruto) * 100 : 0,
    qtdRecebidas: noPeriodo.filter((i) => i.recebido).length,
    profitPago, profitAPagar: profit - profitPago,
  };

  // Rankings
  const agrupar = (chave) => {
    const m = new Map();
    for (const i of noPeriodo) {
      const k = chave(i) || '—';
      if (!m.has(k)) m.set(k, { nome: k, qtd: 0, bruto: 0, liquido: 0, frete: 0 });
      const g = m.get(k); g.qtd++; g.bruto += i.bruto; g.liquido += i.liquidoAposIR; g.frete += Number(i.valor_fechado || 0);
    }
    return [...m.values()].sort((a, b) => b.liquido - a.liquido);
  };
  ind.porComercial = agrupar((i) => i.comercial);
  ind.topClientes = agrupar((i) => i.clienteNome).slice(0, 5);
  ind.topParceiros = agrupar((i) => i.parceiroNome).slice(0, 5);

  // Evolucao dos ultimos 12 meses (independe do filtro)
  const meses = [];
  for (let n = 11; n >= 0; n--) meses.push(mesAnterior(mesAtual, n));
  ind.evolucao = meses.map((ym) => {
    const its = itens.filter((i) => mesDe(i) === ym);
    const row = { ym, rotulo: rotuloMes(ym), qtd: its.length, bruto: soma(its, (i) => i.bruto), liquido: soma(its, (i) => i.liquidoAposIR) };
    if (listaDespesas) {
      row.despesas = soma(listaDespesas.filter((d) => dia(d.vencimento).slice(0, 7) === ym), (d) => Number(d.valor));
      row.resultado = row.liquido - row.despesas;
    }
    return row;
  });

  // Contas da empresa (so quando permitido)
  if (listaDespesas) {
    const ds = listaDespesas.map((d) => ({ ...d, venc: dia(d.vencimento), pagoDia: dia(d.pago_em) }));
    const fimJanela = mesAtual; // contas ate o fim do mes atual
    const noPer = ds.filter((d) => (!inicioMes || d.venc.slice(0, 7) >= inicioMes) && d.venc.slice(0, 7) <= fimJanela);
    const aberto = ds.filter((d) => !d.pagoDia);
    const cat = new Map();
    for (const d of noPer) { const k = (d.categoria || '').trim() || 'Sem categoria'; cat.set(k, (cat.get(k) || 0) + Number(d.valor)); }
    ind.despesas = {
      totalPeriodo: soma(noPer, (d) => Number(d.valor)),
      pagoPeriodo: soma(noPer.filter((d) => d.pagoDia), (d) => Number(d.valor)),
      emAberto: soma(aberto, (d) => Number(d.valor)),
      vencidas: soma(aberto.filter((d) => d.venc < hoje), (d) => Number(d.valor)),
      qtdVencidas: aberto.filter((d) => d.venc < hoje).length,
      doMes: soma(ds.filter((d) => d.venc.slice(0, 7) === mesAtual), (d) => Number(d.valor)),
      proximos: soma(aberto.filter((d) => d.venc.slice(0, 7) > mesAtual), (d) => Number(d.valor)),
      porCategoria: [...cat.entries()].map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor),
    };
    ind.resultado = liquido - ind.despesas.totalPeriodo;
  }
  return ind;
}
