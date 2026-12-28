// Funcoes que geram as paginas HTML do sistema.
import { AsyncLocalStorage } from 'node:async_hooks';
import { ETAPAS, nomeEtapa, ORIGENS, TIPOS_CONTATO, statusFollowUp } from './leads.js';
import { pendenciasDe } from './negocio.js';

// Escapa texto digitado por usuarios antes de colocar no HTML (evita injecao de HTML/script).
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// Logo oficial da Stractton Group (imagem servida de /static/logo.png).
function logoSvg() {
  return `<img src="/static/logo.png" alt="Stractton Group" height="46" style="display:block;border-radius:6px;" />`;
}

// Contexto POR REQUISICAO (usuario logado + modulo atual). Usa AsyncLocalStorage para que
// requisicoes simultaneas nao misturem o usuario/menu de pessoas diferentes.
export const contexto = new AsyncLocalStorage();
export function definirUsuarioAtual(u) { const s = contexto.getStore(); if (s) s.usuario = u; }
export function definirModulo(m) { const s = contexto.getStore(); if (s) s.modulo = m; }
export function definirCaminho(p) { const s = contexto.getStore(); if (s) s.caminho = p; }
export function definirSolicitacoesNovas(n) { const s = contexto.getStore(); if (s) s.solicitacoesNovas = Number(n) || 0; }

// externo=true -> pagina vista pelo PARCEIRO (sem menu interno de navegacao).
function layout(title, body, externo = false) {
  const ctx = contexto.getStore() || {};
  const _usuarioAtual = ctx.usuario || null;
  const modulo = ctx.modulo || 'cotacao';
  const caminho = ctx.caminho || '';

  // Item do menu lateral; "ativo" quando a pagina atual casa com a expressao.
  const item = (href, icone, texto, re) => {
    const rotulo = String(texto).replace(/<[^>]*>/g, '').trim();
    return `<a href="${href}" class="${re.test(caminho) ? 'ativo' : ''}" title="${esc(rotulo)}" aria-label="${esc(rotulo)}"><span class="ico">${icone}</span><span class="nav-text">${texto}</span></a>`;
  };
  const menuModulo = modulo === 'leads'
    ? item('/leads/painel', '📈', 'Painel', /^\/leads\/painel$/)
      + item('/leads', '🎯', 'Leads', /^\/leads(\/\d+.*)?$/)
      + item('/leads/novo', '➕', 'Novo lead', /^\/leads\/novo$/)
    : item('/', '📊', 'Dashboard', /^\/$/)
      + item('/cotacoes', '📋', 'Cotações', /^\/cotacoes(\/\d+.*)?$/)
      + item('/cotacoes/nova', '➕', 'Nova cotação', /^\/cotacoes\/nova$/)
      + item('/solicitacoes', '📨', `Solicitações${ctx.solicitacoesNovas ? ` <span class="badge-menu">${ctx.solicitacoesNovas}</span>` : ''}`, /^\/solicitacoes/)
      + item('/financeiro', '💳', 'Financeiro', /^\/financeiro(\/(contas|indicadores))?$/)
      + item('/parceiros', '🤝', 'Parceiros', /^\/parceiros/);
  const ehAdm = _usuarioAtual && _usuarioAtual.perfil === 'adm';
  const inicial = String(_usuarioAtual?.nome || '?').trim().charAt(0).toUpperCase() || '?';
  const opcoesAdministracao = ehAdm
    ? `<div class="rodape-titulo">Administração</div>${item('/usuarios', '👥', 'Usuários', /^\/usuarios/)}${item('/admin/importar', '📥', 'Importar histórico', /^\/admin\/importar/)}${item('/admin/dados', '🧹', 'Limpar dados', /^\/admin\/dados/)}` : '';
  const acoesConta = _usuarioAtual
    ? `<div class="rodape-acoes"><a href="/minha-senha" class="${/^\/minha-senha/.test(caminho) ? 'ativo' : ''}" title="Minha senha"><span class="acao-ico">🔑</span><span class="acao-text">Minha senha</span></a><a href="/logout" title="Sair"><span class="acao-ico">🚪</span><span class="acao-text">Sair</span></a></div>` : '';
  const rodapeLateral = _usuarioAtual ? `
        <button type="button" class="usuario" onclick="toggleUserOptions(this)" aria-expanded="false" aria-controls="opcoes-usuario" title="Abrir opções de ${esc(_usuarioAtual.nome)}">
          <div class="avatar">${esc(inicial)}</div><div class="u-txt"><strong>${esc(_usuarioAtual.nome)}</strong><span>${ehAdm ? 'Administrador' : 'Comercial'}</span></div><span class="usuario-seta" aria-hidden="true"></span>
        </button>
        <div class="user-options" id="opcoes-usuario">${opcoesAdministracao}${acoesConta}</div>` : '';

  return `<!DOCTYPE html>
<html lang="pt-br">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="theme-color" content="#111317" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-title" content="Stractton Cotações" />
  <link rel="manifest" href="/manifest.webmanifest" />
  <link rel="apple-touch-icon" href="/static/logo.png" />
  <link rel="icon" href="/static/logo.png" />
  <title>${esc(title)}</title>
  <style>
    :root {
      --ouro:#d4af37; --ouro-claro:#f0d87a; --preto:#111317; --grafite:#1c1f26;
      --cinza:#64748b; --borda:#e2e8f0; --bg:#f6f7f9;
    }
    * { box-sizing: border-box; }
    html { -webkit-text-size-adjust: 100%; }
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; margin:0; background:var(--bg); color:#0f172a; }
    header {
      background: linear-gradient(135deg, var(--preto) 0%, var(--grafite) 100%);
      color:#fff; padding:14px 20px; display:flex; align-items:center; gap:14px; flex-wrap:wrap;
      border-bottom:3px solid var(--ouro);
      padding-left: max(20px, env(safe-area-inset-left));
      padding-right: max(20px, env(safe-area-inset-right));
    }
    header .marca { display:flex; align-items:center; gap:12px; margin-right:12px; }
    header .marca .nome { line-height:1.05; }
    header .marca .nome b { font-size:18px; color:var(--ouro-claro); letter-spacing:.5px; }
    header .marca .nome span { display:block; font-size:10px; letter-spacing:4px; color:#cbd5e1; }
    header nav { display:flex; gap:4px; flex-wrap:wrap; }
    header a { color:#d8dce3; text-decoration:none; font-size:15px; padding:8px 12px; border-radius:6px; }
    header a:hover, header a:active { color:#fff; background:rgba(212,175,55,.15); }
    /* largura ampla (quase tela inteira), com um respiro nas laterais */
    .container { max-width:1400px; margin:20px auto; padding:0 24px; }
    h1 { font-size:22px; } h2 { font-size:18px; }
    .card { background:#fff; border:1px solid var(--borda); border-radius:10px; padding:20px; margin-bottom:20px; }
    label { display:block; font-size:13px; font-weight:600; margin:12px 0 4px; }
    input, select, textarea { width:100%; padding:11px 12px; border:1px solid var(--borda); border-radius:8px; font-size:16px; }
    textarea { min-height:70px; resize:vertical; }
    .row { display:flex; gap:16px; flex-wrap:wrap; }
    .row > div { flex:1; min-width:180px; }
    button, .btn { background:var(--preto); color:var(--ouro-claro); border:1px solid var(--ouro); padding:11px 18px; border-radius:8px; font-size:15px; font-weight:700; cursor:pointer; text-decoration:none; display:inline-block; }
    button:hover, .btn:hover { background:var(--grafite); }
    /* tabelas rolam horizontalmente no celular sem quebrar o layout */
    .tabela-wrap { width:100%; overflow-x:auto; -webkit-overflow-scrolling:touch; }
    table { width:100%; border-collapse:collapse; font-size:14px; }
    th, td { text-align:left; padding:10px; border-bottom:1px solid var(--borda); }
    th { color:var(--cinza); font-size:12px; text-transform:uppercase; }
    .tag { display:inline-block; padding:2px 10px; border-radius:999px; font-size:12px; font-weight:600; }
    .tag.aberta { background:#dbeafe; color:#1e40af; }
    .tag.em_andamento { background:#fef3c7; color:#92400e; }
    .tag.fechada { background:#dcfce7; color:#166534; }
    .tag.encerrada_sem_proposta, .tag.cancelada { background:#fee2e2; color:#991b1b; }
    .muted { color:var(--cinza); font-size:13px; }
    .check { display:flex; align-items:center; gap:8px; margin:6px 0; }
    .check input { width:auto; }
    .ok { background:#dcfce7; color:#166534; padding:14px; border-radius:8px; }
    .warn { background:#fef3c7; color:#92400e; padding:14px; border-radius:8px; }
    .big { font-size:20px; font-weight:700; }
    .badge-menu { display:inline-block; min-width:20px; padding:1px 7px; margin-left:6px; border-radius:999px; background:#ef4444; color:#fff; font-size:12px; font-weight:700; text-align:center; }
    .fin-abas { display:flex; flex-wrap:wrap; align-items:flex-end; justify-content:space-between; gap:8px 16px; border-bottom:2px solid var(--borda); margin:4px 0 20px; }
    .fin-abas .abas { display:flex; flex-wrap:wrap; gap:4px; }
    .fin-aba { padding:10px 18px; font-weight:700; font-size:14px; color:var(--cinza); text-decoration:none; border-bottom:3px solid transparent; margin-bottom:-2px; }
    .fin-aba:hover { color:var(--preto); }
    .fin-aba.ativa { color:var(--preto); border-bottom-color:var(--ouro); }
    .fin-acoes { display:flex; flex-wrap:wrap; align-items:center; gap:8px; padding-bottom:8px; }
    .fin-acoes .rot { font-size:12px; font-weight:600; color:var(--cinza); text-transform:uppercase; letter-spacing:.03em; }
    .fin-acoes a { font-size:13px; font-weight:600; padding:6px 12px; border:1px solid var(--borda); border-radius:8px; background:#fff; color:#334155; text-decoration:none; }
    .fin-acoes a:hover { border-color:var(--ouro); color:var(--preto); }
    .fech-topo { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:12px; background:#faf8f2; border:1px solid var(--borda); border-radius:10px; padding:14px 16px; margin-bottom:16px; }
    .fech-topo strong { font-size:17px; }
    .fech-rot { display:block; font-size:11px; font-weight:600; color:var(--cinza); text-transform:uppercase; letter-spacing:.03em; margin-bottom:3px; }
    .fech-grid { display:grid; grid-template-columns:1fr auto 1fr auto 1fr; gap:10px 8px; align-items:stretch; }
    .fech-item { min-width:0; border:1px solid var(--borda); border-radius:10px; padding:12px 14px; background:#fff; }
    .fech-item .fech-val { font-size:18px; font-weight:700; }
    .fech-item.sec { background:#faf8f2; }
    .fech-item.sec .fech-val { font-size:18px; font-weight:700; }
    .fech-item.destaque { border-top:3px solid var(--ouro); }
    .fech-item.destaque .fech-val { font-size:22px; font-weight:800; }
    .fech-item.liquido { border-top:3px solid #22c55e; background:#f0fdf4; }
    .fech-item.liquido .fech-val { font-size:22px; font-weight:800; color:#166534; }
    .fech-sinal { display:flex; align-items:center; font-size:20px; font-weight:700; color:var(--cinza); }
    .fech-form { margin:18px 0 0; background:#f8fafc; border:1px solid var(--borda); border-radius:10px; padding:14px 16px; }
    .fech-form-titulo { font-size:13px; font-weight:700; margin-bottom:2px; }
    .fech-form-campos { display:flex; flex-wrap:wrap; gap:14px; align-items:flex-end; }
    .fech-form-campos > div { flex:1 1 180px; }
    .fech-form-campos .fech-btn { flex:0 0 auto; }
    @media (max-width:700px) { .fech-grid { grid-template-columns:1fr; } .fech-sinal { display:none; } .fech-form-campos .fech-btn { flex:1 1 100%; } .fech-form-campos .fech-btn button { width:100%; } }
    .kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:14px; }
    .kpi { background:#fff; border:1px solid var(--borda); border-radius:10px; padding:16px; }
    .kpi .n { font-size:26px; font-weight:800; }
    .kpi .l { font-size:12px; color:var(--cinza); text-transform:uppercase; letter-spacing:.03em; }
    .kpi.azul { border-top:3px solid #3b82f6; }
    .kpi.amar { border-top:3px solid #f59e0b; }
    .kpi.verd { border-top:3px solid #22c55e; }
    .kpi.roxo { border-top:3px solid var(--ouro); }
    a { color:#b8860b; }
    footer { text-align:center; color:var(--cinza); font-size:12px; padding:24px; }
    /* seletor de modulos (Cotacao | Leads) */
    .modulos { display:flex; gap:4px; background:rgba(255,255,255,.07); padding:4px; border-radius:10px; }
    .modulos a { flex:1; text-align:center; color:#d8dce3; text-decoration:none; font-weight:700; font-size:14px; padding:8px 6px; border-radius:7px; }
    .modulos a:hover { background:rgba(212,175,55,.15); color:#fff; }
    .modulos a.ativo { background:var(--ouro); color:#111317; }

    /* ===== MENU LATERAL (esquerda) ===== */
    .app { display:flex; min-height:100vh; }
    .sidebar { width:248px; flex:0 0 248px; position:sticky; top:0; height:100vh; overflow-y:auto;
      display:flex; flex-direction:column; color:#fff; border-right:3px solid var(--ouro);
      background:linear-gradient(180deg, var(--preto) 0%, var(--grafite) 100%); }
    .sidebar { scrollbar-width:thin; scrollbar-color:rgba(212,175,55,.35) transparent; }
    .sidebar .marca { padding:14px 16px 8px; display:flex; justify-content:center; }
    .sidebar .marca img { height:56px !important; }
    .sidebar .modulos { margin:4px 12px 12px; }
    .sidebar .modulos a { display:flex; align-items:center; justify-content:center; gap:6px; padding:8px 6px; white-space:nowrap; font-size:14px; }
    .sidebar .menu-titulo { padding:2px 22px 6px; font-size:11px; font-weight:700; letter-spacing:.12em; text-transform:uppercase; color:#8b94a5; }
    .sidebar nav { display:flex; flex-direction:column; gap:2px; padding:0 10px; }
    .sidebar a { display:flex; align-items:center; gap:10px; padding:9px 12px; border-radius:8px;
      color:#d8dce3; text-decoration:none; font-size:14.5px; }
    .sidebar nav a:hover, .sidebar .rodape a:hover { background:rgba(212,175,55,.15); color:#fff; }
    .sidebar nav a.ativo, .sidebar .rodape a.ativo { background:rgba(212,175,55,.22); color:var(--ouro-claro); font-weight:700; box-shadow:inset 3px 0 0 var(--ouro); }
    .sidebar .ico { width:22px; text-align:center; flex:0 0 22px; }
    .sidebar .rodape { margin-top:auto; padding:12px 10px 14px; border-top:1px solid rgba(255,255,255,.1); display:flex; flex-direction:column; gap:2px; }
    .sidebar .usuario { display:flex; align-items:center; gap:10px; padding:6px 8px 10px; color:#e5e7eb; }
    .sidebar .usuario .avatar { flex:0 0 36px; width:36px; height:36px; border-radius:50%; background:var(--ouro); color:#111317; font-weight:800; font-size:16px; display:flex; align-items:center; justify-content:center; }
    .sidebar .usuario .u-txt { min-width:0; display:flex; flex-direction:column; line-height:1.25; }
    .sidebar .usuario strong { font-size:14px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .sidebar .usuario .u-txt span { color:#9aa3b2; font-size:12px; }
    .sidebar .rodape-titulo { padding:6px 12px 2px; font-size:11px; font-weight:700; letter-spacing:.12em; text-transform:uppercase; color:#8b94a5; }
    .sidebar .rodape-acoes { display:flex; gap:6px; margin-top:8px; }
    .sidebar .rodape-acoes a { flex:1; justify-content:center; gap:6px; padding:8px 6px; font-size:13px; white-space:nowrap; border:1px solid rgba(255,255,255,.16); }
    .sidebar .rodape-acoes a:hover { border-color:var(--ouro); background:rgba(212,175,55,.15); color:#fff; }
    .sidebar .rodape-acoes a.ativo { border-color:var(--ouro); }
    .conteudo { flex:1; min-width:0; display:flex; flex-direction:column; }
    .conteudo .container { width:100%; flex:1; }
    .topbar, .overlay { display:none; }
    /* etapas do funil de leads */
    .tag.etapa-novo { background:#e0e7ff; color:#3730a3; }
    .tag.etapa-em_contato { background:#dbeafe; color:#1e40af; }
    .tag.etapa-proposta { background:#fef3c7; color:#92400e; }
    .tag.etapa-negociacao { background:#fde68a; color:#78350f; }
    .tag.etapa-ganho { background:#dcfce7; color:#166534; }
    .tag.etapa-perdido { background:#fee2e2; color:#991b1b; }
    .atrasado { color:#b91c1c; font-weight:700; }
    .historico { list-style:none; padding:0; margin:0; }
    .historico li { border-left:3px solid var(--ouro); padding:6px 0 6px 12px; margin-bottom:10px; }
    /* Celular/tablet estreito: o menu lateral vira uma gaveta aberta pelo botao de menu */
    @media (max-width: 860px) {
      .app { display:block; }
      .sidebar { position:fixed; left:0; top:0; z-index:50; width:272px; max-width:85vw;
        transform:translateX(-100%); transition:transform .22s ease; }
      .sidebar.aberto { transform:none; }
      .sidebar.aberto + .overlay { display:block; position:fixed; inset:0; z-index:45; background:rgba(0,0,0,.5); }
      .topbar { display:flex; align-items:center; gap:12px; position:sticky; top:0; z-index:40;
        padding:8px 14px; border-bottom:3px solid var(--ouro);
        background:linear-gradient(135deg, var(--preto) 0%, var(--grafite) 100%); }
      .topbar img { height:38px !important; }
      .topbar .menu-btn { width:auto !important; padding:8px 14px; font-size:20px; line-height:1; }
    }
    /* na impressao, esconde elementos de navegacao/botoes */
    @media print {
      header, footer, .sidebar, .topbar, .overlay, .no-print { display:none !important; }
      .app { display:block; }
      .card { break-inside: avoid; border:1px solid #ccc; }
      body { background:#fff; }
    }
    /* campo de senha com botao "olhinho" */
    .senha-wrap { position:relative; }
    .senha-wrap input { padding-right:46px; }
    .senha-wrap .olho { position:absolute; right:6px; top:50%; transform:translateY(-50%);
      background:transparent; border:none; padding:6px 8px; font-size:18px; cursor:pointer; line-height:1; color:inherit; }
    .senha-wrap .olho:hover { background:transparent; }

    /* ===== Responsivo para CELULAR ===== */
    @media (max-width: 640px) {
      header { padding:12px 16px; gap:10px; }
      header .marca img { height:38px !important; }
      header nav { width:100%; gap:2px; }
      header nav a { flex:1 1 auto; text-align:center; font-size:14px; padding:10px 6px; background:rgba(255,255,255,.06); }
      .container { padding:0 12px; margin:14px auto; }
      /* quando sobra um card sozinho na ultima linha, ele ocupa a linha toda */
      .kpis > .kpi:last-child:nth-child(odd) { grid-column: 1 / -1; }
      .card { padding:16px; border-radius:12px; }
      h1 { font-size:20px; }
      /* cada campo ocupa a linha inteira no celular */
      .row { gap:10px; }
      .row > div { flex:1 1 100%; min-width:0; }
      /* botoes ocupam a largura toda (mais faceis de tocar) */
      button, .btn { width:100%; padding:13px 18px; text-align:center; }
      /* acoes da tabela (reenviar/cancelar) empilhadas */
      table { font-size:13px; }
      th, td { padding:8px 6px; }
    }

    /* ===== IDENTIDADE VISUAL TECNOLÓGICA 2026 ===== */
    :root {
      --ouro:#cda94b; --ouro-claro:#f4dd98; --ouro-vivo:#e9c75f;
      --preto:#090c12; --grafite:#121722; --grafite-2:#1b2230;
      --texto:#111827; --cinza:#667085; --borda:rgba(15,23,42,.10);
      --bg:#f1f4f8; --painel:rgba(255,255,255,.92);
      --sombra:0 12px 32px rgba(15,23,42,.07); --sombra-forte:0 18px 48px rgba(8,12,20,.12);
    }
    html { scroll-behavior:smooth; }
    body { color:var(--texto); background:
      radial-gradient(circle at 82% 4%, rgba(205,169,75,.10), transparent 25rem),
      radial-gradient(circle at 5% 92%, rgba(71,101,152,.07), transparent 30rem), var(--bg); }
    body::before { content:""; position:fixed; inset:0; z-index:-1; pointer-events:none; opacity:.38;
      background-image:linear-gradient(rgba(15,23,42,.022) 1px,transparent 1px),linear-gradient(90deg,rgba(15,23,42,.022) 1px,transparent 1px);
      background-size:32px 32px; mask-image:linear-gradient(to bottom,black,transparent 80%); }
    a, button, input, select, textarea, .card, .kpi { transition:border-color .18s ease,box-shadow .18s ease,background .18s ease,color .18s ease,transform .18s ease; }
    .container { max-width:1520px; margin:0 auto; padding:30px 32px 42px; }
    h1 { margin:0 0 24px; font-size:28px; line-height:1.2; letter-spacing:-.035em; color:#0b1019; font-weight:800; }
    h1::after { content:""; display:block; width:52px; height:3px; margin-top:11px; border-radius:999px;
      background:linear-gradient(90deg,var(--ouro),var(--ouro-claro)); box-shadow:0 0 16px rgba(205,169,75,.38); }
    h2 { font-size:17px; letter-spacing:-.015em; color:#141b27; }
    .card { position:relative; background:var(--painel); border:1px solid rgba(15,23,42,.09); border-radius:16px;
      padding:22px; margin-bottom:20px; box-shadow:var(--sombra); backdrop-filter:blur(10px); }
    .card::before { content:""; position:absolute; left:18px; right:18px; top:0; height:1px;
      background:linear-gradient(90deg,transparent,rgba(205,169,75,.48),transparent); }
    .card > h2:first-child { margin-top:0; }
    label { color:#344054; font-size:12px; font-weight:700; letter-spacing:.015em; }
    input, select, textarea { min-height:44px; background:rgba(248,250,252,.9); color:#111827;
      border:1px solid #d7dde7; border-radius:10px; padding:10px 12px; font-size:15px; outline:none; }
    textarea { min-height:88px; }
    input:hover, select:hover, textarea:hover { border-color:#aeb7c5; background:#fff; }
    input:focus, select:focus, textarea:focus { background:#fff; border-color:var(--ouro);
      box-shadow:0 0 0 4px rgba(205,169,75,.14),0 8px 20px rgba(15,23,42,.05); }
    input[type="checkbox"], input[type="radio"] { min-height:0; accent-color:var(--ouro); }
    button, .btn { position:relative; overflow:hidden; border:1px solid rgba(205,169,75,.8); border-radius:10px;
      padding:10px 17px; color:var(--ouro-claro); background:linear-gradient(135deg,#0b0f17,#1b2230);
      box-shadow:0 7px 18px rgba(8,12,20,.14); font-size:14px; letter-spacing:.01em; }
    button:hover, .btn:hover { color:#fff2bf; background:linear-gradient(135deg,#171d28,#242d3d);
      border-color:var(--ouro-vivo); box-shadow:0 10px 24px rgba(8,12,20,.20),0 0 0 3px rgba(205,169,75,.09); transform:translateY(-1px); }
    button:active, .btn:active { transform:translateY(0); }
    button:disabled { opacity:.55; cursor:not-allowed; transform:none; }
    a { color:#9a7416; text-underline-offset:3px; }
    .muted { color:var(--cinza); }
    .ok, .warn { border-radius:12px; border:1px solid; padding:14px 16px; box-shadow:0 8px 24px rgba(15,23,42,.04); }
    .ok { background:#ecfdf3; color:#067647; border-color:#abefc6; }
    .warn { background:#fffaeb; color:#93370d; border-color:#fedf89; }
    .tabela-wrap { border:1px solid rgba(15,23,42,.08); border-radius:13px; background:rgba(255,255,255,.72); }
    .tabela-wrap table { width:max-content; min-width:100%; }
    table { border-collapse:separate; border-spacing:0; }
    td { max-width:340px; overflow-wrap:anywhere; }
    th { padding:12px 11px; color:#667085; font-size:10.5px; letter-spacing:.075em; background:#f7f8fa;
      border-bottom:1px solid #e5e9f0; white-space:nowrap; }
    th:first-child { border-top-left-radius:12px; } th:last-child { border-top-right-radius:12px; }
    td { padding:12px 11px; border-bottom:1px solid #edf0f4; vertical-align:middle; }
    tbody tr:last-child td { border-bottom:0; }
    tbody tr:hover td { background:rgba(244,221,152,.10); }
    .tag { padding:4px 9px; border:1px solid transparent; font-size:11px; letter-spacing:.01em; }
    .tag.aberta { background:#eff6ff; color:#175cd3; border-color:#b2ddff; }
    .tag.em_andamento { background:#fffaeb; color:#b54708; border-color:#fedf89; }
    .tag.fechada { background:#ecfdf3; color:#067647; border-color:#abefc6; }
    .tag.encerrada_sem_proposta, .tag.cancelada { background:#fef3f2; color:#b42318; border-color:#fecdca; }
    .kpis { gap:16px; }
    .kpi { position:relative; overflow:hidden; min-height:112px; padding:18px 19px; border:1px solid rgba(15,23,42,.08);
      border-radius:15px; background:linear-gradient(145deg,rgba(255,255,255,.98),rgba(248,250,252,.88)); box-shadow:var(--sombra); }
    .kpi::after { content:""; position:absolute; right:-28px; top:-32px; width:100px; height:100px; border-radius:50%;
      background:radial-gradient(circle,rgba(205,169,75,.16),transparent 68%); }
    .kpi:hover { transform:translateY(-2px); box-shadow:var(--sombra-forte); }
    .kpi .n { position:relative; z-index:1; font-size:28px; letter-spacing:-.04em; color:#101828; }
    .kpi .l { position:relative; z-index:1; margin-top:6px; color:#667085; font-size:10px; font-weight:700; letter-spacing:.075em; }
    .kpi.azul, .kpi.amar, .kpi.verd, .kpi.roxo { border-top:1px solid rgba(15,23,42,.08); }
    .kpi.azul { box-shadow:inset 0 3px #4f8cff,var(--sombra); }
    .kpi.amar { box-shadow:inset 0 3px #f6ad3c,var(--sombra); }
    .kpi.verd { box-shadow:inset 0 3px #32c48d,var(--sombra); }
    .kpi.roxo { box-shadow:inset 0 3px var(--ouro),var(--sombra); }
    .fin-abas { border:0; margin:0 0 22px; padding:5px; border-radius:12px; background:rgba(255,255,255,.68); box-shadow:0 6px 20px rgba(15,23,42,.04); }
    .fin-abas .abas { gap:5px; }
    .fin-aba { margin:0; padding:10px 15px; border:0; border-radius:9px; }
    .fin-aba:hover { color:#111827; background:#fff; }
    .fin-aba.ativa { color:#111827; border:0; background:linear-gradient(135deg,#f7e8ad,#d7b65d); box-shadow:0 5px 12px rgba(205,169,75,.22); }
    .fin-acoes { padding:0 5px 0 0; }
    .fin-acoes a { background:#fff; border-radius:9px; }
    .fech-topo, .fech-form { background:linear-gradient(145deg,#fbfaf6,#f7f8fa); border-radius:13px; }
    .fech-item { border-radius:13px; box-shadow:0 5px 14px rgba(15,23,42,.04); }
    .fech-item.destaque { border-top-color:var(--ouro); background:#fffdf7; }
    .fech-item.liquido { border-top-color:#32c48d; }

    .sidebar { width:268px; flex-basis:268px; border-right:1px solid rgba(244,221,152,.20); overflow-x:hidden;
      transition:width .24s ease,flex-basis .24s ease,transform .22s ease;
      background:radial-gradient(circle at 20% 0%,rgba(205,169,75,.12),transparent 18rem),
        linear-gradient(180deg,#080b11 0%,#101620 55%,#090d14 100%); box-shadow:12px 0 38px rgba(8,12,20,.16); }
    .sidebar::before { content:""; position:absolute; inset:0; pointer-events:none; opacity:.22;
      background-image:linear-gradient(rgba(255,255,255,.025) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.025) 1px,transparent 1px); background-size:26px 26px; }
    .sidebar > * { position:relative; z-index:1; }
    .sidebar .marca { min-height:84px; padding:15px 17px 10px; justify-content:flex-start; gap:11px; }
    .sidebar .marca img { width:50px; height:50px !important; object-fit:contain; border-radius:11px !important; box-shadow:0 0 24px rgba(205,169,75,.18); }
    .brand-copy { min-width:0; display:flex; flex-direction:column; }
    .brand-copy strong { color:#f6e6ad; font-size:15px; line-height:1.05; letter-spacing:.16em; }
    .sidebar-toggle { position:absolute; z-index:4; right:8px; top:58px; width:27px !important; height:27px; min-height:0;
      display:flex; align-items:center; justify-content:center; padding:0 !important; border-radius:50%; color:#171a20;
      background:linear-gradient(145deg,#f5df99,#c79f3e); border:1px solid #f2d983; box-shadow:0 5px 14px rgba(0,0,0,.28); }
    .sidebar-toggle:hover { color:#080b11; background:linear-gradient(145deg,#ffeeb8,#d4ad4d); transform:scale(1.06); }
    .sidebar-toggle span { font-family:Arial,sans-serif; font-size:24px; line-height:1; margin-top:-2px; }
    .sidebar-toggle .seta-expandir { display:none; }
    .sidebar.recolhida { width:84px; flex-basis:84px; }
    .sidebar.recolhida .marca { justify-content:center; padding-left:10px; padding-right:10px; }
    .sidebar.recolhida .marca img { width:46px; height:46px !important; }
    .sidebar.recolhida .brand-copy, .sidebar.recolhida .menu-titulo, .sidebar.recolhida .nav-text,
    .sidebar.recolhida .rodape-titulo, .sidebar.recolhida .u-txt, .sidebar.recolhida .module-text,
    .sidebar.recolhida .acao-text, .sidebar.recolhida .usuario-seta { display:none; }
    .sidebar.recolhida .sidebar-toggle .seta-recolher { display:none; }
    .sidebar.recolhida .sidebar-toggle .seta-expandir { display:inline; }
    .sidebar.recolhida .modulos { margin:3px 10px 14px; flex-direction:column; }
    .sidebar.recolhida .modulos a { min-height:38px; padding:7px 4px; font-size:16px; }
    .sidebar.recolhida nav { padding:0 10px; }
    .sidebar.recolhida nav a { justify-content:center; padding:9px 6px; }
    .sidebar.recolhida .ico { width:25px; flex-basis:25px; font-size:17px; }
    .sidebar.recolhida .rodape { padding:10px; }
    .sidebar.recolhida .usuario { justify-content:center; padding:7px 3px; }
    .sidebar.recolhida .rodape-acoes { flex-direction:column; }
    .sidebar.recolhida .rodape-acoes a { min-height:38px; padding:7px 4px; font-size:16px; }
    .sidebar .modulos { margin:3px 13px 14px; padding:4px; border:1px solid rgba(255,255,255,.07); border-radius:11px; background:rgba(255,255,255,.035); }
    .sidebar .modulos a { padding:8px 5px; border-radius:8px; color:#8792a2; }
    .sidebar .modulos a.ativo { color:#14181f; background:linear-gradient(135deg,#f4df9a,#cba548); box-shadow:0 5px 15px rgba(205,169,75,.20); }
    .sidebar .menu-titulo, .sidebar .rodape-titulo { color:#667180; letter-spacing:.16em; }
    .sidebar nav { gap:3px; padding:0 11px; }
    .sidebar a { border:1px solid transparent; border-radius:10px; padding:9px 11px; color:#aab3c1; }
    .sidebar nav a:hover, .sidebar .rodape a:hover { color:#fff; background:rgba(255,255,255,.055); border-color:rgba(255,255,255,.07); }
    .sidebar nav a.ativo, .sidebar .rodape a.ativo { color:#171a20; background:linear-gradient(135deg,#f3df9d,#caa347); border-color:#e6c971;
      box-shadow:0 8px 18px rgba(0,0,0,.18),inset 0 1px rgba(255,255,255,.45); }
    .sidebar .ico { filter:saturate(.9); }
    .sidebar .rodape { border-top:1px solid rgba(255,255,255,.065); background:rgba(0,0,0,.08); }
    .sidebar .usuario { margin-bottom:2px; padding:8px; border:1px solid rgba(255,255,255,.06); border-radius:11px; background:rgba(255,255,255,.035); }
    .sidebar button.usuario { width:100% !important; min-height:54px; color:#e5e7eb; text-align:left; cursor:pointer; box-shadow:none; }
    .sidebar button.usuario:hover { color:#fff; transform:none; background:rgba(255,255,255,.065); border-color:rgba(205,169,75,.30); box-shadow:none; }
    .sidebar .usuario-seta { flex:0 0 8px; width:8px; height:8px; margin:0 5px 4px auto; border-right:2px solid #8b95a5; border-bottom:2px solid #8b95a5;
      transform:rotate(45deg); transition:transform .2s ease,border-color .2s ease; }
    .sidebar .user-options { max-height:0; opacity:0; visibility:hidden; overflow:hidden; pointer-events:none; transform:translateY(5px);
      transition:max-height .25s ease,opacity .18s ease,transform .2s ease,visibility .2s; }
    .sidebar .rodape.usuario-aberto .user-options { max-height:310px; opacity:1; visibility:visible; pointer-events:auto; transform:none; }
    .sidebar .rodape.usuario-aberto .usuario-seta { border-color:var(--ouro-claro); transform:rotate(225deg); margin-bottom:-2px; }
    .sidebar .usuario .avatar { color:#171a20; background:linear-gradient(145deg,#f5df99,#c79f3e); box-shadow:0 0 0 3px rgba(205,169,75,.10); }
    .sidebar .rodape-acoes a { border-color:rgba(255,255,255,.09); background:rgba(255,255,255,.025); }
    .conteudo { min-height:100vh; background:transparent; }
    footer { color:#98a2b3; letter-spacing:.04em; }

    .externo header { min-height:82px; padding:14px 28px; border-bottom:1px solid rgba(244,221,152,.25);
      background:radial-gradient(circle at 15% 0%,rgba(205,169,75,.14),transparent 20rem),linear-gradient(135deg,#080b11,#161d29); box-shadow:0 12px 32px rgba(8,12,20,.16); }
    .externo header .marca img { height:52px !important; box-shadow:0 0 24px rgba(205,169,75,.16); }
    .externo .container { max-width:1180px; padding-top:34px; }
    .externo .container > div[style*="max-width:420px"] .card { box-shadow:0 24px 60px rgba(8,12,20,.14); }
    .topbar-copy { display:flex; flex-direction:column; }
    .topbar-copy strong { color:#f6e6ad; font-size:14px; }

    @media (max-width:860px) {
      .sidebar-toggle { display:none; }
      .sidebar { width:282px; max-width:88vw; }
      .topbar { min-height:62px; padding:9px 14px; border-bottom:1px solid rgba(244,221,152,.25);
        background:linear-gradient(135deg,#080b11,#151c28); box-shadow:0 8px 24px rgba(8,12,20,.18); }
      .topbar .menu-btn { width:42px !important; height:42px; padding:9px; display:flex; align-items:center; justify-content:center; }
      .topbar img { height:40px !important; border-radius:9px !important; }
      .conteudo .container { padding-top:22px; }
    }
    @media (max-width:640px) {
      .container { padding:20px 13px 32px; }
      h1 { font-size:23px; margin-bottom:20px; }
      .card { padding:17px; border-radius:14px; }
      .kpis { grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
      .kpi { min-height:104px; padding:15px; }
      .kpi .n { font-size:23px; }
      button, .btn { border-radius:10px; }
      .fin-abas { padding:4px; overflow-x:auto; flex-wrap:nowrap; }
      .fin-abas .abas { flex-wrap:nowrap; }
      .fin-aba { white-space:nowrap; padding:9px 12px; }
      th, td { padding:10px 8px; }
    }
    @media (prefers-reduced-motion:reduce) { *,*::before,*::after { scroll-behavior:auto !important; transition:none !important; } }
  </style>
</head>
<body class="${externo ? 'externo' : 'interno'}">
  ${externo ? `
  <header>
    <div class="marca">${logoSvg()}</div>
  </header>
  <div class="container">${body}</div>
  <footer>Stractton Group · Plataforma de Gestão</footer>
  ` : `
  <div class="app">
    <aside class="sidebar" id="sidebar">
      <div class="marca"><div class="brand-logo">${logoSvg()}</div><div class="brand-copy"><strong>STRACTTON</strong></div><button type="button" class="sidebar-toggle" onclick="toggleSidebarSize()" aria-label="Minimizar menu" title="Minimizar menu"><span class="seta-recolher">‹</span><span class="seta-expandir">›</span></button></div>
      <div class="modulos">
        <a href="/leads/painel" class="${modulo === 'leads' ? 'ativo' : ''}" title="Leads">🎯 <span class="module-text">Leads</span></a>
        <a href="/" class="${modulo === 'cotacao' ? 'ativo' : ''}" title="Cotação">📦 <span class="module-text">Cotação</span></a>
      </div>
      <div class="menu-titulo">${modulo === 'leads' ? 'Leads' : 'Cotações'}</div>
      <nav>${menuModulo}</nav>
      <div class="rodape">${rodapeLateral}
      </div>
    </aside>
    <div class="overlay" onclick="toggleMenu()"></div>
    <div class="conteudo">
      <div class="topbar">
        <button type="button" class="menu-btn" onclick="toggleMenu()" aria-label="Abrir menu">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
        </button>
        ${logoSvg()}
        <div class="topbar-copy"><strong>${modulo === 'leads' ? 'Leads' : 'Cotações'}</strong></div>
      </div>
      <div class="container">${body}</div>
      <footer>Stractton Group · Plataforma de Gestão</footer>
    </div>
  </div>
  `}
  ${(!externo && _usuarioAtual && /^\/(cotacoes(\/\d+)?|financeiro|solicitacoes)?$/.test(caminho)) ? `<script>
    // Atualizacao automatica: consulta a cada 8s se algo mudou (resposta de parceiro, veiculo, anexos...)
    // e recarrega a tela. Se a pessoa estiver digitando, mostra um aviso em vez de recarregar.
    (function () {
      var base = null, aviso = null, ocupado = false;
      function editando() {
        var a = document.activeElement;
        return a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'button' && a.type !== 'submit';
      }
      function mostrarAviso() {
        if (aviso) return;
        aviso = document.createElement('div');
        aviso.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:9999;background:#111317;color:#f0d87a;border:1px solid #d4af37;border-radius:10px;padding:12px 16px;font-size:14px;box-shadow:0 4px 14px rgba(0,0,0,.3)';
        aviso.innerHTML = '🔄 Há novas informações. <a href="" style="color:#fff;font-weight:700;margin-left:8px">Atualizar agora</a>';
        document.body.appendChild(aviso);
      }
      function checar() {
        if (ocupado || document.hidden) return;
        ocupado = true;
        fetch('/api/atualizacao', { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (j) {
            if (!j || !j.sig) return;
            if (base === null) { base = j.sig; return; }
            if (j.sig !== base) { if (editando()) mostrarAviso(); else location.reload(); }
          })
          .catch(function () {})
          .then(function () { ocupado = false; });
      }
      checar();
      setInterval(checar, 8000);
      document.addEventListener('visibilitychange', function () { if (!document.hidden) checar(); });
    })();
  </script>` : ''}
  <script>
    // registra o service worker (habilita "Instalar app" no celular)
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('/sw.js').catch(function () {});
      });
    }
    // abre/fecha o menu lateral no celular
    function toggleMenu() {
      var s = document.getElementById('sidebar');
      if (s) s.classList.toggle('aberto');
    }
    // minimiza/expande o menu no computador e guarda a preferencia neste navegador
    function aplicarSidebarSize() {
      var s = document.getElementById('sidebar');
      if (!s) return;
      var recolher = false;
      try { recolher = window.innerWidth > 860 && localStorage.getItem('stractton-menu-recolhido') === 'sim'; } catch (e) {}
      s.classList.toggle('recolhida', recolher);
      var b = s.querySelector('.sidebar-toggle');
      if (b) {
        var texto = recolher ? 'Expandir menu' : 'Minimizar menu';
        b.setAttribute('aria-label', texto); b.setAttribute('title', texto);
      }
    }
    function toggleSidebarSize() {
      if (window.innerWidth <= 860) return;
      var s = document.getElementById('sidebar');
      if (!s) return;
      var vaiRecolher = !s.classList.contains('recolhida');
      try { localStorage.setItem('stractton-menu-recolhido', vaiRecolher ? 'sim' : 'nao'); } catch (e) {}
      if (vaiRecolher) {
        var r = s.querySelector('.rodape');
        var u = s.querySelector('.usuario');
        if (r) r.classList.remove('usuario-aberto');
        if (u) u.setAttribute('aria-expanded', 'false');
      }
      aplicarSidebarSize();
    }
    // abre as opções de Administração somente quando a pessoa clica no próprio nome
    function toggleUserOptions(btn) {
      var s = document.getElementById('sidebar');
      if (!s || !btn) return;
      if (s.classList.contains('recolhida') && window.innerWidth > 860) {
        try { localStorage.setItem('stractton-menu-recolhido', 'nao'); } catch (e) {}
        aplicarSidebarSize();
      }
      var rodape = btn.closest('.rodape');
      if (!rodape) return;
      var abrir = !rodape.classList.contains('usuario-aberto');
      rodape.classList.toggle('usuario-aberto', abrir);
      btn.setAttribute('aria-expanded', abrir ? 'true' : 'false');
      btn.setAttribute('title', abrir ? 'Fechar opções da conta' : 'Abrir opções da conta');
    }
    aplicarSidebarSize();
    window.addEventListener('resize', aplicarSidebarSize);
    // alterna visibilidade do campo de senha (olhinho)
    function toggleSenha(btn) {
      var input = btn.parentNode.querySelector('input');
      if (!input) return;
      if (input.type === 'password') { input.type = 'text'; btn.textContent = '🙈'; }
      else { input.type = 'password'; btn.textContent = '👁️'; }
    }
  </script>
</body>
</html>`;
}

const fmtMoeda = (v) => Number(v || 0).toLocaleString('pt-br', { style: 'currency', currency: 'BRL' });
const fmtData = (iso) => {
  if (!iso) return '-';
  const s = typeof iso === 'string' ? iso : new Date(iso).toISOString();
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
  // Sempre exibe no fuso de Brasilia, independente do fuso do servidor (Render=UTC).
  return d.toLocaleString('pt-br', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo',
  });
};
// Formata uma data (so dia) tipo "2026-11-20" como "20/11/2026".
// Aceita string (SQLite) ou objeto Date (Postgres/Supabase).
const fmtDataSimples = (d) => {
  if (!d) return '-';
  let iso;
  if (d instanceof Date) iso = d.toISOString().slice(0, 10);
  else iso = String(d).slice(0, 10);
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
};
const fmtEntrega = (d) => (d ? fmtDataSimples(d) : 'A combinar');

const rotuloStatus = {
  aberta: 'Aberta',
  em_andamento: 'Em andamento',
  fechada: 'Fechada',
  encerrada_sem_proposta: 'Encerrada (sem proposta)',
  cancelada: 'Cancelada (histórico)',
};

// ---------------- DASHBOARD ----------------
export function paginaDashboard(d) {
  const tempoMedio = d.qtdRespostas
    ? (d.tempoMedioHoras < 1
        ? `${Math.round(d.tempoMedioHoras * 60)} min`
        : `${d.tempoMedioHoras.toFixed(1)} h`)
    : '—';

  const linhasComercial = Object.entries(d.porComercial).map(([nome, m]) => `
    <tr>
      <td><strong>${nome}</strong></td>
      <td>${m.total}</td>
      <td>${m.fechadas}</td>
      <td>${fmtMoeda(m.faturamento)}</td>
      <td>${fmtMoeda(m.liquido)}</td>
    </tr>`).join('');

  return layout('Dashboard', `
    <h1>📊 Dashboard de Indicadores</h1>

    <div class="kpis">
      <div class="kpi azul"><div class="n">${d.contagem.aberta || 0}</div><div class="l">Abertas</div></div>
      <div class="kpi amar"><div class="n">${d.contagem.em_andamento || 0}</div><div class="l">Em andamento</div></div>
      <div class="kpi verd"><div class="n">${d.contagem.fechada || 0}</div><div class="l">Fechadas</div></div>
      <div class="kpi"><div class="n">${d.contagem.cancelada || 0}</div><div class="l">Canceladas no histórico</div></div>
    </div>
    <br>
    <div class="kpis">
      <div class="kpi roxo"><div class="n">${fmtMoeda(d.faturamentoTotal)}</div><div class="l">Faturamento total</div></div>
      <div class="kpi verd"><div class="n">${fmtMoeda(d.faturamentoLiquido)}</div><div class="l">Faturamento líquido</div></div>
      <div class="kpi amar"><div class="n">${fmtMoeda(d.bonificacoesTotal || 0)}</div><div class="l">Profit do parceiro (total)</div></div>
    </div>
    <br>
    <div class="row">
      <div class="card">
        <div class="l muted">TEMPO MÉDIO DE RESPOSTA</div>
        <div class="big">${tempoMedio}</div>
        <div class="muted">${d.qtdRespostas} resposta(s) de parceiros</div>
      </div>
      <div class="card">
        <div class="l muted">PARCEIRO COM MAIS FECHAMENTOS</div>
        <div class="big">${d.parceiroTop ? d.parceiroTop.nome : '—'}</div>
        <div class="muted">${d.parceiroTop ? d.parceiroTop.fechamentos + ' fechamento(s)' : 'nenhum fechamento ainda'}</div>
      </div>
    </div>

    <div class="card">
      <h2>Desempenho por comercial</h2>
      <div class="tabela-wrap"><table>
        <thead><tr><th>Comercial</th><th>Cotações</th><th>Fechadas</th><th>Faturamento</th><th>Líquido</th></tr></thead>
        <tbody>${linhasComercial}</tbody>
      </table></div>
    </div>

    <div class="card">
      <a class="btn" href="/cotacoes/nova">+ Nova cotação</a>
      &nbsp;<a class="btn" style="background:#475569" href="/cotacoes">Ver todas as cotações</a>
    </div>
  `);
}

// ---------------- PARCEIROS ----------------
export function paginaParceiros(parceiros, msg) {
  const linhas = parceiros.map(p => `
    <tr>
      <td>${esc(p.nome)}</td>
      <td>
        <form method="post" action="/parceiros/${p.id}/email" style="display:flex;gap:6px;align-items:center;margin:0;min-width:280px">
          <input name="email" type="email" required value="${esc(p.email)}" placeholder="contato@transportadora.com" style="padding:6px">
          <button type="submit" style="padding:6px 10px;font-size:12px">Salvar</button>
        </form>
        ${p.email ? '' : '<span class="muted">Importado do histórico: informe o e-mail antes de usar em novas cotações.</span>'}
      </td>
      <td class="muted">${fmtData(p.criado_em)}</td>
      <td style="text-align:right">
        <form method="post" action="/parceiros/${p.id}/excluir" style="margin:0"
              onsubmit="return confirm('Excluir o parceiro ${esc(String(p.nome).replace(/'/g, "\\'"))}?');">
          <button type="submit" style="background:#fff;color:#b91c1c;border-color:#fca5a5;padding:5px 12px;font-size:13px">🗑️ Excluir</button>
        </form>
      </td>
    </tr>`).join('') || '<tr><td colspan="4" class="muted">Nenhum parceiro cadastrado.</td></tr>';

  return layout('Parceiros', `
    <h1>Parceiros</h1>
    ${msg ? `<div class="ok">${msg}</div><br>` : ''}
    <div class="card">
      <h2>Cadastrar parceiro</h2>
      <form method="post" action="/parceiros">
        <div class="row">
          <div><label>Nome</label><input name="nome" required placeholder="Transportadora XYZ"></div>
          <div><label>E-mail</label><input name="email" type="email" required placeholder="contato@xyz.com"></div>
        </div>
        <br><button type="submit">Salvar parceiro</button>
      </form>
    </div>
    <div class="card">
      <h2>Lista de parceiros</h2>
      <div class="tabela-wrap"><table>
        <thead><tr><th>Nome</th><th>E-mail</th><th>Cadastrado em</th><th></th></tr></thead>
        <tbody>${linhas}</tbody>
      </table></div>
    </div>
  `);
}

// ---------------- NOVA COTACAO ----------------
// extra = { leads: [...], leadId, comercial } (todos opcionais): vinculo com o modulo Leads
export function paginaNovaCotacao(parceiros, comerciais, extra = {}) {
  const checks = parceiros.map(p => p.email ? `
    <label class="check"><input type="checkbox" name="parceiros" value="${p.id}"> ${esc(p.nome)} <span class="muted">(${esc(p.email)})</span></label>
  ` : `
    <label class="check" style="opacity:.65"><input type="checkbox" disabled> ${esc(p.nome)} <span class="muted">(cadastre o e-mail antes de convidar)</span></label>
  `).join('') || '<p class="muted">Nenhum parceiro cadastrado. <a href="/parceiros">Cadastre um parceiro</a> antes de criar a cotação.</p>';

  const veiculos = ['Fiorino', 'VUC', 'Van', 'Caminhão 3/4', 'Caminhão Toco', 'Caminhão Truck', 'Carreta', 'Bitrem'];
  const pf = extra.pref || {};
  const pv = (k) => esc(pf[k] ?? '');
  const optsVeic = veiculos.map(v => `<option value="${v}" ${v === pf.tipo_veiculo ? 'selected' : ''}>${v}</option>`).join('');
  const optsCom = comerciais.map(c => `<option value="${esc(c)}" ${c === extra.comercial ? 'selected' : ''}>${esc(c)}</option>`).join('');
  const optsLead = ['<option value="">Nenhum (cotação avulsa)</option>']
    .concat((extra.leads || []).map((l) =>
      `<option value="${l.id}" ${Number(l.id) === Number(extra.leadId) ? 'selected' : ''}>${esc(l.empresa)}${l.contato ? ' — ' + esc(l.contato) : ''} (${esc(nomeEtapa(l.etapa))})</option>`)).join('');

  return layout('Nova cotação', `
    <h1>Nova cotação</h1>
    ${extra.solicitacaoId ? `<div class="ok">📨 Dados preenchidos a partir da solicitação do cliente <a href="/solicitacoes/${Number(extra.solicitacaoId)}">#${Number(extra.solicitacaoId)}</a>. Confira, escolha os parceiros e defina o prazo.</div><br>` : ''}
    <div class="card">
      <form method="post" action="/cotacoes">
        ${extra.solicitacaoId ? `<input type="hidden" name="solicitacao_id" value="${Number(extra.solicitacaoId)}">` : ''}
        <label>Lead de origem (opcional) <span class="muted">— vincula esta cotação ao módulo Leads</span></label>
        <select name="lead_id">${optsLead}</select>
        <div class="row">
          <div><label>Origem</label><input name="origem" required value="${pv('origem')}" placeholder="São Paulo - SP"></div>
          <div><label>Destino</label><input name="destino" required value="${pv('destino')}" placeholder="Rio de Janeiro - RJ"></div>
        </div>
        <label>Produto</label>
        <input name="produto" value="${pv('produto')}" placeholder="Ex: Eletrônicos, alimentos, peças...">
        <label class="check"><input type="checkbox" name="produto_quimico" value="sim" ${pf.produto_quimico === 'sim' ? 'checked' : ''}> ⚠️ Produto químico <span class="muted">(o parceiro vencedor deverá anexar a CNH do motorista e o curso MOPP)</span></label>
        <div class="row">
          <div><label>Peso da carga (kg)</label><input name="peso_kg" type="number" step="0.01" min="0" required value="${pv('peso_kg')}" placeholder="1200"></div>
          <div><label>Volume</label><input name="volume" value="${pv('volume')}" placeholder="Ex: 15 m³ ou 20 volumes"></div>
          <div><label>Valor da mercadoria (R$)</label><input name="valor_mercadoria" type="number" step="0.01" min="0" required value="${pv('valor_mercadoria')}" placeholder="50000"></div>
        </div>
        <div class="row">
          <div><label>Tipo de veículo</label><select name="tipo_veiculo" required>${optsVeic}</select></div>
          <div><label>Comercial responsável</label><select name="comercial" required><option value="">Selecione...</option>${optsCom}</select></div>
        </div>
        <div class="row">
          <div><label>Data da coleta</label><input name="data_coleta" type="date" value="${pv('data_coleta')}"></div>
          <div><label>Data da entrega <span class="muted">(vazio = a combinar)</span></label><input name="data_entrega" type="date" value="${pv('data_entrega')}"></div>
        </div>
        <div class="row">
          <div><label>Prazo para resposta</label><input name="prazo_resposta" type="datetime-local" required></div>
          <div></div>
        </div>
        <label>Observações (opcional)</label>
        <textarea name="observacoes" placeholder="Informações adicionais para os parceiros...">${pv('observacoes')}</textarea>
        <label>Enviar para os parceiros:</label>
        ${checks}
        <br><button type="submit">Criar e enviar cotação</button>
      </form>
    </div>
  `);
}

// ---------------- LISTA DE COTACOES ----------------
export function paginaListaCotacoes(cotacoes) {
  const veiculoCel = (c) => {
    if (c.status !== 'fechada') return '<span class="muted">—</span>';
    if (c.veiculo_placa) return `<span class="tag fechada">🚚 ${esc(c.veiculo_placa)}</span>`;
    return '<span class="tag em_andamento">⏳ Aguardando</span>';
  };
  const pendenciasCel = (c) => {
    if (c.registro_historico === 'sim') {
      return c.status === 'cancelada'
        ? '<span class="tag cancelada">Cancelada no histórico</span>'
        : '<span class="tag aberta">📚 Registro histórico</span>';
    }
    const lista = pendenciasDe(c);
    if (lista.length === 0) return '<span class="tag fechada">✅ Tudo em dia</span>';
    const aguardando = c.status !== 'fechada';
    return lista.map((t) => `<span class="tag ${aguardando ? 'aberta' : 'em_andamento'}" style="margin:0 4px 4px 0;display:inline-block">${aguardando ? '⏳' : '❗'} ${esc(t)}</span>`).join('');
  };
  const linhas = cotacoes.map(c => `
    <tr>
      <td><a href="/cotacoes/${c.id}">#${c.id}</a></td>
      <td>${esc(c.origem)} → ${esc(c.destino)}</td>
      <td>${esc(c.comercial) || '—'}</td>
      <td>${c.respondidas}/${c.convidados}</td>
      <td>${fmtData(c.prazo_resposta)}</td>
      <td><span class="tag ${c.status}">${rotuloStatus[c.status] || c.status}</span></td>
      <td>${veiculoCel(c)}</td>
      <td>${c.status === 'fechada' ? fmtMoeda(c.faturamento) : '<span class="muted">—</span>'}</td>
      <td>${pendenciasCel(c)}</td>
    </tr>`).join('') || '<tr><td colspan="9" class="muted">Nenhuma cotação criada ainda.</td></tr>';

  return layout('Cotações', `
    <h1>Cotações</h1>
    <div class="card">
      <a class="btn" href="/cotacoes/nova">+ Nova cotação</a>
      <br><br>
      <div class="tabela-wrap"><table>
        <thead><tr><th>#</th><th>Trajeto</th><th>Comercial</th><th>Respostas</th><th>Prazo</th><th>Status</th><th>Veículo</th><th>Faturamento</th><th>Pendências</th></tr></thead>
        <tbody>${linhas}</tbody>
      </table></div>
    </div>
  `);
}

// ---------------- DETALHE (INTERNO) ----------------
export function paginaDetalheCotacao(c, convites, info) {
  const { status, faturamento, vencedorNome, percFixo, expirada, aviso, lead, leadsLista } = info;

  // Vinculo com o modulo Leads
  const optsLeadVinc = ['<option value="">Nenhum (desvincular)</option>']
    .concat((leadsLista || []).map((l) =>
      `<option value="${l.id}" ${lead && Number(lead.id) === Number(l.id) ? 'selected' : ''}>${esc(l.empresa)}${l.contato ? ' — ' + esc(l.contato) : ''} (${esc(nomeEtapa(l.etapa))})</option>`)).join('');
  const blocoLead = `
    <div class="card">
      <h2>🎯 Lead vinculado</h2>
      ${lead
        ? `<p><a href="/leads/${lead.id}"><strong>${esc(lead.empresa)}</strong></a>${lead.contato ? ' — ' + esc(lead.contato) : ''} ${tagEtapa(lead.etapa)}</p>`
        : '<p class="muted">Esta cotação não está vinculada a nenhum lead.</p>'}
      <form method="post" action="/cotacoes/${c.id}/lead">
        <div class="row">
          <div><label>${lead ? 'Trocar lead' : 'Vincular a um lead'}</label><select name="lead_id">${optsLeadVinc}</select></div>
          <div style="flex:0"><br><button type="submit">Salvar vínculo</button></div>
        </div>
      </form>
    </div>`;

  const linhas = convites.map(v => {
    const ehVencedor = c.parceiro_vencedor && v.parceiro_id === c.parceiro_vencedor;
    // acoes: so para quem ainda NAO respondeu e enquanto a cotacao esta no prazo
    let acoes = '<span class="muted">—</span>';
    if (!v.respondido_em && !expirada && status !== 'fechada') {
      acoes = `
        <div style="display:flex;gap:6px;justify-content:flex-end">
          <form method="post" action="/cotacoes/${c.id}/convites/${v.id}/reenviar" style="margin:0">
            <button type="submit" style="padding:5px 10px;font-size:13px">🔄 Reenviar</button>
          </form>
          <form method="post" action="/cotacoes/${c.id}/convites/${v.id}/cancelar" style="margin:0"
                onsubmit="return confirm('Cancelar o convite de ${esc(String(v.nome).replace(/'/g, "\\'"))}?');">
            <button type="submit" style="background:#fff;color:#b91c1c;border-color:#fca5a5;padding:5px 10px;font-size:13px">❌ Cancelar</button>
          </form>
        </div>`;
    }
    return `
    <tr${ehVencedor ? ' style="background:#f0fdf4"' : ''}>
      <td>${esc(v.nome)} ${ehVencedor ? '🏆' : ''}<br><span class="muted">${esc(v.email)}</span></td>
      <td>${v.respondido_em ? fmtMoeda(v.valor_cotado) : '<span class="muted">—</span>'}</td>
      <td>${esc(v.prazo_entrega) || '<span class="muted">—</span>'}</td>
      <td>${esc(v.comentario) || '<span class="muted">—</span>'}</td>
      <td>${v.respondido_em ? '✅ ' + fmtData(v.respondido_em) : '<span class="muted">aguardando</span>'}</td>
      <td style="text-align:right">${acoes}</td>
    </tr>`;
  }).join('');

  // bloco de fechamento/faturamento (INTERNO - nunca exibido ao parceiro)
  let blocoFechamento = '';
  if (status === 'fechada') {
    const fixo = Number(c.valor_fechado || 0) * percFixo;
    const rotuloPerc = (percFixo * 100).toLocaleString('pt-BR', { maximumFractionDigits: 4 });
    blocoFechamento = `
    <div class="card">
      <h2>💰 Fechamento (interno)</h2>
      <div class="fech-topo">
        <div><span class="fech-rot">🏆 Vencedor (menor valor)</span><strong>${esc(vencedorNome) || '—'}</strong></div>
        <div><span class="fech-rot">${c.registro_historico === 'sim' && c.valor_frete_sem_profit_historico != null ? 'Frete sem Profit (base)' : 'Valor do frete fechado'}</span><strong>${fmtMoeda(c.valor_fechado)}</strong></div>
      </div>
      <div class="fech-grid">
        <div class="fech-item"><span class="fech-rot">Taxa (${rotuloPerc}%)</span><span class="fech-val">${fmtMoeda(fixo)}</span></div>
        <div class="fech-sinal">+</div>
        <div class="fech-item"><span class="fech-rot">Profit Stractton</span><span class="fech-val">${fmtMoeda(c.comissao_variavel)}</span></div>
        <div class="fech-sinal">=</div>
        <div class="fech-item destaque"><span class="fech-rot">Faturamento total</span><span class="fech-val">${fmtMoeda(faturamento)}</span></div>
        <div class="fech-item sec"><span class="fech-rot">Faturamento total</span><span class="fech-val">${fmtMoeda(faturamento)}</span></div>
        <div class="fech-sinal">−</div>
        <div class="fech-item"><span class="fech-rot">Profit do parceiro</span><span class="fech-val">${fmtMoeda(c.bonificacao)}</span></div>
        <div class="fech-sinal">=</div>
        <div class="fech-item liquido"><span class="fech-rot">Faturamento líquido</span><span class="fech-val">${fmtMoeda(faturamento - Number(c.bonificacao || 0))}</span></div>
      </div>
      <form method="post" action="/cotacoes/${c.id}/comissao" class="fech-form">
        <div class="fech-form-titulo">✏️ Editar valores</div>
        <div class="fech-form-campos">
          <div><label>Profit Stractton (R$)</label><input name="comissao_variavel" type="number" step="0.01" min="0" value="${Number(c.comissao_variavel || 0)}"></div>
          <div><label>Profit do parceiro (R$)</label><input name="bonificacao" type="number" step="0.01" min="0" value="${Number(c.bonificacao || 0)}"></div>
          <div class="fech-btn"><button type="submit">Salvar</button></div>
        </div>
      </form>
      <hr style="border:none;border-top:1px solid var(--borda);margin:16px 0">
      <label>Notificação de resultado aos parceiros</label>
      ${c.registro_historico === 'sim'
        ? '<p class="muted">📚 Registro histórico: nenhuma notificação será enviada ao parceiro.</p>'
        : `<p class="muted">${c.resultado_notificado_em ? '✅ Parceiros já notificados do resultado em ' + fmtData(c.resultado_notificado_em) + '.' : 'Ainda não notificado (será enviado automaticamente ao abrir a cotação).'}</p>
          <form method="post" action="/cotacoes/${c.id}/notificar" style="margin:0">
            <button type="submit">📣 ${c.resultado_notificado_em ? 'Reenviar' : 'Enviar'} notificação de resultado</button>
          </form>`}
    </div>
    ${c.registro_historico === 'sim' ? `
    <div class="card">
      <h2>📚 Operação histórica</h2>
      <p class="muted">Este registro veio da planilha de 2026. Dados de veículo, coleta, entrega e comprovantes não foram solicitados novamente ao parceiro.</p>
      ${c.valor_frete_cliente_historico != null ? `
      <div class="row">
        <div><label>Valor Frete</label>${fmtMoeda(c.valor_frete_cliente_historico)}</div>
        <div><label>Frete sem Profit</label>${fmtMoeda(c.valor_frete_sem_profit_historico)}</div>
        <div><label>Frete após ${rotuloPerc}%</label>${fmtMoeda(c.valor_frete_apos_percentual_historico)}</div>
        <div><label>Profit total</label>${fmtMoeda(c.profit_total_historico)}</div>
      </div>` : ''}
    </div>` : `<div class="card">
      <h2>🚚 Dados do veículo da viagem</h2>
      ${c.veiculo_preenchido_em ? `
        <div class="row">
          <div><label>Placa</label>${esc(c.veiculo_placa) || '—'}</div>
          <div><label>Motorista</label>${esc(c.motorista_nome) || '—'}</div>
        </div>
        <p class="muted">Preenchido pelo parceiro vencedor em ${fmtData(c.veiculo_preenchido_em)}.</p>
        <hr style="border:none;border-top:1px solid var(--borda);margin:16px 0">
        <div class="row">
          <div><label>Coletou a mercadoria?</label>${c.coletado === 'sim' ? '✅ Sim' + (c.coletado_em ? ' <span class="muted">(' + fmtData(c.coletado_em) + ')</span>' : '') : c.coletado === 'nao' ? '❌ Não' : '<span class="muted">—</span>'}</div>
          <div><label>Entregou a mercadoria?</label>${c.entregue === 'sim' ? '✅ Sim' + (c.entregue_em ? ' <span class="muted">(' + fmtData(c.entregue_em) + ')</span>' : '') : c.entregue === 'nao' ? '❌ Não' : '<span class="muted">—</span>'}</div>
          <div><label>Comprovante</label>${c.comprovante_url ? '<a href="' + c.comprovante_url + '" target="_blank">📎 Ver anexo</a>' : '<span class="muted">—</span>'}</div>
        </div>
        ${c.produto_quimico === 'sim' ? `
        <hr style="border:none;border-top:1px solid var(--borda);margin:16px 0">
        <div class="row">
          <div><label>CNH do motorista</label>${c.cnh_url ? '<a href="' + esc(c.cnh_url) + '" target="_blank">📎 Ver CNH</a>' : '<span class="tag em_andamento">⏳ Pendente</span>'}</div>
          <div><label>Curso MOPP</label>${c.mopp_url ? '<a href="' + esc(c.mopp_url) + '" target="_blank">📎 Ver curso MOPP</a>' : '<span class="tag em_andamento">⏳ Pendente</span>'}</div>
          <div></div>
        </div>` : ''}
      ` : '<p class="muted">Aguardando o parceiro vencedor informar os dados do veículo (via link enviado por e-mail).</p>'}
      <hr style="border:none;border-top:1px solid var(--borda);margin:16px 0">
      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center">
        <form method="post" action="/cotacoes/${c.id}/lembrete" style="margin:0">
          <button type="submit" style="padding:7px 14px;font-size:13px">📧 Enviar lembrete de coleta agora</button>
        </form>
        <span class="muted">${c.lembrete_coleta_em
          ? 'Lembrete enviado em ' + fmtData(c.lembrete_coleta_em) + '.'
          : (c.data_coleta ? 'O parceiro recebe o lembrete automaticamente no dia da coleta (' + fmtDataSimples(c.data_coleta) + ').' : 'Sem data de coleta: o lembrete automático não será enviado.')}</span>
      </div>
    </div>`}`;
  }

  return layout(`Cotação #${c.id}`, `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
      <h1 style="margin:0">Cotação #${c.id} <span class="tag ${status}">${rotuloStatus[status] || status}</span></h1>
      <a class="btn" style="background:#475569" href="/cotacoes/${c.id}/relatorio" target="_blank">📄 Ver relatório (sem financeiro)</a>
    </div>
    <br>
    ${aviso ? `<div class="${aviso.tipo}">${aviso.texto}</div><br>` : ''}
    <div class="card">
      <div class="row">
        <div><label>Trajeto</label>${esc(c.origem)} → ${esc(c.destino)}</div>
        <div><label>Produto</label>${esc(c.produto) || '—'}${c.produto_quimico === 'sim' ? ' <span class="tag em_andamento">⚠️ Químico</span>' : ''}</div>
        <div><label>Tipo de veículo</label>${esc(c.tipo_veiculo)}</div>
        <div><label>Comercial responsável</label>${esc(c.comercial) || '—'}</div>
      </div>
      <div class="row">
        <div><label>Peso da carga</label>${c.peso_kg} kg</div>
        <div><label>Volume</label>${esc(c.volume) || '—'}</div>
        <div><label>Valor da mercadoria</label>${fmtMoeda(c.valor_mercadoria)}</div>
      </div>
      <div class="row">
        <div><label>Data da coleta</label>${fmtDataSimples(c.data_coleta)}</div>
        <div><label>Data da entrega</label>${fmtEntrega(c.data_entrega)}</div>
        <div><label>Prazo para resposta</label>${fmtData(c.prazo_resposta)}</div>
      </div>
      ${c.observacoes ? `<label>Observações</label><div class="muted">${esc(c.observacoes)}</div>` : ''}
      <form method="post" action="/cotacoes/${c.id}/quimico" style="margin:14px 0 0;display:flex;flex-wrap:wrap;gap:12px;align-items:center">
        <label class="check" style="margin:0"><input type="checkbox" name="produto_quimico" value="sim" ${c.produto_quimico === 'sim' ? 'checked' : ''}> ⚠️ Produto químico <span class="muted">(parceiro vencedor anexa CNH e curso MOPP)</span></label>
        <button type="submit" style="padding:6px 14px;font-size:13px">Salvar</button>
      </form>
    </div>
    ${blocoLead}
    ${blocoFechamento}
    <div class="card">
      <h2>Respostas dos parceiros</h2>
      <div class="tabela-wrap"><table>
        <thead><tr><th>Parceiro</th><th>Valor cotado</th><th>Prazo entrega</th><th>Comentário</th><th>Status</th><th style="text-align:right">Ações</th></tr></thead>
        <tbody>${linhas}</tbody>
      </table></div>
    </div>
  `);
}

// ---------------- FINANCEIRO (interno) ----------------
// Converte data (string "YYYY-MM-DD" ou objeto Date do Postgres) para o value do <input type=date>.
const paraInputData = (d) => {
  if (!d) return '';
  const iso = d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : '';
};

// Abas do Financeiro: Contas a receber (cotacoes) | Contas a pagar (despesas da empresa, so ADM)
function abasFinanceiro(ativa) {
  const ctx = contexto.getStore() || {};
  const ehAdm = ctx.usuario && ctx.usuario.perfil === 'adm';
  const aba = (href, rot, id) => `<a href="${href}" class="fin-aba ${ativa === id ? 'ativa' : ''}">${rot}</a>`;
  const acoes = ativa === 'receber'
    ? `<div class="fin-acoes"><span class="rot">Relatórios</span>
         <a href="/financeiro/relatorio?por=cliente">📊 Por cliente</a>
         <a href="/financeiro/relatorio?por=parceiro">📊 Por parceiro</a></div>`
    : '';
  return `<div class="fin-abas">
    <div class="abas">${aba('/financeiro', '📥 Contas a receber', 'receber')}${ehAdm ? aba('/financeiro/contas', '📤 Contas a pagar', 'pagar') : ''}${aba('/financeiro/indicadores', '📈 Indicadores', 'indicadores')}</div>
    ${acoes}
  </div>`;
}

export function paginaFinanceiro(fin, msg) {
  const { itens, totais } = fin;

  const linhas = itens.map((c) => {
    const bonifCel = c.temBonif ? fmtMoeda(c.bonificacao) : '<span class="muted">—</span>';

    const recebCel = c.recebido
      ? `<span class="tag fechada">✅ Recebido em ${fmtDataSimples(c.recebido_em)}</span>`
      : '<span class="tag em_andamento">⏳ A receber</span>';

    // formulario de edicao (um por cotacao)
    const form = `
      <form method="post" action="/cotacoes/${c.id}/financeiro" style="margin:0">
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">
          <div>
            <label style="margin:0 0 2px">Recebido?</label>
            <select name="recebido" style="padding:6px"><option value="nao" ${c.recebido ? '' : 'selected'}>Não</option><option value="sim" ${c.recebido ? 'selected' : ''}>Sim</option></select>
          </div>
          <div>
            <label style="margin:0 0 2px">Data</label>
            <input type="date" name="recebido_em" value="${paraInputData(c.recebido_em)}" style="padding:6px">
          </div>
          <button type="submit" style="padding:7px 14px;font-size:13px">Salvar</button>
        </div>
      </form>`;

    return `
    <tr>
      <td><a href="/cotacoes/${c.id}">#${c.id}</a></td>
      <td>${esc(c.origem)} → ${esc(c.destino)}</td>
      <td>${esc(c.parceiroNome)}<br><span class="muted">Cliente: ${esc(c.clienteNome)}</span></td>
      <td>${fmtMoeda(c.bruto)}<br>${recebCel}</td>
      <td>${fmtMoeda(c.ir)}</td>
      <td>${bonifCel}</td>
      <td><strong>${fmtMoeda(c.liquidoAposIR)}</strong></td>
      <td>${form}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="8" class="muted">Nenhuma cotação fechada ainda.</td></tr>';

  return layout('Financeiro', `
    <h1>💳 Financeiro</h1>
    ${abasFinanceiro('receber')}
    ${msg ? `<div class="ok">${msg}</div><br>` : ''}
    <div class="kpis">
      <div class="kpi roxo"><div class="n">${fmtMoeda(totais.bruto)}</div><div class="l">Faturamento bruto</div></div>
      <div class="kpi amar"><div class="n">${fmtMoeda(totais.ir)}</div><div class="l">Imposto de renda (10% do bruto)</div></div>
      <div class="kpi verd"><div class="n">${fmtMoeda(totais.liquidoAposIR)}</div><div class="l">Líquido (bruto − IR − profit do parceiro)</div></div>
    </div>
    <br>
    <div class="kpis">
      <div class="kpi amar"><div class="n">${fmtMoeda(totais.aReceber)}</div><div class="l">A receber</div></div>
      <div class="kpi verd"><div class="n">${fmtMoeda(totais.recebido)}</div><div class="l">Já recebido</div></div>
    </div>
    <br>
    <div class="card">
      <h2>Cotações fechadas</h2>
      <p class="muted">Marque se já recebemos o faturamento do parceiro. O pagamento do profit do parceiro é controlado na aba <a href="/financeiro/contas">Contas a pagar</a>.</p>
      <div class="tabela-wrap"><table>
        <thead><tr><th>#</th><th>Trajeto</th><th>Parceiro</th><th>Faturamento bruto (a receber do parceiro)</th><th>IR (10% do bruto)</th><th>Profit do parceiro</th><th>Líquido</th><th>Controle</th></tr></thead>
        <tbody>${linhas}</tbody>
      </table></div>
    </div>
  `);
}



// ---------------- CONTAS A PAGAR (despesas da empresa - so ADM) ----------------
const CATEGORIAS_DESPESA = ['Alvará / Taxas', 'Internet / Telefone', 'Aluguel', 'Salários / Encargos', 'Impostos', 'Contador', 'Sistemas / Software', 'Marketing', 'Outros'];
export function paginaContasPagar({ lista, resumo, situacao, mes, hoje, msg, profits = [], profitTotais = { aPagar: 0, pago: 0 } }) {
  // Uma linha de conta (parcela ou conta unica). gk = chave do grupo (parcelas ficam escondidas ate expandir).
  const linhaConta = (d, gk) => {
    const paga = Boolean(d.pagoDia);
    const vencida = !paga && d.venc < hoje;
    const situ = paga
      ? `<span class="tag fechada">✅ Paga em ${fmtDataSimples(d.pagoDia)}</span>`
      : vencida ? '<span class="tag" style="background:#fee2e2;color:#991b1b">⚠ Vencida</span>' : '<span class="tag em_andamento">⏳ A pagar</span>';
    const acao = `
      <form method="post" action="/financeiro/contas/${d.id}/pagar" style="margin:0;display:flex;gap:6px;flex-wrap:wrap;align-items:center">
        <input type="hidden" name="pago" value="${paga ? 'nao' : 'sim'}">
        ${paga ? '' : `<input type="date" name="pago_em" value="${esc(hoje)}" style="padding:5px">`}
        <button type="submit" style="padding:6px 12px;font-size:13px">${paga ? '↩ Desfazer pagamento' : '✔ Marcar como paga'}</button>
      </form>`;
    const excluir = `
      <form method="post" action="/financeiro/contas/${d.id}/excluir" style="margin:6px 0 0" onsubmit="return confirm('Excluir esta conta?')">
        <button type="submit" style="padding:5px 10px;font-size:12px;background:#fff;color:#b91c1c;border:1px solid #fca5a5">🗑 Excluir</button>
      </form>`;
    const estilo = `${gk ? 'display:none;' : ''}${vencida ? 'background:#fff7f7' : ''}`;
    return `<tr${gk ? ` class="parcela" data-g="${esc(gk)}"` : ''}${estilo ? ` style="${estilo}"` : ''}>
      <td>${fmtDataSimples(d.venc)}</td>
      <td>${gk ? '<span class="muted">↳</span> ' : ''}<strong>${esc(d.descricao)}</strong><br><span class="muted">${esc(d.categoria) || 'Sem categoria'}</span></td>
      <td>${fmtMoeda(d.valor)}</td>
      <td>${situ}</td>
      <td>${acao}${excluir}</td></tr>`;
  };

  // Agrupa parcelas "Nome (i/n)" da mesma conta (mesmo nome, total de parcelas e categoria)
  const grupos = new Map();
  const ordem = [];
  for (const d of lista) {
    const m = String(d.descricao).match(/^(.*) \((\d+)\/(\d+)\)$/);
    if (!m) { ordem.push({ unica: d }); continue; }
    const chave = `${m[1]}|${m[3]}|${d.categoria || ''}`;
    if (!grupos.has(chave)) { const g = { chave, nome: m[1], total: Number(m[3]), categoria: d.categoria, itens: [] }; grupos.set(chave, g); ordem.push({ grupo: g }); }
    grupos.get(chave).itens.push(d);
  }
  // grupo com uma unica parcela listada (ex.: filtro) aparece como linha comum
  for (let i = 0; i < ordem.length; i++) {
    if (ordem[i].grupo && ordem[i].grupo.itens.length === 1) ordem[i] = { unica: ordem[i].grupo.itens[0] };
  }
  const cabecalhoGrupo = (g) => {
    const itens = g.itens;
    const pagas = itens.filter((d) => d.pagoDia).length;
    const abertas = itens.filter((d) => !d.pagoDia);
    const venc = abertas.filter((d) => d.venc < hoje).length;
    const proxima = abertas[0];
    const soma = itens.reduce((s, d) => s + Number(d.valor), 0);
    const situ = abertas.length === 0
      ? '<span class="tag fechada">✅ Todas pagas</span>'
      : venc > 0 ? `<span class="tag" style="background:#fee2e2;color:#991b1b">⚠ ${venc} vencida(s)</span>`
      : `<span class="tag em_andamento">⏳ ${abertas.length} a pagar</span>`;
    return `<tr class="grupo-cab" data-g="${esc(g.chave)}" data-k="${esc(g.chave)}" style="background:#faf8f2;cursor:pointer" onclick="alternarGrupo(this.dataset.k)">
      <td>${proxima ? fmtDataSimples(proxima.venc) : '—'}<br><span class="muted">${proxima ? 'próxima parcela' : ''}</span></td>
      <td><strong><span class="seta">▶</span> ${esc(g.nome)}</strong><br><span class="muted">${itens.length} parcela(s) listada(s) de ${g.total} · ${pagas} paga(s) · ${esc(g.categoria) || 'Sem categoria'}</span></td>
      <td>${proxima ? fmtMoeda(proxima.valor) : fmtMoeda(itens[0].valor)}<br><span class="muted">total ${fmtMoeda(soma)}</span></td>
      <td>${situ}</td>
      <td><button type="button" class="rot" style="padding:6px 12px;font-size:13px;background:#fff;color:#111317;border:1px solid #cbd5e1" onclick="event.stopPropagation();alternarGrupo(this.closest('tr').dataset.k)">Expandir</button></td></tr>`;
  };
  const linhas = ordem.map((o) => o.unica
    ? linhaConta(o.unica, null)
    : cabecalhoGrupo(o.grupo) + o.grupo.itens.map((d) => linhaConta(d, o.grupo.chave)).join('')
  ).join('') || '<tr><td colspan="5" class="muted">Nenhuma conta encontrada.</td></tr>';
  const temGrupos = ordem.some((o) => o.grupo);

  const linhasProfit = profits.map((i) => {
    const paga = Boolean(i.bonifPaga);
    return `<tr>
      <td><a href="/cotacoes/${i.id}">#${i.id}</a></td>
      <td>${esc(i.origem)} → ${esc(i.destino)}</td>
      <td>${esc(i.parceiroNome)}</td>
      <td>${fmtMoeda(i.bonificacao)}</td>
      <td>${paga ? `<span class="tag fechada">✅ Pago em ${fmtDataSimples(i.bonificacao_paga_em)}</span>` : '<span class="tag em_andamento">⏳ A pagar</span>'}</td>
      <td>
        <form method="post" action="/financeiro/contas/profit/${i.id}" style="margin:0;display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          <input type="hidden" name="pago" value="${paga ? 'nao' : 'sim'}">
          ${paga ? '' : `<input type="date" name="pago_em" value="${esc(hoje)}" style="padding:5px">`}
          <button type="submit" style="padding:6px 12px;font-size:13px">${paga ? '↩ Desfazer pagamento' : '✔ Marcar como pago'}</button>
        </form>
      </td></tr>`;
  }).join('') || '<tr><td colspan="6" class="muted">Nenhuma cotação com profit do parceiro.</td></tr>';

  const totalLista = lista.reduce((s, d) => s + Number(d.valor), 0);
  const opt = (v, t) => `<option value="${v}" ${situacao === v ? 'selected' : ''}>${t}</option>`;
  const cats = CATEGORIAS_DESPESA.map((c) => `<option value="${esc(c)}">`).join('');

  return layout('Contas a pagar', `
    <h1>💳 Financeiro</h1>
    ${abasFinanceiro('pagar')}
    ${msg ? `<div class="ok">${msg}</div><br>` : ''}
    <div class="kpis">
      <div class="kpi verd"><div class="n">${fmtMoeda(resumo.aReceber)}</div><div class="l">Já recebido</div></div>
      <div class="kpi amar"><div class="n">${fmtMoeda(resumo.despesasMes)}</div><div class="l">A pagar em ${esc(resumo.mesRotulo)}: contas da empresa</div></div>
      <div class="kpi amar"><div class="n">${fmtMoeda(resumo.profitParceiros)}</div><div class="l">A pagar: profit dos parceiros</div></div>
      <div class="kpi ${resumo.saldo >= 0 ? 'verd' : 'amar'}"><div class="n" style="${resumo.saldo < 0 ? 'color:#b91c1c' : ''}">${fmtMoeda(resumo.saldo)}</div><div class="l">Saldo de ${esc(resumo.mesRotulo)} (já recebido − contas − profit)</div></div>
    </div>
    <p class="muted" style="margin-top:8px">${resumo.qtdVencidas > 0 ? `⚠ <strong>${resumo.qtdVencidas} conta(s) vencida(s)</strong> somando ${fmtMoeda(resumo.vencidas)}. ` : ''}Pago neste mês: ${fmtMoeda(resumo.pagasMes)}. ${resumo.despesasProximos > 0 ? `Contas de meses seguintes (fora do saldo): ${fmtMoeda(resumo.despesasProximos)}. ` : ''}O já recebido é o faturamento bruto das cotações que você marcou como recebidas (o mesmo valor da aba Contas a receber). O saldo desconta dele as contas da empresa que vencem até o fim do mês (inclui as atrasadas) e o profit dos parceiros ainda não pago.</p>
    <br>
    <div class="card">
      <h2>➕ Nova conta a pagar</h2>
      <form method="post" action="/financeiro/contas">
        <div class="row">
          <div style="flex:2"><label>Descrição</label><input name="descricao" required maxlength="200" placeholder="Ex: Taxa de alvará, Internet..."></div>
          <div><label>Categoria</label><input name="categoria" list="cats-despesa" maxlength="80" placeholder="Escolha ou digite"><datalist id="cats-despesa">${cats}</datalist></div>
        </div>
        <div class="row">
          <div><label>Valor (R$)</label><input name="valor" type="number" step="0.01" min="0.01" required placeholder="0,00"></div>
          <div><label>Vencimento</label><input name="vencimento" type="date" required value="${esc(hoje)}"></div>
          <div><label>Repetir por quantos meses? <span class="muted">(1 = só uma vez)</span></label><input name="repetir" type="number" min="1" max="36" value="1"></div>
        </div>
        <br><button type="submit">Adicionar</button>
      </form>
    </div>
    <br>
    <div class="card">
      <h2>Contas lançadas</h2>
      <form method="get" action="/financeiro/contas" style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin:0 0 12px">
        <div><label style="margin:0 0 2px">Situação</label><select name="situacao" style="padding:6px">${opt('todas', 'Todas')}${opt('aberto', 'Em aberto')}${opt('pago', 'Pagas')}</select></div>
        <div><label style="margin:0 0 2px">Mês de vencimento</label><input type="month" name="mes" value="${esc(mes)}" style="padding:6px"></div>
        <button type="submit" style="padding:7px 14px;font-size:13px">Filtrar</button>
        <a class="btn" style="background:#475569" href="/financeiro/contas">Limpar</a>
      </form>
      ${temGrupos ? `<p style="margin:0 0 10px"><button type="button" onclick="todosGrupos(true)" style="padding:6px 12px;font-size:13px;background:#fff;color:#111317;border:1px solid #cbd5e1">▼ Expandir todas as parcelas</button>
        <button type="button" onclick="todosGrupos(false)" style="padding:6px 12px;font-size:13px;background:#fff;color:#111317;border:1px solid #cbd5e1">▶ Recolher todas as parcelas</button></p>` : ''}
      <div class="tabela-wrap"><table>
        <thead><tr><th>Vencimento</th><th>Conta</th><th>Valor</th><th>Situação</th><th>Ações</th></tr></thead>
        <tbody>${linhas}
        <tr><td colspan="2"><strong>Total listado</strong></td><td><strong>${fmtMoeda(totalLista)}</strong></td><td colspan="2"></td></tr></tbody>
      </table></div>
    </div>
    <br>
    <div class="card">
      <h2>🤝 Profit dos parceiros (cotações fechadas)</h2>
      <p class="muted">A pagar: <strong>${fmtMoeda(profitTotais.aPagar)}</strong> · Já pago: <strong>${fmtMoeda(profitTotais.pago)}</strong>. O valor do profit é definido no fechamento de cada cotação.</p>
      <div class="tabela-wrap"><table>
        <thead><tr><th>Cotação</th><th>Trajeto</th><th>Parceiro</th><th>Profit</th><th>Situação</th><th>Ações</th></tr></thead>
        <tbody>${linhasProfit}</tbody>
      </table></div>
    </div>
    <script>
      // Recolher/expandir parcelas. O estado fica salvo no navegador (nao fecha ao marcar uma parcela como paga).
      (function () {
        var CH = 'contasGruposAbertos';
        function lerAbertos() { try { return JSON.parse(localStorage.getItem(CH) || '[]'); } catch (e) { return []; } }
        function salvar(l) { try { localStorage.setItem(CH, JSON.stringify(l)); } catch (e) {} }
        function cabs() { return Array.prototype.slice.call(document.querySelectorAll('tr.grupo-cab')); }
        function aplicar(cab, abrir) {
          var k = cab.dataset.k;
          Array.prototype.forEach.call(document.querySelectorAll('tr.parcela'), function (r) { if (r.dataset.g === k) r.style.display = abrir ? '' : 'none'; });
          cab.querySelector('.seta').textContent = abrir ? '▼' : '▶';
          cab.querySelector('.rot').textContent = abrir ? 'Recolher' : 'Expandir';
        }
        function marcar(k, abrir) { var l = lerAbertos().filter(function (x) { return x !== k; }); if (abrir) l.push(k); salvar(l); }
        window.alternarGrupo = function (k) {
          cabs().forEach(function (c) { if (c.dataset.k === k) { var abrir = c.querySelector('.seta').textContent === '▶'; aplicar(c, abrir); marcar(k, abrir); } });
        };
        window.todosGrupos = function (abrir) { cabs().forEach(function (c) { aplicar(c, abrir); marcar(c.dataset.k, abrir); }); };
        var abertos = lerAbertos();
        cabs().forEach(function (c) { if (abertos.indexOf(c.dataset.k) >= 0) aplicar(c, true); });
      })();
    </script>
  `);
}


// ---------------- INDICADORES FINANCEIROS ----------------
export function paginaIndicadores(ind, ehAdm, periodos) {
  const kpi = (cor, valor, rotulo, extra = '') =>
    `<div class="kpi ${cor}"><div class="n"${extra}>${valor}</div><div class="l">${rotulo}</div></div>`;
  const neg = (v) => (v < 0 ? ' style="color:#b91c1c"' : '');
  const p1 = (n) => `${Number(n || 0).toFixed(1).replace('.', ',')}%`;
  const optsPer = periodos.map((p) => `<option value="${p.id}" ${p.id === ind.periodo ? 'selected' : ''}>${p.nome}</option>`).join('');

  // barras simples (CSS) para a evolucao mensal
  const maxEv = Math.max(1, ...ind.evolucao.map((m) => Math.max(m.liquido, m.despesas || 0)));
  const alt = (v) => (v > 0 ? Math.max(3, Math.round((v / maxEv) * 120)) : 0);
  const colunas = ind.evolucao.map((m) => `
    <div style="flex:1;min-width:46px;text-align:center">
      <div style="height:124px;display:flex;align-items:flex-end;justify-content:center;gap:3px">
        <div title="Líquido ${esc(fmtMoeda(m.liquido))}" style="width:40%;max-width:22px;height:${alt(m.liquido)}px;background:#22c55e;border-radius:4px 4px 0 0"></div>
        ${ehAdm ? `<div title="Contas da empresa ${esc(fmtMoeda(m.despesas))}" style="width:40%;max-width:22px;height:${alt(m.despesas)}px;background:#f59e0b;border-radius:4px 4px 0 0"></div>` : ''}
      </div>
      <div class="muted" style="font-size:11px;margin-top:4px">${esc(m.rotulo)}</div>
    </div>`).join('');
  const linhasEv = ind.evolucao.slice().reverse().map((m) => `
    <tr><td>${esc(m.rotulo)}</td><td>${m.qtd}</td><td>${fmtMoeda(m.bruto)}</td><td>${fmtMoeda(m.liquido)}</td>
    ${ehAdm ? `<td>${fmtMoeda(m.despesas)}</td><td><strong style="${m.resultado < 0 ? 'color:#b91c1c' : ''}">${fmtMoeda(m.resultado)}</strong></td>` : ''}</tr>`).join('');

  const rank = (titulo, lista, vazio = 'Sem dados no período.') => `
    <div class="card" style="margin:0">
      <h2>${titulo}</h2>
      <div class="tabela-wrap"><table>
        <thead><tr><th>Nome</th><th>Cotações</th><th>Frete</th><th>Líquido</th></tr></thead>
        <tbody>${lista.map((g) => `<tr><td>${esc(g.nome)}</td><td>${g.qtd}</td><td>${fmtMoeda(g.frete)}</td><td><strong>${fmtMoeda(g.liquido)}</strong></td></tr>`).join('') || `<tr><td colspan="4" class="muted">${vazio}</td></tr>`}</tbody>
      </table></div>
    </div>`;

  let blocoDespesas = '';
  if (ehAdm && ind.despesas) {
    const d = ind.despesas;
    const maxCat = Math.max(1, ...d.porCategoria.map((c) => c.valor));
    const cats = d.porCategoria.map((c) => `
      <div style="margin:8px 0">
        <div style="display:flex;justify-content:space-between;font-size:14px"><span>${esc(c.nome)}</span><strong>${fmtMoeda(c.valor)}</strong></div>
        <div style="background:#e2e8f0;border-radius:6px;height:8px"><div style="background:#f59e0b;height:8px;border-radius:6px;width:${Math.round((c.valor / maxCat) * 100)}%"></div></div>
      </div>`).join('') || '<p class="muted">Nenhuma conta lançada no período.</p>';
    blocoDespesas = `
    <h2 style="margin:24px 0 10px">📤 Contas da empresa</h2>
    <div class="kpis">
      ${kpi('amar', fmtMoeda(d.totalPeriodo), `Contas no período (${esc(ind.periodoNome.toLowerCase())})`)}
      ${kpi('verd', fmtMoeda(d.pagoPeriodo), 'Já pago no período')}
      ${kpi('amar', fmtMoeda(d.doMes), 'Vencem neste mês')}
      ${kpi('amar', fmtMoeda(d.emAberto), 'Total em aberto')}
      ${kpi(d.qtdVencidas ? 'amar' : 'verd', fmtMoeda(d.vencidas), `Vencidas (${d.qtdVencidas})`, d.qtdVencidas ? ' style="color:#b91c1c"' : '')}
      ${kpi('azul', fmtMoeda(d.proximos), 'Meses seguintes')}
    </div>
    <div class="card" style="margin-top:14px"><h2>Contas por categoria</h2>${cats}</div>`;
  }

  return layout('Indicadores financeiros', `
    <h1>💳 Financeiro</h1>
    ${abasFinanceiro('indicadores')}
    <form method="get" action="/financeiro/indicadores" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:0 0 16px">
      <label style="margin:0">Período</label>
      <select name="periodo" onchange="this.form.submit()" style="padding:7px;width:auto">${optsPer}</select>
      <span class="muted">Baseado na data de fechamento das cotações.</span>
    </form>

    <h2 style="margin:0 0 10px">📊 Resultado das cotações</h2>
    <div class="kpis">
      ${kpi('verd', fmtMoeda(ind.liquido), 'Líquido (bruto − IR − profit do parceiro)')}
      ${kpi('roxo', fmtMoeda(ind.bruto), 'Faturamento bruto')}
      ${kpi('amar', fmtMoeda(ind.ir), 'Imposto de renda (10%)')}
      ${kpi('amar', fmtMoeda(ind.profit), 'Profit dos parceiros')}
    </div>
    <div class="kpis" style="margin-top:14px">
      ${kpi('azul', String(ind.qtd), 'Cotações fechadas')}
      ${kpi('azul', p1(ind.margem), 'Margem líquida (líquido ÷ bruto)')}
      ${kpi('azul', fmtMoeda(ind.ticketLiquido), 'Líquido médio por cotação')}
      ${kpi('azul', fmtMoeda(ind.movimentado), 'Valor movimentado em fretes')}
    </div>
    ${ehAdm && ind.despesas ? `
    <div class="kpis" style="margin-top:14px">
      ${kpi('amar', fmtMoeda(ind.despesas.totalPeriodo), 'Contas da empresa no período')}
      ${kpi(ind.resultado >= 0 ? 'verd' : 'amar', fmtMoeda(ind.resultado), 'Resultado (líquido − contas da empresa)', neg(ind.resultado))}
    </div>` : ''}

    <h2 style="margin:24px 0 10px">📥 Recebimento e profit dos parceiros</h2>
    <div class="kpis">
      ${kpi('verd', fmtMoeda(ind.recebido), 'Já recebido (bruto)')}
      ${kpi('amar', fmtMoeda(ind.aReceber), 'A receber (bruto)')}
      ${kpi('azul', p1(ind.pctRecebido), '% do bruto já recebido')}
      ${kpi('verd', fmtMoeda(ind.profitPago), 'Profit dos parceiros pago')}
      ${kpi('amar', fmtMoeda(ind.profitAPagar), 'Profit dos parceiros a pagar')}
    </div>
    <div style="background:#e2e8f0;border-radius:6px;height:10px;margin-top:12px"><div style="background:#22c55e;height:10px;border-radius:6px;width:${Math.min(100, Math.round(ind.pctRecebido))}%"></div></div>
    ${blocoDespesas}

    <h2 style="margin:24px 0 10px">📅 Evolução dos últimos 12 meses</h2>
    <div class="card">
      <p class="muted" style="margin-top:0"><span style="color:#22c55e">■</span> Líquido ${ehAdm ? '&nbsp; <span style="color:#f59e0b">■</span> Contas da empresa (por vencimento)' : ''}</p>
      <div style="display:flex;gap:4px;align-items:flex-end;overflow-x:auto;padding-bottom:4px">${colunas}</div>
      <div class="tabela-wrap" style="margin-top:14px"><table>
        <thead><tr><th>Mês</th><th>Cotações</th><th>Bruto</th><th>Líquido</th>${ehAdm ? '<th>Contas da empresa</th><th>Resultado</th>' : ''}</tr></thead>
        <tbody>${linhasEv}</tbody>
      </table></div>
    </div>

    <h2 style="margin:24px 0 10px">🏆 Rankings do período</h2>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px">
      ${rank('Por comercial', ind.porComercial)}
      ${rank('Top 5 clientes', ind.topClientes)}
      ${rank('Top 5 parceiros', ind.topParceiros)}
    </div>
  `);
}


// ================= SOLICITACAO DE COTACAO PELO CLIENTE =================
const VEICULOS_SOLIC = ['Fiorino', 'VUC', 'Van', 'Caminhão 3/4', 'Caminhão Toco', 'Caminhão Truck', 'Carreta', 'Bitrem'];

// Pagina PUBLICA (sem login nem menu): o cliente preenche e envia
export function paginaSolicitar({ dados = {}, erro = null, comercial = '' } = {}) {
  const d = (k) => esc(dados[k] ?? '');
  const optsVeic = ['<option value="">Não sei / preciso de orientação</option>']
    .concat(VEICULOS_SOLIC.map((v) => `<option value="${v}" ${dados.tipo_veiculo === v ? 'selected' : ''}>${v}</option>`)).join('');
  return layout('Solicitar cotação de frete', `
    <div style="max-width:760px;margin:0 auto">
      <div class="card">
        <h1 style="margin-top:0">📦 Solicite sua cotação de frete</h1>
        <p class="muted">Preencha os dados abaixo. Nossa equipe comercial receberá o pedido na hora e entrará em contato com você.</p>
        ${erro ? `<div class="warn">${esc(erro)}</div><br>` : ''}
        <form method="post" action="/solicitar">
          <input type="hidden" name="c" value="${esc(comercial)}">
          <div style="position:absolute;left:-9999px;top:-9999px" aria-hidden="true">
            <label>Não preencha este campo</label><input name="website" tabindex="-1" autocomplete="off">
          </div>

          <h2>Sobre você</h2>
          <div class="row">
            <div><label>Empresa *</label><input name="empresa" required maxlength="150" value="${d('empresa')}" placeholder="Nome da empresa"></div>
            <div><label>CNPJ <span class="muted">(opcional)</span></label><input name="cnpj" maxlength="18" value="${d('cnpj')}" placeholder="00.000.000/0000-00"></div>
          </div>
          <div class="row">
            <div><label>Seu nome *</label><input name="contato" required maxlength="120" value="${d('contato')}" placeholder="Com quem devemos falar"></div>
            <div><label>Telefone / WhatsApp *</label><input name="telefone" required maxlength="30" value="${d('telefone')}" placeholder="(00) 00000-0000"></div>
          </div>
          <label>E-mail <span class="muted">(para enviarmos a proposta)</span></label>
          <input name="email" type="email" maxlength="150" value="${d('email')}" placeholder="voce@empresa.com">

          <h2 style="margin-top:22px">Sobre a carga</h2>
          <div class="row">
            <div><label>Origem (coleta) *</label><input name="origem" required maxlength="150" value="${d('origem')}" placeholder="Cidade - UF"></div>
            <div><label>Destino (entrega) *</label><input name="destino" required maxlength="150" value="${d('destino')}" placeholder="Cidade - UF"></div>
          </div>
          <label>O que será transportado? *</label>
          <input name="produto" required maxlength="150" value="${d('produto')}" placeholder="Ex: eletrônicos, alimentos, peças...">
          <label class="check"><input type="checkbox" name="produto_quimico" value="sim" ${dados.produto_quimico === 'sim' ? 'checked' : ''}> ⚠ É produto químico / perigoso <span class="muted">(exige motorista com curso MOPP)</span></label>
          <div class="row">
            <div><label>Peso aproximado (kg)</label><input name="peso_kg" type="number" step="0.01" min="0" value="${d('peso_kg')}" placeholder="1200"></div>
            <div><label>Volume</label><input name="volume" maxlength="100" value="${d('volume')}" placeholder="Ex: 15 m³ ou 20 volumes"></div>
            <div><label>Valor da mercadoria (R$)</label><input name="valor_mercadoria" type="number" step="0.01" min="0" value="${d('valor_mercadoria')}" placeholder="50000"></div>
          </div>
          <div class="row">
            <div><label>Tipo de veículo</label><select name="tipo_veiculo">${optsVeic}</select></div>
            <div><label>Data desejada da coleta</label><input name="data_coleta" type="date" value="${d('data_coleta')}"></div>
            <div><label>Data desejada da entrega</label><input name="data_entrega" type="date" value="${d('data_entrega')}"></div>
          </div>
          <label>Observações</label>
          <textarea name="observacoes" maxlength="1500" placeholder="Horário de coleta, necessidade de equipamentos, outras informações...">${d('observacoes')}</textarea>
          <br><button type="submit">Enviar solicitação</button>
        </form>
      </div>
    </div>
  `, true);
}

// Confirmacao publica
export function paginaSolicitacaoEnviada(s) {
  return layout('Solicitação enviada', `
    <div style="max-width:620px;margin:40px auto">
      <div class="card" style="text-align:center">
        <h1 style="margin-top:0">✅ Solicitação enviada!</h1>
        <p>Recebemos o seu pedido de cotação <strong>${esc(s.origem)} → ${esc(s.destino)}</strong>.</p>
        <p><strong>${esc(s.comercial)}</strong>, da nossa equipe comercial, vai entrar em contato com você em breve.</p>
        <p class="muted">Número do pedido: <strong>${esc(s.protocolo)}</strong></p>
      </div>
    </div>
  `, true);
}

const ROT_SOLIC = { nova: 'Nova', em_andamento: 'Em andamento', cotada: 'Cotação criada', descartada: 'Descartada' };
const tagSolic = (st) => {
  const cls = { nova: 'aberta', em_andamento: 'em_andamento', cotada: 'fechada' }[st];
  return cls ? `<span class="tag ${cls}">${esc(ROT_SOLIC[st] || st)}</span>` : `<span class="tag" style="background:#e2e8f0;color:#475569">${esc(ROT_SOLIC[st] || st)}</span>`;
};

// Caixa de entrada das solicitacoes (interno)
export function paginaSolicitacoes(lista, { filtro, links, contagem }) {
  const abas = [['', 'Todas'], ['nova', 'Novas'], ['em_andamento', 'Em andamento'], ['cotada', 'Cotação criada'], ['descartada', 'Descartadas']]
    .map(([id, nome]) => `<a href="/solicitacoes${id ? `?status=${id}` : ''}" class="fin-aba ${filtro === id ? 'ativa' : ''}">${nome}${contagem[id || 'todas'] ? ` (${contagem[id || 'todas']})` : ''}</a>`).join('');
  const linhas = lista.map((s) => `
    <tr>
      <td><a href="/solicitacoes/${s.id}">#${s.id}</a><br><span class="muted">${fmtData(s.criado_em)}</span></td>
      <td><strong>${esc(s.empresa)}</strong><br><span class="muted">${esc(s.contato)}${s.telefone ? ' · ' + esc(s.telefone) : ''}</span></td>
      <td>${esc(s.origem)} → ${esc(s.destino)}<br><span class="muted">${esc(s.produto || '')}${s.produto_quimico === 'sim' ? ' ⚠ químico' : ''}</span></td>
      <td>${esc(s.comercial)}</td>
      <td>${tagSolic(s.status)}</td>
      <td><a class="btn" style="padding:6px 12px;font-size:13px" href="/solicitacoes/${s.id}">Abrir</a></td>
    </tr>`).join('') || '<tr><td colspan="6" class="muted">Nenhuma solicitação por aqui.</td></tr>';
  const linkRow = (rot, url) => `
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:6px 0">
      <span style="min-width:150px;font-weight:600">${esc(rot)}</span>
      <input readonly value="${esc(url)}" onclick="this.select()" style="flex:1;min-width:240px;padding:7px">
      <button type="button" style="padding:7px 12px;font-size:13px" onclick="var i=this.previousElementSibling;i.select();navigator.clipboard&&navigator.clipboard.writeText(i.value);this.textContent='✔ Copiado';var b=this;setTimeout(function(){b.textContent='Copiar'},1800)">Copiar</button>
    </div>`;
  return layout('Solicitações de cotação', `
    <h1>📨 Solicitações de cotação</h1>
    <div class="card">
      <h2 style="margin-top:0">🔗 Links para enviar ao cliente</h2>
      <p class="muted">O cliente preenche os dados da cotação e o pedido chega aqui na hora, já cadastrado como lead. O comercial responsável é avisado por e-mail.</p>
      ${linkRow('Link geral (divide entre os comerciais)', links.geral)}
      ${links.porComercial.map((l) => linkRow(`Direto para ${l.nome}`, l.url)).join('')}
    </div>
    <div class="fin-abas">
      <div class="abas">${abas}</div>
    </div>
    <div class="card">
      <div class="tabela-wrap"><table>
        <thead><tr><th>Pedido</th><th>Cliente</th><th>Carga e rota</th><th>Comercial</th><th>Situação</th><th></th></tr></thead>
        <tbody>${linhas}</tbody>
      </table></div>
    </div>
  `);
}

// Detalhe da solicitacao (interno)
export function paginaSolicitacaoDetalhe(s, { lead, cotacao, aviso }) {
  const acao = (status, rot, estilo = '') => `
    <form method="post" action="/solicitacoes/${s.id}/status" style="margin:0">
      <input type="hidden" name="status" value="${status}">
      <button type="submit" style="padding:7px 14px;font-size:13px;${estilo}">${rot}</button>
    </form>`;
  const claro = 'background:#fff;color:#111317;border:1px solid #cbd5e1';
  return layout(`Solicitação #${s.id}`, `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
      <h1 style="margin:0">Solicitação #${s.id} ${tagSolic(s.status)}</h1>
      <a class="btn" style="background:#475569" href="/solicitacoes">← Voltar</a>
    </div>
    <br>
    ${aviso ? `<div class="ok">${esc(aviso)}</div><br>` : ''}
    <div class="card">
      <h2 style="margin-top:0">Cliente</h2>
      <div class="row">
        <div><label>Empresa</label>${esc(s.empresa)}</div>
        <div><label>CNPJ</label>${esc(s.cnpj || '—')}</div>
        <div><label>Responsável</label>${esc(s.comercial)}</div>
      </div>
      <div class="row">
        <div><label>Contato</label>${esc(s.contato)}</div>
        <div><label>Telefone</label>${esc(s.telefone || '—')}</div>
        <div><label>E-mail</label>${esc(s.email || '—')}</div>
      </div>
      <p class="muted" style="margin-bottom:0">Recebida em ${fmtData(s.criado_em)} · protocolo ${esc(s.protocolo)}
        ${lead ? ` · Lead: <a href="/leads/${lead.id}">${esc(lead.empresa)}</a>` : ''}</p>
    </div>
    <div class="card">
      <h2 style="margin-top:0">Carga e rota</h2>
      <div class="row">
        <div><label>Origem → Destino</label>${esc(s.origem)} → ${esc(s.destino)}</div>
        <div><label>Produto</label>${esc(s.produto || '—')} ${s.produto_quimico === 'sim' ? '<span class="tag em_andamento">⚠ Químico</span>' : ''}</div>
        <div><label>Tipo de veículo</label>${esc(s.tipo_veiculo || 'A definir')}</div>
      </div>
      <div class="row">
        <div><label>Peso</label>${s.peso_kg != null && s.peso_kg !== '' ? esc(s.peso_kg) + ' kg' : '—'}</div>
        <div><label>Volume</label>${esc(s.volume || '—')}</div>
        <div><label>Valor da mercadoria</label>${s.valor_mercadoria != null && s.valor_mercadoria !== '' ? fmtMoeda(s.valor_mercadoria) : '—'}</div>
      </div>
      <div class="row">
        <div><label>Coleta desejada</label>${s.data_coleta ? fmtDataSimples(s.data_coleta) : '—'}</div>
        <div><label>Entrega desejada</label>${s.data_entrega ? fmtDataSimples(s.data_entrega) : 'A combinar'}</div>
        <div></div>
      </div>
      ${s.observacoes ? `<label>Observações do cliente</label><div style="white-space:pre-wrap" class="muted">${esc(s.observacoes)}</div>` : ''}
    </div>
    <div class="card">
      <h2 style="margin-top:0">Andamento</h2>
      ${cotacao ? `<p>✅ Cotação criada: <a href="/cotacoes/${cotacao.id}">#${cotacao.id}</a></p>` : ''}
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
        ${s.status !== 'cotada' ? `<a class="btn" href="/cotacoes/nova?solicitacao=${s.id}">📦 Gerar cotação com estes dados</a>` : ''}
        ${s.status === 'nova' ? acao('em_andamento', '▶ Assumir / em andamento', claro) : ''}
        ${s.status !== 'descartada' && s.status !== 'cotada' ? acao('descartada', '🗑 Descartar', 'background:#fff;color:#b91c1c;border:1px solid #fca5a5') : ''}
        ${s.status === 'descartada' ? acao('nova', '↩ Reabrir', claro) : ''}
        ${lead ? `<a class="btn" style="background:#475569" href="/leads/${lead.id}">🎯 Ver lead</a>` : ''}
      </div>
    </div>
  `);
}


// ---------------- ADMIN: IMPORTACAO DO HISTORICO (so ADM) ----------------
export function paginaImportarHistorico({ previa = null, token = '', erro = null, resultado = null, mapeamento = [] } = {}) {
  const resumo = previa?.resumo;
  const moedaOuTraco = (v) => v == null ? '<span class="muted">—</span>' : fmtMoeda(v);
  const linhas = (previa?.registros || []).slice(0, 60).map((r) => `
    <tr>
      <td>${r.linha}</td><td>${fmtDataSimples(r.data)}</td><td><strong>${esc(r.cliente)}</strong><br><span class="muted">${esc(r.comercial)}</span></td>
      <td>${esc(r.parceiro)}</td><td>${esc(r.origem)} → ${esc(r.destino)}</td>
      <td>${moedaOuTraco(r.valorFreteCliente ?? r.valorFrete)}</td><td>${moedaOuTraco(r.valorFrete)}</td>
      <td>${(Number(r.percentual) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 4 })}%</td>
      <td>${fmtMoeda(r.profitStractton)}</td><td>${fmtMoeda(r.profitParceiro)}</td>
      <td>${r.cancelada ? '<span class="tag cancelada">Cancelada</span>' : r.recebido ? '<span class="tag fechada">Pago</span>' : '<span class="tag em_andamento">A receber</span>'}</td>
    </tr>`).join('');
  const erros = (previa?.erros || []).slice(0, 100).map((e) => `<li><strong>Linha ${e.linha}:</strong> ${esc(e.texto)}<br><span class="muted">${esc(e.dados)}</span></li>`).join('');
  const avisos = (previa?.avisos || []).slice(0, 100).map((a) => `<li><strong>Linha ${a.linha}:</strong> ${esc(a.texto)}</li>`).join('');
  const mapa = mapeamento.map((m) => `<tr><td>${esc(m.cliente)}</td><td>${esc(m.comercial)}</td></tr>`).join('');
  const blocoResultado = resultado ? `
    <div class="ok"><strong>✅ Importação concluída.</strong><br>
      ${resultado.criadas} operações criadas · ${resultado.canceladas} canceladas preservadas · ${resultado.duplicadas} duplicadas ignoradas
      ${resultado.atualizadas ? ` · ${resultado.atualizadas} operações existentes atualizadas com os dados financeiros completos` : ''}.
    </div><br>` : '';
  const blocoPrevia = previa ? `
    <div class="card">
      <h2 style="margin-top:0">2. Conferência antes de gravar</h2>
      <div class="kpis">
        <div class="kpi verd"><div class="n">${resumo.encontradas}</div><div class="l">Prontas para importar</div></div>
        <div class="kpi amar"><div class="n">${resumo.erros}</div><div class="l">Com erro (não serão importadas)</div></div>
        <div class="kpi"><div class="n">${resumo.duplicadasArquivo}</div><div class="l">Duplicadas no arquivo</div></div>
      </div>
      ${erros ? `<div class="warn" style="margin-top:16px"><strong>Linhas que não serão importadas:</strong><ul>${erros}</ul></div>` : ''}
      ${avisos ? `<div style="background:#fff7ed;border:1px solid #fed7aa;padding:12px;border-radius:8px;margin-top:16px"><strong>Avisos:</strong><ul>${avisos}</ul></div>` : ''}
      <div class="tabela-wrap" style="margin-top:16px"><table>
        <thead><tr><th>Linha</th><th>Data</th><th>Cliente / comercial</th><th>Parceiro</th><th>Rota</th><th>Valor Frete</th><th>Frete sem Profit</th><th>%</th><th>Profit Stractton</th><th>Profit parceiro</th><th>Situação</th></tr></thead>
        <tbody>${linhas || '<tr><td colspan="11">Nenhuma linha válida.</td></tr>'}</tbody>
      </table></div>
      ${resumo.encontradas > 60 ? '<p class="muted">Mostrando as primeiras 60 operações. Todas as linhas válidas serão importadas.</p>' : ''}
    </div>
    <div class="card">
      <h2 style="margin-top:0">3. Confirmar a importação</h2>
      <p class="muted">“Pago” será marcado como recebido na data da operação. O pagamento do Profit do parceiro ficará pendente até ser confirmado. Registros cancelados ficam no histórico e não entram no faturamento.</p>
      <form method="post" action="/admin/importar/confirmar" onsubmit="return confirm('Importar os registros conferidos para o sistema?');">
        <input type="hidden" name="token" value="${esc(token)}">
        <label class="check"><input type="checkbox" name="backup" value="sim" required> Confirmo que baixei e guardei o backup JSON antes da importação.</label>
        <div class="row">
          <div><label>Digite <strong>IMPORTAR</strong></label><input name="confirmacao" autocomplete="off" placeholder="IMPORTAR" required></div>
          <div><label>Sua senha</label><input name="senha" type="password" autocomplete="current-password" required></div>
        </div>
        <br><button type="submit" ${resumo.encontradas ? '' : 'disabled'}>📥 Importar ${resumo.encontradas} operações</button>
      </form>
    </div>` : '';

  return layout('Importar histórico', `
    <h1>📥 Importar histórico de operações</h1>
    ${blocoResultado}
    ${erro ? `<div class="warn">${esc(erro)}</div><br>` : ''}
    <div class="card">
      <h2 style="margin-top:0">1. Backup e arquivo</h2>
      <p>Antes de importar, baixe uma cópia dos dados atuais. A importação não apaga registros e ignora operações já importadas.</p>
      <a class="btn" href="/admin/backup.json">⬇ Baixar backup JSON</a>
      <form method="post" action="/admin/importar/previsualizar" enctype="multipart/form-data" style="margin-top:18px">
        <label>Planilha Controle Stractton em CSV UTF-8</label>
        <input type="file" name="planilha" accept=".csv,text/csv" required>
        <p class="muted">No Excel ou Google Planilhas, use “Baixar/Salvar como CSV”. Arquivos Excel .xlsx precisam ser exportados para CSV.</p>
        <button type="submit">Conferir arquivo sem gravar</button>
      </form>
    </div>
    ${blocoPrevia}
    <details class="card"><summary style="cursor:pointer;font-weight:700">Comerciais definidos por cliente</summary>
      <div class="tabela-wrap" style="margin-top:12px"><table><thead><tr><th>Cliente</th><th>Comercial</th></tr></thead><tbody>${mapa}</tbody></table></div>
    </details>
    <p class="muted">A seção “Financeiro Stractton” e os quadros de totais no fim da planilha não são importados nesta etapa. As colunas Valor Frete, frete sem Profit, valor após 2%, Profit total, Profit Stractton e Profit do parceiro são preservadas nas operações históricas.</p>
  `);
}

// ---------------- ADMIN: BACKUP E LIMPEZA DE DADOS (so ADM) ----------------
export function paginaAdminDados(c, { erro, ok }) {
  const linha = (id, nome, desc, qtd, marcado = true) => `
    <label class="check" style="display:block;margin:10px 0;padding:10px 12px;border:1px solid var(--borda);border-radius:10px">
      <input type="checkbox" name="${id}" value="sim" ${marcado ? 'checked' : ''}> <strong>${nome}</strong> <span class="tag aberta">${qtd}</span>
      <div class="muted" style="margin-left:24px">${desc}</div>
    </label>`;
  return layout('Limpar dados', `
    <h1>🧹 Limpar dados de teste</h1>
    ${ok ? '<div class="ok">✅ Dados apagados. O sistema está pronto para começar a usar.</div><br>' : ''}
    ${erro ? `<div class="warn">${esc(erro)}</div><br>` : ''}
    <div class="card">
      <h2 style="margin-top:0">1. Faça um backup antes</h2>
      <p class="muted">Apagar não tem volta. Baixe uma cópia de tudo (sem as senhas dos usuários) e guarde o arquivo.</p>
      <a class="btn" href="/admin/backup.json">⬇ Baixar backup (JSON)</a>
    </div>
    <div class="card">
      <h2 style="margin-top:0">2. Escolha o que apagar</h2>
      <form method="post" action="/admin/dados/limpar" onsubmit="return confirm('Tem certeza? Os dados marcados serão apagados DEFINITIVAMENTE.');">
        ${linha('cotacoes', 'Cotações e solicitações de clientes', 'Cotações, respostas dos parceiros, dados de veículo/motorista, anexos registrados, financeiro a receber e profit dos parceiros, e as solicitações recebidas pelo link.', c.cotacoes + ' cotações · ' + c.solicitacoes + ' solicitações')}
        ${linha('leads', 'Leads e histórico de contatos', 'Todos os leads, com o histórico de contatos.', c.leads + ' leads · ' + c.lead_contatos + ' contatos')}
        ${linha('despesas', 'Contas a pagar da empresa', 'Todas as contas lançadas em Financeiro > Contas a pagar.', c.despesas + ' contas')}
        ${linha('parceiros', 'Parceiros cadastrados', 'Só pode ser apagado junto com as cotações. Deixe desmarcado se os parceiros cadastrados são reais.', c.parceiros + ' parceiros', false)}
        <p class="muted">👥 Os <strong>usuários e senhas</strong> (${c.usuarios}) <strong>nunca</strong> são apagados.</p>
        <h2>3. Confirme</h2>
        <div class="row">
          <div><label>Digite <strong>LIMPAR</strong></label><input name="confirmacao" autocomplete="off" placeholder="LIMPAR"></div>
          <div><label>Sua senha</label><input name="senha" type="password" autocomplete="current-password" placeholder="••••••••"></div>
        </div>
        <br><button type="submit" style="background:#b91c1c;color:#fff;border-color:#7f1d1d">🗑 Apagar dados selecionados</button>
      </form>
      <p class="muted" style="margin-bottom:0">Arquivos enviados (comprovantes, CNH e MOPP) ficam guardados no Supabase Storage e não são apagados aqui. Se quiser, exclua-os no painel do Supabase.</p>
    </div>
  `);
}

// ---------------- RELATORIO FINANCEIRO por Cliente / Parceiro (interno) ----------------
export function paginaRelatorioFinanceiro(r) {
  const rotulo = r.por === 'parceiro' ? 'Parceiro' : 'Cliente';
  const opts = ['<option value="">Todos</option>']
    .concat(r.nomes.map((n) => `<option value="${esc(n)}" ${n === r.filtro ? 'selected' : ''}>${esc(n)}</option>`)).join('');
  const qs = `por=${esc(r.por)}&nome=${encodeURIComponent(r.filtro)}`;

  const tot = r.grupos.reduce((a, g) => ({
    qtd: a.qtd + g.qtd, bruto: a.bruto + g.bruto, ir: a.ir + g.ir, bonificacao: a.bonificacao + g.bonificacao, liquidoAposIR: a.liquidoAposIR + g.liquidoAposIR,
  }), { qtd: 0, bruto: 0, ir: 0, bonificacao: 0, liquidoAposIR: 0 });

  const resumo = r.grupos.map((g) => `
    <tr><td><strong>${esc(g.nome)}</strong></td><td>${g.qtd}</td><td>${fmtMoeda(g.valorFrete)}</td>
    <td>${fmtMoeda(g.bruto)}</td><td>${fmtMoeda(g.ir)}</td><td>${fmtMoeda(g.bonificacao)}</td><td><strong>${fmtMoeda(g.liquidoAposIR)}</strong></td></tr>`).join('')
    || '<tr><td colspan="7" class="muted">Nenhuma cotação fechada para este filtro.</td></tr>';

  const detalhe = r.itens.map((i) => `
    <tr><td><a href="/cotacoes/${i.id}">#${i.id}</a></td><td>${esc(r.por === 'parceiro' ? i.clienteNome : i.parceiroNome)}</td>
    <td>${esc(i.origem)} → ${esc(i.destino)}</td><td>${fmtMoeda(i.valor_fechado)}</td><td>${fmtMoeda(i.bruto)}</td>
    <td>${fmtMoeda(i.ir)}</td><td>${fmtMoeda(i.bonificacao)}</td><td>${fmtMoeda(i.liquidoAposIR)}</td>
    <td>${i.recebido ? 'Recebido' : 'A receber'}</td></tr>`).join('')
    || '<tr><td colspan="9" class="muted">—</td></tr>';

  return layout(`Relatório por ${rotulo}`, `
    <h1>📊 Relatório financeiro por ${rotulo}</h1>
    <p class="muted">Apenas cotações fechadas. Bruto = percentual da cotação sobre o frete + Profit Stractton. Nas novas cotações, o percentual padrão é 2%; registros históricos preservam a planilha. IR = 10% do bruto. Líquido = bruto − IR − Profit do parceiro.</p>
    <div class="card">
      <form method="get" action="/financeiro/relatorio" style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin:0">
        <div><label style="margin:0 0 2px">Agrupar por</label>
          <select name="por" style="padding:6px"><option value="cliente" ${r.por === 'cliente' ? 'selected' : ''}>Cliente</option><option value="parceiro" ${r.por === 'parceiro' ? 'selected' : ''}>Parceiro</option></select></div>
        <div><label style="margin:0 0 2px">${rotulo}</label><select name="nome" style="padding:6px">${opts}</select></div>
        <button type="submit" style="padding:7px 14px;font-size:13px">Filtrar</button>
        <a class="btn" href="/financeiro/relatorio.csv?${qs}">⬇️ Baixar planilha (Excel/CSV)</a>
        <a class="btn" style="background:#475569" href="/financeiro">← Financeiro</a>
      </form>
    </div>
    <br>
    <div class="card"><h2>Resumo por ${rotulo}</h2>
      <div class="tabela-wrap"><table>
        <thead><tr><th>${rotulo}</th><th>Cotações</th><th>Valor dos fretes</th><th>Bruto</th><th>IR (10%)</th><th>Profit do parceiro</th><th>Líquido</th></tr></thead>
        <tbody>${resumo}
        <tr><td><strong>TOTAL</strong></td><td><strong>${tot.qtd}</strong></td><td></td><td><strong>${fmtMoeda(tot.bruto)}</strong></td><td><strong>${fmtMoeda(tot.ir)}</strong></td><td><strong>${fmtMoeda(tot.bonificacao)}</strong></td><td><strong>${fmtMoeda(tot.liquidoAposIR)}</strong></td></tr></tbody>
      </table></div></div>
    <br>
    <div class="card"><h2>Detalhe das cotações</h2>
      <div class="tabela-wrap"><table>
        <thead><tr><th>#</th><th>${r.por === 'parceiro' ? 'Cliente' : 'Parceiro'}</th><th>Trajeto</th><th>Frete</th><th>Bruto</th><th>IR (10%)</th><th>Profit do parceiro</th><th>Líquido</th><th>Situação</th></tr></thead>
        <tbody>${detalhe}</tbody>
      </table></div></div>
  `);
}

// ======================= MODULO LEADS =======================
const pct = (n) => `${Number(n || 0).toFixed(1).replace('.', ',')}%`;
const tagEtapa = (id) => `<span class="tag etapa-${esc(id)}">${esc(nomeEtapa(id))}</span>`;
const optsEtapa = (sel) => ETAPAS.map((e) => `<option value="${e.id}" ${e.id === sel ? 'selected' : ''}>${e.nome}</option>`).join('');

// Celula "proximo contato" destacando atrasos
const celProximo = (l, hoje) => {
  const st = statusFollowUp(l, hoje);
  const txt = l.proximo_contato ? fmtDataSimples(l.proximo_contato) : '—';
  if (st === 'atrasado') return `<span class="atrasado">⚠️ ${txt}</span>`;
  if (st === 'hoje') return `<strong>📞 Hoje</strong>`;
  return txt;
};

export function paginaLeadsPainel(p) {
  const kpiEtapas = ETAPAS.map((e) =>
    `<div class="kpi"><div class="n">${p.porEtapa[e.id] || 0}</div><div class="l">${e.nome}</div></div>`).join('');

  const tabelaFollow = (lista, vazio) => lista.length ? `
    <div class="tabela-wrap"><table>
      <thead><tr><th>Lead</th><th>Comercial</th><th>Etapa</th><th>Próximo contato</th></tr></thead>
      <tbody>${lista.map((l) => `
        <tr>
          <td><a href="/leads/${l.id}">${esc(l.empresa)}</a><br><span class="muted">${esc(l.contato || '')}</span></td>
          <td>${esc(l.comercial)}</td>
          <td>${tagEtapa(l.etapa)}</td>
          <td>${celProximo(l, p.hoje)}</td>
        </tr>`).join('')}</tbody>
    </table></div>` : `<p class="muted">${vazio}</p>`;

  const linhasCom = Object.entries(p.porComercial).map(([nome, m]) => `
    <tr>
      <td><strong>${esc(nome)}</strong></td><td>${m.total}</td><td>${m.emAberto}</td>
      <td>${m.ganhos}</td><td>${m.perdidos}</td><td>${pct(m.conversao)}</td>
      <td>${m.comCotacao}</td><td>${m.comNegocio}</td>
    </tr>`).join('');

  // Vinculo Lead x Cotacao: quantos leads estao fechando negocio
  const v = p.vinculo;
  const linhasFechados = v.leadsFechados.map((x) => `
    <tr>
      <td><a href="/leads/${x.lead.id}">${esc(x.lead.empresa)}</a><br><span class="muted">${esc(x.lead.contato || '')}</span></td>
      <td>${esc(x.lead.comercial)}</td>
      <td>${x.fechadas} de ${x.cotacoes}</td>
      <td>${fmtMoeda(x.faturamento)}</td>
    </tr>`).join('');
  const blocoVinculo = `
    <div class="card">
      <h2>🔗 Leads × Cotações — negócios fechados</h2>
      <p class="muted">Um lead conta como <strong>negócio fechado</strong> quando tem ao menos uma cotação fechada (parceiro vencedor definido).</p>
      <div class="kpis">
        <div class="kpi azul"><div class="n">${v.leadsComCotacao}</div><div class="l">Leads com cotação (${pct(v.pctComCotacao)})</div></div>
        <div class="kpi verd"><div class="n">${v.leadsComNegocio}</div><div class="l">Leads com negócio fechado (${pct(v.pctNegocio)})</div></div>
        <div class="kpi amar"><div class="n">${v.cotacoesFechadas} / ${v.cotacoes}</div><div class="l">Cotações fechadas / geradas</div></div>
        <div class="kpi roxo"><div class="n">${fmtMoeda(v.faturamento)}</div><div class="l">Faturamento gerado (líquido ${fmtMoeda(v.liquido)})</div></div>
      </div>
      ${v.leadsFechados.length ? `
      <br><div class="tabela-wrap"><table>
        <thead><tr><th>Lead</th><th>Comercial</th><th>Cotações fechadas</th><th>Faturamento gerado</th></tr></thead>
        <tbody>${linhasFechados}</tbody>
      </table></div>` : '<p class="muted">Nenhum lead com negócio fechado ainda.</p>'}
    </div>`;

  return layout('Painel de Leads', `
    <h1>🎯 Painel de Leads</h1>
    <div class="kpis">
      <div class="kpi azul"><div class="n">${p.total}</div><div class="l">Total de leads</div></div>
      <div class="kpi amar"><div class="n">${p.emAberto}</div><div class="l">Em aberto</div></div>
      <div class="kpi verd"><div class="n">${p.ganhos}</div><div class="l">Ganhos</div></div>
      <div class="kpi roxo"><div class="n">${pct(p.conversao)}</div><div class="l">Conversão (ganhos ÷ total)</div></div>
    </div>
    <br>
    ${blocoVinculo}
    <div class="card">
      <h2>Funil de vendas</h2>
      <div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(125px,1fr))">${kpiEtapas}</div>
    </div>
    <div class="card">
      <h2>⚠️ Follow-ups atrasados (${p.atrasados.length})</h2>
      ${tabelaFollow(p.atrasados, 'Nenhum contato atrasado. 👏')}
    </div>
    <div class="card">
      <h2>📞 Para contatar hoje (${p.paraHoje.length})</h2>
      ${tabelaFollow(p.paraHoje, 'Nenhum contato agendado para hoje.')}
    </div>
    <div class="card">
      <h2>Desempenho por comercial</h2>
      <div class="tabela-wrap"><table>
        <thead><tr><th>Comercial</th><th>Leads</th><th>Em aberto</th><th>Ganhos</th><th>Perdidos</th><th>Conversão</th><th>Com cotação</th><th>Negócio fechado</th></tr></thead>
        <tbody>${linhasCom}</tbody>
      </table></div>
    </div>
    <div class="card"><a class="btn" href="/leads/novo">+ Novo lead</a> &nbsp;<a class="btn" style="background:#475569" href="/leads">Ver todos os leads</a></div>
  `);
}

const cnpjFmt = (v) => {
  const c = String(v ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return c.length === 14 ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}` : c;
};
const tagSituacao = (sit) => {
  if (!sit) return '<span class="muted">—</span>';
  const ativa = /ativa/i.test(sit);
  return `<span class="tag ${ativa ? 'fechada' : 'em_andamento'}">${ativa ? '✅' : '⚠'} ${esc(sit)}</span>`;
};

export function paginaLeadsLista(lista, filtros, ctx) {
  const { comerciais, hoje, msg } = ctx;
  const optsCom = ['<option value="">Todos</option>']
    .concat(comerciais.map((c) => `<option value="${esc(c)}" ${filtros.comercial === c ? 'selected' : ''}>${esc(c)}</option>`)).join('');
  const optsEt = ['<option value="">Todas</option>']
    .concat(ETAPAS.map((e) => `<option value="${e.id}" ${filtros.etapa === e.id ? 'selected' : ''}>${e.nome}</option>`)).join('');

  const linhas = lista.map((l) => `
    <tr>
      <td><a href="/leads/${l.id}">#${l.id}</a></td>
      <td><strong>${esc(l.empresa)}</strong>${l.cnpj ? `<br><span class="muted">CNPJ ${esc(cnpjFmt(l.cnpj))}</span>` : ''}<br><span class="muted">${esc(l.contato || '')}</span></td>
      <td>${esc(l.telefone || '—')}</td>
      <td>${esc(l.origem || '—')}</td>
      <td>${esc(l.comercial)}</td>
      <td>${tagEtapa(l.etapa)}</td>
      <td>${celProximo(l, hoje)}</td>
    </tr>`).join('') || '<tr><td colspan="7" class="muted">Nenhum lead encontrado.</td></tr>';

  return layout('Leads', `
    <h1>Leads</h1>
    ${msg ? `<div class="ok">${esc(msg)}</div><br>` : ''}
    <div class="card">
      <form method="get" action="/leads">
        <div class="row">
          <div><label>Buscar</label><input name="q" value="${esc(filtros.q || '')}" placeholder="Empresa, CNPJ, contato, telefone ou e-mail"></div>
          <div><label>Etapa</label><select name="etapa">${optsEt}</select></div>
          <div><label>Comercial</label><select name="comercial">${optsCom}</select></div>
        </div>
        <br><button type="submit">Filtrar</button> &nbsp;<a class="btn" style="background:#475569" href="/leads/novo">+ Novo lead</a>
      </form>
    </div>
    <div class="card">
      <p class="muted">${lista.length} lead(s)</p>
      <div class="tabela-wrap"><table>
        <thead><tr><th>#</th><th>Lead</th><th>Telefone</th><th>Origem</th><th>Comercial</th><th>Etapa</th><th>Próximo contato</th></tr></thead>
        <tbody>${linhas}</tbody>
      </table></div>
    </div>
  `);
}

// Campos do lead (usados no cadastro e na edicao)
function camposLead(l, comerciais) {
  const v = (k) => esc(l?.[k] ?? '');
  const optsCom = ['<option value="">Selecione...</option>']
    .concat(comerciais.map((c) => `<option value="${esc(c)}" ${l?.comercial === c ? 'selected' : ''}>${esc(c)}</option>`)).join('');
  const optsOri = ['<option value="">Selecione...</option>']
    .concat(ORIGENS.map((o) => `<option value="${esc(o)}" ${l?.origem === o ? 'selected' : ''}>${esc(o)}</option>`)).join('');
  const cnpjMostrado = (() => {
    const c = String(l?.cnpj ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    return c.length === 14 ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}` : c;
  })();
  return `
    <div class="row">
      <div style="flex:2">
        <label>CNPJ <span class="muted">(digite e os dados da empresa são preenchidos automaticamente)</span></label>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <input id="cnpj-campo" name="cnpj" value="${esc(cnpjMostrado)}" maxlength="18" placeholder="00.000.000/0000-00" autocomplete="off" style="flex:1;min-width:200px">
          <button type="button" id="cnpj-buscar" style="white-space:nowrap">🔍 Buscar dados</button>
        </div>
        <div id="cnpj-msg" class="muted" style="margin-top:4px"></div>
      </div>
    </div>
    <div class="row">
      <div style="flex:2"><label>Razão social</label><input name="razao_social" maxlength="200" value="${v('razao_social')}" placeholder="Preenchido pelo CNPJ"></div>
      <div><label>Situação cadastral</label><input name="situacao_cadastral" maxlength="60" value="${v('situacao_cadastral')}" placeholder="Ex: ATIVA"></div>
    </div>
    <div class="row">
      <div><label>Atividade principal</label><input name="atividade" maxlength="200" value="${v('atividade')}" placeholder="Preenchido pelo CNPJ"></div>
      <div><label>Endereço</label><input name="endereco" maxlength="300" value="${v('endereco')}" placeholder="Rua, número, bairro, cidade/UF, CEP"></div>
    </div>
    <div class="row">
      <div><label>Empresa *</label><input name="empresa" required value="${v('empresa')}" placeholder="Nome da empresa"></div>
      <div><label>Nome do contato</label><input name="contato" value="${v('contato')}" placeholder="Com quem falar"></div>
    </div>
    <div class="row">
      <div><label>Telefone</label><input name="telefone" value="${v('telefone')}" placeholder="(00) 00000-0000"></div>
      <div><label>E-mail</label><input name="email" type="email" value="${v('email')}" placeholder="contato@empresa.com"></div>
    </div>
    <div class="row">
      <div><label>Origem do lead</label><select name="origem">${optsOri}</select></div>
      <div><label>Comercial responsável *</label><select name="comercial" required>${optsCom}</select></div>
    </div>
    <div class="row">
      <div><label>Etapa</label><select name="etapa">${optsEtapa(l?.etapa || 'novo')}</select></div>
      <div><label>Próximo contato</label><input name="proximo_contato" type="date" value="${esc(paraInputData(l?.proximo_contato))}"></div>
    </div>
    <label>Observações</label>
    <textarea name="observacoes" placeholder="Informações importantes sobre o lead...">${v('observacoes')}</textarea>
    <script>
    // Consulta de CNPJ: mascara, validacao e preenchimento automatico do cadastro (dados da Receita Federal)
    (function () {
      var campo = document.getElementById('cnpj-campo'), btn = document.getElementById('cnpj-buscar'),
          msg = document.getElementById('cnpj-msg');
      if (!campo || !btn) return;
      var form = campo.form, ultimo = '';
      function f(nome) { return form.elements[nome]; }
      function limpar(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 14); }
      function mascara(c) {
        var r = c.slice(0, 2);
        if (c.length > 2) r += '.' + c.slice(2, 5);
        if (c.length > 5) r += '.' + c.slice(5, 8);
        if (c.length > 8) r += '/' + c.slice(8, 12);
        if (c.length > 12) r += '-' + c.slice(12, 14);
        return r;
      }
      function valido(c) {
        if (!/^[A-Z0-9]{12}[0-9]{2}$/.test(c) || /^(\\d)\\1{13}$/.test(c)) return false;
        function dv(base, pesos) {
          var soma = 0; for (var i = 0; i < base.length; i++) soma += (base.charCodeAt(i) - 48) * pesos[i];
          var r = soma % 11; return r < 2 ? 0 : 11 - r;
        }
        var d1 = dv(c.slice(0, 12), [5,4,3,2,9,8,7,6,5,4,3,2]);
        var d2 = dv(c.slice(0, 12) + d1, [6,5,4,3,2,9,8,7,6,5,4,3,2]);
        return c.slice(12) === '' + d1 + d2;
      }
      function aviso(texto, cor) { msg.textContent = texto; msg.style.color = cor || ''; }
      function buscar() {
        var c = limpar(campo.value);
        if (!valido(c)) { aviso(c.length === 14 ? '❌ CNPJ inválido. Confira os números.' : 'Digite os 14 caracteres do CNPJ.', '#b91c1c'); return; }
        aviso('⏳ Consultando a Receita Federal...'); btn.disabled = true; ultimo = c;
        fetch('/api/cnpj?numero=' + encodeURIComponent(c), { credentials: 'same-origin' })
          .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
          .then(function (x) {
            if (!x.ok) { aviso('❌ ' + (x.j.erro || 'Não foi possível consultar.'), '#b91c1c'); return; }
            var d = x.j, emp = f('empresa'), tel = f('telefone'), em = f('email');
            // preenche o que esta vazio ou o que a propria consulta preencheu antes (nunca sobrescreve o que a pessoa digitou)
            function preencher(el, valor) {
              if (!el) return;
              if (!el.value || el.dataset.auto === '1') { el.value = valor || ''; el.dataset.auto = valor ? '1' : ''; }
            }
            preencher(emp, d.empresa); preencher(tel, d.telefone); preencher(em, d.email);
            // dados da Receita: sempre refletem o CNPJ consultado
            f('razao_social').value = d.razao_social || ''; f('endereco').value = d.endereco || '';
            f('atividade').value = d.atividade || ''; f('situacao_cadastral').value = d.situacao || '';
            campo.value = d.cnpj_formatado || mascara(c);
            var ativa = !d.situacao || /ativa/i.test(d.situacao);
            if (d.leadExistente) {
              msg.innerHTML = ''; var a = document.createElement('a'); a.href = '/leads/' + d.leadExistente.id; a.target = '_blank';
              a.textContent = d.leadExistente.empresa + ' (#' + d.leadExistente.id + ')';
              msg.appendChild(document.createTextNode('⚠ Já existe um lead com este CNPJ: ')); msg.appendChild(a); msg.style.color = '#b45309';
            } else {
              aviso(ativa ? '✅ Dados preenchidos. Confira e complete o restante.' : '⚠ Dados preenchidos, mas a situação cadastral é ' + d.situacao + '.', ativa ? '#166534' : '#b45309');
            }
          })
          .catch(function () { aviso('❌ Falha de conexão. Tente novamente ou preencha manualmente.', '#b91c1c'); })
          .then(function () { btn.disabled = false; });
      }
      campo.addEventListener('input', function () {
        var c = limpar(campo.value); campo.value = mascara(c);
        if (c.length < 14) { aviso(''); ultimo = ''; }
        else if (c !== ultimo) buscar();
      });
      campo.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); buscar(); } });
      btn.addEventListener('click', buscar);
      ['empresa', 'telefone', 'email'].forEach(function (n) { var el = f(n); if (el) el.addEventListener('input', function () { el.dataset.auto = ''; }); });
    })();
    </script>`;
}

export function paginaLeadNovo(comerciais, erro, dados) {
  return layout('Novo lead', `
    <h1>Novo lead</h1>
    ${erro ? `<div class="warn">${esc(erro)}</div><br>` : ''}
    <div class="card">
      <form method="post" action="/leads">
        ${camposLead(dados, comerciais)}
        <br><button type="submit">Salvar lead</button>
      </form>
    </div>
  `);
}

export function paginaLeadDetalhe(l, contatos, ctx) {
  const { comerciais, hoje, aviso, erro } = ctx;
  const optsTipo = TIPOS_CONTATO.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('');

  // Cotacoes vinculadas a este lead
  const cots = ctx.cotacoes || [];
  const fechadas = cots.filter((c) => c.status === 'fechada');
  const fatGerado = fechadas.reduce((s, c) => s + c.faturamento, 0);
  const linhasCot = cots.map((c) => `
    <tr>
      <td><a href="/cotacoes/${c.id}">#${c.id}</a></td>
      <td>${esc(c.origem)} → ${esc(c.destino)}</td>
      <td><span class="tag ${c.status}">${rotuloStatus[c.status] || c.status}</span></td>
      <td>${c.status === 'fechada' ? fmtMoeda(c.faturamento) : '<span class="muted">—</span>'}</td>
    </tr>`).join('');
  const sugestaoGanho = (fechadas.length && l.etapa !== 'ganho') ? `
    <div class="warn" style="margin-top:12px">
      Este lead já tem cotação fechada, mas ainda está na etapa <strong>${esc(nomeEtapa(l.etapa))}</strong>.
      <form method="post" action="/leads/${l.id}/ganho" style="margin:10px 0 0">
        <button type="submit">✅ Marcar lead como Ganho</button>
      </form>
    </div>` : '';
  const blocoCotacoes = `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
        <h2 style="margin:0">📦 Cotações deste lead ${fechadas.length ? '<span class="tag fechada">✅ Negócio fechado</span>' : ''}</h2>
        <a class="btn" href="/cotacoes/nova?lead=${l.id}">+ Gerar cotação</a>
      </div>
      ${cots.length ? `
      <div class="tabela-wrap"><table>
        <thead><tr><th>#</th><th>Trajeto</th><th>Status</th><th>Faturamento</th></tr></thead>
        <tbody>${linhasCot}</tbody>
      </table></div>` : '<p class="muted">Nenhuma cotação gerada para este lead ainda.</p>'}
      ${fechadas.length ? `<p class="muted" style="margin-bottom:0">Faturamento gerado por este lead: <strong>${fmtMoeda(fatGerado)}</strong></p>` : ''}
      ${sugestaoGanho}
    </div>`;

  const historico = contatos.length ? `<ul class="historico">${contatos.map((c) => `
    <li>
      <strong>${esc(c.tipo)}</strong> — ${fmtData(c.criado_em)} ${c.autor ? `<span class="muted">por ${esc(c.autor)}</span>` : ''}
      <div style="white-space:pre-wrap">${esc(c.descricao)}</div>
    </li>`).join('')}</ul>` : '<p class="muted">Nenhum contato registrado ainda.</p>';

  return layout(`Lead — ${l.empresa}`, `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
      <h1 style="margin:0">${esc(l.empresa)} ${tagEtapa(l.etapa)}</h1>
      <a class="btn" style="background:#475569" href="/leads">← Voltar à lista</a>
    </div>
    <br>
    ${aviso ? `<div class="ok">${esc(aviso)}</div><br>` : ''}
    ${erro ? `<div class="warn">${esc(erro)}</div><br>` : ''}
    <div class="card">
      ${(l.cnpj || l.razao_social || l.situacao_cadastral || l.atividade || l.endereco) ? `
      <h2 style="margin-top:0">🏢 Dados da empresa <span class="muted" style="font-size:12px;font-weight:400">(Receita Federal)</span></h2>
      <div class="row">
        <div><label>CNPJ</label>${l.cnpj ? esc(cnpjFmt(l.cnpj)) : '—'}</div>
        <div style="flex:2"><label>Razão social</label>${esc(l.razao_social || '—')}</div>
        <div><label>Situação cadastral</label>${tagSituacao(l.situacao_cadastral)}</div>
      </div>
      <div class="row">
        <div><label>Atividade principal</label>${esc(l.atividade || '—')}</div>
        <div><label>Endereço</label>${esc(l.endereco || '—')}</div>
      </div>
      <hr style="border:none;border-top:1px solid var(--borda);margin:16px 0">
      <h2 style="margin-top:0">👤 Contato</h2>` : ''}
      <div class="row">
        <div><label>Contato</label>${esc(l.contato || '—')}</div>
        <div><label>Telefone</label>${esc(l.telefone || '—')}</div>
        <div><label>E-mail</label>${esc(l.email || '—')}</div>
      </div>
      <div class="row">
        <div><label>Origem</label>${esc(l.origem || '—')}</div>
        <div><label>Comercial responsável</label>${esc(l.comercial)}</div>
        <div><label>Próximo contato</label>${celProximo(l, hoje)}</div>
      </div>
      ${l.observacoes ? `<label>Observações</label><div style="white-space:pre-wrap" class="muted">${esc(l.observacoes)}</div>` : ''}
      <p class="muted" style="margin-bottom:0">Cadastrado em ${fmtData(l.criado_em)}</p>
    </div>

    ${blocoCotacoes}

    <div class="card">
      <h2>Registrar contato</h2>
      <form method="post" action="/leads/${l.id}/contatos">
        <div class="row">
          <div><label>Tipo</label><select name="tipo">${optsTipo}</select></div>
          <div><label>Mover para a etapa</label><select name="etapa">${optsEtapa(l.etapa)}</select></div>
          <div><label>Próximo contato</label><input name="proximo_contato" type="date" value="${esc(paraInputData(l.proximo_contato))}"></div>
        </div>
        <label>O que foi conversado *</label>
        <textarea name="descricao" required placeholder="Resumo da conversa, combinados, objeções..."></textarea>
        <br><button type="submit">Salvar contato</button>
      </form>
    </div>

    <div class="card">
      <h2>Histórico de contatos</h2>
      ${historico}
    </div>

    <div class="card">
      <details>
        <summary style="cursor:pointer;font-weight:700">✏️ Editar dados do lead</summary>
        <form method="post" action="/leads/${l.id}">
          ${camposLead(l, comerciais)}
          <br><button type="submit">Salvar alterações</button>
        </form>
      </details>
      <hr style="border:none;border-top:1px solid var(--borda);margin:16px 0">
      <form method="post" action="/leads/${l.id}/excluir" style="margin:0"
            onsubmit="return confirm('Excluir este lead e todo o histórico de contatos? As cotações vinculadas serão mantidas.');">
        <button type="submit" style="background:#fff;color:#b91c1c;border-color:#fca5a5">🗑️ Excluir lead</button>
      </form>
    </div>
  `);
}

// ---------------- RELATORIO DA COTACAO (sem bloco financeiro) ----------------
// Pagina para compartilhar/imprimir. NAO mostra faturamento/comissao/bonificacao.
export function paginaRelatorio(c, convites, info) {
  const { status, vencedorNome } = info;
  const linhas = convites.map(v => {
    const ehVencedor = c.parceiro_vencedor && v.parceiro_id === c.parceiro_vencedor;
    return `
    <tr${ehVencedor ? ' style="background:#f0fdf4"' : ''}>
      <td>${esc(v.nome)} ${ehVencedor ? '🏆' : ''}</td>
      <td>${v.respondido_em ? fmtMoeda(v.valor_cotado) : '—'}</td>
      <td>${esc(v.prazo_entrega) || '—'}</td>
      <td>${esc(v.comentario) || '—'}</td>
      <td>${v.respondido_em ? fmtData(v.respondido_em) : 'aguardando'}</td>
    </tr>`;
  }).join('');

  const andamento = c.veiculo_preenchido_em ? `
    <div class="card">
      <h2>🚚 Veículo e acompanhamento</h2>
      <div class="row">
        <div><label>Placa</label>${esc(c.veiculo_placa) || '—'}</div>
        <div><label>Motorista</label>${esc(c.motorista_nome) || '—'}</div>
      </div>
      <div class="row">
        <div><label>Coletou</label>${c.coletado === 'sim' ? '✅ Sim' : c.coletado === 'nao' ? '❌ Não' : '—'}</div>
        <div><label>Entregou</label>${c.entregue === 'sim' ? '✅ Sim' : c.entregue === 'nao' ? '❌ Não' : '—'}</div>
        <div><label>Comprovante</label>${c.comprovante_url ? `<a href="${c.comprovante_url}" target="_blank">📎 Ver anexo</a>` : '—'}</div>
      </div>
    </div>` : '';

  return layout(`Relatório — Cotação #${c.id}`, `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
      <h1 style="margin:0">Relatório — Cotação #${c.id} <span class="tag ${status}">${rotuloStatus[status] || status}</span></h1>
      <button onclick="window.print()" class="btn no-print">🖨️ Imprimir / Salvar PDF</button>
    </div>
    <br>
    <div class="card">
      <h2>Dados da cotação</h2>
      <div class="row">
        <div><label>Trajeto</label>${esc(c.origem)} → ${esc(c.destino)}</div>
        <div><label>Produto</label>${esc(c.produto) || '—'}</div>
        <div><label>Tipo de veículo</label>${esc(c.tipo_veiculo)}</div>
        <div><label>Comercial responsável</label>${esc(c.comercial) || '—'}</div>
      </div>
      <div class="row">
        <div><label>Peso da carga</label>${c.peso_kg} kg</div>
        <div><label>Volume</label>${esc(c.volume) || '—'}</div>
        <div><label>Valor da mercadoria</label>${fmtMoeda(c.valor_mercadoria)}</div>
      </div>
      <div class="row">
        <div><label>Data da coleta</label>${fmtDataSimples(c.data_coleta)}</div>
        <div><label>Data da entrega</label>${c.data_entrega ? fmtDataSimples(c.data_entrega) : 'A combinar'}</div>
        <div><label>Prazo para resposta</label>${fmtData(c.prazo_resposta)}</div>
      </div>
      ${c.observacoes ? `<label>Observações</label><div class="muted">${esc(c.observacoes)}</div>` : ''}
      ${vencedorNome ? `<label>Parceiro vencedor</label>🏆 ${esc(vencedorNome)} — ${fmtMoeda(c.valor_fechado)}` : ''}
    </div>
    <div class="card">
      <h2>Respostas dos parceiros</h2>
      <div class="tabela-wrap"><table>
        <thead><tr><th>Parceiro</th><th>Valor cotado</th><th>Prazo entrega</th><th>Comentário</th><th>Respondido em</th></tr></thead>
        <tbody>${linhas}</tbody>
      </table></div>
    </div>
    ${andamento}
  `);
}

// ---------------- RESPOSTA DO PARCEIRO (EXTERNO) ----------------
// NUNCA exibir faturamento, comissao, vencedor ou valores de outros parceiros.
export function paginaRespostaParceiro(c, convite, expirada) {
  const cabecalho = `
    <div class="card">
      <h1>Solicitação de cotação</h1>
      <p>Olá <strong>${esc(convite.nome)}</strong>, você recebeu uma solicitação de cotação:</p>
      <div class="row">
        <div><label>Trajeto</label>${esc(c.origem)} → ${esc(c.destino)}</div>
        <div><label>Produto</label>${esc(c.produto) || '—'}</div>
        <div><label>Tipo de veículo</label>${esc(c.tipo_veiculo)}</div>
      </div>
      <div class="row">
        <div><label>Peso da carga</label>${c.peso_kg} kg</div>
        <div><label>Volume</label>${esc(c.volume) || '—'}</div>
        <div><label>Valor da mercadoria</label>${fmtMoeda(c.valor_mercadoria)}</div>
      </div>
      <div class="row">
        <div><label>Data da coleta</label>${fmtDataSimples(c.data_coleta)}</div>
        <div><label>Data da entrega</label>${fmtEntrega(c.data_entrega)}</div>
        <div><label>Responder até</label>${fmtData(c.prazo_resposta)}</div>
      </div>
      ${c.observacoes ? `<label>Observações</label><div class="muted">${esc(c.observacoes)}</div>` : ''}
    </div>`;

  if (expirada) {
    return layout('Prazo encerrado', cabecalho + `
      <div class="card"><div class="warn">⏰ O prazo para responder esta cotação foi encerrado em ${fmtData(c.prazo_resposta)}. Não é mais possível enviar uma proposta.</div></div>
    `, true);
  }

  if (convite.respondido_em) {
    return layout('Resposta registrada', cabecalho + `
      <div class="card"><div class="ok">✅ Sua proposta de <strong>${fmtMoeda(convite.valor_cotado)}</strong> já foi registrada em ${fmtData(convite.respondido_em)}. Obrigado!</div></div>
    `, true);
  }

  return layout('Responder cotação', cabecalho + `
    <div class="card">
      <h2>Enviar sua proposta</h2>
      <form method="post" action="/responder/${convite.token}">
        <div class="row">
          <div><label>Valor do frete (R$)</label><input name="valor_cotado" type="number" step="0.01" min="0" required placeholder="2500"></div>
          <div><label>Prazo de entrega</label><input name="prazo_entrega" placeholder="Ex: 3 dias úteis"></div>
        </div>
        <label>Comentário (opcional)</label>
        <textarea name="comentario" placeholder="Condições, restrições, etc."></textarea>
        <br><button type="submit">Enviar proposta</button>
      </form>
    </div>
  `, true);
}

export function paginaSimples(titulo, html, externo = false) {
  return layout(titulo, `<div class="card">${html}</div>`, externo);
}

// ---------------- VEICULO + ACOMPANHAMENTO (vencedor preenche — EXTERNO) ----------------
export function paginaVeiculo(c, info) {
  const jaTemVeiculo = c.veiculo_preenchido_em;
  const sel = (campo, valor) => (c[campo] === valor ? 'selected' : '');

  const cabecalho = `
    <div class="card">
      <h1>🎉 Você ganhou a cotação #${c.id}!</h1>
      <p>Olá <strong>${esc(info.nome)}</strong>, sua proposta foi selecionada para:</p>
      <div class="row">
        <div><label>Trajeto</label>${esc(c.origem)} → ${esc(c.destino)}</div>
        <div><label>Tipo de veículo</label>${esc(c.tipo_veiculo)}</div>
      </div>
      <div class="row">
        <div><label>Produto</label>${esc(c.produto) || '—'}${c.produto_quimico === 'sim' ? ' <strong>(produto químico)</strong>' : ''}</div>
        <div><label>Peso da carga</label>${c.peso_kg} kg</div>
        <div><label>Data da coleta</label>${fmtDataSimples(c.data_coleta)}</div>
      </div>
    </div>`;

  const avisoHtml = info.aviso ? `<div class="ok">${info.aviso}</div><br>` : '';

  // 1) Bloco: dados do veiculo (se ainda nao preencheu, mostra form; senao, mostra registrado)
  let blocoVeiculo;
  if (!jaTemVeiculo) {
    blocoVeiculo = `
    <div class="card">
      <h2>1. Informe os dados do veículo e motorista</h2>
      <form method="post" action="/veiculo/${info.token}" enctype="multipart/form-data">
        <div class="row">
          <div><label>Placa do veículo *</label><input name="placa" required placeholder="ABC1D23"></div>
          <div><label>Nome do motorista</label><input name="motorista" placeholder="Nome completo"></div>
        </div>
        ${c.produto_quimico === 'sim' ? (info.anexoAtivo ? `
        <p class="muted" style="margin-top:16px">⚠️ Por ser carga de produto químico, anexe também os documentos do motorista (foto ou PDF, até 8 MB cada):</p>
        <div class="row">
          <div><label>CNH do motorista *</label><input type="file" name="cnh" accept="image/*,application/pdf" required></div>
          <div><label>Curso MOPP *</label><input type="file" name="mopp" accept="image/*,application/pdf" required></div>
        </div>` : '<p class="muted">⚠ O envio dos documentos (CNH e MOPP) ainda não está disponível.</p>') : ''}
        <br><button type="submit">Salvar dados do veículo</button>
      </form>
    </div>`;
  } else {
    blocoVeiculo = `
    <div class="card">
      <h2>1. Dados do veículo ✅</h2>
      <div class="row">
        <div><label>Placa</label>${esc(c.veiculo_placa) || '—'}</div>
        <div><label>Motorista</label>${esc(c.motorista_nome) || '—'}</div>
      </div>
    </div>`;
  }

  // 2) Bloco: acompanhamento da viagem (so aparece depois que o veiculo foi informado)
  let blocoAndamento = '';
  if (jaTemVeiculo) {
    const comprovante = c.comprovante_url
      ? `<p class="muted">Comprovante atual: <a href="${c.comprovante_url}" target="_blank">ver anexo</a></p>` : '';
    blocoAndamento = `
    <div class="card">
      <h2>2. Acompanhamento da viagem</h2>
      <form method="post" action="/veiculo/${info.token}/andamento" enctype="multipart/form-data">
        <div class="row">
          <div><label>Já coletou a mercadoria?</label>
            <select name="coletado">
              <option value="" ${sel('coletado', null)}>Selecione...</option>
              <option value="nao" ${sel('coletado', 'nao')}>Não</option>
              <option value="sim" ${sel('coletado', 'sim')}>Sim</option>
            </select>
          </div>
          <div><label>Já entregou a mercadoria?</label>
            <select name="entregue">
              <option value="" ${sel('entregue', null)}>Selecione...</option>
              <option value="nao" ${sel('entregue', 'nao')}>Não</option>
              <option value="sim" ${sel('entregue', 'sim')}>Sim</option>
            </select>
          </div>
        </div>
        ${info.anexoAtivo
          ? `<label>Anexar comprovante (foto, print ou PDF)</label>
             <input type="file" name="comprovante" accept="image/*,application/pdf">
             ${comprovante}`
          : `<p class="muted">⚠️ O envio de anexos ainda não está disponível.</p>`}
        <br><button type="submit">Atualizar andamento</button>
      </form>
    </div>`;
  }

  // 3) Bloco: documentos do motorista (so para produto quimico): CNH + curso MOPP
  let blocoDocs = '';
  if (jaTemVeiculo && c.produto_quimico === 'sim') {
    const campoDoc = (tipo, titulo, url) => `
      <div>
        <label>${titulo} ${url ? '✅' : '<span class="muted">(pendente)</span>'}</label>
        ${url ? `<p class="muted" style="margin:0 0 6px">Já enviado: <a href="${esc(url)}" target="_blank">ver arquivo</a>. Para trocar, selecione outro.</p>` : ''}
        <input type="file" name="${tipo}" accept="image/*,application/pdf">
      </div>`;
    blocoDocs = `
    <div class="card">
      <h2>Documentos do motorista (produto químico)</h2>
      <p class="muted">Por ser carga de produto químico, anexe a CNH do motorista e o certificado do curso MOPP. Aceitamos foto ou PDF (até 8 MB cada).</p>
      ${info.anexoAtivo ? `
      <form method="post" action="/veiculo/${info.token}/documentos" enctype="multipart/form-data" style="margin:0">
        <div class="row">
          ${campoDoc('cnh', 'CNH do motorista', c.cnh_url)}
          ${campoDoc('mopp', 'Curso MOPP', c.mopp_url)}
        </div>
        <br><button type="submit">Enviar documentos</button>
      </form>` : '<p class="muted">⚠ O envio de anexos ainda não está disponível.</p>'}
    </div>`;
  }

  return layout('Acompanhamento da viagem', avisoHtml + cabecalho + blocoVeiculo + blocoDocs + blocoAndamento, true);
}

// ---------------- LOGIN ----------------
export function paginaLogin(erro, msg = null) {
  // pagina "externa" (sem menu interno), centralizada
  return layout('Entrar', `
    <div style="max-width:420px;margin:40px auto">
      <div class="card">
        <h1 style="margin-top:0">Acesso ao sistema</h1>
        <p class="muted">Entre com seu e-mail e senha para acessar o painel.</p>
        ${msg ? `<div class="ok">${esc(msg)}</div><br>` : ''}
        ${erro ? `<div class="warn">${erro}</div><br>` : ''}
        <form method="post" action="/login">
          <label>E-mail</label>
          <input name="email" type="email" required autofocus placeholder="voce@empresa.com">
          <label>Senha</label>
          <div class="senha-wrap">
            <input name="senha" type="password" required placeholder="••••••••">
            <button type="button" class="olho" onclick="toggleSenha(this)" aria-label="Mostrar/ocultar senha">👁️</button>
          </div>
          <br>
          <button type="submit" style="width:100%">Entrar</button>
          <p style="text-align:center;margin:14px 0 0"><a href="/esqueci-senha">Esqueci minha senha</a></p>
        </form>
      </div>
    </div>
  `, true);
}


// ---------------- SENHA: esqueci / redefinir / trocar ----------------
const campoSenha = (nome, rotulo, auto = 'new-password') => `
  <label>${rotulo}</label>
  <div class="senha-wrap">
    <input name="${nome}" type="password" required autocomplete="${auto}" placeholder="••••••••">
    <button type="button" class="olho" onclick="toggleSenha(this)" aria-label="Mostrar/ocultar senha">👁</button>
  </div>`;

export function paginaEsqueciSenha({ enviado = false } = {}) {
  return layout('Esqueci minha senha', `
    <div style="max-width:420px;margin:40px auto">
      <div class="card">
        <h1 style="margin-top:0">Esqueci minha senha</h1>
        ${enviado
          ? `<div class="ok">Se este e-mail estiver cadastrado, enviamos um link para criar uma nova senha. Ele vale por 1 hora. Confira também a caixa de spam.</div>
             <p style="margin-bottom:0"><a href="/login">← Voltar para o login</a></p>`
          : `<p class="muted">Digite o e-mail do seu acesso. Vamos enviar um link para você criar uma nova senha.</p>
             <form method="post" action="/esqueci-senha">
               <label>E-mail</label>
               <input name="email" type="email" required autofocus placeholder="voce@empresa.com">
               <br><button type="submit" style="width:100%">Enviar link</button>
               <p style="text-align:center;margin:14px 0 0"><a href="/login">← Voltar para o login</a></p>
             </form>`}
      </div>
    </div>
  `, true);
}

export function paginaRedefinirSenha({ token = '', erro = null, invalido = false } = {}) {
  return layout('Nova senha', `
    <div style="max-width:420px;margin:40px auto">
      <div class="card">
        <h1 style="margin-top:0">Criar nova senha</h1>
        ${invalido
          ? `<div class="warn">Este link não é mais válido (já foi usado ou expirou).</div>
             <p style="margin-bottom:0"><a href="/esqueci-senha">Pedir um novo link</a></p>`
          : `${erro ? `<div class="warn">${esc(erro)}</div><br>` : ''}
             <form method="post" action="/redefinir-senha/${esc(token)}">
               ${campoSenha('nova', 'Nova senha <span class="muted">(mínimo 8 caracteres)</span>')}
               ${campoSenha('confirmacao', 'Repita a nova senha')}
               <br><button type="submit" style="width:100%">Salvar nova senha</button>
             </form>`}
      </div>
    </div>
  `, true);
}

export function paginaMinhaSenha({ erro = null, ok = false } = {}) {
  return layout('Minha senha', `
    <h1>🔑 Minha senha</h1>
    <div class="card" style="max-width:480px">
      ${ok ? '<div class="ok">✅ Senha alterada. Seus outros acessos abertos foram encerrados.</div><br>' : ''}
      ${erro ? `<div class="warn">${esc(erro)}</div><br>` : ''}
      <form method="post" action="/minha-senha">
        ${campoSenha('atual', 'Senha atual', 'current-password')}
        ${campoSenha('nova', 'Nova senha <span class="muted">(mínimo 8 caracteres)</span>')}
        ${campoSenha('confirmacao', 'Repita a nova senha')}
        <br><button type="submit">Salvar nova senha</button>
      </form>
    </div>
  `);
}

// ---------------- USUARIOS (so ADM) ----------------
export function paginaUsuarios(usuarios, msg, erro) {
  const linhas = usuarios.map(u => `
    <tr>
      <td>${esc(u.nome)}</td>
      <td>${esc(u.email)}</td>
      <td><span class="tag ${u.perfil === 'adm' ? 'fechada' : 'aberta'}">${u.perfil === 'adm' ? 'Administrador' : 'Comercial'}</span></td>
      <td style="text-align:right">
        <form method="post" action="/usuarios/${u.id}/excluir" style="margin:0"
              onsubmit="return confirm('Remover o acesso de ${esc(String(u.nome).replace(/'/g, "\\'"))}?');">
          <button type="submit" style="background:#fff;color:#b91c1c;border-color:#fca5a5;padding:5px 12px;font-size:13px">🗑️ Remover</button>
        </form>
      </td>
    </tr>`).join('') || '<tr><td colspan="4" class="muted">Nenhum usuário cadastrado.</td></tr>';

  return layout('Usuários', `
    <h1>Usuários e acessos</h1>
    ${msg ? `<div class="ok">${msg}</div><br>` : ''}
    ${erro ? `<div class="warn">${erro}</div><br>` : ''}
    <div class="card">
      <h2>Cadastrar novo acesso</h2>
      <form method="post" action="/usuarios">
        <div class="row">
          <div><label>Nome</label><input name="nome" required placeholder="Nome da pessoa"></div>
          <div><label>E-mail (login)</label><input name="email" type="email" required placeholder="pessoa@stractton.com.br"></div>
        </div>
        <div class="row">
          <div><label>Senha inicial</label>
            <div class="senha-wrap">
              <input name="senha" type="password" required placeholder="defina uma senha">
              <button type="button" class="olho" onclick="toggleSenha(this)" aria-label="Mostrar/ocultar senha">👁️</button>
            </div>
          </div>
          <div><label>Perfil</label><select name="perfil" required>
            <option value="comercial">Comercial</option>
            <option value="adm">Administrador</option>
          </select></div>
        </div>
        <br><button type="submit">Criar acesso</button>
      </form>
      <p class="muted">O Administrador pode gerenciar usuários. O Comercial usa o sistema mas não cria/remove acessos.</p>
    </div>
    <div class="card">
      <h2>Acessos cadastrados</h2>
      <div class="tabela-wrap"><table>
        <thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th></th></tr></thead>
        <tbody>${linhas}</tbody>
      </table></div>
    </div>
  `);
}
