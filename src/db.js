// Camada de dados. Usa o adaptador (Postgres em producao, SQLite nos testes).
// Todas as funcoes sao assincronas e retornam Promises.
import { query, usandoPostgres } from './database-adapter.js';

// ---------- Criacao das tabelas (idempotente) ----------
export async function inicializarBanco() {
  await query(`
    CREATE TABLE IF NOT EXISTS parceiros (
      id         SERIAL PRIMARY KEY,
      nome       TEXT NOT NULL,
      email      TEXT NOT NULL,
      criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS cotacoes (
      id                 SERIAL PRIMARY KEY,
      origem             TEXT NOT NULL,
      destino            TEXT NOT NULL,
      peso_kg            NUMERIC NOT NULL,
      produto            TEXT,
      volume             TEXT,
      valor_mercadoria   NUMERIC NOT NULL,
      tipo_veiculo       TEXT NOT NULL,
      comercial          TEXT NOT NULL,
      data_coleta        DATE,
      data_entrega       DATE,
      observacoes        TEXT,
      prazo_resposta     TIMESTAMPTZ NOT NULL,
      parceiro_vencedor  INTEGER REFERENCES parceiros(id),
      valor_fechado      NUMERIC,
      comissao_variavel  NUMERIC DEFAULT 0,
      bonificacao        NUMERIC DEFAULT 0,
      fechado_em         TIMESTAMPTZ,
      resultado_notificado_em TIMESTAMPTZ,
      veiculo_placa      TEXT,
      motorista_nome     TEXT,
      motorista_telefone TEXT,
      veiculo_preenchido_em TIMESTAMPTZ,
      criado_em          TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  // Migracao idempotente: adiciona as colunas novas em bancos que ja existiam.
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS produto TEXT`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS volume TEXT`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS data_coleta DATE`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS data_entrega DATE`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS resultado_notificado_em TIMESTAMPTZ`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS veiculo_placa TEXT`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS motorista_nome TEXT`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS motorista_telefone TEXT`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS veiculo_preenchido_em TIMESTAMPTZ`);
  // Acompanhamento da viagem (preenchido pelo parceiro vencedor)
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS coletado TEXT`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS coletado_em TIMESTAMPTZ`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS entregue TEXT`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS entregue_em TIMESTAMPTZ`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS comprovante_url TEXT`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS bonificacao NUMERIC DEFAULT 0`);
  // Produto quimico: exige CNH do motorista e curso MOPP (anexados pelo parceiro vencedor)
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS produto_quimico TEXT`);
  // Lembrete enviado ao parceiro vencedor no dia da coleta (evita duplicar)
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS lembrete_coleta_em TIMESTAMPTZ`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS cnh_url TEXT`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS mopp_url TEXT`);
  // Controle financeiro: data em que recebemos do parceiro / pagamos a bonificacao (vazio = pendente)
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS recebido_em DATE`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS vencimento_receber DATE`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS lancamento_manual TEXT`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS bonificacao_paga_em DATE`);
  // Importacao de historico: novas cotacoes continuam com 2%; registros antigos preservam o percentual da planilha.
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS percentual_faturamento NUMERIC DEFAULT 0.02`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS registro_historico TEXT`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS situacao_historica TEXT`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS chave_importacao TEXT`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS valor_frete_cliente_historico NUMERIC`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS valor_frete_sem_profit_historico NUMERIC`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS valor_frete_apos_percentual_historico NUMERIC`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS profit_total_historico NUMERIC`);
  await query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_cotacoes_chave_importacao ON cotacoes(chave_importacao)`);
  await query(`
    CREATE TABLE IF NOT EXISTS convites (
      id             SERIAL PRIMARY KEY,
      cotacao_id     INTEGER NOT NULL REFERENCES cotacoes(id) ON DELETE CASCADE,
      parceiro_id    INTEGER NOT NULL REFERENCES parceiros(id) ON DELETE CASCADE,
      token          TEXT NOT NULL UNIQUE,
      valor_cotado   NUMERIC,
      prazo_entrega  TEXT,
      comentario     TEXT,
      respondido_em  TIMESTAMPTZ,
      criado_em      TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS usuarios (
      id         SERIAL PRIMARY KEY,
      nome       TEXT NOT NULL,
      email      TEXT NOT NULL UNIQUE,
      senha_hash TEXT NOT NULL,
      perfil     TEXT NOT NULL DEFAULT 'comercial', -- 'adm' | 'comercial'
      criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  // ----- Modulo Leads -----
  await query(`
    CREATE TABLE IF NOT EXISTS leads (
      id              SERIAL PRIMARY KEY,
      empresa         TEXT NOT NULL,
      contato         TEXT,
      telefone        TEXT,
      email           TEXT,
      origem          TEXT,
      comercial       TEXT NOT NULL,
      etapa           TEXT NOT NULL DEFAULT 'novo',
      proximo_contato DATE,
      observacoes     TEXT,
      criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
      atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS lead_contatos (
      id         SERIAL PRIMARY KEY,
      lead_id    INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
      tipo       TEXT NOT NULL,
      descricao  TEXT NOT NULL,
      autor      TEXT,
      criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  // Links de redefinicao de senha ("esqueci minha senha"): guarda so o hash do token, validade curta, uso unico
  await query(`
    CREATE TABLE IF NOT EXISTS redefinicoes_senha (
      id          SERIAL PRIMARY KEY,
      usuario_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      token_hash  TEXT NOT NULL,
      expira_em   TIMESTAMPTZ NOT NULL,
      usado_em    TIMESTAMPTZ,
      criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  // Contas a pagar da empresa (alvara, internet, aluguel...): independentes das cotacoes
  await query(`
    CREATE TABLE IF NOT EXISTS despesas (
      id         SERIAL PRIMARY KEY,
      descricao  TEXT NOT NULL,
      categoria  TEXT,
      valor      NUMERIC NOT NULL,
      vencimento DATE NOT NULL,
      pago_em    DATE,
      criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  // Contas importadas da planilha: chave estavel evita duplicar ao reenviar o arquivo
  await query(`ALTER TABLE despesas ADD COLUMN IF NOT EXISTS chave_importacao TEXT`);
  await query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_despesas_chave_importacao ON despesas(chave_importacao)`);
  // Como pagar cada conta: forma (Pix, boleto...) e dados (chave Pix, banco/agencia/conta, codigo do boleto)
  await query(`ALTER TABLE despesas ADD COLUMN IF NOT EXISTS forma_pagamento TEXT`);
  await query(`ALTER TABLE despesas ADD COLUMN IF NOT EXISTS dados_pagamento TEXT`);
  // 'sim' quando a conta foi editada na tela: a reimportacao da planilha nao sobrescreve a edicao
  await query(`ALTER TABLE despesas ADD COLUMN IF NOT EXISTS editado_manual TEXT`);
  // Dados cadastrais do lead consultados pelo CNPJ (Receita Federal)
  for (const col of ['cnpj', 'razao_social', 'endereco', 'atividade', 'situacao_cadastral']) {
    await query(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS ${col} TEXT`);
  }
  // Vinculo Lead -> Cotacao (opcional). Se o lead for excluido, a cotacao e mantida (lead_id vira nulo).
  await query(`ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS preferencias TEXT`);
  await query(`ALTER TABLE cotacoes ADD COLUMN IF NOT EXISTS lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL`);
  // Solicitacoes de cotacao feitas pelo proprio cliente no link publico (/solicitar)
  await query(`
    CREATE TABLE IF NOT EXISTS solicitacoes (
      id               SERIAL PRIMARY KEY,
      protocolo        TEXT NOT NULL,
      empresa          TEXT NOT NULL,
      cnpj             TEXT,
      contato          TEXT NOT NULL,
      telefone         TEXT,
      email            TEXT,
      origem           TEXT NOT NULL,
      destino          TEXT NOT NULL,
      produto          TEXT,
      produto_quimico  TEXT,
      peso_kg          NUMERIC,
      volume           TEXT,
      valor_mercadoria NUMERIC,
      tipo_veiculo     TEXT,
      data_coleta      DATE,
      data_entrega     DATE,
      observacoes      TEXT,
      comercial        TEXT NOT NULL,
      lead_id          INTEGER REFERENCES leads(id) ON DELETE SET NULL,
      cotacao_id       INTEGER REFERENCES cotacoes(id) ON DELETE SET NULL,
      status           TEXT NOT NULL DEFAULT 'nova',
      criado_em        TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
}

// ---------- Administracao: contagem, backup e limpeza dos dados ----------
const TABELAS_DADOS = ['cotacoes', 'convites', 'solicitacoes', 'leads', 'lead_contatos', 'despesas', 'parceiros', 'usuarios'];
export async function contagemTabelas() {
  const out = {};
  for (const t of TABELAS_DADOS) out[t] = Number((await query(`SELECT COUNT(*)::int AS n FROM ${t}`)).rows[0].n);
  return out;
}
// Copia de seguranca de tudo (sem as senhas dos usuarios)
export async function exportarTudo() {
  const dados = {};
  for (const t of TABELAS_DADOS) {
    dados[t] = (await query(t === 'usuarios' ? 'SELECT id, nome, email, perfil, criado_em FROM usuarios ORDER BY id' : `SELECT * FROM ${t} ORDER BY id`)).rows;
  }
  return dados;
}
// Apaga os dados de teste. Usuarios NUNCA sao apagados.
// opcoes: { cotacoes, leads, despesas, parceiros } (booleanos). Parceiros so podem ser apagados junto com as cotacoes.
export async function limparDados(opcoes) {
  const tabelas = [];
  if (opcoes.cotacoes) tabelas.push('solicitacoes', 'convites', 'cotacoes');
  if (opcoes.leads) tabelas.push('lead_contatos', 'leads');
  if (opcoes.despesas) tabelas.push('despesas');
  if (opcoes.parceiros) tabelas.push('parceiros');
  for (const t of tabelas) await query(`DELETE FROM ${t}`);
  // reinicia a numeracao (#1, #2...) das tabelas esvaziadas
  for (const t of tabelas) {
    try {
      if (usandoPostgres) await query(`ALTER SEQUENCE IF EXISTS ${t}_id_seq RESTART WITH 1`);
      else await query('DELETE FROM sqlite_sequence WHERE name = $1', [t]);
    } catch (e) { console.error(`[ADMIN] Nao foi possivel reiniciar a numeracao de ${t}:`, e.message); }
  }
  return tabelas;
}

// ---------- Solicitacoes de cotacao (link publico do cliente) ----------
export const solicitacoes = {
  listar: async () => (await query('SELECT * FROM solicitacoes ORDER BY id DESC')).rows,
  obter: async (id) => (await query('SELECT * FROM solicitacoes WHERE id = $1', [Number(id)])).rows[0],
  porProtocolo: async (p) => (await query('SELECT * FROM solicitacoes WHERE protocolo = $1', [String(p)])).rows[0],
  contar: async () => Number((await query('SELECT COUNT(*)::int AS n FROM solicitacoes')).rows[0].n),
  contarNovas: async () => Number((await query("SELECT COUNT(*)::int AS n FROM solicitacoes WHERE status = 'nova'")).rows[0].n),
  criar: async (d) =>
    (await query(
      `INSERT INTO solicitacoes (protocolo, empresa, cnpj, contato, telefone, email, origem, destino, produto, produto_quimico,
         peso_kg, volume, valor_mercadoria, tipo_veiculo, data_coleta, data_entrega, observacoes, comercial, lead_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING *`,
      [d.protocolo, d.empresa, d.cnpj || null, d.contato, d.telefone || null, d.email || null, d.origem, d.destino,
       d.produto || null, d.produto_quimico ? 'sim' : null, d.peso_kg ?? null, d.volume || null, d.valor_mercadoria ?? null,
       d.tipo_veiculo || null, d.data_coleta || null, d.data_entrega || null, d.observacoes || null, d.comercial, d.lead_id || null]
    )).rows[0],
  atualizarStatus: async (id, status) =>
    (await query('UPDATE solicitacoes SET status = $2 WHERE id = $1 RETURNING *', [Number(id), status])).rows[0],
  marcarCotada: async (id, cotacaoId) =>
    (await query("UPDATE solicitacoes SET status = 'cotada', cotacao_id = $2 WHERE id = $1 RETURNING *", [Number(id), Number(cotacaoId)])).rows[0],
};

// ---------- Contas a pagar (despesas da empresa) ----------
export const despesas = {
  listar: async () => (await query('SELECT * FROM despesas ORDER BY vencimento, id')).rows,
  obter: async (id) => (await query('SELECT * FROM despesas WHERE id = $1', [Number(id)])).rows[0],
  criar: async (d) =>
    (await query(
      'INSERT INTO despesas (descricao, categoria, valor, vencimento, forma_pagamento, dados_pagamento) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [d.descricao, d.categoria || null, d.valor, d.vencimento, d.forma_pagamento || null, d.dados_pagamento || null]
    )).rows[0],
  atualizarConta: async (id, d) =>
    (await query(
      "UPDATE despesas SET descricao = $2, categoria = $3, valor = $4, vencimento = $5, forma_pagamento = $6, dados_pagamento = $7, editado_manual = 'sim' WHERE id = $1 RETURNING *",
      [Number(id), d.descricao, d.categoria || null, d.valor, d.vencimento, d.forma_pagamento || null, d.dados_pagamento || null]
    )).rows[0],
  atualizarNomeCategoria: async (id, descricao, categoria) =>
    (await query("UPDATE despesas SET descricao = $2, categoria = $3, editado_manual = 'sim' WHERE id = $1 RETURNING *", [Number(id), descricao, categoria || null])).rows[0],
  atualizarPagamento: async (id, forma, dados) =>
    (await query('UPDATE despesas SET forma_pagamento = $2, dados_pagamento = $3 WHERE id = $1 RETURNING *',
      [Number(id), forma || null, dados || null])).rows[0],
  // pago_em = "YYYY-MM-DD" ou null (volta para "a pagar")
  marcarPaga: async (id, pago_em) =>
    (await query('UPDATE despesas SET pago_em = $2 WHERE id = $1 RETURNING *', [Number(id), pago_em || null])).rows[0],
  excluir: async (id) => { await query('DELETE FROM despesas WHERE id = $1', [Number(id)]); },
  porChaveImportacao: async (chave) => (await query('SELECT * FROM despesas WHERE chave_importacao = $1', [chave])).rows[0],
  criarImportada: async (d) =>
    (await query(
      'INSERT INTO despesas (descricao, categoria, valor, vencimento, pago_em, chave_importacao) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [d.descricao, d.categoria || null, d.valor, d.vencimento, d.pago_em || null, d.chave]
    )).rows[0],
  // Atualiza valor/vencimento/categoria; so ACRESCENTA pagamento (nunca desfaz um pagamento ja marcado)
  atualizarImportada: async (id, d) =>
    (await query(
      'UPDATE despesas SET descricao = $2, categoria = $3, valor = $4, vencimento = $5, pago_em = COALESCE(pago_em, $6) WHERE id = $1 RETURNING *',
      [Number(id), d.descricao, d.categoria || null, d.valor, d.vencimento, d.pago_em || null]
    )).rows[0],
};

// ---------- Leads ----------
export const leads = {
  listar: async () => (await query('SELECT * FROM leads ORDER BY id DESC')).rows,
  obter: async (id) => (await query('SELECT * FROM leads WHERE id = $1', [Number(id)])).rows[0],
  criar: async (d) =>
    (await query(
      `INSERT INTO leads (empresa, contato, telefone, email, origem, comercial, etapa, proximo_contato, observacoes,
                          cnpj, razao_social, endereco, atividade, situacao_cadastral)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [d.empresa, d.contato || null, d.telefone || null, d.email || null, d.origem || null,
       d.comercial, d.etapa || 'novo', d.proximo_contato || null, d.observacoes || null,
       d.cnpj || null, d.razao_social || null, d.endereco || null, d.atividade || null, d.situacao_cadastral || null]
    )).rows[0],
  atualizar: async (id, d) =>
    (await query(
      `UPDATE leads SET empresa = $2, contato = $3, telefone = $4, email = $5, origem = $6,
         comercial = $7, etapa = $8, proximo_contato = $9, observacoes = $10,
         cnpj = $11, razao_social = $12, endereco = $13, atividade = $14, situacao_cadastral = $15, atualizado_em = now()
       WHERE id = $1 RETURNING *`,
      [Number(id), d.empresa, d.contato || null, d.telefone || null, d.email || null, d.origem || null,
       d.comercial, d.etapa, d.proximo_contato || null, d.observacoes || null,
       d.cnpj || null, d.razao_social || null, d.endereco || null, d.atividade || null, d.situacao_cadastral || null]
    )).rows[0],
  // usado ao registrar um contato: atualiza etapa e proximo contato
  atualizarAndamento: async (id, etapa, proximo_contato) =>
    (await query(
      'UPDATE leads SET etapa = $2, proximo_contato = $3, atualizado_em = now() WHERE id = $1 RETURNING *',
      [Number(id), etapa, proximo_contato || null]
    )).rows[0],
  atualizarComercial: async (id, comercial) =>
    (await query('UPDATE leads SET comercial = $2, atualizado_em = now() WHERE id = $1 RETURNING *', [Number(id), comercial])).rows[0],
  excluir: async (id) => { await query('DELETE FROM leads WHERE id = $1', [Number(id)]); },
};

export const leadContatos = {
  porLead: async (leadId) =>
    (await query('SELECT * FROM lead_contatos WHERE lead_id = $1 ORDER BY id DESC', [Number(leadId)])).rows,
  criar: async (leadId, tipo, descricao, autor) =>
    (await query(
      'INSERT INTO lead_contatos (lead_id, tipo, descricao, autor) VALUES ($1,$2,$3,$4) RETURNING *',
      [Number(leadId), tipo, descricao, autor || null]
    )).rows[0],
};

// ---------- Usuarios (login) ----------
export const usuarios = {
  listar: async () => (await query('SELECT id, nome, email, perfil, criado_em FROM usuarios ORDER BY nome')).rows,
  porEmail: async (email) => (await query('SELECT * FROM usuarios WHERE email = $1', [String(email).toLowerCase().trim()])).rows[0],
  porId: async (id) => (await query('SELECT id, nome, email, perfil, criado_em FROM usuarios WHERE id = $1', [Number(id)])).rows[0],
  contar: async () => Number((await query('SELECT COUNT(*)::int AS n FROM usuarios')).rows[0].n),
  preferencias: async (id) => {
    const r = (await query('SELECT preferencias FROM usuarios WHERE id = $1', [Number(id)])).rows[0];
    try { return JSON.parse(r?.preferencias || '{}') || {}; } catch { return {}; }
  },
  salvarPreferencia: async (id, chave, valor) => {
    const atual = await usuarios.preferencias(id);
    atual[chave] = valor;
    await query('UPDATE usuarios SET preferencias = $1 WHERE id = $2', [JSON.stringify(atual), Number(id)]);
  },
  criar: async (nome, email, senha_hash, perfil) =>
    (await query(
      'INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES ($1,$2,$3,$4) RETURNING id, nome, email, perfil',
      [nome, String(email).toLowerCase().trim(), senha_hash, perfil]
    )).rows[0],
  atualizarSenha: async (id, senha_hash) => { await query('UPDATE usuarios SET senha_hash = $2 WHERE id = $1', [Number(id), senha_hash]); },
  excluir: async (id) => { await query('DELETE FROM usuarios WHERE id = $1', [Number(id)]); },
};

// ---------- Redefinicao de senha ----------
export const redefinicoesSenha = {
  criar: async (usuarioId, tokenHash, expiraEmISO) =>
    (await query('INSERT INTO redefinicoes_senha (usuario_id, token_hash, expira_em) VALUES ($1,$2,$3) RETURNING id',
      [Number(usuarioId), tokenHash, expiraEmISO])).rows[0],
  porHash: async (tokenHash) => (await query('SELECT * FROM redefinicoes_senha WHERE token_hash = $1', [tokenHash])).rows[0],
  marcarUsada: async (id) => { await query('UPDATE redefinicoes_senha SET usado_em = now() WHERE id = $1', [Number(id)]); },
  // invalida os links ainda pendentes do usuario (so o mais recente vale)
  invalidarDoUsuario: async (usuarioId) => { await query('UPDATE redefinicoes_senha SET usado_em = now() WHERE usuario_id = $1 AND usado_em IS NULL', [Number(usuarioId)]); },
};

// ---------- Parceiros ----------
export const parceiros = {
  listar: async () => (await query('SELECT * FROM parceiros ORDER BY nome')).rows,
  obter: async (id) => (await query('SELECT * FROM parceiros WHERE id = $1', [Number(id)])).rows[0],
  contar: async () => Number((await query('SELECT COUNT(*)::int AS n FROM parceiros')).rows[0].n),
  criar: async (nome, email) =>
    (await query('INSERT INTO parceiros (nome, email) VALUES ($1, $2) RETURNING *', [nome, email])).rows[0],
  atualizarEmail: async (id, email) =>
    (await query('UPDATE parceiros SET email = $2 WHERE id = $1 RETURNING *', [Number(id), email])).rows[0],
  excluir: async (id) => { await query('DELETE FROM parceiros WHERE id = $1', [Number(id)]); },
  // quantas cotacoes/convites este parceiro ja participou (para alertar antes de excluir)
  usos: async (id) =>
    Number((await query('SELECT COUNT(*)::int AS n FROM convites WHERE parceiro_id = $1', [Number(id)])).rows[0].n),
};

// ---------- Cotacoes ----------
export const cotacoes = {
  listar: async () => (await query('SELECT * FROM cotacoes ORDER BY id DESC')).rows,
  obter: async (id) => (await query('SELECT * FROM cotacoes WHERE id = $1', [Number(id)])).rows[0],
  criar: async (d) =>
    (await query(
      `INSERT INTO cotacoes (origem, destino, peso_kg, produto, volume, valor_mercadoria, tipo_veiculo, comercial, data_coleta, data_entrega, observacoes, prazo_resposta, lead_id, produto_quimico)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [d.origem, d.destino, d.peso_kg, d.produto || null, d.volume || null, d.valor_mercadoria, d.tipo_veiculo, d.comercial,
       d.data_coleta || null, d.data_entrega || null, d.observacoes || null, d.prazo_resposta, d.lead_id || null, d.produto_quimico ? 'sim' : null]
    )).rows[0],
  porChaveImportacao: async (chave) =>
    (await query('SELECT * FROM cotacoes WHERE chave_importacao = $1', [chave])).rows[0],
  // Cria uma operacao antiga sem enviar e-mails. O convite historico fica marcado como respondido,
  // e resultado/lembrete ficam marcados para as rotinas automaticas nunca notificarem esses registros.
  criarHistorica: async (d) => {
    const hora = `${d.data}T12:00:00.000Z`;
    const fechadoEm = d.cancelada ? null : hora;
    const c = (await query(
      `INSERT INTO cotacoes
       (origem, destino, peso_kg, produto, valor_mercadoria, tipo_veiculo, comercial, data_coleta,
        observacoes, prazo_resposta, parceiro_vencedor, valor_fechado, comissao_variavel, bonificacao,
        fechado_em, resultado_notificado_em, lembrete_coleta_em, recebido_em, lead_id, criado_em,
        percentual_faturamento, registro_historico, situacao_historica, chave_importacao,
        valor_frete_cliente_historico, valor_frete_sem_profit_historico, valor_frete_apos_percentual_historico, profit_total_historico)
       VALUES ($1,$2,0,$3,0,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,'sim',$20,$21,$22,$23,$24,$25)
       RETURNING *`,
      [d.origem, d.destino, d.servico || null, d.veiculo, d.comercial, d.data, d.observacoes || null,
       hora, d.parceiro_id, d.valorFrete ?? null, d.profitStractton || 0, d.profitParceiro || 0,
       fechadoEm, hora, hora, d.recebido ? d.data : null, d.lead_id, hora,
       d.percentual, d.cancelada ? 'cancelada' : d.statusOriginal, d.chave,
       d.valorFreteCliente, d.valorFreteSemProfit, d.valorFreteAposPercentual, d.profitTotal]
    )).rows[0];
    try {
      await query(
        `INSERT INTO convites (cotacao_id, parceiro_id, token, valor_cotado, prazo_entrega, comentario, respondido_em, criado_em)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [c.id, d.parceiro_id, d.token, d.cancelada ? null : (d.valorFrete ?? 0), 'Registro histórico', d.statusOriginal || null,
         d.cancelada ? null : hora, hora]
      );
    } catch (e) {
      // Evita deixar uma cotacao incompleta se a segunda gravacao falhar.
      await query('DELETE FROM cotacoes WHERE id = $1', [c.id]).catch(() => {});
      throw e;
    }
    return c;
  },
  // Operacao lancada direto no sistema (sem planilha): ja nasce fechada, como um registro historico,
  // mas com lancamento_manual='sim' (a taxa de % incide sobre frete - Profit Stractton).
  criarLancamento: async (d) => {
    const hora = `${d.data}T12:00:00.000Z`;
    const c = (await query(
      `INSERT INTO cotacoes
       (origem, destino, peso_kg, produto, valor_mercadoria, tipo_veiculo, comercial, data_coleta,
        observacoes, prazo_resposta, parceiro_vencedor, valor_fechado, comissao_variavel, bonificacao,
        fechado_em, resultado_notificado_em, lembrete_coleta_em, recebido_em, lead_id, criado_em,
        percentual_faturamento, registro_historico, lancamento_manual, situacao_historica)
       VALUES ($1,$2,0,$3,0,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,'sim','sim',$20)
       RETURNING *`,
      [d.origem, d.destino, d.servico || null, d.veiculo || '', d.comercial, d.data, d.observacoes || null,
       hora, d.parceiro_id, d.cancelada ? null : d.valorFrete, d.profitStractton || 0, d.profitParceiro || 0,
       d.cancelada ? null : hora, hora, hora, d.recebido ? d.recebidoEm : null, d.lead_id, hora,
       d.percentual, d.situacaoRotulo]
    )).rows[0];
    try {
      await query(
        `INSERT INTO convites (cotacao_id, parceiro_id, token, valor_cotado, prazo_entrega, comentario, respondido_em, criado_em)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [c.id, d.parceiro_id, d.token, d.cancelada ? null : d.valorFrete, 'Lançamento direto', d.situacaoRotulo,
         d.cancelada ? null : hora, hora]
      );
    } catch (e) {
      await query('DELETE FROM cotacoes WHERE id = $1', [c.id]).catch(() => {});
      throw e;
    }
    return c;
  },
  atualizarLancamento: async (id, d) => {
    const hora = `${d.data}T12:00:00.000Z`;
    const c = (await query(
      `UPDATE cotacoes SET origem = $2, destino = $3, produto = $4, tipo_veiculo = $5, comercial = $6, data_coleta = $7,
         observacoes = $8, parceiro_vencedor = $9, valor_fechado = $10, comissao_variavel = $11, bonificacao = $12,
         fechado_em = $13, recebido_em = $14, lead_id = $15, percentual_faturamento = $16, situacao_historica = $17
       WHERE id = $1 AND lancamento_manual = 'sim' RETURNING *`,
      [Number(id), d.origem, d.destino, d.servico || null, d.veiculo || '', d.comercial, d.data, d.observacoes || null,
       d.parceiro_id, d.cancelada ? null : d.valorFrete, d.profitStractton || 0, d.profitParceiro || 0,
       d.cancelada ? null : hora, d.recebido ? d.recebidoEm : null, d.lead_id, d.percentual, d.situacaoRotulo]
    )).rows[0];
    if (c) {
      await query(
        `UPDATE convites SET parceiro_id = $2, valor_cotado = $3, respondido_em = $4, comentario = $5 WHERE cotacao_id = $1`,
        [Number(id), d.parceiro_id, d.cancelada ? null : d.valorFrete, d.cancelada ? null : hora, d.situacaoRotulo]
      );
    }
    return c;
  },
  atualizarDadosHistoricos: async (id, d) => {
    const situacao = d.statusInformado ? (d.cancelada ? 'cancelada' : d.statusOriginal) : null;
    const hora = `${d.data}T12:00:00.000Z`;
    const c = (await query(
      `UPDATE cotacoes SET
         valor_fechado = CASE WHEN $11 = 'cancelada' THEN NULL ELSE COALESCE($2, valor_fechado) END,
         comissao_variavel = COALESCE($3, comissao_variavel), bonificacao = COALESCE($4, bonificacao),
         percentual_faturamento = COALESCE($5, percentual_faturamento),
         valor_frete_cliente_historico = COALESCE($6, valor_frete_cliente_historico),
         valor_frete_sem_profit_historico = COALESCE($7, valor_frete_sem_profit_historico),
         valor_frete_apos_percentual_historico = COALESCE($8, valor_frete_apos_percentual_historico),
         profit_total_historico = COALESCE($9, profit_total_historico), comercial = $10,
         situacao_historica = COALESCE($11, situacao_historica),
         recebido_em = CASE WHEN $11 IS NULL THEN recebido_em WHEN $11 = 'cancelada' THEN NULL ELSE $12 END,
         observacoes = COALESCE($13, observacoes),
         fechado_em = CASE WHEN $11 = 'cancelada' THEN NULL WHEN $11 IS NULL THEN fechado_em ELSE COALESCE(fechado_em, $14) END
       WHERE id = $1 AND registro_historico = 'sim' RETURNING *`,
      [Number(id), d.atualizarValorFrete ? (d.valorFrete ?? null) : null, d.profitStracttonInformado ? d.profitStractton : null,
       d.profitParceiroInformado ? d.profitParceiro : null, d.percentualInformado ? d.percentual : null,
       d.valorClienteInformado ? d.valorFreteCliente : null, d.valorFreteSemProfit, d.valorFreteAposPercentual, d.profitTotal,
       d.comercial, situacao, d.recebido ? d.data : null, d.observacoesInformadas ? d.observacoes : null, hora]
    )).rows[0];
    if (c) {
      await query(
        `UPDATE convites SET
           valor_cotado = CASE WHEN $2 = 'cancelada' THEN NULL ELSE COALESCE($3, valor_cotado) END,
           respondido_em = CASE WHEN $2 = 'cancelada' THEN NULL WHEN $2 IS NULL AND $3 IS NULL THEN respondido_em ELSE COALESCE(respondido_em, $4) END,
           comentario = COALESCE($5, comentario)
         WHERE cotacao_id = $1`,
        [Number(id), situacao, d.atualizarValorFrete ? (d.valorFrete ?? 0) : null, hora, d.statusInformado ? d.statusOriginal : null]
      );
    }
    return c;
  },
  porLead: async (leadId) =>
    (await query('SELECT * FROM cotacoes WHERE lead_id = $1 ORDER BY id DESC', [Number(leadId)])).rows,
  // vincula (ou desvincula, com null) uma cotacao a um lead
  vincularLead: async (id, leadId) =>
    (await query('UPDATE cotacoes SET lead_id = $2 WHERE id = $1 RETURNING *', [Number(id), leadId ? Number(leadId) : null])).rows[0],
  fechar: async (id, { parceiro_vencedor, valor_fechado, comissao_variavel }) =>
    (await query(
      `UPDATE cotacoes
       SET parceiro_vencedor = $2, valor_fechado = $3, comissao_variavel = $4, fechado_em = now()
       WHERE id = $1 RETURNING *`,
      [Number(id), parceiro_vencedor, valor_fechado, comissao_variavel || 0]
    )).rows[0],
  atualizarComissao: async (id, comissao, bonificacao) =>
    (await query('UPDATE cotacoes SET comissao_variavel = $2, bonificacao = $3 WHERE id = $1 RETURNING *',
      [Number(id), comissao || 0, bonificacao || 0])).rows[0],
  // Controle financeiro (datas "YYYY-MM-DD" ou null = pendente). Cada tela atualiza so o seu campo.
  atualizarVencimentoReceber: async (id, data) =>
    (await query('UPDATE cotacoes SET vencimento_receber = $2 WHERE id = $1 RETURNING *', [Number(id), data || null])).rows[0],
  atualizarRecebido: async (id, recebido_em) =>
    (await query('UPDATE cotacoes SET recebido_em = $2 WHERE id = $1 RETURNING *', [Number(id), recebido_em || null])).rows[0],
  atualizarProfitPago: async (id, pago_em) =>
    (await query('UPDATE cotacoes SET bonificacao_paga_em = $2 WHERE id = $1 RETURNING *', [Number(id), pago_em || null])).rows[0],
  marcarNotificado: async (id) =>
    (await query('UPDATE cotacoes SET resultado_notificado_em = now() WHERE id = $1 RETURNING *', [Number(id)])).rows[0],
  salvarVeiculo: async (id, { placa, motorista, telefone }) =>
    (await query(
      `UPDATE cotacoes SET veiculo_placa = $2, motorista_nome = $3, motorista_telefone = $4, veiculo_preenchido_em = now()
       WHERE id = $1 RETURNING *`,
      [Number(id), placa || null, motorista || null, telefone || null]
    )).rows[0],
  marcarLembreteColeta: async (id) =>
    (await query('UPDATE cotacoes SET lembrete_coleta_em = now() WHERE id = $1 RETURNING *', [Number(id)])).rows[0],
  atualizarDados: async (id, d) =>
    (await query(
      `UPDATE cotacoes SET origem = $2, destino = $3, produto = $4, tipo_veiculo = $5, comercial = $6, peso_kg = $7, volume = $8,
         valor_mercadoria = $9, data_coleta = $10, data_entrega = $11, prazo_resposta = $12, observacoes = $13, produto_quimico = $14
       WHERE id = $1 RETURNING *`,
      [Number(id), d.origem, d.destino, d.produto || null, d.tipo_veiculo || null, d.comercial, d.peso_kg, d.volume || null,
       d.valor_mercadoria, d.data_coleta || null, d.data_entrega || null, d.prazo_resposta, d.observacoes || null, d.produto_quimico ? 'sim' : null]
    )).rows[0],
  definirQuimico: async (id, sim) =>
    (await query('UPDATE cotacoes SET produto_quimico = $2 WHERE id = $1 RETURNING *', [Number(id), sim ? 'sim' : null])).rows[0],
  // Documentos do motorista (produto quimico): tipo = 'cnh' | 'mopp'
  salvarDocumento: async (id, tipo, url) => {
    const coluna = tipo === 'cnh' ? 'cnh_url' : 'mopp_url';
    return (await query(`UPDATE cotacoes SET ${coluna} = $2 WHERE id = $1 RETURNING *`, [Number(id), url])).rows[0];
  },
  // Acompanhamento da viagem: coleta, entrega e comprovante (anexo).
  salvarAndamento: async (id, { coletado, entregue, comprovante_url }) => {
    const c = (await query('SELECT coletado, entregue, comprovante_url FROM cotacoes WHERE id = $1', [Number(id)])).rows[0] || {};
    const novoColetado = coletado ?? c.coletado;
    const novoEntregue = entregue ?? c.entregue;
    const novoComprovante = comprovante_url ?? c.comprovante_url;
    return (await query(
      `UPDATE cotacoes
       SET coletado = $2,
           coletado_em = CASE WHEN $2 = 'sim' AND coletado_em IS NULL THEN now() ELSE coletado_em END,
           entregue = $3,
           entregue_em = CASE WHEN $3 = 'sim' AND entregue_em IS NULL THEN now() ELSE entregue_em END,
           comprovante_url = $4
       WHERE id = $1 RETURNING *`,
      [Number(id), novoColetado, novoEntregue, novoComprovante]
    )).rows[0];
  },
};

// Dados que mudam durante o uso (respostas, veiculo, documentos, andamento, financeiro).
// Usado so para detectar mudancas e atualizar a tela automaticamente.
export async function dadosParaAssinatura() {
  const cots = (await query(
    `SELECT id, prazo_resposta, fechado_em, valor_fechado, comissao_variavel, bonificacao, lead_id, produto_quimico,
            percentual_faturamento, registro_historico, situacao_historica,
            valor_frete_cliente_historico, valor_frete_sem_profit_historico, valor_frete_apos_percentual_historico, profit_total_historico,
            veiculo_placa, veiculo_preenchido_em, coletado, entregue, comprovante_url, cnh_url, mopp_url,
            recebido_em, bonificacao_paga_em, resultado_notificado_em
     FROM cotacoes ORDER BY id`)).rows;
  const convs = (await query('SELECT id, cotacao_id, respondido_em, valor_cotado FROM convites ORDER BY id')).rows;
  const sols = (await query('SELECT id, status FROM solicitacoes ORDER BY id')).rows;
  return { cots, convs, sols };
}

// ---------- Convites ----------
export const convites = {
  criar: async (cotacao_id, parceiro_id, token) =>
    (await query('INSERT INTO convites (cotacao_id, parceiro_id, token) VALUES ($1,$2,$3) RETURNING *',
      [cotacao_id, parceiro_id, token])).rows[0],
  porToken: async (token) => (await query('SELECT * FROM convites WHERE token = $1', [token])).rows[0],
  porId: async (id) => (await query('SELECT * FROM convites WHERE id = $1', [Number(id)])).rows[0],
  todos: async () => (await query('SELECT * FROM convites ORDER BY id')).rows,
  porCotacao: async (cotacaoId) =>
    (await query('SELECT * FROM convites WHERE cotacao_id = $1', [Number(cotacaoId)])).rows,
  excluir: async (id) => { await query('DELETE FROM convites WHERE id = $1', [Number(id)]); },
  registrarResposta: async (token, { valor_cotado, prazo_entrega, comentario }) =>
    (await query(
      `UPDATE convites SET valor_cotado = $2, prazo_entrega = $3, comentario = $4, respondido_em = now()
       WHERE token = $1 RETURNING *`,
      [token, valor_cotado, prazo_entrega || null, comentario || null]
    )).rows[0],
};

export default { inicializarBanco, parceiros, cotacoes, convites, usuarios, leads, leadContatos };
