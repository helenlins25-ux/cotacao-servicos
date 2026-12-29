// Servidor HTTP usando apenas a lib padrao do Node.js (sem express).
import http from 'node:http';
import { gzipSync } from 'node:zlib';
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inicializarBanco, parceiros, cotacoes, convites, usuarios, leads, leadContatos, despesas, solicitacoes, redefinicoesSenha, contagemTabelas, exportarTudo, limparDados } from './db.js';
import * as leadsMod from './leads.js';
import { enviarEmail, mailMode } from './mailer.js';
import * as negocio from './negocio.js';
import * as views from './views.js';
import * as auth from './auth.js';
import * as storage from './storage.js';
import * as cnpjMod from './cnpj.js';
import * as indicadoresMod from './indicadores.js';
import { lerLinhasPlanilha, COLUNAS_LOTE } from './lote.js';
import { analisarControleStractton, analisarContasAPagar, MAPEAMENTO_CLIENTES, normalizarTexto, baseIdentidadeHistorica } from './importacao.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(__dirname, '..', 'public');
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.gif': 'image/gif', '.webp': 'image/webp' };

const PORT = Number(process.env.PORT || 3000);
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;

function baseUrlDe(req) {
  if (process.env.BASE_URL) return process.env.BASE_URL.replace(/\/$/, '');
  // sem requisicao (tarefas automaticas): usa a URL publica que o Render informa
  if (!req) return String(process.env.RENDER_EXTERNAL_URL || BASE_URL).replace(/\/$/, '');
  const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (host) return `${proto}://${host}`;
  return BASE_URL;
}

// false enquanto o banco nao esta pronto (ex.: projeto do Supabase pausado). Ver prepararBancoComTentativas().
let bancoPronto = false;

const token = () => randomBytes(18).toString('hex');

// Pre-visualizacoes de importacao ficam apenas na memoria, vinculadas ao ADM e expiram em 30 min.
// Nenhuma planilha ou dado financeiro e gravado no repositorio.
const previasImportacao = new Map();
function limparPreviasImportacao() {
  const limite = Date.now() - 30 * 60 * 1000;
  for (const [id, p] of previasImportacao) if (p.criadaEm < limite) previasImportacao.delete(id);
}

// Fuso horario da empresa (Brasilia = UTC-3). Configuravel via TZ_OFFSET_HORAS.
const TZ_OFFSET_HORAS = Number(process.env.TZ_OFFSET_HORAS ?? -3);

// O input datetime-local (ex: "2026-11-06T20:00") NAO traz fuso. O navegador
// envia no horario LOCAL do usuario. Interpretamos como horario de Brasilia
// (UTC-3) e convertemos para o instante UTC correto, para armazenar/comparar.
function parsePrazo(valor) {
  // valor: "YYYY-MM-DDTHH:MM" (sem timezone)
  const m = String(valor).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return new Date(valor).toISOString(); // fallback
  const [, ano, mes, dia, hora, min] = m.map(Number);
  // Date.UTC monta o instante como se fosse UTC; subtraindo o offset local,
  // obtemos o UTC real. Ex: 20:00 em UTC-3 => 23:00 UTC.
  const ms = Date.UTC(ano, mes - 1, dia, hora, min) - TZ_OFFSET_HORAS * 3600 * 1000;
  return new Date(ms).toISOString();
}

// Monta e envia (tolerante a falha) o e-mail de uma cotacao para um parceiro.
// Retorna true se enviou, false se falhou (sem derrubar a requisicao).
async function enviarCotacaoAoParceiro(req, c, parceiro, tokenConvite) {
  const link = `${baseUrlDe(req)}/responder/${tokenConvite}`;
  const prazoFmt = new Date(c.prazo_resposta).toLocaleString('pt-br', { timeZone: 'America/Sao_Paulo' });
  // formata data (dia) em dd/mm/aaaa, aceitando string ("2026-11-09") OU objeto Date (Postgres)
  const fmtDia = (d) => {
    if (!d) return null;
    let iso;
    if (d instanceof Date) iso = d.toISOString().slice(0, 10);
    else {
      const s = String(d);
      iso = s.includes('T') ? s.slice(0, 10) : s.slice(0, 10);
    }
    const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
  };
  const coletaFmt = fmtDia(c.data_coleta);
  const entregaFmt = c.data_entrega ? fmtDia(c.data_entrega) : 'A combinar';
  const corpoHtml = `
    <p>Olá ${parceiro.nome},</p>
    <p>Temos uma solicitação de cotação de transporte:</p>
    <ul>
      <li><strong>Origem → Destino:</strong> ${c.origem} → ${c.destino}</li>
      ${c.produto ? `<li><strong>Produto:</strong> ${c.produto}</li>` : ''}
      <li><strong>Peso da carga:</strong> ${c.peso_kg} kg</li>
      ${c.volume ? `<li><strong>Volume:</strong> ${c.volume}</li>` : ''}
      <li><strong>Valor da mercadoria:</strong> R$ ${c.valor_mercadoria}</li>
      <li><strong>Tipo de veículo:</strong> ${c.tipo_veiculo}</li>
      ${coletaFmt ? `<li><strong>Data da coleta:</strong> ${coletaFmt}</li>` : ''}
      <li><strong>Data da entrega:</strong> ${entregaFmt}</li>
    </ul>
    <p><strong>Responda até ${prazoFmt}</strong> clicando no link:</p>
    <p><a href="${link}">${link}</a></p>`;
  try {
    await enviarEmail({
      to: parceiro.email,
      subject: `Solicitação de cotação #${c.id}: ${c.origem} → ${c.destino}`,
      html: corpoHtml,
      text: `Cotacao #${c.id}\nTrajeto: ${c.origem} -> ${c.destino}${c.produto ? `\nProduto: ${c.produto}` : ''}\nPeso: ${c.peso_kg} kg${c.volume ? `\nVolume: ${c.volume}` : ''}\nValor mercadoria: R$ ${c.valor_mercadoria}\nVeiculo: ${c.tipo_veiculo}${coletaFmt ? `\nColeta: ${coletaFmt}` : ''}\nEntrega: ${entregaFmt}\nResponda ate ${prazoFmt}:\n${link}`,
    });
    return true;
  } catch (errMail) {
    console.error(`[EMAIL] Falha ao enviar para ${parceiro.email} (cotacao #${c.id}):`, errMail.message);
    return false;
  }
}

// Notifica os parceiros do RESULTADO da cotacao fechada:
// - vencedor recebe "ganhou" + link para preencher dados do veiculo
// - demais recebem "nao foi desta vez"
// Marca a cotacao como notificada para nao reenviar automaticamente.
async function notificarResultado(req, c) {
  const convs = await convites.porCotacao(c.id);
  const base = baseUrlDe(req);
  for (const v of convs) {
    const p = await parceiros.obter(v.parceiro_id);
    if (!p) continue;
    const ehVencedor = c.parceiro_vencedor && v.parceiro_id === c.parceiro_vencedor;
    try {
      if (ehVencedor) {
        const link = `${base}/veiculo/${v.token}`;
        await enviarEmail({
          to: p.email,
          subject: `✅ Você ganhou a cotação #${c.id}: ${c.origem} → ${c.destino}`,
          html: `<p>Parabéns, ${p.nome}!</p>
            <p>Sua proposta foi <strong>selecionada</strong> para a cotação <strong>#${c.id}</strong> (${c.origem} → ${c.destino}).</p>
            <p>Para confirmar e darmos sequência, informe os <strong>dados do veículo e motorista</strong> que farão a viagem, no link abaixo:</p>
            <p><a href="${link}">${link}</a></p>
            <p>Obrigado por trabalhar com a Stractton Group!</p>`,
          text: `Parabens, ${p.nome}! Sua proposta foi selecionada para a cotacao #${c.id} (${c.origem} -> ${c.destino}).\nInforme os dados do veiculo/motorista no link:\n${link}`,
        });
      } else if (v.respondido_em) {
        // so avisa quem realmente enviou proposta
        await enviarEmail({
          to: p.email,
          subject: `Resultado da cotação #${c.id}: ${c.origem} → ${c.destino}`,
          html: `<p>Olá, ${p.nome}.</p>
            <p>Agradecemos sua proposta na cotação <strong>#${c.id}</strong> (${c.origem} → ${c.destino}).</p>
            <p>Desta vez a cotação foi fechada com outro parceiro. Contamos com você nas próximas oportunidades!</p>
            <p>Atenciosamente,<br>Stractton Group</p>`,
          text: `Ola, ${p.nome}. Agradecemos sua proposta na cotacao #${c.id}. Desta vez foi fechada com outro parceiro. Contamos com voce nas proximas!`,
        });
      }
    } catch (e) {
      console.error(`[EMAIL] Falha ao notificar resultado para ${p.email} (cotacao #${c.id}):`, e.message);
    }
  }
  await cotacoes.marcarNotificado(c.id);
}

// Varre as cotacoes e notifica automaticamente as que FECHARAM e ainda nao foram
// notificadas (tem vencedor e fechado_em, mas sem resultado_notificado_em).
async function notificarFechamentosPendentes(req) {
  try {
    const lista = await cotacoes.listar();
    for (const c of lista) {
      if (c.fechado_em && c.parceiro_vencedor && !c.resultado_notificado_em) {
        await notificarResultado(req, c);
      }
    }
  } catch (e) {
    console.error('[NOTIF] Erro ao notificar fechamentos pendentes:', e.message);
  }
}

// ---- Lembrete de coleta (e-mail ao parceiro vencedor no dia da coleta, com o mesmo link /veiculo) ----
const LEMBRETE_HORA = Number(process.env.LEMBRETE_HORA ?? 7); // a partir de que hora (Brasilia) enviar
const escH = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const agoraBrasilia = () => new Date(Date.now() + TZ_OFFSET_HORAS * 3600 * 1000);
const diaIso = (d) => (!d ? '' : (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10));

// Envia o lembrete para o vencedor da cotacao c. Retorna true se enviou.
async function enviarLembreteColeta(req, c) {
  const convs = await convites.porCotacao(c.id);
  const v = convs.find((x) => x.parceiro_id === c.parceiro_vencedor);
  const p = v ? await parceiros.obter(v.parceiro_id) : null;
  if (!v || !p) return false;
  const link = `${baseUrlDe(req)}/veiculo/${v.token}`;
  const faltas = [];
  if (!c.veiculo_placa) faltas.push('os dados do veículo e do motorista');
  if (c.produto_quimico === 'sim') {
    if (!c.cnh_url) faltas.push('a CNH do motorista');
    if (!c.mopp_url) faltas.push('o curso MOPP');
  }
  const pendentes = faltas.length ? `<p>⚠️ Ainda precisamos de: <strong>${faltas.map(escH).join(', ')}</strong>.</p>` : '';
  await enviarEmail({
    to: p.email,
    subject: `📅 Hoje é o dia da coleta — cotação #${c.id}: ${c.origem} → ${c.destino}`,
    html: `<p>Olá, ${escH(p.nome)}!</p>
      <p>Hoje é o dia previsto para a <strong>coleta</strong> da cotação <strong>#${c.id}</strong> (${escH(c.origem)} → ${escH(c.destino)}).</p>
      ${pendentes}
      <p>Acesse o mesmo link de antes para informar se a mercadoria <strong>já foi coletada</strong> e, depois, se foi <strong>entregue</strong>, anexando o comprovante:</p>
      <p><a href="${link}">${link}</a></p>
      <p>Obrigado por trabalhar com a Stractton Group!</p>`,
    text: `Ola, ${p.nome}! Hoje e o dia da coleta da cotacao #${c.id} (${c.origem} -> ${c.destino}).${faltas.length ? ' Ainda precisamos de: ' + faltas.join(', ') + '.' : ''}\nInforme a coleta/entrega e anexe o comprovante no link:\n${link}`,
  });
  await cotacoes.marcarLembreteColeta(c.id);
  return true;
}

// Rotina periodica: fecha cotacoes vencidas, notifica resultados pendentes e envia os
// lembretes de coleta do dia. Roda em segundo plano (timer), por chamada externa (/api/tarefas)
// e, de forma limitada, quando alguem usa o sistema.
let tarefasRodando = false;
let tarefasUltima = 0;
async function executarTarefas(req) {
  if (tarefasRodando || !bancoPronto) return { enviados: 0, ocupado: true };
  tarefasRodando = true; tarefasUltima = Date.now();
  let enviados = 0;
  try {
    const lista = await negocio.carregarCotacoesProcessadas(); // fecha as vencidas
    await notificarFechamentosPendentes(req);
    const agora = agoraBrasilia();
    if (agora.getUTCHours() >= LEMBRETE_HORA) {
      const hoje = agora.toISOString().slice(0, 10);
      for (const c of lista) {
        if (c.status !== 'fechada' || !c.parceiro_vencedor || c.lembrete_coleta_em || c.coletado === 'sim') continue;
        if (diaIso(c.data_coleta) !== hoje) continue;
        try { if (await enviarLembreteColeta(req, c)) enviados++; }
        catch (e) { console.error(`[LEMBRETE] Falha na cotacao #${c.id}:`, e.message); }
      }
    }
  } catch (e) {
    console.error('[TAREFAS] Erro:', e.message);
  } finally { tarefasRodando = false; }
  if (enviados) console.log(`[LEMBRETE] ${enviados} lembrete(s) de coleta enviado(s).`);
  return { enviados };
}

// ---- Solicitacao de cotacao pelo cliente (link publico /solicitar) ----
const normNome = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const limitesSolicitacao = new Map(); // ip -> horarios dos ultimos envios
function limiteExcedido(ip) {
  const agora = Date.now();
  const lista = (limitesSolicitacao.get(ip) || []).filter((t) => agora - t < 3600 * 1000);
  const excedeu = lista.length >= 8; // no maximo 8 envios por hora por IP
  if (!excedeu) lista.push(agora);
  limitesSolicitacao.set(ip, lista);
  return excedeu;
}
const ipDe = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
const textoCurto = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const numeroOuNulo = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return String(v ?? '').trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null; };
const dataOuNula = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);

// Quem recebe o aviso: usuario cujo nome comeca com o nome do comercial + todos os ADM.
async function destinatariosSolicitacao(comercial) {
  const todos = await usuarios.listar();
  const alvo = normNome(comercial);
  const emails = new Set();
  for (const u of todos) {
    if (normNome(u.nome).split(/\s+/)[0] === alvo || u.perfil === 'adm') emails.add(u.email);
  }
  return [...emails];
}

async function avisarSolicitacao(req, s) {
  const base = baseUrlDe(req);
  const link = `${base}/solicitacoes/${s.id}`;
  const linha = (rot, val) => (val ? `<tr><td style="padding:3px 12px 3px 0;color:#64748b">${escH(rot)}</td><td><strong>${escH(val)}</strong></td></tr>` : '');
  const html = `<p>Olá! Chegou uma <strong>nova solicitação de cotação</strong> pelo link do cliente. Responsável: <strong>${escH(s.comercial)}</strong>.</p>
    <table>
      ${linha('Empresa', s.empresa)}${linha('Contato', s.contato)}${linha('Telefone', s.telefone)}${linha('E-mail', s.email)}
      ${linha('Rota', `${s.origem} → ${s.destino}`)}${linha('Produto', s.produto + (s.produto_quimico === 'sim' ? ' (QUÍMICO)' : ''))}
      ${linha('Peso', s.peso_kg != null ? `${s.peso_kg} kg` : '')}${linha('Veículo', s.tipo_veiculo)}
    </table>
    <p><a href="${link}">Abrir a solicitação e gerar a cotação</a></p>`;
  const texto = `Nova solicitacao de cotacao #${s.id} (${s.comercial}): ${s.empresa} - ${s.origem} -> ${s.destino}. Abra: ${link}`;
  try {
    for (const to of await destinatariosSolicitacao(s.comercial)) {
      try {
        await enviarEmail({ to, subject: `📨 Nova solicitação de cotação #${s.id}: ${s.empresa} (${s.origem} → ${s.destino})`, html, text: texto });
      } catch (e) { console.error(`[EMAIL] Falha ao avisar ${to} da solicitacao #${s.id}:`, e.message); }
    }
    // confirmacao ao cliente (se informou e-mail)
    if (s.email) {
      await enviarEmail({
        to: s.email, subject: `Recebemos sua solicitação de cotação (${s.protocolo})`,
        html: `<p>Olá, ${escH(s.contato)}!</p><p>Recebemos o seu pedido de cotação <strong>${escH(s.origem)} → ${escH(s.destino)}</strong>.</p>
               <p><strong>${escH(s.comercial)}</strong>, da Stractton Group, vai entrar em contato com você em breve.</p><p>Número do pedido: <strong>${escH(s.protocolo)}</strong></p>`,
        text: `Recebemos o seu pedido de cotacao ${s.origem} -> ${s.destino}. ${s.comercial}, da Stractton Group, entrara em contato. Pedido: ${s.protocolo}`,
      }).catch((e) => console.error('[EMAIL] Falha na confirmacao ao cliente:', e.message));
    }
  } catch (e) { console.error('[SOLICITACAO] Falha ao avisar:', e.message); }
}

// Valida, cadastra o lead (ou reaproveita) e grava a solicitacao. Retorna { erro } ou { solicitacao }.
async function registrarSolicitacao(b) {
  const d = {
    empresa: textoCurto(b.empresa, 150), contato: textoCurto(b.contato, 120), telefone: textoCurto(b.telefone, 30),
    email: textoCurto(b.email, 150).toLowerCase(), cnpj: cnpjMod.limparCnpj(b.cnpj),
    origem: textoCurto(b.origem, 150), destino: textoCurto(b.destino, 150), produto: textoCurto(b.produto, 150),
    produto_quimico: b.produto_quimico === 'sim' ? 'sim' : '', volume: textoCurto(b.volume, 100),
    tipo_veiculo: VEICULOS_SOLICITACAO.includes(b.tipo_veiculo) ? b.tipo_veiculo : '',
    peso_kg: numeroOuNulo(b.peso_kg), valor_mercadoria: numeroOuNulo(b.valor_mercadoria),
    data_coleta: dataOuNula(b.data_coleta), data_entrega: dataOuNula(b.data_entrega),
    observacoes: String(b.observacoes ?? '').trim().slice(0, 1500),
  };
  const dadosForm = { ...d, cnpj: String(b.cnpj ?? '').slice(0, 18), data_coleta: d.data_coleta || '', data_entrega: d.data_entrega || '', peso_kg: b.peso_kg ?? '', valor_mercadoria: b.valor_mercadoria ?? '' };
  const falha = (erro) => ({ erro, dados: dadosForm });
  for (const [campo, rot] of [['empresa', 'o nome da empresa'], ['contato', 'o seu nome'], ['telefone', 'um telefone'], ['origem', 'a origem'], ['destino', 'o destino'], ['produto', 'o que será transportado']]) {
    if (!d[campo]) return falha(`Informe ${rot}.`);
  }
  if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return falha('O e-mail informado não parece válido.');
  if (d.cnpj && !cnpjMod.cnpjValido(d.cnpj)) return falha('O CNPJ informado não é válido. Confira os números ou deixe em branco.');

  // lead existente (mesmo CNPJ ou e-mail) ou novo
  const todosLeads = await leads.listar();
  let lead = todosLeads.find((l) => (d.cnpj && l.cnpj === d.cnpj) || (d.email && String(l.email || '').toLowerCase() === d.email));
  const comercialLink = negocio.COMERCIAIS.includes(b.c) ? b.c : null;
  let comercial = comercialLink || (lead && negocio.COMERCIAIS.includes(lead.comercial) ? lead.comercial : null);
  if (!comercial) comercial = negocio.COMERCIAIS[(await solicitacoes.contar()) % negocio.COMERCIAIS.length]; // rodizio
  const resumo = `${d.origem} → ${d.destino} | ${d.produto}${d.produto_quimico ? ' (químico)' : ''}${d.peso_kg != null ? ` | ${d.peso_kg} kg` : ''}`;
  if (!lead) {
    lead = await leads.criar({
      empresa: d.empresa, contato: d.contato, telefone: d.telefone, email: d.email, origem: 'Link de cotação',
      comercial, etapa: 'novo', proximo_contato: agoraBrasilia().toISOString().slice(0, 10),
      observacoes: `Lead criado automaticamente por solicitação de cotação do cliente.`,
      cnpj: d.cnpj || null,
    });
  }
  const s = await solicitacoes.criar({ ...d, protocolo: randomBytes(5).toString('hex'), comercial, lead_id: lead.id });
  await leadContatos.criar(lead.id, 'Outro', `Solicitação de cotação #${s.id} recebida pelo link: ${resumo}`, 'Cliente (link de cotação)');
  return { solicitacao: s };
}
const VEICULOS_SOLICITACAO = ['Fiorino', 'VUC', 'Van', 'Caminhão 3/4', 'Caminhão Toco', 'Caminhão Truck', 'Carreta', 'Bitrem'];

// ---- Redefinicao / troca de senha ----
const SENHA_MIN = 8;
const hashToken = (t) => createHash('sha256').update(String(t)).digest('hex');
const limitesSenha = new Map(); // chave (ip ou e-mail) -> horarios dos ultimos pedidos
function limiteSenhaExcedido(chave, max) {
  const agora = Date.now();
  const lista = (limitesSenha.get(chave) || []).filter((t) => agora - t < 3600 * 1000);
  const excedeu = lista.length >= max;
  if (!excedeu) lista.push(agora);
  limitesSenha.set(chave, lista);
  return excedeu;
}
function validarNovaSenha(nova, confirmacao) {
  if (String(nova || '').length < SENHA_MIN) return `A nova senha precisa ter pelo menos ${SENHA_MIN} caracteres.`;
  if (String(nova).length > 200) return 'A nova senha é muito longa.';
  if (nova !== confirmacao) return 'A confirmação não é igual à nova senha.';
  return null;
}

// ---- Helpers do modulo Leads ----
function lerDadosLead(b) {
  const t = (s) => String(s ?? '').trim();
  const dia = t(b.proximo_contato);
  return {
    empresa: t(b.empresa), contato: t(b.contato), telefone: t(b.telefone), email: t(b.email),
    origem: t(b.origem), comercial: t(b.comercial),
    etapa: leadsMod.etapaValida(t(b.etapa)) ? t(b.etapa) : null,
    proximo_contato: /^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia : null,
    observacoes: t(b.observacoes),
    cnpj: cnpjMod.limparCnpj(b.cnpj),
    razao_social: t(b.razao_social).slice(0, 200), endereco: t(b.endereco).slice(0, 300),
    atividade: t(b.atividade).slice(0, 200), situacao_cadastral: t(b.situacao_cadastral).slice(0, 60),
  };
}
function validarLead(d) {
  if (!d.empresa) return 'Informe o nome da empresa.';
  if (d.cnpj && !cnpjMod.cnpjValido(d.cnpj)) return 'CNPJ inválido. Confira os números ou deixe o campo em branco.';
  if (!negocio.COMERCIAIS.includes(d.comercial)) return 'Selecione o comercial responsável.';
  return null;
}

function html(res, body, status = 200) {
  // Comprime a pagina quando o navegador aceita (o CSS embutido deixa cada pagina grande).
  const aceita = String(res.req?.headers?.['accept-encoding'] || '');
  if (/\bgzip\b/.test(aceita) && String(body).length > 1024) {
    const comprimido = gzipSync(Buffer.from(String(body), 'utf8'));
    res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Encoding': 'gzip', 'Vary': 'Accept-Encoding', 'Content-Length': comprimido.length });
    return res.end(comprimido);
  }
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
}
// ---- Colunas escolhidas por cada usuario (tabelas com botao "Colunas") ----
const COLUNAS_VALIDAS = {
  receber: ['trajeto', 'cliente', 'parceiro', 'comercial', 'fechamento', 'frete', 'bruto', 'situacao', 'vencimento', 'ir', 'profit', 'liquido', 'controle'],
  profit_parceiros: ['trajeto', 'parceiro', 'cliente', 'comercial', 'fechamento', 'profit', 'situacao', 'acoes'],
  cotacoes: ['cliente', 'trajeto', 'comercial', 'respostas', 'prazo', 'coleta', 'entrega', 'status', 'veiculo', 'faturamento', 'pendencias'],
};
// colunas escondidas de inicio (enquanto o usuario nao escolher)
const COLUNAS_PADRAO_OCULTAS = { receber: ['fechamento', 'frete'], profit_parceiros: ['cliente', 'comercial', 'fechamento'] };
const colunasOcultasDe = async (usuarioId, tabela) => {
  const salvo = (await usuarios.preferencias(usuarioId))[`colunas_${tabela}`];
  return Array.isArray(salvo) ? salvo : (COLUNAS_PADRAO_OCULTAS[tabela] || []);
};


// ---- Lancamento de operacoes direto no sistema (substitui a planilha) ----
const SITUACOES_OPERACAO = {
  pago: { rotulo: 'Pago', recebido: true },
  a_receber: { rotulo: 'A receber', recebido: false },
  falta_pagamento: { rotulo: 'Falta de pagamento', recebido: false },
  cancelada: { rotulo: 'cancelada', recebido: false, cancelada: true },
};
// aceita "4100", "4.100,50", "R$ 4.100,50" e "4100.50"
function lerDinheiro(v) {
  let t = String(v ?? '').replace(/R\$/gi, '').replace(/\s/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.split('.').join('').replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}
const juntaLocal = (cidade, uf) => { const c = textoCurto(cidade, 100); const u = textoCurto(uf, 2).toUpperCase(); return c && u ? `${c} - ${u}` : c; };
const separaLocal = (txt) => { const m = String(txt || '').match(/^(.*?)\s*-\s*([A-Za-z]{2})$/); return m ? { cidade: m[1], uf: m[2].toUpperCase() } : { cidade: String(txt || ''), uf: '' }; };

// Valida o formulario. Devolve { erro } ou { dados }.
function lerFormOperacao(b) {
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(String(b.data || '')) ? b.data : '';
  const cliente = textoCurto(b.cliente, 150), parceiro = textoCurto(b.parceiro, 150);
  const origem = juntaLocal(b.origem, b.uf_origem), destino = juntaLocal(b.destino, b.uf_destino);
  const sit = SITUACOES_OPERACAO[b.situacao];
  const cancelada = Boolean(sit?.cancelada);
  const frete = lerDinheiro(b.valor_frete), profitS = lerDinheiro(b.profit_stractton) ?? 0, profitP = lerDinheiro(b.profit_parceiro) ?? 0;
  const percTxt = String(b.percentual ?? '').replace(',', '.').trim();
  const perc = percTxt === '' ? 2 : Number(percTxt);
  if (!dia) return { erro: 'Informe a data da operação.' };
  if (!cliente) return { erro: 'Informe o cliente.' };
  if (!negocio.COMERCIAIS.includes(b.comercial)) return { erro: 'Selecione o comercial.' };
  if (!parceiro) return { erro: 'Informe o parceiro.' };
  if (!textoCurto(b.origem, 100) || !textoCurto(b.destino, 100)) return { erro: 'Informe a origem e o destino.' };
  if (!sit) return { erro: 'Selecione a situação.' };
  if (!cancelada && (frete == null || Number.isNaN(frete) || frete <= 0)) return { erro: 'Informe o valor do frete (maior que zero).' };
  if ([profitS, profitP].some((x) => Number.isNaN(x) || x < 0)) return { erro: 'Os profits devem ser números positivos ou zero.' };
  if (!Number.isFinite(perc) || perc < 0 || perc > 100) return { erro: 'O percentual deve estar entre 0 e 100.' };
  if (!cancelada && profitS + profitP > frete) return { erro: 'A soma dos profits (Stractton + parceiro) não pode ser maior que o valor do frete.' };
  const recebidoEm = /^\d{4}-\d{2}-\d{2}$/.test(String(b.recebido_em || '')) ? b.recebido_em : dia;
  return { dados: {
    data: dia, cliente, parceiro, comercial: b.comercial, origem, destino,
    servico: textoCurto(b.servico, 80), veiculo: textoCurto(b.veiculo, 80),
    valorFrete: cancelada ? null : frete, percentual: perc / 100, profitStractton: cancelada ? 0 : profitS, profitParceiro: cancelada ? 0 : profitP,
    situacaoRotulo: sit.rotulo, cancelada, recebido: Boolean(sit.recebido), recebidoEm,
    observacoes: String(b.observacoes || '').trim().slice(0, 600),
  } };
}
// Acha (ou cria) o cliente e o parceiro digitados no formulario.
async function resolverClienteEParceiro(d) {
  const ln = normalizarTexto(d.cliente);
  let lead = (await leads.listar()).find((l) => normalizarTexto(l.empresa) === ln);
  if (!lead) lead = await leads.criar({ empresa: d.cliente, comercial: d.comercial, etapa: 'ganho', origem: 'Outro', observacoes: 'Cliente criado automaticamente pelo lançamento de operação.' });
  const pn = normalizarTexto(d.parceiro);
  let parceiro = (await parceiros.listar()).find((p) => normalizarTexto(p.nome) === pn);
  // e-mail vazio de proposito: o parceiro so precisa de e-mail para receber cotacoes
  if (!parceiro) parceiro = await parceiros.criar(d.parceiro, '');
  return { lead, parceiro };
}
const linkOperacaoSeguinte = (d, id) => '/operacoes/nova?' + new URLSearchParams({
  ok: String(id), data: d.data, cliente: d.cliente, comercial: d.comercial, parceiro: d.parceiro,
  origem: separaLocal(d.origem).cidade, uf_origem: separaLocal(d.origem).uf, servico: d.servico, veiculo: d.veiculo,
  situacao: d.cancelada ? 'cancelada' : (d.recebido ? 'pago' : (d.situacaoRotulo === 'Falta de pagamento' ? 'falta_pagamento' : 'a_receber')),
}).toString();
async function opcoesOperacao() {
  const [ls, ps, todas] = await Promise.all([leads.listar(), parceiros.listar(), cotacoes.listar()]);
  const uniq = (arr) => [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  return {
    clientes: uniq(ls.map((l) => l.empresa)), parceiros: uniq(ps.map((p) => p.nome)),
    servicos: uniq(['Transporte', 'Cabotagem', 'Aéreo', ...todas.map((c) => c.produto)]).slice(0, 40),
    veiculos: uniq(['Carreta Sider', 'Carreta Baú', 'Truck sider', 'Bitruck', 'CNTR', 'Navio', 'Avião', ...todas.map((c) => c.tipo_veiculo)]).slice(0, 40),
  };
}
async function operacaoDuplicada(d, lead, parceiro, ignorarId = null) {
  const todas = await cotacoes.listar();
  return todas.some((c) => Number(c.id) !== Number(ignorarId) && c.lancamento_manual === 'sim' && diaIso(c.data_coleta) === d.data
    && Number(c.lead_id) === Number(lead.id) && Number(c.parceiro_vencedor) === Number(parceiro.id)
    && c.origem === d.origem && c.destino === d.destino && Number(c.valor_fechado ?? 0) === Number(d.valorFrete ?? 0));
}


// ---- Lote: varias operacoes coladas do Excel de uma vez (com previa antes de gravar) ----
const previasLote = new Map();
function limparPreviasLote() { const agora = Date.now(); for (const [k, v] of previasLote) if (agora - v.criadaEm > 30 * 60 * 1000) previasLote.delete(k); }
const chaveOperacao = (d, cliente, parceiro) => [d.data, normalizarTexto(cliente), normalizarTexto(parceiro), normalizarTexto(d.origem), normalizarTexto(d.destino), Number(d.valorFrete ?? 0).toFixed(2)].join('|');
// Calcula o que o sistema vai registrar (mesma regra do faturamento)
function calcularOperacao(d) {
  if (d.cancelada) return { base: 0, ganho: 0, bruto: 0, ir: 0, liquido: 0 };
  const base = Math.max(0, d.valorFrete - d.profitStractton - d.profitParceiro);
  const ganho = base * d.percentual;
  const bruto = ganho + d.profitStractton + d.profitParceiro;
  const ir = (ganho + d.profitStractton) * negocio.PERC_IR;
  return { base, ganho, bruto, ir, liquido: bruto - ir - d.profitParceiro };
}
async function analisarLote(texto) {
  const linhas = lerLinhasPlanilha(texto, negocio.COMERCIAIS);
  const [ls, todas] = await Promise.all([leads.listar(), cotacoes.listar()]);
  const nomeLead = new Map(ls.map((l) => [Number(l.id), l.empresa]));
  const parcPorId = new Map((await parceiros.listar()).map((p) => [Number(p.id), p.nome]));
  const existentes = new Map();
  for (const c of todas.filter((x) => x.lancamento_manual === 'sim')) {
    const k = chaveOperacao({ data: diaIso(c.data_coleta), origem: c.origem, destino: c.destino, valorFrete: c.valor_fechado }, nomeLead.get(Number(c.lead_id)) || '', parcPorId.get(Number(c.parceiro_vencedor)) || '');
    existentes.set(k, (existentes.get(k) || 0) + 1);
  }
  const consumidos = new Map();
  return linhas.map((l) => {
    if (l.erro) return { ...l, estado: 'erro' };
    const r = lerFormOperacao(l.campos);
    if (r.erro) return { ...l, estado: 'erro', erro: r.erro };
    const d = r.dados;
    const k = chaveOperacao(d, d.cliente, d.parceiro);
    const usados = consumidos.get(k) || 0;
    const jaExiste = usados < (existentes.get(k) || 0);
    consumidos.set(k, usados + 1);
    return { ...l, dados: d, calc: calcularOperacao(d), estado: jaExiste ? 'duplicada' : 'ok' };
  });
}
async function gravarLote(linhas) {
  const leadsMap = new Map((await leads.listar()).map((l) => [normalizarTexto(l.empresa), l]));
  const parcMap = new Map((await parceiros.listar()).map((p) => [normalizarTexto(p.nome), p]));
  const res = { criadas: 0, falhas: [] };
  for (const l of linhas) {
    try {
      const d = l.dados;
      let lead = leadsMap.get(normalizarTexto(d.cliente));
      if (!lead) { lead = await leads.criar({ empresa: d.cliente, comercial: d.comercial, etapa: 'ganho', origem: 'Outro', observacoes: 'Cliente criado automaticamente pelo lançamento de operação.' }); leadsMap.set(normalizarTexto(d.cliente), lead); }
      let parc = parcMap.get(normalizarTexto(d.parceiro));
      if (!parc) { parc = await parceiros.criar(d.parceiro, ''); parcMap.set(normalizarTexto(d.parceiro), parc); }
      await cotacoes.criarLancamento({ ...d, lead_id: lead.id, parceiro_id: parc.id, token: token() });
      res.criadas++;
    } catch (e) { res.falhas.push({ n: l.n, erro: e.message }); }
  }
  return res;
}

function querJson(req) {
  return /application\/json/i.test(String(req.headers.accept || ''));
}
function jsonResp(res, status, obj, extra = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
  res.end(JSON.stringify(obj));
}
function redirect(res, location) {
  res.writeHead(302, { Location: location });
  res.end();
}
function lerBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => {
      const params = new URLSearchParams(data);
      const obj = {};
      for (const [k, v] of params.entries()) {
        if (obj[k] === undefined) obj[k] = v;
        else if (Array.isArray(obj[k])) obj[k].push(v);
        else obj[k] = [obj[k], v];
      }
      resolve(obj);
    });
  });
}

// Le body multipart/form-data (para upload de arquivo). Retorna { campos, arquivo }.
// arquivo = { nome, contentType, buffer } ou null. Limite de 8MB.
function lerMultipart(req, limiteMB = 8) {
  return new Promise((resolve, reject) => {
    const ct = req.headers['content-type'] || '';
    const m = ct.match(/boundary=(.+)$/);
    if (!m) return resolve({ campos: {}, arquivo: null });
    const boundary = '--' + m[1];
    const chunks = [];
    let tamanho = 0;
    req.on('data', (c) => {
      tamanho += c.length;
      if (tamanho > limiteMB * 1024 * 1024) { reject(new Error('Arquivo muito grande (máx 8MB por arquivo)')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        const buf = Buffer.concat(chunks);
        const campos = {};
        let arquivo = null;
        const arquivos = {};
        const sep = Buffer.from('\r\n\r\n');
        const partes = dividirBuffer(buf, Buffer.from(boundary));
        for (const parte of partes) {
          if (parte.length < 4) continue;
          const idx = parte.indexOf(sep);
          if (idx < 0) continue;
          const header = parte.slice(0, idx).toString('utf8');
          let corpo = parte.slice(idx + sep.length);
          // remove o \r\n final da parte
          if (corpo.slice(-2).toString() === '\r\n') corpo = corpo.slice(0, -2);
          const nomeCampo = (header.match(/name="([^"]*)"/) || [])[1];
          const filename = (header.match(/filename="([^"]*)"/) || [])[1];
          if (!nomeCampo) continue;
          if (filename) {
            if (filename.trim() !== '') {
              const tipo = (header.match(/Content-Type:\s*([^\r\n]+)/i) || [])[1] || 'application/octet-stream';
              arquivo = { nome: filename, contentType: tipo.trim(), buffer: corpo };
              arquivos[nomeCampo] = arquivo;
            }
          } else {
            campos[nomeCampo] = corpo.toString('utf8');
          }
        }
        resolve({ campos, arquivo, arquivos });
      } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}
function dividirBuffer(buf, sep) {
  const partes = [];
  let ini = 0;
  while (true) {
    const idx = buf.indexOf(sep, ini);
    if (idx < 0) { partes.push(buf.slice(ini)); break; }
    partes.push(buf.slice(ini, idx));
    ini = idx + sep.length;
  }
  return partes;
}

// Importa as contas a pagar da planilha. pagasAte ("YYYY-MM-DD" ou ''): contas com vencimento ate essa data
// entram como pagas; contas com "quitado" na observacao entram como pagas sempre.
// Formas de pagamento aceitas nas contas a pagar
const FORMAS_PAGAMENTO = ['Pix', 'Boleto', 'Transferência (TED/DOC)', 'Cartão de crédito', 'Débito automático', 'Dinheiro', 'Outro'];
function lerPagamento(b) {
  const forma = String(b.forma_pagamento || '').trim();
  return {
    forma_pagamento: FORMAS_PAGAMENTO.includes(forma) ? forma : null,
    dados_pagamento: String(b.dados_pagamento || '').replace(/\r/g, '').trim().slice(0, 600) || null,
  };
}
// Mesma conta = mesmo nome (sem "(1/3)") e mesma categoria
const chaveNomeConta = (d) => String(d.descricao).replace(/ \(\d+\/\d+\)$/, '').replace(/\s+/g, ' ').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') + '|' + String(d.categoria || '').toLowerCase();

async function importarContasAPagar(registros, pagasAte) {
  const resultado = { criadas: 0, atualizadas: 0, iguais: 0, pagas: 0, falhas: [] };
  for (const r of registros) {
    try {
      const pagar = r.quitado || (pagasAte && r.vencimento <= pagasAte);
      const dados = { ...r, pago_em: pagar ? r.vencimento : null };
      const existente = await despesas.porChaveImportacao(r.chave);
      if (!existente) {
        await despesas.criarImportada(dados);
        resultado.criadas++; if (pagar) resultado.pagas++;
        continue;
      }
      if (existente.editado_manual === 'sim') {
        // conta editada na tela: nao sobrescreve nome/valor/vencimento; so acrescenta pagamento
        if (pagar && !existente.pago_em) { await despesas.marcarPaga(existente.id, r.vencimento); resultado.atualizadas++; resultado.pagas++; }
        else resultado.iguais++;
        continue;
      }
      const mudou = Math.abs(Number(existente.valor) - r.valor) > 0.005
        || diaIso(existente.vencimento) !== r.vencimento
        || String(existente.descricao) !== r.descricao
        || String(existente.categoria || '') !== r.categoria
        || (pagar && !existente.pago_em);
      if (mudou) { await despesas.atualizarImportada(existente.id, dados); resultado.atualizadas++; if (pagar && !existente.pago_em) resultado.pagas++; }
      else resultado.iguais++;
    } catch (e) { resultado.falhas.push({ linha: r.linha, erro: e.message }); }
  }
  return resultado;
}

async function importarRegistrosHistoricos(registros) {
  const todosLeads = await leads.listar();
  const todosParceiros = await parceiros.listar();
  const leadsMap = new Map(todosLeads.map((l) => [normalizarTexto(l.empresa), l]));
  const leadsPorId = new Map(todosLeads.map((l) => [Number(l.id), l]));
  const parceirosMap = new Map(todosParceiros.map((p) => [normalizarTexto(p.nome), p]));
  const parceirosPorId = new Map(todosParceiros.map((p) => [Number(p.id), p]));
  const resultado = { criadas: 0, canceladas: 0, duplicadas: 0, atualizadas: 0, falhas: [] };

  // Compatibilidade com importações feitas pela versão anterior: reconstrói a identidade estável
  // usando apenas data/cliente/parceiro/rota/serviço/veículo, sem valores financeiros mutáveis.
  const existentesPorBase = new Map();
  const historicas = (await cotacoes.listar()).filter((c) => c.registro_historico === 'sim').sort((a, b) => Number(a.id) - Number(b.id));
  for (const c of historicas) {
    const base = {
      data: diaIso(c.data_coleta) || diaIso(c.fechado_em) || diaIso(c.criado_em),
      cliente: leadsPorId.get(Number(c.lead_id))?.empresa || '',
      parceiro: parceirosPorId.get(Number(c.parceiro_vencedor))?.nome || '',
      origem: c.origem, destino: c.destino, servico: c.produto, veiculo: c.tipo_veiculo,
    };
    const identidadeBase = baseIdentidadeHistorica(base);
    if (!existentesPorBase.has(identidadeBase)) existentesPorBase.set(identidadeBase, []);
    existentesPorBase.get(identidadeBase).push(c);
  }
  const usados = new Set();

  const numMudou = (atual, novo) => Math.abs(Number(atual ?? 0) - Number(novo ?? 0)) > 0.005;
  const mudou = (c, r) => {
    const situacao = r.cancelada ? 'cancelada' : r.statusOriginal;
    return c.comercial !== r.comercial
      || (r.statusInformado && String(c.situacao_historica || '') !== String(situacao || ''))
      || (r.statusInformado && Boolean(c.recebido_em) !== Boolean(r.recebido))
      || (r.observacoesInformadas && String(c.observacoes || '') !== String(r.observacoes || ''))
      || (r.atualizarValorFrete && !r.cancelada && numMudou(c.valor_fechado, r.valorFrete))
      || (r.percentualInformado && numMudou(c.percentual_faturamento, r.percentual))
      || (r.profitStracttonInformado && numMudou(c.comissao_variavel, r.profitStractton))
      || (r.profitParceiroInformado && numMudou(c.bonificacao, r.profitParceiro))
      || (r.valorFreteCliente != null && numMudou(c.valor_frete_cliente_historico, r.valorFreteCliente))
      || (r.valorFreteSemProfit != null && numMudou(c.valor_frete_sem_profit_historico, r.valorFreteSemProfit))
      || (r.valorFreteAposPercentual != null && numMudou(c.valor_frete_apos_percentual_historico, r.valorFreteAposPercentual))
      || (r.profitTotal != null && numMudou(c.profit_total_historico, r.profitTotal));
  };
  const avaliar = (c, r) => {
    let pontos = 0, evidencia = false;
    if (r.valorClienteInformado) {
      if (c.valor_frete_cliente_historico != null && !numMudou(c.valor_frete_cliente_historico, r.valorFreteCliente)) { pontos += 12; evidencia = true; }
      else if (c.valor_frete_cliente_historico == null && !numMudou(c.valor_fechado, r.valorFreteCliente)) { pontos += 8; evidencia = true; }
    }
    if (r.valorFreteInformado) {
      if (c.valor_frete_sem_profit_historico != null && !numMudou(c.valor_frete_sem_profit_historico, r.valorFrete)) { pontos += 10; evidencia = true; }
      else if (c.valor_frete_sem_profit_historico == null && !numMudou(c.valor_fechado, r.valorFrete)) { pontos += 6; evidencia = true; }
    }
    if (r.profitStracttonInformado && !numMudou(c.comissao_variavel, r.profitStractton)) { pontos += 4; if (Number(r.profitStractton) !== 0) evidencia = true; }
    if (r.profitParceiroInformado && !numMudou(c.bonificacao, r.profitParceiro)) { pontos += 4; if (Number(r.profitParceiro) !== 0) evidencia = true; }
    if (r.statusInformado && normalizarTexto(c.situacao_historica) === normalizarTexto(r.cancelada ? 'cancelada' : r.statusOriginal)) pontos += 2;
    if (c.situacao_historica === 'cancelada' && r.statusInformado && !r.cancelada && r.valorFreteInformado) { pontos += 3; evidencia = true; }
    if (c.comercial === r.comercial) pontos += 1;
    if (r.observacoesOriginais && String(c.observacoes || '').includes(r.observacoesOriginais)) { pontos += 1; evidencia = true; }
    return { pontos, evidencia };
  };
  const selecionarExistente = (r) => {
    const candidatos = (existentesPorBase.get(baseIdentidadeHistorica(r)) || []).filter((c) => !usados.has(Number(c.id)));
    if (candidatos.length === 0) return { existente: null, ambiguo: false };
    const ordem = candidatos.map((c) => ({ c, ...avaliar(c, r) })).sort((a, b) => b.pontos - a.pontos);
    if (!ordem[0].evidencia || (ordem.length > 1 && ordem[0].pontos === ordem[1].pontos)) return { existente: null, ambiguo: true };
    return { existente: ordem[0].c, ambiguo: false };
  };

  for (const r of registros) {
    try {
      const selecao = selecionarExistente(r);
      if (selecao.ambiguo) {
        resultado.falhas.push({ linha: r.linha, erro: 'Há mais de uma operação histórica semelhante e não foi possível identificar com segurança qual deve ser atualizada.' });
        continue;
      }
      const existente = selecao.existente;
      if (existente) {
        let registro = r;
        const reativando = existente.situacao_historica === 'cancelada' && r.statusInformado && !r.cancelada;
        if (reativando && !r.valorFreteInformado) {
          const valorAnterior = existente.valor_frete_sem_profit_historico;
          if (valorAnterior == null) {
            resultado.falhas.push({ linha: r.linha, erro: 'Para reativar uma operação cancelada, informe o valor do frete.' });
            continue;
          }
          registro = { ...r, valorFrete: Number(valorAnterior), valorFreteInformado: true };
        }
        usados.add(Number(existente.id));
        const atualizarValorFrete = registro.valorFreteInformado && (registro.formatoCompleto
          || existente.valor_frete_sem_profit_historico == null
          || existente.situacao_historica === 'cancelada');
        const dadosAtualizacao = { ...registro, atualizarValorFrete };
        const conviteHistorico = (await convites.porCotacao(existente.id))[0];
        const conviteMudou = Boolean(conviteHistorico) && (
          (atualizarValorFrete && numMudou(conviteHistorico.valor_cotado, registro.valorFrete))
          || (registro.statusInformado && registro.cancelada && (conviteHistorico.valor_cotado != null || conviteHistorico.respondido_em != null))
          || (registro.statusInformado && !registro.cancelada && !conviteHistorico.respondido_em)
          || (registro.statusInformado && String(conviteHistorico.comentario || '') !== String(registro.statusOriginal || ''))
        );
        const leadImportado = leadsPorId.get(Number(existente.lead_id));
        const leadMudou = Boolean(leadImportado)
          && String(leadImportado.observacoes || '').includes('criado automaticamente pela importação')
          && leadImportado.comercial !== registro.comercial;
        const cotacaoMudou = mudou(existente, dadosAtualizacao);
        if (cotacaoMudou || conviteMudou || leadMudou) {
          if (cotacaoMudou || conviteMudou) await cotacoes.atualizarDadosHistoricos(existente.id, dadosAtualizacao);
          if (leadMudou) {
            const leadAtualizado = await leads.atualizarComercial(leadImportado.id, registro.comercial);
            leadsPorId.set(Number(leadAtualizado.id), leadAtualizado);
            leadsMap.set(normalizarTexto(leadAtualizado.empresa), leadAtualizado);
          }
          resultado.atualizadas++;
        } else resultado.duplicadas++;
        continue;
      }
      if (!r.cancelada && !r.valorFreteInformado) {
        resultado.falhas.push({ linha: r.linha, erro: 'Operação nova sem valor de frete. Preencha o frete antes de importar.' });
        continue;
      }

      let lead = leadsMap.get(normalizarTexto(r.cliente));
      if (!lead) {
        lead = await leads.criar({
          empresa: r.cliente, comercial: r.comercial, etapa: 'ganho', origem: 'Outro',
          observacoes: 'Cliente criado automaticamente pela importação do Controle Stractton 2026.',
        });
        leadsMap.set(normalizarTexto(r.cliente), lead);
        leadsPorId.set(Number(lead.id), lead);
      }

      let parceiro = parceirosMap.get(normalizarTexto(r.parceiro));
      if (!parceiro) {
        // E-mail vazio e intencional: a tela de nova cotacao bloqueia o convite ate o ADM cadastrá-lo.
        parceiro = await parceiros.criar(r.parceiro, '');
        parceirosMap.set(normalizarTexto(r.parceiro), parceiro);
        parceirosPorId.set(Number(parceiro.id), parceiro);
      }

      const criada = await cotacoes.criarHistorica({ ...r, lead_id: lead.id, parceiro_id: parceiro.id, token: token() });
      const baseNova = baseIdentidadeHistorica(r);
      if (!existentesPorBase.has(baseNova)) existentesPorBase.set(baseNova, []);
      existentesPorBase.get(baseNova).push(criada);
      usados.add(Number(criada.id));
      resultado.criadas++;
      if (r.cancelada) resultado.canceladas++;
    } catch (e) {
      resultado.falhas.push({ linha: r.linha, erro: e.message });
    }
  }
  return resultado;
}

async function handler(req, res) {
  const url = new URL(req.url, BASE_URL);
  const path = url.pathname;
  const metodo = req.method;

  try {
    // ---- Service worker (na raiz, necessario para instalar como PWA) ----
    if (metodo === 'GET' && path === '/sw.js') {
      const swFile = join(PUBLIC_DIR, 'sw.js');
      if (existsSync(swFile)) {
        const dados = await readFile(swFile);
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
        return res.end(dados);
      }
      res.writeHead(404); return res.end('not found');
    }

    // ---- Manifest PWA (permite instalar como app no celular) ----
    if (metodo === 'GET' && path === '/manifest.webmanifest') {
      const manifest = {
        name: 'Stractton Cotações',
        short_name: 'Cotações',
        description: 'Sistema de Cotação de Serviços de Transporte - Stractton Group',
        start_url: '/',
        display: 'standalone',
        background_color: '#111317',
        theme_color: '#111317',
        icons: [
          { src: '/static/logo.png', sizes: '497x480', type: 'image/png', purpose: 'any' },
          { src: '/static/logo.png', sizes: '192x192', type: 'image/png' },
          { src: '/static/logo.png', sizes: '512x512', type: 'image/png' },
        ],
      };
      res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8' });
      return res.end(JSON.stringify(manifest));
    }

    // ---- Arquivos estaticos (logo, imagens) ----
    if (metodo === 'GET' && path.startsWith('/static/')) {
      const nome = path.replace('/static/', '').replace(/\.\./g, ''); // evita path traversal
      const arquivo = join(PUBLIC_DIR, nome);
      if (existsSync(arquivo)) {
        const dados = await readFile(arquivo);
        res.writeHead(200, {
          'Content-Type': MIME[extname(arquivo).toLowerCase()] || 'application/octet-stream',
          'Cache-Control': 'public, max-age=86400',
        });
        return res.end(dados);
      }
      res.writeHead(404);
      return res.end('not found');
    }

    // Banco ainda indisponivel: responde 503 com mensagem clara (nao derruba o servico).
    if (!bancoPronto) {
      res.setHeader('Retry-After', '15');
      return html(res, views.paginaSimples('Sistema temporariamente indisponível',
        '⏳ Não foi possível acessar o banco de dados no momento. O sistema está tentando reconectar automaticamente. Aguarde alguns instantes e atualize a página.', true), 503);
    }

    // ======== AUTENTICACAO ========
    // Rotas publicas (sem login): link do parceiro (responder + veiculo) e a tela de login.
    const ehRotaParceiro = /^\/responder\//.test(path) || /^\/veiculo\//.test(path) || /^\/solicitar(\/|$)/.test(path) || /^\/(esqueci-senha|redefinir-senha)(\/|$)/.test(path);
    const ehLogin = (path === '/login');

    // Sessao atual (se houver)
    const sessao = auth.obterSessao(auth.lerCookie(req, 'sid'));
    views.definirUsuarioAtual(sessao ? { nome: sessao.nome, perfil: sessao.perfil, email: sessao.email } : null);
    views.definirModulo(path.startsWith('/leads') ? 'leads' : 'cotacao');
    views.definirCaminho(path);

    // ---- GET /login : mostra a tela de login ----
    if (metodo === 'GET' && ehLogin) {
      if (sessao) return redirect(res, '/');
      res.setHeader('Cache-Control', 'no-store');
      return html(res, views.paginaLogin());
    }
    // ---- POST /login : autentica ----
    if (metodo === 'POST' && ehLogin) {
      const body = await lerBody(req);
      const u = await usuarios.porEmail(body.email || '');
      if (!u || !auth.verificarSenha(body.senha || '', u.senha_hash)) {
        if (querJson(req)) return jsonResp(res, 401, { ok: false, erro: 'E-mail ou senha incorretos.' });
        return redirect(res, '/login?erro=1');
      }
      const sid = auth.criarSessao(u);
      if (querJson(req)) return jsonResp(res, 200, { ok: true, redirect: '/' }, { 'Set-Cookie': auth.cookieSessao(sid) });
      res.writeHead(302, { 'Set-Cookie': auth.cookieSessao(sid), Location: '/' });
      return res.end();
    }
    // ---- Esqueci minha senha (PUBLICO): pede o e-mail e envia um link de uso unico ----
    if (path === '/esqueci-senha') {
      if (metodo === 'GET') return html(res, views.paginaEsqueciSenha({}));
      if (metodo === 'POST') {
        const b = await lerBody(req);
        const email = String(b.email || '').trim().toLowerCase().slice(0, 150);
        // resposta sempre igual (nao revela se o e-mail existe)
        const resposta = () => (querJson(req) ? jsonResp(res, 200, { ok: true }) : html(res, views.paginaEsqueciSenha({ enviado: true })));
        if (limiteSenhaExcedido(`ip:${ipDe(req)}`, 8) || (email && limiteSenhaExcedido(`em:${email}`, 3))) return resposta();
        const u = email ? await usuarios.porEmail(email) : null;
        if (u) {
          const t = randomBytes(32).toString('hex');
          await redefinicoesSenha.invalidarDoUsuario(u.id);
          await redefinicoesSenha.criar(u.id, hashToken(t), new Date(Date.now() + 60 * 60 * 1000).toISOString());
          const link = `${baseUrlDe(req)}/redefinir-senha/${t}`;
          try {
            await enviarEmail({
              to: u.email, subject: 'Redefinição de senha — Stractton',
              html: `<p>Olá, ${escH(u.nome)}!</p><p>Recebemos um pedido para redefinir a sua senha. Clique no link abaixo para criar uma nova (vale por <strong>1 hora</strong> e só pode ser usado uma vez):</p><p><a href="${link}">${link}</a></p><p>Se você não pediu isso, ignore este e-mail: a sua senha continua a mesma.</p>`,
              text: `Ola, ${u.nome}! Para redefinir a sua senha acesse (vale por 1 hora, uso unico): ${link}\nSe voce nao pediu, ignore este e-mail.`,
            });
          } catch (e) { console.error('[SENHA] Falha ao enviar e-mail de redefinicao:', e.message); }
        }
        return resposta();
      }
    }
    // ---- Link de redefinicao (PUBLICO): define a nova senha ----
    let mRedef = path.match(/^\/redefinir-senha\/([a-f0-9]{64})$/i);
    if (mRedef) {
      const r = await redefinicoesSenha.porHash(hashToken(mRedef[1].toLowerCase()));
      const valido = r && !r.usado_em && new Date(r.expira_em).getTime() > Date.now();
      if (!valido) return html(res, views.paginaRedefinirSenha({ invalido: true }), 410);
      if (metodo === 'GET') return html(res, views.paginaRedefinirSenha({ token: mRedef[1] }));
      if (metodo === 'POST') {
        const b = await lerBody(req);
        const erro = validarNovaSenha(b.nova, b.confirmacao);
        if (erro) return html(res, views.paginaRedefinirSenha({ token: mRedef[1], erro }), 400);
        await usuarios.atualizarSenha(r.usuario_id, auth.hashSenha(b.nova));
        await redefinicoesSenha.invalidarDoUsuario(r.usuario_id);
        auth.destruirSessoesDoUsuario(r.usuario_id); // desloga quem estiver usando a senha antiga
        return redirect(res, '/login?senha=ok');
      }
    }

    // ---- GET /logout ----
    if (metodo === 'GET' && path === '/logout') {
      auth.destruirSessao(auth.lerCookie(req, 'sid'));
      res.writeHead(302, { 'Set-Cookie': auth.cookieLimpar(), Location: '/login' });
      return res.end();
    }

    // Chamada externa (ex.: cron-job.org a cada 10 min) que acorda o app e roda as tarefas.
    // Exige a variavel CRON_SECRET; sem ela, a rota nao existe.
    if (metodo === 'GET' && path === '/api/tarefas') {
      const segredo = process.env.CRON_SECRET;
      const chave = url.searchParams.get('chave') || '';
      if (!segredo || chave.length !== segredo.length || !timingSafeEqual(Buffer.from(chave), Buffer.from(segredo))) {
        return html(res, views.paginaSimples('404', 'Página não encontrada.', true), 404);
      }
      const r = await executarTarefas(null);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: true, ...r }));
    }

    // Proteção: tudo que NAO for rota do parceiro exige login.
    if (!ehRotaParceiro && !sessao) {
      return redirect(res, '/login');
    }
    // So ADM acessa a area de usuarios.
    if ((path.startsWith('/usuarios') || path.startsWith('/admin')) && sessao && sessao.perfil !== 'adm') {
      return html(res, views.paginaSimples('Acesso negado', 'Apenas administradores podem gerenciar usuários. <a href="/">Voltar</a>'), 403);
    }
    // Contas a pagar da empresa: so ADM.
    if (path.startsWith('/financeiro/contas') && sessao && sessao.perfil !== 'adm') {
      return html(res, views.paginaSimples('Acesso negado', 'Apenas administradores acessam as contas a pagar. <a href="/financeiro">Voltar</a>'), 403);
    }
    // ======== FIM AUTENTICACAO ========

    // Selo de solicitacoes novas no menu
    if (sessao && metodo === 'GET') views.definirSolicitacoesNovas(await solicitacoes.contarNovas().catch(() => 0));

    // Quem usa o sistema tambem dispara as tarefas (no maximo a cada 5 min, sem travar a tela).
    if (sessao && Date.now() - tarefasUltima > 5 * 60 * 1000) executarTarefas(req).catch(() => {});

    // ---- Trocar a minha senha (usuario logado) ----
    if (path === '/minha-senha') {
      if (metodo === 'GET') return html(res, views.paginaMinhaSenha({ ok: url.searchParams.get('ok') === '1' }));
      if (metodo === 'POST') {
        const b = await lerBody(req);
        const u = await usuarios.porEmail(sessao.email);
        let erro = null;
        if (!u || !auth.verificarSenha(String(b.atual || ''), u.senha_hash)) erro = 'A senha atual não confere.';
        else erro = validarNovaSenha(b.nova, b.confirmacao);
        if (!erro && b.nova === b.atual) erro = 'A nova senha precisa ser diferente da atual.';
        if (erro) return html(res, views.paginaMinhaSenha({ erro }), 400);
        await usuarios.atualizarSenha(u.id, auth.hashSenha(b.nova));
        auth.destruirSessoesDoUsuario(u.id, auth.lerCookie(req, 'sid')); // encerra as outras sessoes
        return redirect(res, '/minha-senha?ok=1');
      }
    }

    // ---- Importacao do historico 2026 (so ADM): pre-visualiza, exige backup e confirmacao ----
    if (metodo === 'GET' && path === '/admin/importar') {
      return html(res, views.paginaImportarHistorico({ mapeamento: MAPEAMENTO_CLIENTES }));
    }
    if (metodo === 'POST' && path === '/admin/importar/previsualizar') {
      limparPreviasImportacao();
      let parsed;
      try { parsed = await lerMultipart(req, 4); }
      catch (e) { return html(res, views.paginaImportarHistorico({ erro: e.message, mapeamento: MAPEAMENTO_CLIENTES }), 400); }
      const arq = parsed.arquivos?.planilha || parsed.arquivo;
      if (!arq || !/\.csv$/i.test(arq.nome)) {
        return html(res, views.paginaImportarHistorico({ erro: 'Selecione um arquivo CSV. Arquivos .xlsx devem ser exportados como CSV UTF-8.', mapeamento: MAPEAMENTO_CLIENTES }), 400);
      }
      try {
        let texto = arq.buffer.toString('utf8');
        if (texto.includes('\uFFFD')) texto = arq.buffer.toString('latin1');
        // A planilha pode ter as operacoes, as contas a pagar ou as duas partes
        let previa = null, erroOperacoes = null;
        try { previa = analisarControleStractton(texto); } catch (e) { erroOperacoes = e.message; }
        let contas = null, erroContas = null;
        try { contas = analisarContasAPagar(texto); } catch (e) { erroContas = e.message; }
        if (!previa && !contas) throw new Error(erroContas || erroOperacoes);
        const id = randomBytes(24).toString('hex');
        previasImportacao.set(id, { usuarioId: sessao.usuarioId, criadaEm: Date.now(), previa, contas });
        const hoje = agoraBrasilia();
        const mesAnterior = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), 0)).toISOString().slice(0, 10);
        return html(res, views.paginaImportarHistorico({ previa, contas, pagasAteSugerido: mesAnterior, token: id, mapeamento: MAPEAMENTO_CLIENTES, erro: erroContas }));
      } catch (e) {
        return html(res, views.paginaImportarHistorico({ erro: e.message, mapeamento: MAPEAMENTO_CLIENTES }), 400);
      }
    }
    if (metodo === 'POST' && path === '/admin/importar/confirmar') {
      limparPreviasImportacao();
      const b = await lerBody(req);
      const guardada = previasImportacao.get(String(b.token || ''));
      const falha = (erro, status = 400) => html(res, views.paginaImportarHistorico({
        previa: guardada?.previa || null, contas: guardada?.contas || null, pagasAteSugerido: String(b.pagas_ate || ''),
        token: b.token || '', erro, mapeamento: MAPEAMENTO_CLIENTES,
      }), status);
      if (!guardada || guardada.usuarioId !== sessao.usuarioId) return falha('A conferência expirou. Envie o CSV novamente.', 410);
      if (b.backup !== 'sim') return falha('Baixe o backup JSON e marque a confirmação antes de importar.');
      if (String(b.confirmacao || '').trim() !== 'IMPORTAR') return falha('Digite exatamente IMPORTAR para confirmar.');
      if (!auth.verificarSenha(String(b.senha || ''), (await usuarios.porEmail(sessao.email))?.senha_hash || '')) {
        return falha('Senha incorreta. Nenhum registro foi importado.', 403);
      }
      const querOperacoes = b.importar_operacoes === 'sim' && guardada.previa;
      const querContas = b.importar_contas === 'sim' && guardada.contas;
      if (!querOperacoes && !querContas) return falha('Marque pelo menos uma parte para importar.');
      const pagasAte = /^\d{4}-\d{2}-\d{2}$/.test(String(b.pagas_ate || '')) ? String(b.pagas_ate) : '';
      const resultado = querOperacoes ? await importarRegistrosHistoricos(guardada.previa.registros) : null;
      const contasResultado = querContas ? await importarContasAPagar(guardada.contas.registros, pagasAte) : null;
      previasImportacao.delete(String(b.token));
      console.log(`[ADMIN] ${sessao.email} importou: operacoes=${resultado ? `${resultado.criadas} criadas/${resultado.atualizadas} atualizadas` : 'nao'}; contas=${contasResultado ? `${contasResultado.criadas} criadas/${contasResultado.atualizadas} atualizadas/${contasResultado.pagas} pagas` : 'nao'}.`);
      const nFalhas = (resultado?.falhas.length || 0) + (contasResultado?.falhas.length || 0);
      const erro = nFalhas
        ? `${nFalhas} linha(s) falharam durante a gravação. As demais foram mantidas; envie o arquivo novamente para tentar apenas as que faltaram.` : null;
      return html(res, views.paginaImportarHistorico({ resultado, contasResultado, erro, mapeamento: MAPEAMENTO_CLIENTES }), erro ? 500 : 200);
    }

    // ---- Administracao dos dados (so ADM): backup e limpeza dos dados de teste ----
    if (metodo === 'GET' && path === '/admin/dados') {
      return html(res, views.paginaAdminDados(await contagemTabelas(), { erro: null, ok: url.searchParams.get('ok') }));
    }
    if (metodo === 'GET' && path === '/admin/backup.json') {
      const dados = await exportarTudo();
      const nome = `backup-stractton-${agoraBrasilia().toISOString().slice(0, 10)}.json`;
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="${nome}"`, 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ gerado_em: new Date().toISOString(), ...dados }, null, 2));
    }
    if (metodo === 'POST' && path === '/admin/dados/limpar') {
      const b = await lerBody(req);
      const op = { cotacoes: b.cotacoes === 'sim', leads: b.leads === 'sim', despesas: b.despesas === 'sim', parceiros: b.parceiros === 'sim' };
      const falha = (erro) => views.paginaAdminDados(contagemAtual, { erro, ok: null });
      const contagemAtual = await contagemTabelas();
      if (!op.cotacoes && !op.leads && !op.despesas && !op.parceiros) return html(res, falha('Marque pelo menos um grupo de dados para limpar.'), 400);
      if (op.parceiros && !op.cotacoes) return html(res, falha('Os parceiros só podem ser apagados junto com as cotações (as cotações dependem deles).'), 400);
      if (String(b.confirmacao || '').trim() !== 'LIMPAR') return html(res, falha('Para confirmar, digite exatamente LIMPAR (em maiúsculas).'), 400);
      if (!auth.verificarSenha(String(b.senha || ''), (await usuarios.porEmail(sessao.email))?.senha_hash || '')) {
        return html(res, falha('Senha incorreta. Nada foi apagado.'), 403);
      }
      const apagadas = await limparDados(op);
      console.log(`[ADMIN] ${sessao.email} limpou os dados: ${apagadas.join(', ')}`);
      return redirect(res, '/admin/dados?ok=1');
    }

    // ---- Gestao de usuarios (so ADM) ----
    if (metodo === 'GET' && path === '/usuarios') {
      const msg = url.searchParams.get('ok') ? 'Acesso criado com sucesso!'
        : url.searchParams.get('removido') ? 'Acesso removido com sucesso!' : null;
      return html(res, views.paginaUsuarios(await usuarios.listar(), msg, null));
    }
    if (metodo === 'POST' && path === '/usuarios') {
      const body = await lerBody(req);
      if (!body.nome || !body.email || !body.senha) {
        return html(res, views.paginaUsuarios(await usuarios.listar(), null, 'Preencha nome, e-mail e senha.'), 400);
      }
      const perfil = body.perfil === 'adm' ? 'adm' : 'comercial';
      if (await usuarios.porEmail(body.email)) {
        return html(res, views.paginaUsuarios(await usuarios.listar(), null, 'Já existe um usuário com esse e-mail.'), 409);
      }
      await usuarios.criar(body.nome.trim(), body.email, auth.hashSenha(body.senha), perfil);
      return redirect(res, '/usuarios?ok=1');
    }
    let mUserDel = path.match(/^\/usuarios\/(\d+)\/excluir$/);
    if (metodo === 'POST' && mUserDel) {
      const alvo = Number(mUserDel[1]);
      if (alvo === sessao.usuarioId) {
        return html(res, views.paginaUsuarios(await usuarios.listar(), null, 'Você não pode remover o seu próprio acesso.'), 409);
      }
      await usuarios.excluir(alvo);
      return redirect(res, '/usuarios?removido=1');
    }

    // ---- Diagnostico das fontes de CNPJ (so ADM): mostra por que a consulta falha em producao ----
    if (metodo === 'GET' && path === '/api/cnpj/diagnostico') {
      if (sessao.perfil !== 'adm') return html(res, views.paginaSimples('Acesso negado', 'Apenas administradores.'), 403);
      const r = await cnpjMod.diagnosticarFontes(url.searchParams.get('numero') || undefined);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(r, null, 2));
    }
    // ---- Consulta de CNPJ (interno): preenche o cadastro do lead com dados da Receita ----
    if (metodo === 'GET' && path === '/api/cnpj') {
      const r = await cnpjMod.consultarCnpj(url.searchParams.get('numero') || '');
      res.writeHead(r.ok ? 200 : r.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      if (!r.ok) return res.end(JSON.stringify({ erro: r.erro }));
      const existente = (await leads.listar()).find((x) => x.cnpj === r.dados.cnpj);
      return res.end(JSON.stringify({ ...r.dados, leadExistente: existente ? { id: existente.id, empresa: existente.empresa } : null }));
    }

    // ---- Solicitacao de cotacao pelo cliente (PUBLICO, sem login) ----
    if (metodo === 'GET' && path === '/solicitar') {
      return html(res, views.paginaSolicitar({ comercial: negocio.COMERCIAIS.includes(url.searchParams.get('c')) ? url.searchParams.get('c') : '' }));
    }
    if (metodo === 'POST' && path === '/solicitar') {
      const b = await lerBody(req);
      if (String(b.website || '').trim() !== '') return redirect(res, '/solicitar/ok/recebido'); // robo (campo escondido preenchido)
      if (limiteExcedido(ipDe(req))) {
        return html(res, views.paginaSimples('Muitas tentativas', 'Recebemos vários envios deste endereço. Aguarde um pouco e tente novamente, ou fale direto com a nossa equipe.', true), 429);
      }
      const r = await registrarSolicitacao(b);
      if (r.erro) return html(res, views.paginaSolicitar({ dados: r.dados, erro: r.erro, comercial: negocio.COMERCIAIS.includes(b.c) ? b.c : '' }), 400);
      await avisarSolicitacao(req, r.solicitacao);
      return redirect(res, `/solicitar/ok/${r.solicitacao.protocolo}`);
    }
    let mSolOk = path.match(/^\/solicitar\/ok\/([a-z0-9]+)$/i);
    if (metodo === 'GET' && mSolOk) {
      const s = await solicitacoes.porProtocolo(mSolOk[1]);
      if (!s) return html(res, views.paginaSimples('Solicitação enviada', '✅ Recebemos o seu pedido. Nossa equipe comercial entrará em contato em breve.', true));
      return html(res, views.paginaSolicitacaoEnviada(s));
    }

    // ---- Caixa de entrada das solicitacoes (INTERNO) ----
    if (metodo === 'GET' && path === '/solicitacoes') {
      const todas = await solicitacoes.listar();
      const filtro = ['nova', 'em_andamento', 'cotada', 'descartada'].includes(url.searchParams.get('status')) ? url.searchParams.get('status') : '';
      const contagem = { todas: todas.length, nova: 0, em_andamento: 0, cotada: 0, descartada: 0 };
      for (const s of todas) contagem[s.status] = (contagem[s.status] || 0) + 1;
      const base = baseUrlDe(req);
      return html(res, views.paginaSolicitacoes(filtro ? todas.filter((s) => s.status === filtro) : todas, {
        filtro, contagem,
        links: { geral: `${base}/solicitar`, porComercial: negocio.COMERCIAIS.map((nome) => ({ nome, url: `${base}/solicitar?c=${encodeURIComponent(nome)}` })) },
      }));
    }
    let mSol = path.match(/^\/solicitacoes\/(\d+)$/);
    if (metodo === 'GET' && mSol) {
      const s = await solicitacoes.obter(mSol[1]);
      if (!s) return html(res, views.paginaSimples('Não encontrada', 'Solicitação não encontrada. <a href="/solicitacoes">Voltar</a>'), 404);
      const aviso = url.searchParams.get('ok') ? 'Situação atualizada.' : null;
      return html(res, views.paginaSolicitacaoDetalhe(s, {
        lead: s.lead_id ? await leads.obter(s.lead_id) : null,
        cotacao: s.cotacao_id ? await cotacoes.obter(s.cotacao_id) : null, aviso,
      }));
    }
    let mSolSt = path.match(/^\/solicitacoes\/(\d+)\/status$/);
    if (metodo === 'POST' && mSolSt) {
      const s = await solicitacoes.obter(mSolSt[1]);
      if (!s) return html(res, views.paginaSimples('Não encontrada', 'Solicitação não encontrada. <a href="/solicitacoes">Voltar</a>'), 404);
      const b = await lerBody(req);
      if (['nova', 'em_andamento', 'descartada'].includes(b.status)) await solicitacoes.atualizarStatus(s.id, b.status);
      return redirect(res, `/solicitacoes/${s.id}?ok=1`);
    }

    // ---- Assinatura dos dados (atualizacao automatica das telas internas) ----
    if (metodo === 'GET' && path === '/api/atualizacao') {
      const sig = await negocio.assinaturaDados();
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ sig }));
    }

    // ---- Indicadores financeiros (ADM + Comercial; dados das contas da empresa so para ADM) ----
    if (metodo === 'GET' && path === '/financeiro/indicadores') {
      const ehAdm = sessao.perfil === 'adm';
      const hoje = agoraBrasilia().toISOString().slice(0, 10);
      const fin = await negocio.calcularFinanceiro(TZ_OFFSET_HORAS);
      const ind = indicadoresMod.calcularIndicadores({
        itens: fin.itens, listaDespesas: ehAdm ? await despesas.listar() : null,
        hoje, periodo: url.searchParams.get('periodo') || '12m', tz: TZ_OFFSET_HORAS,
      });
      return html(res, views.paginaIndicadores(ind, ehAdm, indicadoresMod.PERIODOS));
    }

    // ---- Contas a pagar da empresa (so ADM) ----
    if (metodo === 'GET' && path === '/financeiro/contas') {
      const hoje = agoraBrasilia().toISOString().slice(0, 10);
      const situacao = ['aberto', 'pago'].includes(url.searchParams.get('situacao')) ? url.searchParams.get('situacao') : 'todas';
      const mesParam = /^\d{4}-\d{2}$/.test(url.searchParams.get('mes') || '') ? url.searchParams.get('mes') : '';
      const todas = (await despesas.listar()).map((d) => ({ ...d, venc: diaIso(d.vencimento), pagoDia: diaIso(d.pago_em) }));
      const fin = await negocio.calcularFinanceiro(TZ_OFFSET_HORAS);
      const aberto = todas.filter((d) => !d.pagoDia);
      const resumo = {
        // ja recebido (mesmo valor da aba Contas a receber); contas do mes e profit a pagar entram como subtracao no saldo
        aReceber: fin.totais.recebido,
        liquidoBruto: fin.totais.bruto,
        liquidoIR: fin.totais.ir,
        profitParceiros: fin.totais.aPagar,
        // contas da empresa em aberto que vencem ate o fim do mes atual (inclui atrasadas de meses anteriores)
        despesasMes: aberto.filter((d) => d.venc.slice(0, 7) <= hoje.slice(0, 7)).reduce((s, d) => s + Number(d.valor), 0),
        despesasProximos: aberto.filter((d) => d.venc.slice(0, 7) > hoje.slice(0, 7)).reduce((s, d) => s + Number(d.valor), 0),
        mesRotulo: ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'][Number(hoje.slice(5, 7)) - 1] + '/' + hoje.slice(0, 4),
        vencidas: aberto.filter((d) => d.venc < hoje).reduce((s, d) => s + Number(d.valor), 0),
        qtdVencidas: aberto.filter((d) => d.venc < hoje).length,
        pagasMes: todas.filter((d) => d.pagoDia.slice(0, 7) === hoje.slice(0, 7)).reduce((s, d) => s + Number(d.valor), 0),
      };
      resumo.saldo = resumo.aReceber - resumo.despesasMes - resumo.profitParceiros;
      const normT = (x) => String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
      const busca = String(url.searchParams.get('q') || '').trim().slice(0, 80);
      let lista = todas;
      if (situacao === 'aberto') lista = lista.filter((d) => !d.pagoDia);
      if (situacao === 'pago') lista = lista.filter((d) => d.pagoDia);
      if (mesParam) lista = lista.filter((d) => d.venc.slice(0, 7) === mesParam);
      if (busca) lista = lista.filter((d) => normT(`${d.descricao} ${d.categoria || ''} ${d.forma_pagamento || ''}`).includes(normT(busca)));
      // Com filtro, os cartoes do topo passam a mostrar so o que foi filtrado (sem filtro = geral)
      resumo.filtrado = situacao !== 'todas' || Boolean(mesParam) || Boolean(busca);
      if (resumo.filtrado) {
        const soma = (arr) => arr.reduce((a, d) => a + Number(d.valor), 0);
        // mesmo criterio da aba Contas a receber: o mes escolhido e o do VENCIMENTO da cotacao
        resumo.aReceber = mesParam ? fin.itens.filter((i) => i.recebido && String(i.vencimento || '').slice(0, 7) === mesParam).reduce((a, i) => a + i.bruto, 0) : fin.totais.recebido;
        resumo.profitParceiros = mesParam ? fin.itens.filter((i) => i.temBonif && !i.bonifPaga && String(i.vencimento || '').slice(0, 7) === mesParam).reduce((a, i) => a + i.bonificacao, 0) : fin.totais.aPagar;
        resumo.despesasMes = soma(lista.filter((d) => !d.pagoDia));
        resumo.pagasFiltro = soma(lista.filter((d) => d.pagoDia));
        resumo.vencidas = soma(lista.filter((d) => !d.pagoDia && d.venc < hoje));
        resumo.qtdVencidas = lista.filter((d) => !d.pagoDia && d.venc < hoje).length;
        resumo.saldo = resumo.aReceber - resumo.despesasMes - resumo.profitParceiros;
        resumo.rotuloFiltro = mesParam ? `${mesParam.slice(5, 7)}/${mesParam.slice(0, 4)}` : '';
        resumo.qtdFiltrada = lista.length;
      }
      const msg = url.searchParams.get('ok') ? 'Contas a pagar atualizadas com sucesso!' : null;
      const profits = fin.itens.filter((i) => i.temBonif)
        .sort((a, b) => Number(Boolean(a.bonifPaga)) - Number(Boolean(b.bonifPaga)) || b.id - a.id);
      return html(res, views.paginaContasPagar({ colunasOcultas: await colunasOcultasDe(sessao.usuarioId, 'profit_parceiros'), lista, resumo, situacao, mes: mesParam, busca, visao: url.searchParams.get('visao') === 'lista' ? 'lista' : 'mes', hoje, msg, profits, profitTotais: { aPagar: fin.totais.aPagar, pago: fin.totais.pago } }));
    }
    if (metodo === 'POST' && path === '/financeiro/contas') {
      const b = await lerBody(req);
      const descricao = String(b.descricao || '').trim().slice(0, 200);
      const categoria = String(b.categoria || '').trim().slice(0, 80);
      const valor = Math.round(Number(String(b.valor || '').replace(',', '.')) * 100) / 100;
      const venc = String(b.vencimento || '');
      let repetir = Math.floor(Number(b.repetir || 1));
      if (!Number.isFinite(repetir) || repetir < 1) repetir = 1;
      if (repetir > 36) repetir = 36;
      if (!descricao || !Number.isFinite(valor) || valor <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(venc)) {
        return html(res, views.paginaSimples('Erro', 'Informe descrição, valor maior que zero e vencimento. <a href="/financeiro/contas">Voltar</a>'), 400);
      }
      // repete mensalmente (mantem o dia; em meses mais curtos usa o ultimo dia)
      const [ano, mes, dia] = venc.split('-').map(Number);
      for (let i = 0; i < repetir; i++) {
        const total = (mes - 1) + i;
        const a = ano + Math.floor(total / 12), m = (total % 12) + 1;
        const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
        const d = `${a}-${String(m).padStart(2, '0')}-${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
        await despesas.criar({ descricao: repetir > 1 ? `${descricao} (${i + 1}/${repetir})` : descricao, categoria, valor, vencimento: d, ...lerPagamento(b) });
      }
      return redirect(res, '/financeiro/contas?ok=1');
    }
    // Profit do parceiro: marcar como pago / desfazer (so ADM, fica em Contas a pagar)
    let mProfit = path.match(/^\/financeiro\/contas\/profit\/(\d+)$/);
    if (metodo === 'POST' && mProfit) {
      const c = await cotacoes.obter(mProfit[1]);
      if (!c || !c.fechado_em || !(Number(c.bonificacao || 0) > 0)) {
        return html(res, views.paginaSimples('Erro', 'Esta cotação não tem profit do parceiro a pagar. <a href="/financeiro/contas">Voltar</a>'), 409);
      }
      const b = await lerBody(req);
      const hoje = agoraBrasilia().toISOString().slice(0, 10);
      const dataOk = /^\d{4}-\d{2}-\d{2}$/.test(String(b.pago_em || '')) ? b.pago_em : hoje;
      await cotacoes.atualizarProfitPago(c.id, b.pago === 'sim' ? dataOk : null);
      return redirect(res, '/financeiro/contas?ok=1');
    }
    // Editar uma conta: nome, categoria, valor, vencimento, forma de pagamento e dados bancarios/Pix
    let mPagto = path.match(/^\/financeiro\/contas\/(\d+)\/editar$/);
    if (metodo === 'POST' && mPagto) {
      const d = await despesas.obter(mPagto[1]);
      if (!d) return html(res, views.paginaSimples('Não encontrada', 'Conta não encontrada. <a href="/financeiro/contas">Voltar</a>'), 404);
      const b = await lerBody(req);
      const descricao = String(b.descricao || '').replace(/\s+/g, ' ').trim().slice(0, 200);
      const categoria = String(b.categoria || '').trim().slice(0, 80);
      const valor = Math.round(Number(String(b.valor || '').replace(',', '.')) * 100) / 100;
      const vencimento = String(b.vencimento || '');
      if (!descricao || !Number.isFinite(valor) || valor <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(vencimento) || Number.isNaN(Date.parse(vencimento))) {
        return html(res, views.paginaSimples('Erro', 'Informe nome, valor maior que zero e um vencimento válido. <a href="/financeiro/contas">Voltar</a>'), 400);
      }
      const { forma_pagamento, dados_pagamento } = lerPagamento(b);
      const chaveAntes = chaveNomeConta(d); // grupo da conta ANTES de renomear
      await despesas.atualizarConta(d.id, { descricao, categoria, valor, vencimento, forma_pagamento, dados_pagamento });
      if (b.aplicar_todos === 'sim' || b.aplicar_nome === 'sim') {
        const irmas = (await despesas.listar()).filter((x) => Number(x.id) !== Number(d.id) && chaveNomeConta(x) === chaveAntes);
        const baseNova = descricao.replace(/ \(\d+\/\d+\)$/, '');
        for (const x of irmas) {
          if (b.aplicar_todos === 'sim') await despesas.atualizarPagamento(x.id, forma_pagamento, dados_pagamento);
          if (b.aplicar_nome === 'sim') {
            const sufixo = (String(x.descricao).match(/ \(\d+\/\d+\)$/) || [''])[0];
            await despesas.atualizarNomeCategoria(x.id, baseNova + sufixo, categoria);
          }
        }
      }
      return redirect(res, '/financeiro/contas?ok=1');
    }
    let mDesp = path.match(/^\/financeiro\/contas\/(\d+)\/(pagar|excluir)$/);
    if (metodo === 'POST' && mDesp) {
      const d = await despesas.obter(mDesp[1]);
      if (!d) return html(res, views.paginaSimples('Não encontrada', 'Conta não encontrada. <a href="/financeiro/contas">Voltar</a>'), 404);
      if (mDesp[2] === 'excluir') {
        await despesas.excluir(d.id);
      } else {
        const b = await lerBody(req);
        const hoje = agoraBrasilia().toISOString().slice(0, 10);
        const dataOk = /^\d{4}-\d{2}-\d{2}$/.test(String(b.pago_em || '')) ? b.pago_em : hoje;
        await despesas.marcarPaga(d.id, b.pago === 'sim' ? dataOk : null);
      }
      return redirect(res, '/financeiro/contas?ok=1');
    }

    // ---- Financeiro (interno: ADM + Comercial) ----
    if (metodo === 'GET' && path === '/financeiro') {
      const fin = await negocio.calcularFinanceiro(TZ_OFFSET_HORAS);
      await notificarFechamentosPendentes(req);
      const msg = url.searchParams.get('ok') ? 'Controle financeiro atualizado com sucesso!' : null;
      const norm = (x) => String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
      const filtros = {
        q: String(url.searchParams.get('q') || '').trim().slice(0, 80),
        cliente: String(url.searchParams.get('cliente') || '').slice(0, 150),
        parceiro: String(url.searchParams.get('parceiro') || '').slice(0, 150),
        situacao: ['a_receber', 'atrasado', 'recebido'].includes(url.searchParams.get('situacao')) ? url.searchParams.get('situacao') : '',
        comercial: negocio.COMERCIAIS.includes(url.searchParams.get('comercial')) ? url.searchParams.get('comercial') : '',
        mes: /^\d{4}-\d{2}$/.test(url.searchParams.get('mes') || '') ? url.searchParams.get('mes') : '',
      };
      const temFiltros = Boolean(filtros.q || filtros.cliente || filtros.parceiro || filtros.situacao || filtros.comercial || filtros.mes);
      let itens = fin.itens;
      if (filtros.cliente) itens = itens.filter((i) => norm(i.clienteNome) === norm(filtros.cliente));
      if (filtros.parceiro) itens = itens.filter((i) => norm(i.parceiroNome) === norm(filtros.parceiro));
      if (filtros.comercial) itens = itens.filter((i) => i.comercial === filtros.comercial);
      if (filtros.situacao === 'recebido') itens = itens.filter((i) => i.recebido);
      else if (filtros.situacao === 'a_receber') itens = itens.filter((i) => !i.recebido);
      else if (filtros.situacao === 'atrasado') itens = itens.filter((i) => i.atrasado);
      if (filtros.mes) itens = itens.filter((i) => String(i.vencimento || '').slice(0, 7) === filtros.mes);
      if (filtros.q) {
        const termo = norm(filtros.q.replace(/^#/, ''));
        itens = itens.filter((i) => [i.id, i.clienteNome, i.parceiroNome, i.origem, i.destino, i.comercial].some((v) => norm(v).includes(termo)));
      }
      const soma = (campo, lista = itens) => lista.reduce((a, i) => a + Number(i[campo] || 0), 0);
      const filtrado = {
        qtd: itens.length, bruto: soma('bruto'),
        aReceber: soma('bruto', itens.filter((i) => !i.recebido)), recebido: soma('bruto', itens.filter((i) => i.recebido)),
      };
      const opcoes = {
        total: fin.itens.length,
        clientes: [...new Set(fin.itens.map((i) => i.clienteNome))].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })),
        parceiros: [...new Set(fin.itens.map((i) => i.parceiroNome))].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })),
        comerciais: negocio.COMERCIAIS, filtrado,
      };
      // cartoes do topo acompanham os filtros (sem filtro = geral)
      const hojeBr = agoraBrasilia().toISOString().slice(0, 7);
      const totais = temFiltros ? negocio.totaisFinanceiro(itens, filtros.mes || hojeBr) : fin.totais;
      opcoes.mesVence = filtros.mes || hojeBr;
      opcoes.colunasOcultas = await colunasOcultasDe(sessao.usuarioId, 'receber');
      return html(res, views.paginaFinanceiro({ ...fin, itens, totais }, msg, filtros, opcoes));
    }
    // ---- Relatorio financeiro por Cliente / Parceiro (tela e CSV) ----
    if (metodo === 'GET' && (path === '/financeiro/relatorio' || path === '/financeiro/relatorio.csv')) {
      const por = url.searchParams.get('por') === 'parceiro' ? 'parceiro' : 'cliente';
      const rel = await negocio.relatorioFinanceiro(por, url.searchParams.get('nome') || '');
      if (path === '/financeiro/relatorio') return html(res, views.paginaRelatorioFinanceiro(rel));
      const num = (v) => Number(v || 0).toFixed(2).replace('.', ',');
      // evita que o Excel interprete texto como formula (=, +, -, @)
      const txt = (v) => { let x = String(v ?? '').replace(/[\r\n]+/g, ' '); if (/^[=+\-@]/.test(x)) x = "'" + x; return `"${x.replace(/"/g, '""')}"`; };
      const cab = ['Cotação', por === 'parceiro' ? 'Parceiro' : 'Cliente', por === 'parceiro' ? 'Cliente' : 'Parceiro', 'Origem', 'Destino', 'Valor do frete', 'Faturamento bruto', 'IR (10%)', 'Profit do parceiro', 'Líquido', 'Situação'];
      const linhas = rel.itens
        .slice().sort((a, b) => (por === 'parceiro' ? a.parceiroNome : a.clienteNome).localeCompare(por === 'parceiro' ? b.parceiroNome : b.clienteNome, 'pt-BR') || a.id - b.id)
        .map((i) => [i.id, por === 'parceiro' ? i.parceiroNome : i.clienteNome, por === 'parceiro' ? i.clienteNome : i.parceiroNome,
          i.origem, i.destino, num(i.valor_fechado), num(i.bruto), num(i.ir), num(i.bonificacao), num(i.liquidoAposIR), i.recebido ? 'Recebido' : 'A receber']
          .map((v, k) => (k === 0 || (k >= 5 && k <= 9) ? String(v) : txt(v))).join(';'));
      const csv = '\uFEFF' + [cab.map(txt).join(';'), ...linhas].join('\r\n');
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="relatorio-financeiro-${por}.csv"` });
      return res.end(csv);
    }
    let mFin = path.match(/^\/cotacoes\/(\d+)\/financeiro$/);
    if (metodo === 'POST' && mFin) {
      const c = await cotacoes.obter(mFin[1]);
      if (!c || !c.fechado_em) {
        return html(res, views.paginaSimples('Erro', 'Só é possível controlar o financeiro de cotações fechadas. <a href="/financeiro">Voltar</a>'), 409);
      }
      const body = await lerBody(req);
      // data de hoje no fuso de Brasilia (padrao quando marcar "Sim" sem informar a data)
      const hoje = new Date(Date.now() + TZ_OFFSET_HORAS * 3600 * 1000).toISOString().slice(0, 10);
      const dataValida = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? s : null);
      const recebido_em = body.recebido === 'sim' ? (dataValida(body.recebido_em) || hoje) : null;
      // (o pagamento do profit do parceiro agora e controlado em Financeiro > Contas a pagar)
      await cotacoes.atualizarRecebido(c.id, recebido_em);
      // vencimento: so guarda se for diferente do padrao (dia 10 do mes seguinte); vazio volta ao padrao
      const venc = dataValida(body.vencimento_receber);
      const padrao = negocio.vencimentoPadraoReceber(c, TZ_OFFSET_HORAS);
      await cotacoes.atualizarVencimentoReceber(c.id, venc && venc !== padrao ? venc : null);
      return redirect(res, '/financeiro?ok=1');
    }

    // ======== MODULO LEADS (interno: ADM + Comercial) ========
    if (metodo === 'GET' && path === '/leads/painel') {
      const painel = await leadsMod.calcularPainelLeads(TZ_OFFSET_HORAS); // fecha cotacoes vencidas
      await notificarFechamentosPendentes(req);                          // avisa os parceiros do resultado
      return html(res, views.paginaLeadsPainel(painel));
    }
    if (metodo === 'GET' && path === '/leads') {
      const filtros = {
        q: (url.searchParams.get('q') || '').trim(),
        etapa: url.searchParams.get('etapa') || '',
        comercial: url.searchParams.get('comercial') || '',
      };
      let lista = await leads.listar();
      if (filtros.etapa) lista = lista.filter((l) => l.etapa === filtros.etapa);
      if (filtros.comercial) lista = lista.filter((l) => l.comercial === filtros.comercial);
      if (filtros.q) {
        const q = filtros.q.toLowerCase();
        lista = lista.filter((l) => [l.empresa, l.contato, l.telefone, l.email, l.cnpj, l.razao_social].some((x) => String(x || '').toLowerCase().includes(q.replace(/[.\/-]/g, '').length >= 5 && /^[\d.\/-]+$/.test(q) ? q.replace(/[.\/-]/g, '') : q)));
      }
      const msg = url.searchParams.get('excluido') ? 'Lead excluído com sucesso.' : null;
      return html(res, views.paginaLeadsLista(lista, filtros, { comerciais: negocio.COMERCIAIS, hoje: leadsMod.hojeISO(TZ_OFFSET_HORAS), msg }));
    }
    if (metodo === 'GET' && path === '/leads/novo') {
      return html(res, views.paginaLeadNovo(negocio.COMERCIAIS, null, null));
    }
    if (metodo === 'POST' && path === '/leads') {
      const dados = lerDadosLead(await lerBody(req));
      let erro = validarLead(dados);
      if (!erro && dados.cnpj) {
        const dup = (await leads.listar()).find((x) => x.cnpj === dados.cnpj);
        if (dup) erro = `Já existe um lead com este CNPJ: ${dup.empresa} (#${dup.id}).`;
      }
      if (erro) return html(res, views.paginaLeadNovo(negocio.COMERCIAIS, erro, dados), 400);
      const l = await leads.criar({ ...dados, etapa: dados.etapa || 'novo' });
      return redirect(res, `/leads/${l.id}?criado=1`);
    }

    let mLead = path.match(/^\/leads\/(\d+)$/);
    if (mLead) {
      const l = await leads.obter(mLead[1]);
      if (!l) return html(res, views.paginaSimples('Não encontrado', 'Lead não encontrado. <a href="/leads">Voltar</a>'), 404);
      const ctxLead = {
        comerciais: negocio.COMERCIAIS, hoje: leadsMod.hojeISO(TZ_OFFSET_HORAS),
        cotacoes: await negocio.cotacoesDoLead(l.id), // cotacoes vinculadas a este lead
      };

      if (metodo === 'GET') {
        await notificarFechamentosPendentes(req);
        const q = url.searchParams;
        const aviso = q.get('criado') ? 'Lead cadastrado com sucesso!'
          : q.get('atualizado') ? 'Dados do lead atualizados.'
          : q.get('ganho') ? 'Lead marcado como Ganho.'
          : q.get('contato') ? 'Contato registrado.' : null;
        return html(res, views.paginaLeadDetalhe(l, await leadContatos.porLead(l.id), { ...ctxLead, aviso }));
      }
      if (metodo === 'POST') { // editar dados
        const dados = lerDadosLead(await lerBody(req));
        let erro = validarLead(dados);
        if (!erro && dados.cnpj) {
          const dup = (await leads.listar()).find((x) => x.cnpj === dados.cnpj && x.id !== l.id);
          if (dup) erro = `Já existe um lead com este CNPJ: ${dup.empresa} (#${dup.id}).`;
        }
        if (erro) return html(res, views.paginaLeadDetalhe(l, await leadContatos.porLead(l.id), { ...ctxLead, erro }), 400);
        await leads.atualizar(l.id, { ...dados, etapa: dados.etapa || l.etapa });
        return redirect(res, `/leads/${l.id}?atualizado=1`);
      }
    }

    let mLeadCont = path.match(/^\/leads\/(\d+)\/contatos$/);
    if (metodo === 'POST' && mLeadCont) {
      const l = await leads.obter(mLeadCont[1]);
      if (!l) return html(res, views.paginaSimples('Não encontrado', 'Lead não encontrado. <a href="/leads">Voltar</a>'), 404);
      const b = await lerBody(req);
      const descricao = String(b.descricao || '').trim();
      if (!descricao) {
        return html(res, views.paginaLeadDetalhe(l, await leadContatos.porLead(l.id),
          { comerciais: negocio.COMERCIAIS, hoje: leadsMod.hojeISO(TZ_OFFSET_HORAS), cotacoes: await negocio.cotacoesDoLead(l.id), erro: 'Descreva o que foi conversado.' }), 400);
      }
      const tipo = leadsMod.TIPOS_CONTATO.includes(b.tipo) ? b.tipo : 'Outro';
      const etapa = leadsMod.etapaValida(b.etapa) ? b.etapa : l.etapa;
      const dia = String(b.proximo_contato || '').trim();
      const proximo = /^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia : null;
      await leadContatos.criar(l.id, tipo, descricao, sessao.nome);
      await leads.atualizarAndamento(l.id, etapa, proximo);
      return redirect(res, `/leads/${l.id}?contato=1`);
    }

    // Marca o lead como GANHO (acao manual, sugerida quando ha cotacao fechada vinculada)
    let mLeadGanho = path.match(/^\/leads\/(\d+)\/ganho$/);
    if (metodo === 'POST' && mLeadGanho) {
      const l = await leads.obter(mLeadGanho[1]);
      if (!l) return html(res, views.paginaSimples('Não encontrado', 'Lead não encontrado. <a href="/leads">Voltar</a>'), 404);
      const fechadas = (await negocio.cotacoesDoLead(l.id)).filter((c) => c.status === 'fechada');
      if (!fechadas.length) {
        return html(res, views.paginaSimples('Não é possível', 'Este lead ainda não tem cotação fechada. <a href="/leads/' + l.id + '">Voltar</a>'), 409);
      }
      await leads.atualizarAndamento(l.id, 'ganho', null);
      await leadContatos.criar(l.id, 'Outro', `Lead marcado como Ganho (cotação #${fechadas[0].id} fechada).`, sessao.nome);
      return redirect(res, `/leads/${l.id}?ganho=1`);
    }

    let mLeadDel = path.match(/^\/leads\/(\d+)\/excluir$/);
    if (metodo === 'POST' && mLeadDel) {
      await leads.excluir(mLeadDel[1]);
      return redirect(res, '/leads?excluido=1');
    }

    // ---- Dashboard (home) ----
    if (metodo === 'GET' && path === '/') {
      const dash = await negocio.calcularDashboard(); // fecha cotacoes vencidas
      await notificarFechamentosPendentes(req);       // notifica os resultados (auto)
      return html(res, views.paginaDashboard(dash));
    }

    // ---- Lista de cotacoes ----
    // Preferencias de cada usuario (so afetam quem as salvou)
    if (metodo === 'POST' && path === '/preferencias/colunas' && sessao) {
      const b = await lerBody(req);
      const validas = COLUNAS_VALIDAS[b.tabela];
      if (!validas) return html(res, 'Tabela inválida.', 400);
      const ocultas = [...new Set(String(b.ocultas || '').split(',').map((x) => x.trim()).filter((x) => validas.includes(x)))];
      await usuarios.salvarPreferencia(sessao.usuarioId, `colunas_${b.tabela}`, ocultas);
      res.writeHead(204); return res.end();
    }
    if (metodo === 'GET' && path === '/cotacoes') {
      const [processadas, todosLeads] = await Promise.all([negocio.carregarCotacoesProcessadas(), leads.listar()]);
      await notificarFechamentosPendentes(req);
      // Cliente = empresa do lead vinculado a cotacao (sem lead = cotacao avulsa)
      const nomeCliente = new Map(todosLeads.map((l) => [Number(l.id), l.empresa]));
      const todas = processadas.map((c) => ({ ...c, cliente: c.lead_id ? (nomeCliente.get(Number(c.lead_id)) || '') : '', leadId: c.lead_id ? Number(c.lead_id) : null }));
      const norm = (x) => String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
      const filtros = {
        q: String(url.searchParams.get('q') || '').trim().slice(0, 80),
        cliente: String(url.searchParams.get('cliente') || '').slice(0, 150),
        status: String(url.searchParams.get('status') || ''),
        comercial: negocio.COMERCIAIS.includes(url.searchParams.get('comercial')) ? url.searchParams.get('comercial') : '',
      };
      let filtradas = todas;
      if (filtros.cliente === '__sem') filtradas = filtradas.filter((c) => !c.cliente);
      else if (filtros.cliente) filtradas = filtradas.filter((c) => norm(c.cliente) === norm(filtros.cliente));
      if (filtros.status) filtradas = filtradas.filter((c) => c.status === filtros.status);
      if (filtros.comercial) filtradas = filtradas.filter((c) => c.comercial === filtros.comercial);
      if (filtros.q) {
        const termo = norm(filtros.q.replace(/^#/, ''));
        filtradas = filtradas.filter((c) => [c.id, c.cliente, c.origem, c.destino, c.produto, c.comercial].some((v) => norm(v).includes(termo)));
      }
      const clientes = [...new Set(todas.map((c) => c.cliente).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
      return html(res, views.paginaListaCotacoes(filtradas, filtros, { clientes, comerciais: negocio.COMERCIAIS, total: todas.length, haAvulsas: todas.some((c) => !c.cliente), colunasOcultas: await colunasOcultasDe(sessao.usuarioId, 'cotacoes') }));
    }

    // ---- Parceiros ----
    if (metodo === 'GET' && path === '/parceiros') {
      const msg = url.searchParams.get('ok') ? 'Parceiro cadastrado com sucesso!'
        : url.searchParams.get('excluido') ? 'Parceiro excluído com sucesso!' : null;
      return html(res, views.paginaParceiros(await parceiros.listar(), msg));
    }
    if (metodo === 'POST' && path === '/parceiros') {
      const body = await lerBody(req);
      if (!body.nome || !body.email) return html(res, views.paginaSimples('Erro', 'Nome e e-mail são obrigatórios.'), 400);
      await parceiros.criar(body.nome.trim(), body.email.trim());
      return redirect(res, '/parceiros?ok=1');
    }
    let mEmailParceiro = path.match(/^\/parceiros\/(\d+)\/email$/);
    if (metodo === 'POST' && mEmailParceiro) {
      const p = await parceiros.obter(mEmailParceiro[1]);
      const b = await lerBody(req);
      const email = String(b.email || '').trim();
      if (!p || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return html(res, views.paginaSimples('Erro', 'Informe um e-mail válido para o parceiro. <a href="/parceiros">Voltar</a>'), 400);
      }
      await parceiros.atualizarEmail(p.id, email);
      return redirect(res, '/parceiros?ok=1');
    }

    // ---- Excluir parceiro ----
    let mDel = path.match(/^\/parceiros\/(\d+)\/excluir$/);
    if (metodo === 'POST' && mDel) {
      const id = mDel[1];
      const usos = await parceiros.usos(id);
      if (usos > 0) {
        // parceiro ja participou de cotacoes: nao excluir (manteria historico/faturamento)
        return html(res, views.paginaSimples('Não é possível excluir',
          `Este parceiro já participou de ${usos} cotação(ões) e não pode ser excluído, para preservar o histórico e os indicadores. <a href="/parceiros">Voltar</a>`), 409);
      }
      await parceiros.excluir(id);
      return redirect(res, '/parceiros?excluido=1');
    }

    // ---- Nova cotacao (form) ----
    if (metodo === 'GET' && path === '/cotacoes/nova') {
      // ?lead=ID pre-seleciona o lead (e o comercial dele) — vindo do botao "Gerar cotacao" no lead
      const todosLeads = await leads.listar();
      let leadSel = todosLeads.find((l) => String(l.id) === String(url.searchParams.get('lead') || ''));
      // ?solicitacao=ID pre-preenche com os dados que o cliente informou no link publico
      const sol = url.searchParams.get('solicitacao') ? await solicitacoes.obter(url.searchParams.get('solicitacao')) : null;
      if (sol && !leadSel) leadSel = todosLeads.find((l) => l.id === sol.lead_id);
      const pref = sol ? {
        origem: sol.origem, destino: sol.destino, produto: sol.produto, produto_quimico: sol.produto_quimico, peso_kg: sol.peso_kg ?? '',
        volume: sol.volume, valor_mercadoria: sol.valor_mercadoria ?? '', tipo_veiculo: sol.tipo_veiculo,
        data_coleta: diaIso(sol.data_coleta), data_entrega: diaIso(sol.data_entrega),
        observacoes: sol.observacoes ? `Observações do cliente: ${sol.observacoes}` : '',
      } : null;
      return html(res, views.paginaNovaCotacao(await parceiros.listar(), negocio.COMERCIAIS, {
        leads: todosLeads, leadId: leadSel?.id, comercial: sol?.comercial || leadSel?.comercial,
        pref, solicitacaoId: sol ? sol.id : null,
      }));
    }

    // ---- Criar cotacao + disparar e-mails ----
    if (metodo === 'POST' && path === '/cotacoes') {
      const body = await lerBody(req);
      let selecionados = body.parceiros;
      if (!selecionados) {
        return html(res, views.paginaSimples('Erro', 'Selecione ao menos um parceiro. <a href="/cotacoes/nova">Voltar</a>'), 400);
      }
      if (!Array.isArray(selecionados)) selecionados = [selecionados];
      selecionados = [...new Set(selecionados.flatMap((s) => String(s).split(',')).map((s) => s.trim()).filter(Boolean))];
      const parceirosSelecionados = [];
      for (const pid of selecionados) {
        const parceiro = await parceiros.obter(pid);
        if (!parceiro) continue;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(parceiro.email || '').trim())) {
          return html(res, views.paginaSimples('E-mail pendente', 'Um dos parceiros selecionados ainda não possui e-mail válido. Atualize o cadastro em <a href="/parceiros">Parceiros</a> antes de criar a cotação.'), 409);
        }
        parceirosSelecionados.push(parceiro);
      }
      if (!parceirosSelecionados.length) {
        return html(res, views.paginaSimples('Erro', 'Nenhum parceiro válido foi selecionado. <a href="/cotacoes/nova">Voltar</a>'), 400);
      }

      if (!negocio.COMERCIAIS.includes(body.comercial)) {
        return html(res, views.paginaSimples('Erro', 'Selecione um comercial responsável válido. <a href="/cotacoes/nova">Voltar</a>'), 400);
      }

      // lead de origem (opcional): so aceita se o lead existir
      const leadVinc = body.lead_id ? await leads.obter(body.lead_id) : null;

      const c = await cotacoes.criar({
        lead_id: leadVinc ? leadVinc.id : null,
        origem: body.origem,
        destino: body.destino,
        peso_kg: Number(body.peso_kg),
        produto: body.produto,
        volume: body.volume,
        valor_mercadoria: Number(body.valor_mercadoria),
        tipo_veiculo: body.tipo_veiculo,
        comercial: body.comercial,
        data_coleta: body.data_coleta || null,
        data_entrega: body.data_entrega || null,
        observacoes: body.observacoes,
        prazo_resposta: parsePrazo(body.prazo_resposta),
        produto_quimico: body.produto_quimico === 'sim',
      });

      for (const parceiro of parceirosSelecionados) {
        const t = token();
        await convites.criar(c.id, parceiro.id, t);
        await enviarCotacaoAoParceiro(req, c, parceiro, t);
      }
      // veio de uma solicitacao do cliente: marca como cotada
      if (body.solicitacao_id) {
        const sol = await solicitacoes.obter(body.solicitacao_id);
        if (sol) await solicitacoes.marcarCotada(sol.id, c.id);
      }
      return redirect(res, `/cotacoes/${c.id}`);
    }

    // ---- Editar comissao variavel de uma cotacao fechada (INTERNO) ----
    let m = path.match(/^\/cotacoes\/(\d+)\/comissao$/);
    if (metodo === 'POST' && m) {
      const body = await lerBody(req);
      await cotacoes.atualizarComissao(m[1], Number(body.comissao_variavel || 0), Number(body.bonificacao || 0));
      return redirect(res, `/cotacoes/${m[1]}`);
    }

    // ---- Reenviar cotacao a um parceiro (reenvia o mesmo link por e-mail) ----
    let mReenv = path.match(/^\/cotacoes\/(\d+)\/convites\/(\d+)\/reenviar$/);
    if (metodo === 'POST' && mReenv) {
      const [, cotId, convId] = mReenv;
      const c = await cotacoes.obter(cotId);
      const convite = await convites.porId(convId);
      if (!c || !convite || convite.cotacao_id !== Number(cotId)) {
        return html(res, views.paginaSimples('Erro', 'Convite não encontrado. <a href="/cotacoes">Voltar</a>'), 404);
      }
      if (negocio.expirada(c)) {
        return html(res, views.paginaSimples('Prazo encerrado', 'Não é possível reenviar: o prazo desta cotação já encerrou. <a href="/cotacoes/' + cotId + '">Voltar</a>'), 409);
      }
      if (convite.respondido_em) {
        return html(res, views.paginaSimples('Já respondido', 'Este parceiro já respondeu — não é necessário reenviar. <a href="/cotacoes/' + cotId + '">Voltar</a>'), 409);
      }
      const parceiro = await parceiros.obter(convite.parceiro_id);
      const enviado = await enviarCotacaoAoParceiro(req, c, parceiro, convite.token);
      return redirect(res, `/cotacoes/${cotId}?reenviado=${enviado ? '1' : 'falha'}`);
    }

    // ---- Cancelar convite de um parceiro (so se ainda nao respondeu) ----
    let mCanc = path.match(/^\/cotacoes\/(\d+)\/convites\/(\d+)\/cancelar$/);
    if (metodo === 'POST' && mCanc) {
      const [, cotId, convId] = mCanc;
      const convite = await convites.porId(convId);
      if (!convite || convite.cotacao_id !== Number(cotId)) {
        return html(res, views.paginaSimples('Erro', 'Convite não encontrado. <a href="/cotacoes">Voltar</a>'), 404);
      }
      if (convite.respondido_em) {
        return html(res, views.paginaSimples('Não é possível cancelar', 'Este parceiro já enviou uma proposta; não é possível cancelar o convite dele. <a href="/cotacoes/' + cotId + '">Voltar</a>'), 409);
      }
      await convites.excluir(convId);
      return redirect(res, `/cotacoes/${cotId}?cancelado=1`);
    }

    // ---- Detalhe cotacao (INTERNO: mostra faturamento) ----
    m = path.match(/^\/cotacoes\/(\d+)$/);
    if (metodo === 'GET' && m) {
      let c = await cotacoes.obter(m[1]);
      if (!c) return html(res, views.paginaSimples('Não encontrada', 'Cotação não encontrada.'), 404);
      c = await negocio.fecharSeVencido(c); // fecha pelo menor valor se venceu
      // notifica o resultado automaticamente se acabou de fechar e ainda nao notificou
      if (c.fechado_em && c.parceiro_vencedor && !c.resultado_notificado_em) {
        await notificarResultado(req, c);
        c = await cotacoes.obter(m[1]); // recarrega com resultado_notificado_em
      }
      const convs = await convites.porCotacao(c.id);
      const convComNome = [];
      for (const v of convs) {
        const p = await parceiros.obter(v.parceiro_id);
        convComNome.push({ ...v, nome: p?.nome || '?', email: p?.email || '' });
      }
      const status = negocio.statusDe(c, convs);
      const faturamento = negocio.faturamentoDe(c);
      const vencedorNome = c.parceiro_vencedor ? (await parceiros.obter(c.parceiro_vencedor))?.nome : null;
      // mensagens de feedback (reenvio/cancelamento/notificacao)
      let aviso = null;
      if (url.searchParams.get('reenviado') === '1') aviso = { tipo: 'ok', texto: '✅ Cotação reenviada ao parceiro por e-mail.' };
      else if (url.searchParams.get('reenviado') === 'falha') aviso = { tipo: 'warn', texto: '⚠️ Não foi possível enviar o e-mail (o link continua válido no painel).' };
      else if (url.searchParams.get('cancelado') === '1') aviso = { tipo: 'ok', texto: '✅ Convite do parceiro cancelado.' };
      else if (url.searchParams.get('renotificado') === '1') aviso = { tipo: 'ok', texto: '✅ Notificação de resultado reenviada aos parceiros.' };
      else if (url.searchParams.get('lembrete') === 'ok') aviso = { tipo: 'ok', texto: '✅ Lembrete de coleta enviado ao parceiro por e-mail.' };
      else if (url.searchParams.get('lembrete') === 'erro') aviso = { tipo: 'warn', texto: '⚠ Não foi possível enviar o lembrete por e-mail.' };
      else if (url.searchParams.get('lead_ok')) aviso = { tipo: 'ok', texto: '✅ Vínculo com o lead atualizado.' };
      const leadVinc = c.lead_id ? await leads.obter(c.lead_id) : null;
      return html(res, views.paginaDetalheCotacao(c, convComNome, {
        status, faturamento, vencedorNome, tz: TZ_OFFSET_HORAS, comerciais: negocio.COMERCIAIS, percFixo: negocio.percentualFaturamentoDe(c), baseFrete: negocio.baseFreteDe(c), baseIR: negocio.baseIRDe(c), liquidoDetalhe: negocio.faturamentoDe(c) - negocio.baseIRDe(c) * negocio.PERC_IR - negocio.profitParceiroNoLiquidoDe(c), expirada: negocio.expirada(c), aviso,
        lead: leadVinc, leadsLista: await leads.listar(),
      }));
    }

    // ---- Vincular / desvincular a cotacao a um lead ----
    let mCotLead = path.match(/^\/cotacoes\/(\d+)\/lead$/);
    if (metodo === 'POST' && mCotLead) {
      const c = await cotacoes.obter(mCotLead[1]);
      if (!c) return html(res, views.paginaSimples('Não encontrada', 'Cotação não encontrada. <a href="/cotacoes">Voltar</a>'), 404);
      const b = await lerBody(req);
      const alvo = b.lead_id ? await leads.obter(b.lead_id) : null;
      if (b.lead_id && !alvo) {
        return html(res, views.paginaSimples('Erro', 'Lead não encontrado. <a href="/cotacoes/' + c.id + '">Voltar</a>'), 404);
      }
      await cotacoes.vincularLead(c.id, alvo ? alvo.id : null);
      return redirect(res, `/cotacoes/${c.id}?lead_ok=1`);
    }

    // ---- Enviar o lembrete de coleta agora (INTERNO) ----
    let mLemb = path.match(/^\/cotacoes\/(\d+)\/lembrete$/);
    if (metodo === 'POST' && mLemb) {
      const c = await cotacoes.obter(mLemb[1]);
      if (!c || !c.fechado_em || !c.parceiro_vencedor || c.registro_historico === 'sim') {
        return html(res, views.paginaSimples('Erro', 'O lembrete só pode ser enviado em cotações operacionais fechadas. <a href="/cotacoes">Voltar</a>'), 409);
      }
      let ok = false;
      try { ok = await enviarLembreteColeta(req, c); }
      catch (e) { console.error('[LEMBRETE] Falha ao reenviar:', e.message); }
      return redirect(res, `/cotacoes/${c.id}?lembrete=${ok ? 'ok' : 'erro'}`);
    }



    // ---- Lancar varias operacoes de uma vez (colar do Excel) ----
    if (metodo === 'GET' && path === '/operacoes/lote') return html(res, views.paginaLoteOperacoes({ colunas: COLUNAS_LOTE }));
    if (metodo === 'POST' && path === '/operacoes/lote/previsualizar') {
      limparPreviasLote();
      const b = await lerBody(req);
      const texto = String(b.texto || '').slice(0, 400000);
      if (!texto.trim()) return html(res, views.paginaLoteOperacoes({ colunas: COLUNAS_LOTE, erro: 'Cole as linhas copiadas da planilha.' }), 400);
      const linhas = await analisarLote(texto);
      if (!linhas.length) return html(res, views.paginaLoteOperacoes({ colunas: COLUNAS_LOTE, texto, erro: 'Não encontrei linhas para ler. Copie as células na planilha (Ctrl+C) e cole aqui.' }), 400);
      const id = token();
      previasLote.set(id, { usuarioId: sessao.usuarioId, criadaEm: Date.now(), linhas });
      return html(res, views.paginaLoteOperacoes({ colunas: COLUNAS_LOTE, texto, previa: { id, linhas } }));
    }
    if (metodo === 'POST' && path === '/operacoes/lote/confirmar') {
      const b = await lerBody(req);
      const guardada = previasLote.get(String(b.previa || ''));
      if (!guardada || guardada.usuarioId !== sessao.usuarioId) return html(res, views.paginaLoteOperacoes({ colunas: COLUNAS_LOTE, erro: 'A conferência expirou. Cole as linhas de novo.' }), 410);
      previasLote.delete(String(b.previa));
      const aGravar = guardada.linhas.filter((l) => l.estado === 'ok');
      const resultado = await gravarLote(aGravar);
      resultado.puladas = guardada.linhas.length - aGravar.length;
      console.log(`[LOTE] ${sessao.email} lançou ${resultado.criadas} operações (${resultado.puladas} puladas, ${resultado.falhas.length} falhas).`);
      return html(res, views.paginaLoteOperacoes({ colunas: COLUNAS_LOTE, resultado }));
    }
    // ---- Lancar operacao direto no sistema (sem planilha) ----
    if (metodo === 'GET' && path === '/operacoes/nova') {
      const q = Object.fromEntries(url.searchParams.entries());
      return html(res, views.paginaLancarOperacao({ valores: { percentual: '2', situacao: 'pago', ...q }, ok: q.ok ? Number(q.ok) : null, opcoes: await opcoesOperacao() }));
    }
    if (metodo === 'POST' && path === '/operacoes') {
      const b = await lerBody(req);
      const r = lerFormOperacao(b);
      const reexibir = async (extra) => html(res, views.paginaLancarOperacao({ valores: b, opcoes: await opcoesOperacao(), ...extra }), 400);
      if (r.erro) return reexibir({ erro: r.erro });
      const d = r.dados;
      const { lead, parceiro } = await resolverClienteEParceiro(d);
      if (b.forcar !== 'sim' && await operacaoDuplicada(d, lead, parceiro)) return reexibir({ duplicado: true });
      const c = await cotacoes.criarLancamento({ ...d, lead_id: lead.id, parceiro_id: parceiro.id, token: token() });
      return redirect(res, linkOperacaoSeguinte(d, c.id));
    }
    let mOpEd = path.match(/^\/operacoes\/(\d+)\/editar$/);
    if (mOpEd) {
      const c = await cotacoes.obter(mOpEd[1]);
      if (!c || c.lancamento_manual !== 'sim') return html(res, views.paginaSimples('Não encontrada', 'Só operações lançadas no sistema podem ser editadas aqui. <a href="/cotacoes">Voltar</a>'), 404);
      const lead = c.lead_id ? await leads.obter(c.lead_id) : null;
      const parc = c.parceiro_vencedor ? await parceiros.obter(c.parceiro_vencedor) : null;
      if (metodo === 'GET') {
        const o = separaLocal(c.origem), de = separaLocal(c.destino);
        const sit = c.situacao_historica === 'cancelada' ? 'cancelada' : c.recebido_em ? 'pago' : (c.situacao_historica === 'Falta de pagamento' ? 'falta_pagamento' : 'a_receber');
        const valores = {
          data: diaIso(c.data_coleta), cliente: lead?.empresa || '', comercial: c.comercial, parceiro: parc?.nome || '',
          origem: o.cidade, uf_origem: o.uf, destino: de.cidade, uf_destino: de.uf, servico: c.produto || '', veiculo: c.tipo_veiculo || '',
          valor_frete: c.valor_fechado ?? '', percentual: String(Number((Number(c.percentual_faturamento ?? 0.02) * 100).toFixed(4))),
          profit_stractton: c.comissao_variavel ?? 0, profit_parceiro: c.bonificacao ?? 0, situacao: sit, recebido_em: diaIso(c.recebido_em), observacoes: c.observacoes || '',
        };
        return html(res, views.paginaLancarOperacao({ valores, edicao: c.id, opcoes: await opcoesOperacao() }));
      }
      if (metodo === 'POST') {
        const b = await lerBody(req);
        const r = lerFormOperacao(b);
        const reexibir = async (extra) => html(res, views.paginaLancarOperacao({ valores: b, edicao: c.id, opcoes: await opcoesOperacao(), ...extra }), 400);
        if (r.erro) return reexibir({ erro: r.erro });
        const { lead: l2, parceiro: p2 } = await resolverClienteEParceiro(r.dados);
        if (b.forcar !== 'sim' && await operacaoDuplicada(r.dados, l2, p2, c.id)) return reexibir({ duplicado: true });
        await cotacoes.atualizarLancamento(c.id, { ...r.dados, lead_id: l2.id, parceiro_id: p2.id });
        return redirect(res, `/cotacoes/${c.id}?editada=1`);
      }
    }

    // ---- Editar os dados da cotacao (INTERNO) ----
    let mEdit = path.match(/^\/cotacoes\/(\d+)\/editar$/);
    if (metodo === 'POST' && mEdit) {
      const c = await cotacoes.obter(mEdit[1]);
      if (!c) return html(res, views.paginaSimples('Não encontrada', 'Cotação não encontrada. <a href="/cotacoes">Voltar</a>'), 404);
      const b = await lerBody(req);
      const voltar = `<a href="/cotacoes/${c.id}">Voltar</a>`;
      const origem = textoCurto(b.origem, 150), destino = textoCurto(b.destino, 150);
      if (!origem || !destino) return html(res, views.paginaSimples('Erro', `Origem e destino são obrigatórios. ${voltar}`), 400);
      if (!negocio.COMERCIAIS.includes(b.comercial)) return html(res, views.paginaSimples('Erro', `Selecione um comercial válido. ${voltar}`), 400);
      const peso = Number(String(b.peso_kg ?? '').replace(',', '.') || 0), valorMerc = Number(String(b.valor_mercadoria ?? '').replace(',', '.') || 0);
      if (!Number.isFinite(peso) || peso < 0 || !Number.isFinite(valorMerc) || valorMerc < 0) return html(res, views.paginaSimples('Erro', `Peso e valor da mercadoria devem ser números positivos. ${voltar}`), 400);
      const dataOk = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? v : null);
      const prazo = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(b.prazo_resposta || '')) ? parsePrazo(b.prazo_resposta) : c.prazo_resposta;
      await cotacoes.atualizarDados(c.id, {
        origem, destino, produto: textoCurto(b.produto, 150), tipo_veiculo: textoCurto(b.tipo_veiculo, 80), comercial: b.comercial,
        peso_kg: peso, volume: textoCurto(b.volume, 100), valor_mercadoria: valorMerc,
        data_coleta: dataOk(b.data_coleta), data_entrega: dataOk(b.data_entrega), prazo_resposta: prazo,
        observacoes: String(b.observacoes || '').slice(0, 2000), produto_quimico: b.produto_quimico === 'sim',
      });
      return redirect(res, `/cotacoes/${c.id}?editada=1`);
    }

    // ---- Marcar / desmarcar "produto quimico" numa cotacao existente (INTERNO) ----
    let mQuim = path.match(/^\/cotacoes\/(\d+)\/quimico$/);
    if (metodo === 'POST' && mQuim) {
      const c = await cotacoes.obter(mQuim[1]);
      if (!c) return html(res, views.paginaSimples('Não encontrada', 'Cotação não encontrada. <a href="/cotacoes">Voltar</a>'), 404);
      const b = await lerBody(req);
      await cotacoes.definirQuimico(c.id, b.produto_quimico === 'sim');
      return redirect(res, `/cotacoes/${c.id}`);
    }

    // ---- Relatorio da cotacao (SEM bloco financeiro) ----
    let mRel = path.match(/^\/cotacoes\/(\d+)\/relatorio$/);
    if (metodo === 'GET' && mRel) {
      let c = await cotacoes.obter(mRel[1]);
      if (!c) return html(res, views.paginaSimples('Não encontrada', 'Cotação não encontrada.'), 404);
      c = await negocio.fecharSeVencido(c);
      const convs = await convites.porCotacao(c.id);
      const convComNome = [];
      for (const v of convs) {
        const p = await parceiros.obter(v.parceiro_id);
        convComNome.push({ ...v, nome: p?.nome || '?' });
      }
      const status = negocio.statusDe(c, convs);
      const vencedorNome = c.parceiro_vencedor ? (await parceiros.obter(c.parceiro_vencedor))?.nome : null;
      return html(res, views.paginaRelatorio(c, convComNome, { status, vencedorNome }));
    }

    // ---- Reenviar notificacao de resultado aos parceiros (cotacao fechada) ----
    let mRenotif = path.match(/^\/cotacoes\/(\d+)\/notificar$/);
    if (metodo === 'POST' && mRenotif) {
      const c = await cotacoes.obter(mRenotif[1]);
      if (!c || !c.fechado_em || c.registro_historico === 'sim') {
        return html(res, views.paginaSimples('Erro', 'Notificações não são enviadas para registros históricos. <a href="/cotacoes">Voltar</a>'), 409);
      }
      await notificarResultado(req, c);
      return redirect(res, `/cotacoes/${mRenotif[1]}?renotificado=1`);
    }

    // ---- Pagina do vencedor: preencher dados do veiculo (EXTERNO, via token) ----
    let mVeicGet = path.match(/^\/veiculo\/([a-f0-9]+)$/i);
    if (metodo === 'GET' && mVeicGet) {
      const convite = await convites.porToken(mVeicGet[1]);
      if (!convite) return html(res, views.paginaSimples('Link inválido', 'Este link não existe.', true), 404);
      let c = await cotacoes.obter(convite.cotacao_id);
      if (c?.registro_historico === 'sim') return html(res, views.paginaSimples('Indisponível', 'Este registro histórico não possui acompanhamento pelo link do parceiro.', true), 403);
      c = await negocio.fecharSeVencido(c);
      // so o vencedor pode preencher
      if (c.registro_historico === 'sim' || !c.fechado_em || c.parceiro_vencedor !== convite.parceiro_id) {
        return html(res, views.paginaSimples('Indisponível', 'Esta cotação ainda não foi fechada com você, ou não está mais disponível.', true), 403);
      }
      const p = await parceiros.obter(convite.parceiro_id);
      let aviso = null;
      if (url.searchParams.get('veiculo_ok')) aviso = '✅ Dados do veículo registrados! Agora você pode atualizar o andamento da viagem abaixo.';
      else if (url.searchParams.get('doc_ok')) aviso = '✅ Documentos enviados com sucesso. Obrigado!';
      else if (url.searchParams.get('andamento_ok')) aviso = '✅ Andamento da viagem atualizado. Obrigado!';
      return html(res, views.paginaVeiculo(c, { nome: p?.nome || '', token: convite.token, aviso, anexoAtivo: storage.storageConfigurado() }));
    }
    // ---- Salvar dados do veiculo (POST, EXTERNO) ----
    if (metodo === 'POST' && mVeicGet) {
      const convite = await convites.porToken(mVeicGet[1]);
      if (!convite) return html(res, views.paginaSimples('Link inválido', 'Este link não existe.', true), 404);
      let c = await cotacoes.obter(convite.cotacao_id);
      if (c.registro_historico === 'sim' || !c.fechado_em || c.parceiro_vencedor !== convite.parceiro_id) {
        return html(res, views.paginaSimples('Indisponível', 'Esta cotação não está disponível para preenchimento.', true), 403);
      }
      const voltar = ' <a href="/veiculo/' + convite.token + '">Voltar</a>';
      let body = {}, arquivos = {};
      try {
        const parsed = await lerMultipart(req, 17); // ate 2 documentos de 8 MB
        body = parsed.campos; arquivos = parsed.arquivos;
      } catch (e) {
        return html(res, views.paginaSimples('Erro', 'Falha no envio: ' + e.message + voltar, true), 400);
      }
      if (!String(body.placa || '').trim()) {
        return html(res, views.paginaSimples('Erro', 'Informe ao menos a placa do veículo.' + voltar, true), 400);
      }
      // Produto quimico: CNH e MOPP sao pedidos junto com os dados do veiculo
      const docs = {};
      if (c.produto_quimico === 'sim' && storage.storageConfigurado()) {
        for (const tipoDoc of ['cnh', 'mopp']) {
          const arq = arquivos[tipoDoc];
          if (!arq && !(tipoDoc === 'cnh' ? c.cnh_url : c.mopp_url)) {
            return html(res, views.paginaSimples('Documento faltando', `Anexe ${tipoDoc === 'cnh' ? 'a CNH do motorista' : 'o curso MOPP'} para continuar.` + voltar, true), 400);
          }
          if (arq) {
            if (storage.extDeTipo(arq.contentType) === 'bin') {
              return html(res, views.paginaSimples('Arquivo não aceito', 'Envie foto (JPG, PNG, WEBP) ou PDF.' + voltar, true), 400);
            }
            if (arq.buffer.length > 8 * 1024 * 1024) {
              return html(res, views.paginaSimples('Arquivo muito grande', 'Cada arquivo pode ter no máximo 8 MB.' + voltar, true), 400);
            }
            docs[tipoDoc] = arq;
          }
        }
        try {
          for (const [tipoDoc, arq] of Object.entries(docs)) {
            // nome aleatorio: bucket publico + documento pessoal
            const nome = `cotacao-${c.id}/${tipoDoc}-${randomBytes(12).toString('hex')}.${storage.extDeTipo(arq.contentType)}`;
            const urlDoc = await storage.enviarArquivo(nome, arq.buffer, arq.contentType);
            await cotacoes.salvarDocumento(c.id, tipoDoc, urlDoc);
          }
        } catch (e) {
          console.error('[STORAGE] Falha no upload dos documentos:', e.message);
          return html(res, views.paginaSimples('Erro no anexo', 'Não foi possível enviar os documentos: ' + e.message + voltar, true), 500);
        }
      }
      await cotacoes.salvarVeiculo(c.id, { placa: String(body.placa).trim(), motorista: String(body.motorista || '').trim() });
      return redirect(res, `/veiculo/${convite.token}?veiculo_ok=1`);
    }

    // ---- Atualizar andamento da viagem: coleta/entrega + anexo (POST, EXTERNO, multipart) ----
    let mAndamento = path.match(/^\/veiculo\/([a-f0-9]+)\/andamento$/i);
    if (metodo === 'POST' && mAndamento) {
      const convite = await convites.porToken(mAndamento[1]);
      if (!convite) return html(res, views.paginaSimples('Link inválido', 'Este link não existe.', true), 404);
      let c = await cotacoes.obter(convite.cotacao_id);
      if (c.registro_historico === 'sim' || !c.fechado_em || c.parceiro_vencedor !== convite.parceiro_id) {
        return html(res, views.paginaSimples('Indisponível', 'Esta cotação não está disponível.', true), 403);
      }
      let campos = {}, arquivo = null;
      try {
        const parsed = await lerMultipart(req);
        campos = parsed.campos; arquivo = parsed.arquivo;
      } catch (e) {
        return html(res, views.paginaSimples('Erro', 'Falha no envio: ' + e.message + ' <a href="/veiculo/' + convite.token + '">Voltar</a>', true), 400);
      }
      // upload do comprovante (se houver arquivo e storage configurado)
      let comprovanteUrl;
      if (arquivo && storage.storageConfigurado()) {
        try {
          const ext = storage.extDeTipo(arquivo.contentType);
          const nome = `cotacao-${c.id}/comprovante-${Date.now()}.${ext}`;
          comprovanteUrl = await storage.enviarArquivo(nome, arquivo.buffer, arquivo.contentType);
        } catch (e) {
          console.error('[STORAGE] Falha no upload:', e.message);
          return html(res, views.paginaSimples('Erro no anexo', 'Não foi possível enviar o anexo: ' + e.message + ' <a href="/veiculo/' + convite.token + '">Voltar</a>', true), 500);
        }
      } else if (arquivo && !storage.storageConfigurado()) {
        return html(res, views.paginaSimples('Anexo indisponível', 'O envio de anexos ainda não está configurado. <a href="/veiculo/' + convite.token + '">Voltar</a>', true), 400);
      }
      await cotacoes.salvarAndamento(c.id, {
        coletado: campos.coletado === 'sim' ? 'sim' : (campos.coletado === 'nao' ? 'nao' : undefined),
        entregue: campos.entregue === 'sim' ? 'sim' : (campos.entregue === 'nao' ? 'nao' : undefined),
        comprovante_url: comprovanteUrl,
      });
      return redirect(res, `/veiculo/${convite.token}?andamento_ok=1`);
    }

    // ---- Documentos do motorista (CNH / curso MOPP) - produto quimico (POST, EXTERNO, multipart) ----
    let mDocs = path.match(/^\/veiculo\/([a-f0-9]+)\/documentos$/i);
    if (metodo === 'POST' && mDocs) {
      const convite = await convites.porToken(mDocs[1]);
      if (!convite) return html(res, views.paginaSimples('Link inválido', 'Este link não existe.', true), 404);
      const c = await cotacoes.obter(convite.cotacao_id);
      if (c.registro_historico === 'sim' || !c.fechado_em || c.parceiro_vencedor !== convite.parceiro_id || c.produto_quimico !== 'sim') {
        return html(res, views.paginaSimples('Indisponível', 'Esta cotação não está disponível.', true), 403);
      }
      const voltar = ' <a href="/veiculo/' + convite.token + '">Voltar</a>';
      let arquivos = {};
      try {
        const parsed = await lerMultipart(req, 17); // ate 2 documentos de 8 MB
        arquivos = parsed.arquivos;
      } catch (e) {
        return html(res, views.paginaSimples('Erro', 'Falha no envio: ' + e.message + voltar, true), 400);
      }
      const docs = ['cnh', 'mopp'].filter((t) => arquivos[t]);
      if (docs.length === 0) return html(res, views.paginaSimples('Erro', 'Selecione ao menos um arquivo para enviar.' + voltar, true), 400);
      if (!storage.storageConfigurado()) {
        return html(res, views.paginaSimples('Anexo indisponível', 'O envio de anexos ainda não está configurado.' + voltar, true), 400);
      }
      for (const t of docs) {
        if (storage.extDeTipo(arquivos[t].contentType) === 'bin') {
          return html(res, views.paginaSimples('Arquivo não aceito', 'Envie foto (JPG, PNG, WEBP) ou PDF.' + voltar, true), 400);
        }
        if (arquivos[t].buffer.length > 8 * 1024 * 1024) {
          return html(res, views.paginaSimples('Arquivo muito grande', 'Cada arquivo pode ter no máximo 8 MB.' + voltar, true), 400);
        }
      }
      try {
        for (const t of docs) {
          // nome aleatorio: o bucket e publico e o documento e pessoal (link nao pode ser adivinhado)
          const nome = `cotacao-${c.id}/${t}-${randomBytes(12).toString('hex')}.${storage.extDeTipo(arquivos[t].contentType)}`;
          const urlDoc = await storage.enviarArquivo(nome, arquivos[t].buffer, arquivos[t].contentType);
          await cotacoes.salvarDocumento(c.id, t, urlDoc);
        }
      } catch (e) {
        console.error('[STORAGE] Falha no upload do documento:', e.message);
        return html(res, views.paginaSimples('Erro no anexo', 'Não foi possível enviar o anexo: ' + e.message + voltar, true), 500);
      }
      return redirect(res, `/veiculo/${convite.token}?doc_ok=1`);
    }

    // ---- Pagina de resposta do parceiro (GET) ----
    // IMPORTANTE: parceiro NAO ve faturamento/comissao/vencedor.
    m = path.match(/^\/responder\/([a-f0-9]+)$/i);
    if (metodo === 'GET' && m) {
      const convite = await convites.porToken(m[1]);
      if (!convite) return html(res, views.paginaSimples('Link inválido', 'Este link de cotação não existe.', true), 404);
      const c = await cotacoes.obter(convite.cotacao_id);
      const p = await parceiros.obter(convite.parceiro_id);
      return html(res, views.paginaRespostaParceiro(c, { ...convite, nome: p?.nome || '' }, negocio.expirada(c)));
    }

    // ---- Registrar resposta (POST) -- BLOQUEIA apos o prazo ----
    if (metodo === 'POST' && m) {
      const convite = await convites.porToken(m[1]);
      if (!convite) return html(res, views.paginaSimples('Link inválido', 'Este link de cotação não existe.', true), 404);
      const c = await cotacoes.obter(convite.cotacao_id);

      if (negocio.expirada(c)) {
        return html(res, views.paginaSimples('Prazo encerrado', '⏰ O prazo para responder esta cotação já foi encerrado. Nenhuma resposta foi registrada.', true), 403);
      }
      if (convite.respondido_em) {
        return html(res, views.paginaSimples('Já respondido', 'Você já enviou uma proposta para esta cotação.', true));
      }

      const body = await lerBody(req);
      await convites.registrarResposta(m[1], {
        valor_cotado: Number(body.valor_cotado),
        prazo_entrega: body.prazo_entrega,
        comentario: body.comentario,
      });
      return html(res, views.paginaSimples('Proposta enviada', '✅ Sua proposta foi registrada com sucesso. Obrigado!', true));
    }

    return html(res, views.paginaSimples('404', 'Página não encontrada.', true), 404);
  } catch (err) {
    console.error('Erro:', err);
    return html(res, views.paginaSimples('Erro', 'Ocorreu um erro interno. Aguarde alguns instantes e tente novamente. Se continuar, peça ao administrador para verificar os Logs do Render.', true), 500);
  }
}

// ---- Inicializacao ----
// Prepara o banco (tabelas, migracoes e 1o ADM). Pode falhar se o banco estiver fora do ar.
async function prepararBanco() {
  await inicializarBanco();

  // Cria/garante o primeiro ADM a partir das variaveis de ambiente.
  // ADMIN_EMAIL + ADMIN_SENHA (defina no Render). Se o usuario ja existe, nao duplica.
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminSenha = process.env.ADMIN_SENHA;
  if (adminEmail && adminSenha) {
    const existente = await usuarios.porEmail(adminEmail);
    if (!existente) {
      await usuarios.criar(process.env.ADMIN_NOME || 'Administrador', adminEmail, auth.hashSenha(adminSenha), 'adm');
      console.log(`[AUTH] Administrador inicial criado: ${adminEmail}`);
    }
  } else if ((await usuarios.contar()) === 0) {
    console.warn('[AUTH] Nenhum usuario e nenhuma variavel ADMIN_EMAIL/ADMIN_SENHA definida. Defina-as para criar o primeiro acesso.');
  }
}

// Tenta preparar o banco ate conseguir (a cada ESPERA_MS). Nunca derruba o processo:
// enquanto o banco estiver indisponivel o site responde 503 com uma mensagem clara.
async function prepararBancoComTentativas() {
  const ESPERA_MS = Number(process.env.DB_RETRY_MS || 10000);
  for (let tentativa = 1; ; tentativa++) {
    try {
      await prepararBanco();
      bancoPronto = true;
      console.log(`[DB] Banco pronto${tentativa > 1 ? ` (apos ${tentativa} tentativas)` : ''}.`);
      return;
    } catch (e) {
      bancoPronto = false;
      console.error(`[DB] Banco indisponivel (tentativa ${tentativa}): ${e.message}`);
      if (/tenant(?: or|\/) user.*not found|paused/i.test(e.message)) {
        console.error('[DB] DICA: confira se o projeto Supabase esta ativo e atualize DATABASE_URL no Render com a URI atual do Transaction pooler (porta 6543).');
      }
      await new Promise((r) => setTimeout(r, ESPERA_MS));
    }
  }
}

// Rede de seguranca: um erro inesperado e registrado em vez de derrubar o servico inteiro.
process.on('unhandledRejection', (e) => console.error('[ERRO] Promessa rejeitada sem tratamento:', e));
process.on('uncaughtException', (e) => console.error('[ERRO] Excecao nao tratada:', e));

function iniciar() {
  // O servidor HTTP sobe PRIMEIRO (o Render exige a porta aberta) e o banco e preparado em segundo plano.
  // Cada requisicao roda num contexto proprio (usuario/modulo nao se misturam entre pessoas).
  http.createServer((req, res) => {
    views.contexto.run({ usuario: null, modulo: 'cotacao' }, () => {
      handler(req, res).catch((e) => {
        console.error('[ERRO] Falha ao atender requisicao:', e);
        if (!res.headersSent) { res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }); }
        if (!res.writableEnded) res.end('Erro interno.');
      });
    });
  }).listen(PORT, () => {
    console.log(`\nServidor rodando em ${BASE_URL}`);
    console.log(`Modo de e-mail: ${mailMode.toUpperCase()}${mailMode === 'mock' ? ' (simulado — links aparecem no log)' : ''}\n`);
  });
  prepararBancoComTentativas().then(() => {
    // enquanto o app estiver acordado, roda as tarefas a cada 10 minutos (e logo ao subir)
    setTimeout(() => executarTarefas(null).catch(() => {}), 15000);
    setInterval(() => executarTarefas(null).catch(() => {}), 10 * 60 * 1000);
  });
}

iniciar();
