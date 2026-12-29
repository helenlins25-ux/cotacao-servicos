// Funcoes que geram as paginas HTML do sistema.
import { AsyncLocalStorage } from 'node:async_hooks';
import { readFileSync } from 'node:fs';
import { ETAPAS, nomeEtapa, ORIGENS, TIPOS_CONTATO, statusFollowUp } from './leads.js';
import { pendenciasDe } from './negocio.js';

// Escapa texto digitado por usuarios antes de colocar no HTML (evita injecao de HTML/script).
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// Logo oficial da Stractton Group (imagem servida de /static/logo.png).
function logoSvg() {
  return `<img src="/static/logo.png" alt="Stractton Group" height="46" style="display:block;border-radius:6px;" />`;
}

// Ícones de linha (SVG) usados no menu e nas telas. Mesmo desenho em qualquer navegador.
const ICONES = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  cotacoes: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4M12 16h4M8 11h.01M8 16h.01"/>',
  mais: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8M12 8v8"/>',
  lapis: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  carteira: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  caminhao: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  grafico: '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>',
  alvo: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  novoUsuario: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
  usuarios: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  importar: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  lixeira: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6"/>',
  chave: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
  sair: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  pacote: '<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  esquerda: '<path d="m15 18-6-6 6-6"/>',
  direita: '<path d="m9 18 6-6-6-6"/>',
  baixo: '<path d="m6 9 6 6 6-6"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  calendario: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  escudo: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  rota: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  barras: '<path d="M12 20V10M18 20V4M6 20v-4"/>',
  olho: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  olhoFechado: '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24M10.73 5.08A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-2.17 3.19M6.61 6.61A17.5 17.5 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.39-1.61M2 2l20 20"/>',
};
const ic = (nome) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[nome] || ''}</svg>`;

// Títulos de página ficam limpos: os emojis do início de <h1>/<h2> são removidos (o visual usa ícones SVG).
const EMOJI_INICIAL = /(<h[12](?:\s[^>]*)?>)\s*(?:[\p{Extended_Pictographic}\u2600-\u27BF][\uFE0F\u200D]*\s*)+/gu;
const limparTitulos = (html) => String(html).replace(EMOJI_INICIAL, '$1');

// Tela de autenticação (login/senha): painel da marca à esquerda + formulário à direita.
function telaAuth(conteudo) {
  return `
    <div class="auth">
      <section class="auth-hero">
        <div class="auth-marca">${logoSvg()}<div><strong>STRACTTON</strong><span>Group</span></div></div>
        <div>
          <h1 class="auth-titulo">Gestão de fretes com <em>precisão</em> e controle.</h1>
          <p class="auth-sub">Cotações, parceiros, leads e financeiro em uma única plataforma, com dados seguros e atualizados em tempo real.</p>
          <ul class="auth-lista">
            <li>${ic('rota')} Cotação com parceiros e fechamento pelo menor valor</li>
            <li>${ic('barras')} Indicadores financeiros e desempenho por comercial</li>
            <li>${ic('escudo')} Dados internos protegidos e acesso por perfil</li>
          </ul>
        </div>
        <div class="auth-rodape">© ${new Date().getFullYear()} Stractton Group · Plataforma de Gestão</div>
      </section>
      <section class="auth-form"><div class="auth-card">${conteudo}</div></section>
    </div>`;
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
    return `<a href="${href}" class="${re.test(caminho) ? 'ativo' : ''}" title="${esc(rotulo)}" aria-label="${esc(rotulo)}"><span class="ico">${ic(icone)}</span><span class="nav-text">${texto}</span></a>`;
  };
  const menuModulo = modulo === 'leads'
    ? item('/leads/painel', 'grafico', 'Painel', /^\/leads\/painel$/)
      + item('/leads', 'alvo', 'Leads', /^\/leads(\/\d+.*)?$/)
      + item('/leads/novo', 'novoUsuario', 'Novo lead', /^\/leads\/novo$/)
    : item('/', 'dashboard', 'Dashboard', /^\/$/)
      + item('/cotacoes', 'cotacoes', 'Cotações', /^\/cotacoes(\/\d+.*)?$/)
      + item('/cotacoes/nova', 'mais', 'Nova cotação', /^\/cotacoes\/nova$/)
      + item('/solicitacoes', 'inbox', `Solicitações${ctx.solicitacoesNovas ? ` <span class="badge-menu">${ctx.solicitacoesNovas}</span>` : ''}`, /^\/solicitacoes/)
      + item('/financeiro', 'carteira', 'Financeiro', /^\/financeiro(\/(contas|indicadores|relatorio))?$/)
      + item('/parceiros', 'caminhao', 'Parceiros', /^\/parceiros/);
  const ehAdm = _usuarioAtual && _usuarioAtual.perfil === 'adm';
  const inicial = String(_usuarioAtual?.nome || '?').trim().charAt(0).toUpperCase() || '?';
  const itemLancar = item('/operacoes/nova', 'lapis', 'Lançar operação', /^\/operacoes\/(nova|lote)/);
  const opcoesAdministracao = ehAdm
    ? `<div class="rodape-titulo">Administração</div>${item('/usuarios', 'usuarios', 'Usuários', /^\/usuarios/)}${itemLancar}${item('/admin/importar', 'importar', 'Importar histórico', /^\/admin\/importar/)}${item('/admin/dados', 'lixeira', 'Limpar dados', /^\/admin\/dados/)}` : '';
  const acoesConta = _usuarioAtual
    ? `<div class="rodape-acoes"><a href="/minha-senha" class="${/^\/minha-senha/.test(caminho) ? 'ativo' : ''}" title="Minha senha"><span class="acao-ico">${ic('chave')}</span><span class="acao-text">Minha senha</span></a><a href="/logout" title="Sair"><span class="acao-ico">${ic('sair')}</span><span class="acao-text">Sair</span></a></div>` : '';
  // Barra superior: trilha da página, data de Brasília e atalho principal do módulo
  const nomeModulo = modulo === 'leads' ? 'Leads' : 'Cotações';
  const dataHoje = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'short', day: '2-digit', month: 'short' }).replace(/\./g, '');
  const atalho = modulo === 'leads'
    ? (caminho === '/leads/novo' ? '' : `<a class="btn btn-ouro btn-sm" href="/leads/novo">${ic('mais')}<span class="txt">Novo lead</span></a>`)
    : (caminho === '/cotacoes/nova' ? '' : `<a class="btn btn-ouro btn-sm" href="/cotacoes/nova">${ic('mais')}<span class="txt">Nova cotação</span></a>`);
  const rodapeLateral = _usuarioAtual ? `
        <button type="button" class="usuario" onclick="toggleUserOptions(this)" aria-expanded="false" aria-controls="opcoes-usuario" title="Abrir opções de ${esc(_usuarioAtual.nome)}">
          <div class="avatar">${esc(inicial)}</div><div class="u-txt"><strong>${esc(_usuarioAtual.nome)}</strong><span>${ehAdm ? 'Administrador' : 'Comercial'}</span></div><span class="usuario-seta" aria-hidden="true">${ic('baixo')}</span>
        </button>
        <div class="user-options" id="opcoes-usuario">${opcoesAdministracao || `<div class="rodape-titulo">Lançamentos</div>${itemLancar}`}${acoesConta}</div>` : '';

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
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" media="print" onload="this.media='all'" />
  <noscript><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" /></noscript>
  <title>${esc(title)}</title>
  <style>
    /* ================================================================
       STRACTTON — sistema visual (preto + dourado)
       Um único estilo para todas as telas. Classes mantidas por compatibilidade.
       ================================================================ */
    :root {
      --ouro:#c9a54a; --ouro-claro:#f1d98c; --ouro-vivo:#e3bf5f; --ouro-escuro:#8f6f1f;
      --preto:#07090d; --carvao:#0c1017; --grafite:#141a24; --grafite-2:#1d2533;
      --texto:#0f1420; --texto-2:#344054; --cinza:#667085; --cinza-2:#98a2b3;
      --linha:#e4e8ee; --linha-2:#eef1f5; --bg:#eef1f6; --painel:#ffffff;
      --verde:#12b76a; --azul:#2e90fa; --laranja:#f79009; --vermelho:#f04438;
      --raio:16px; --raio-sm:10px;
      --sombra-1:0 1px 2px rgba(16,24,40,.04),0 2px 6px rgba(16,24,40,.05);
      --sombra-2:0 18px 40px -18px rgba(16,24,40,.28);
      --foco:0 0 0 4px rgba(201,165,74,.20);
      --fonte:'Inter',system-ui,-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;
      /* compatibilidade com estilos inline antigos */
      --borda:var(--linha);
    }
    *, *::before, *::after { box-sizing:border-box; }
    html { -webkit-text-size-adjust:100%; scroll-behavior:smooth; }
    body { margin:0; font-family:var(--fonte); font-size:14.5px; line-height:1.5; color:var(--texto);
      -webkit-font-smoothing:antialiased; -moz-osx-font-smoothing:grayscale; font-feature-settings:'cv11','ss01';
      background:
        radial-gradient(1200px 500px at 100% -10%, rgba(201,165,74,.10), transparent 60%),
        radial-gradient(900px 600px at -10% 110%, rgba(46,64,110,.07), transparent 60%),
        var(--bg); }
    body.interno::before { content:""; position:fixed; inset:0; z-index:-1; pointer-events:none; opacity:.5;
      background-image:linear-gradient(rgba(15,23,42,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(15,23,42,.035) 1px,transparent 1px);
      background-size:40px 40px; -webkit-mask-image:linear-gradient(180deg,#000,transparent 55%); mask-image:linear-gradient(180deg,#000,transparent 55%); }
    ::selection { background:rgba(201,165,74,.28); }
    a { color:var(--ouro-escuro); text-underline-offset:3px; text-decoration-color:rgba(143,111,31,.35); }
    a:hover { color:#6d5414; text-decoration-color:currentColor; }
    a, button, .btn, input, select, textarea, .card, .kpi, .tag { transition:background .18s ease,border-color .18s ease,color .18s ease,box-shadow .18s ease,transform .18s ease,opacity .18s ease; }
    .ic { width:18px; height:18px; flex:0 0 auto; display:inline-block; vertical-align:middle; }
    .muted { color:var(--cinza); font-size:13px; }
    .big { font-size:22px; font-weight:750; letter-spacing:-.02em; }
    hr { border:0; border-top:1px solid var(--linha); }

    /* ---------- Estrutura ---------- */
    .app { display:flex; min-height:100vh; }
    .conteudo { flex:1; min-width:0; display:flex; flex-direction:column; min-height:100vh; }
    .container { width:100%; max-width:1480px; margin:0 auto; padding:28px 32px 40px; flex:1; }
    footer { text-align:center; color:var(--cinza-2); font-size:12px; letter-spacing:.04em; padding:22px 16px 28px; }

    /* ---------- Tipografia ---------- */
    h1 { margin:0 0 22px; font-size:27px; line-height:1.2; font-weight:780; letter-spacing:-.035em; color:#0a0e16; }
    h1::after { content:""; display:block; width:36px; height:3px; margin-top:12px; border-radius:99px;
      background:linear-gradient(90deg,var(--ouro),var(--ouro-claro)); }
    h1 .tag { vertical-align:middle; margin-left:6px; }
    h2 { margin:0 0 14px; font-size:16px; line-height:1.35; font-weight:700; letter-spacing:-.015em; color:#101828; }
    .card h2::before { content:""; display:inline-block; width:7px; height:7px; margin-right:10px; border-radius:2px;
      background:linear-gradient(135deg,var(--ouro-claro),var(--ouro)); transform:translateY(-2px) rotate(45deg); }

    /* ---------- Cartões ---------- */
    .card { position:relative; background:var(--painel); border:1px solid var(--linha); border-radius:var(--raio);
      padding:22px 24px; margin-bottom:20px; box-shadow:var(--sombra-1); }
    .card .l { font-size:11px; font-weight:650; letter-spacing:.07em; text-transform:uppercase; color:var(--cinza); }
    .row { display:flex; gap:18px; flex-wrap:wrap; }
    .row > div { flex:1; min-width:180px; }
    .row > .card { margin-bottom:20px; }

    /* ---------- Formulários ---------- */
    label { display:block; margin:14px 0 6px; font-size:11.5px; font-weight:650; letter-spacing:.055em; text-transform:uppercase; color:#475467; }
    .row > div > label:first-child { margin-top:10px; }
    input, select, textarea { width:100%; min-height:42px; padding:10px 12px; font:inherit; font-size:14.5px; color:var(--texto);
      background:#fbfcfd; border:1px solid #d6dbe4; border-radius:var(--raio-sm); outline:none; }
    textarea { min-height:92px; resize:vertical; }
    input::placeholder, textarea::placeholder { color:#a0a8b6; }
    input:hover, select:hover, textarea:hover { border-color:#b8c0cd; background:#fff; }
    input:focus, select:focus, textarea:focus { background:#fff; border-color:var(--ouro); box-shadow:var(--foco); }
    input[type="checkbox"], input[type="radio"] { width:auto; min-height:0; accent-color:var(--ouro); }
    input[type="file"] { padding:8px; background:#fff; border-style:dashed; cursor:pointer; }
    input[type="file"]::file-selector-button { margin-right:12px; padding:7px 14px; border:0; border-radius:8px; font:inherit; font-weight:650;
      color:var(--ouro-claro); background:var(--grafite); cursor:pointer; }
    select { cursor:pointer; }
    .check { display:flex; align-items:center; gap:10px; margin:10px 0; font-size:14px; font-weight:500; letter-spacing:0; text-transform:none; color:var(--texto-2); }
    .check input { width:17px; height:17px; }
    .senha-wrap { position:relative; }
    .senha-wrap input { padding-right:48px; }
    .senha-wrap .olho { position:absolute; right:6px; top:50%; transform:translateY(-50%); width:auto !important; padding:6px 9px;
      font-size:17px; line-height:1; color:var(--cinza); background:transparent; border:0; box-shadow:none; }
    .senha-wrap .olho:hover { background:var(--linha-2); color:var(--texto); transform:translateY(-50%); box-shadow:none; }
    .senha-wrap .olho .ic + .ic, .senha-wrap .olho.mostrando .ic:first-child { display:none; }
    .senha-wrap .olho.mostrando .ic + .ic { display:inline-block; }

    /* ---------- Botões ---------- */
    button, .btn { display:inline-flex; align-items:center; justify-content:center; gap:8px; min-height:40px; padding:9px 17px;
      font:inherit; font-size:14px; font-weight:650; letter-spacing:.005em; line-height:1.2; text-decoration:none; white-space:nowrap; cursor:pointer;
      color:var(--ouro-claro); background:linear-gradient(180deg,#1b2230,#0b0f16); border:1px solid #2a3343; border-radius:var(--raio-sm);
      box-shadow:0 1px 0 rgba(255,255,255,.06) inset,0 6px 16px -8px rgba(7,9,13,.55); }
    button:hover, .btn:hover { color:#fff1c2; border-color:var(--ouro); background:linear-gradient(180deg,#232c3c,#11161f);
      box-shadow:0 1px 0 rgba(255,255,255,.08) inset,0 10px 22px -10px rgba(7,9,13,.6),0 0 0 3px rgba(201,165,74,.10); transform:translateY(-1px); text-decoration:none; }
    button:active, .btn:active { transform:translateY(0); }
    button:focus-visible, .btn:focus-visible, a:focus-visible { outline:none; box-shadow:var(--foco); }
    button:disabled { opacity:.5; cursor:not-allowed; transform:none; }
    .btn-ouro { color:#14110a !important; background:linear-gradient(180deg,#f3dc93,#cfa94c) !important; border-color:#d9b75d !important;
      box-shadow:0 1px 0 rgba(255,255,255,.55) inset,0 8px 20px -10px rgba(143,111,31,.7) !important; }
    .btn-ouro:hover { background:linear-gradient(180deg,#f7e5a8,#d8b358) !important; }
    .btn-sec { color:var(--texto) !important; background:#fff !important; border-color:#d6dbe4 !important; box-shadow:var(--sombra-1) !important; }
    .btn-sec:hover { border-color:var(--ouro) !important; background:#fffdf6 !important; }
    .btn-sm { min-height:32px; padding:6px 12px; font-size:13px; }

    /* ---------- Avisos ---------- */
    .ok, .warn { padding:13px 16px; border:1px solid; border-radius:12px; font-size:14px; }
    .ok { color:#05603a; background:#ecfdf3; border-color:#a6f4c5; }
    .warn { color:#93370d; background:#fffaeb; border-color:#fedf89; }

    /* ---------- Etiquetas ---------- */
    .tag { display:inline-flex; align-items:center; gap:4px; padding:3px 10px; border:1px solid transparent; border-radius:999px;
      font-size:11.5px; font-weight:650; line-height:1.4; letter-spacing:.01em; white-space:nowrap; }
    .tag.aberta { color:#175cd3; background:#eff8ff; border-color:#b2ddff; }
    .tag.em_andamento { color:#b54708; background:#fffaeb; border-color:#fedf89; }
    .tag.fechada { color:#067647; background:#ecfdf3; border-color:#abefc6; }
    .tag.encerrada_sem_proposta, .tag.cancelada { color:#b42318; background:#fef3f2; border-color:#fecdca; }
    .tag.etapa-novo { color:#3538cd; background:#eef4ff; border-color:#c7d7fe; }
    .tag.etapa-em_contato { color:#175cd3; background:#eff8ff; border-color:#b2ddff; }
    .tag.etapa-proposta { color:#b54708; background:#fffaeb; border-color:#fedf89; }
    .tag.etapa-negociacao { color:#93370d; background:#fef0c7; border-color:#fec84b; }
    .tag.etapa-ganho { color:#067647; background:#ecfdf3; border-color:#abefc6; }
    .tag.etapa-perdido { color:#b42318; background:#fef3f2; border-color:#fecdca; }
    .badge-menu { display:inline-flex; align-items:center; justify-content:center; min-width:20px; height:20px; margin-left:auto; padding:0 6px;
      border-radius:999px; background:var(--vermelho); color:#fff; font-size:11px; font-weight:750; box-shadow:0 0 0 3px rgba(240,68,56,.18); }
    .atrasado { color:#b42318; font-weight:700; }
    .historico { list-style:none; padding:0; margin:0; }
    .historico li { position:relative; margin:0 0 12px; padding:8px 0 8px 18px; border-left:2px solid var(--linha); }
    .historico li::before { content:""; position:absolute; left:-6px; top:14px; width:10px; height:10px; border-radius:50%;
      background:var(--ouro); box-shadow:0 0 0 3px #fff,0 0 0 4px rgba(201,165,74,.35); }

    /* ---------- Tabelas ---------- */
    .col-oculta { display:none; }
    .editar-dados { margin-top:14px; }
    .editar-dados summary { list-style:none; cursor:pointer; display:inline-block; }
    .editar-dados summary::-webkit-details-marker { display:none; }
    .form-editar { margin-top:14px; padding-top:14px; border-top:1px solid var(--linha); }
    .colunas-menu { position:relative; display:inline-block; }
    .colunas-menu summary { list-style:none; cursor:pointer; }
    .colunas-menu summary::-webkit-details-marker { display:none; }
    .colunas-caixa { position:absolute; right:0; top:calc(100% + 6px); z-index:30; background:#fff; border:1px solid var(--linha); border-radius:12px; box-shadow:0 12px 30px rgba(0,0,0,.15); padding:14px; min-width:220px; display:flex; flex-direction:column; gap:6px; }
    .colunas-caixa label { display:flex; gap:8px; align-items:center; cursor:pointer; font-weight:500; text-transform:none; letter-spacing:0; font-size:14px; margin:0; padding:0; }
    .colunas-caixa input { width:auto; }
    .tabela-wrap { width:100%; overflow-x:auto; -webkit-overflow-scrolling:touch; border:1px solid var(--linha); border-radius:12px; background:#fff; }
    .tabela-wrap table { width:max-content; min-width:100%; }
    table { width:100%; border-collapse:separate; border-spacing:0; font-size:14px; font-variant-numeric:tabular-nums; }
    th { padding:11px 14px; text-align:left; white-space:nowrap; font-size:10.5px; font-weight:700; letter-spacing:.08em; text-transform:uppercase;
      color:#667085; background:#f8f9fb; border-bottom:1px solid var(--linha); }
    td { padding:13px 14px; text-align:left; vertical-align:middle; border-bottom:1px solid var(--linha-2); max-width:340px; overflow-wrap:anywhere; }
    tbody tr:last-child td { border-bottom:0; }
    tbody tr:hover td { background:#fffbf0; }
    td a { font-weight:600; }

    /* ---------- Contas a pagar: visão por mês ---------- */
    .mx-topo { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; margin-bottom:14px; }
    .mx-visao { display:inline-flex; padding:4px; gap:2px; background:var(--linha-2); border-radius:11px; }
    .mx-visao a { padding:7px 16px; border-radius:8px; font-size:13px; font-weight:650; color:var(--cinza); text-decoration:none; }
    .mx-visao a.ativa { color:#14110a; background:linear-gradient(180deg,#f3dc93,#cfa94c); box-shadow:0 4px 10px -6px rgba(143,111,31,.8); }
    .mx-resumo { display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:12px; margin-bottom:14px; }
    .mx-chip { display:grid; grid-template-columns:auto 1fr; align-items:center; column-gap:12px; padding:12px 16px; border:1px solid; border-radius:13px; }
    .mx-chip b { grid-row:1 / 3; display:flex; align-items:center; justify-content:center; width:38px; height:38px; font-size:17px; border-radius:11px; background:#fff; }
    .mx-chip span { font-size:11px; font-weight:700; letter-spacing:.07em; text-transform:uppercase; }
    .mx-chip i { font-style:normal; font-size:16px; font-weight:750; letter-spacing:-.02em; }
    .mx-chip.paga, .mx-cell.paga, .mx-leg.paga { color:#067647; background:#ecfdf3; border-color:#abefc6; }
    .mx-chip.aberta, .mx-cell.aberta, .mx-leg.aberta { color:#93370d; background:#fffaeb; border-color:#fedf89; }
    .mx-chip.vencida, .mx-cell.vencida, .mx-leg.vencida { color:#b42318; background:#fef3f2; border-color:#fecdca; }
    .mx-dica { margin:0 0 10px; padding:11px 14px; font-size:13.5px; color:var(--texto-2); background:#fffdf6; border:1px solid #efe6cc; border-radius:11px; }
    .mx-legenda { display:flex; flex-wrap:wrap; align-items:center; gap:6px 16px; margin-bottom:14px; font-size:12.5px; color:var(--cinza); }
    .mx-leg { display:inline-block; width:12px; height:12px; margin-right:-8px; border:1px solid; border-radius:4px; }
    table.mx { width:max-content; min-width:100%; }
    table.mx th, table.mx td { padding:8px 6px; vertical-align:middle; }
    .mx .mx-nome { position:sticky; left:0; z-index:2; min-width:190px; max-width:230px; text-align:left; background:#fff; border-right:1px solid var(--linha); box-shadow:6px 0 10px -10px rgba(16,24,40,.3); }
    thead .mx-nome, tfoot .mx-nome { background:#f8f9fb; }
    .mx-nome strong { display:block; font-size:14px; letter-spacing:-.01em; text-transform:none; color:var(--texto); }
    .mx-nome span { display:block; margin-top:1px; font-size:11.5px; font-weight:500; letter-spacing:0; text-transform:none; color:var(--cinza); }
    .mx-mes { min-width:112px; text-align:center; }
    .mx-mes em { display:block; margin-top:2px; font-size:9.5px; font-style:normal; letter-spacing:.06em; color:var(--ouro-escuro); }
    .mx-td { text-align:center; }
    .mx-hoje { background:#fffdf3; }
    .mx-cell { width:100%; min-width:100px; min-height:0; display:flex; flex-direction:column; align-items:center; gap:1px; margin:2px 0; padding:7px 6px; font-weight:500;
      border:1px solid; border-radius:11px; box-shadow:none; white-space:normal; }
    .mx-cell:hover { transform:translateY(-1px); box-shadow:0 8px 16px -10px rgba(16,24,40,.45); filter:brightness(.98); }
    .mx-cell.paga:hover { color:#067647; background:#e3fbed; border-color:#86e0ad; }
    .mx-cell.aberta:hover { color:#93370d; background:#fff4d6; border-color:#fec84b; }
    .mx-cell.vencida:hover { color:#b42318; background:#fee4e2; border-color:#fda29b; }
    .mx-v { font-size:14.5px; font-weight:750; letter-spacing:-.02em; font-variant-numeric:tabular-nums; }
    .mx-s { font-size:11px; font-weight:600; opacity:.9; }
    .mx-vazio { color:#c3c9d3; }
    td.mx-total { min-width:104px; text-align:right; font-weight:750; font-variant-numeric:tabular-nums; background:#f8f9fb; }
    th.mx-total { text-align:right; }
    table.mx tfoot td, table.mx tfoot th { font-weight:700; background:#f8f9fb; border-top:1px solid var(--linha); text-align:center; }
    table.mx tfoot .mx-nome { text-align:left; font-size:12px; letter-spacing:.06em; text-transform:uppercase; }
    table.mx tfoot td.mx-total { text-align:right; }
    table.mx tfoot .mx-falta, table.mx tfoot td.mx-falta { color:#b42318; }
    .dlg { width:min(440px,calc(100vw - 32px)); padding:0; border:0; border-radius:18px; box-shadow:0 30px 80px -20px rgba(7,9,13,.55); }
    .dlg::backdrop { background:rgba(7,9,13,.55); backdrop-filter:blur(2px); }
    .dlg-corpo { position:relative; padding:26px 26px 22px; }
    .dlg-x { position:absolute; right:12px; top:12px; width:34px !important; min-height:0; height:34px; padding:0; font-size:22px; line-height:1; color:var(--cinza); background:transparent; border:0; box-shadow:none; }
    .dlg-x:hover { color:var(--texto); background:var(--linha-2); transform:none; box-shadow:none; }
    .dlg h3 { margin:2px 0 6px; font-size:19px; letter-spacing:-.02em; }
    .dlg-valor { font-size:30px; font-weight:800; letter-spacing:-.04em; color:var(--texto); }
    .dlg-info { margin:6px 0 16px; font-size:14px; color:var(--cinza); }
    .dlg form { margin:0 0 10px; }
    .dlg form button { width:100%; }
    .dlg #dlg-campo-data { margin-bottom:10px; }
    .mx-forma { display:inline-block; margin-top:5px; padding:1px 8px; font-size:10.5px; font-style:normal; font-weight:650; letter-spacing:0; text-transform:none; color:var(--ouro-escuro); background:#fffaeb; border:1px solid #efe1b4; border-radius:999px; }
    .mx-forma.vazio { color:#98a2b3; background:#f8f9fb; border-color:var(--linha); font-weight:500; }
    .dlg-como { margin:0 0 14px; padding:13px 14px; background:#fffdf6; border:1px solid #efe6cc; border-radius:12px; }
    .dlg-como-t { font-size:10.5px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; color:var(--ouro-escuro); }
    .dlg-forma { margin-top:4px; font-size:15px; font-weight:700; }
    .dlg-dados { margin:6px 0 10px; font:inherit; font-size:13.5px; white-space:pre-wrap; overflow-wrap:anywhere; color:var(--texto-2); }
    .dlg-dados.vazio { color:#98a2b3; }
    .dlg-edit { margin:0 0 12px; border:1px solid var(--linha); border-radius:12px; background:#fff; }
    .dlg-edit summary { padding:10px 14px; font-size:13.5px; font-weight:650; cursor:pointer; color:var(--texto-2); }
    .dlg-edit form { padding:0 14px 14px; }
    .dlg-edit textarea { min-height:78px; }
    .filtros-topo { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px 16px; margin-bottom:14px; }
    .filtros { display:grid; grid-template-columns:minmax(220px,2fr) repeat(3,minmax(150px,1fr)) auto; gap:12px; align-items:end; margin:0 0 16px; padding:14px 16px; background:#f8f9fb; border:1px solid var(--linha); border-radius:13px; }
    .filtros label { margin:0 0 5px; }
    .filtro-acoes { display:flex; gap:8px; }
    .kpi-nota { margin-top:8px; font-size:12px; line-height:1.4; opacity:.8; text-transform:none; letter-spacing:0; }
    .aviso-filtro { margin:0 0 12px; padding:9px 14px; background:#fffbeb; border:1px solid #f1d98a; border-radius:10px; font-size:14px; color:#6b5200; }
    .filtros-6 { grid-template-columns:minmax(220px,2fr) repeat(5,minmax(130px,1fr)) auto; }
    @media (max-width:1700px) { .filtros-6 { grid-template-columns:repeat(3,1fr); } .filtros-6 .filtro-busca, .filtros-6 .filtro-acoes { grid-column:1 / -1; } }
    @media (max-width:1000px) { .filtros { grid-template-columns:1fr 1fr; } .filtro-busca { grid-column:1 / -1; } .filtro-acoes { grid-column:1 / -1; } }
    @media (max-width:640px) { .filtros { grid-template-columns:1fr; } }
    /* ---------- Indicadores (KPI) ---------- */
    .kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:16px; margin-bottom:4px; }
    .kpi { --acc:var(--ouro); position:relative; overflow:hidden; min-height:112px; padding:20px 20px 18px; background:#fff;
      border:1px solid var(--linha); border-radius:var(--raio); box-shadow:var(--sombra-1); }
    .kpi::before { content:""; position:absolute; left:20px; top:0; width:34px; height:3px; border-radius:0 0 4px 4px; background:var(--acc); }
    .kpi::after { content:""; position:absolute; right:-40px; top:-40px; width:120px; height:120px; border-radius:50%;
      background:radial-gradient(circle,color-mix(in srgb,var(--acc) 22%,transparent),transparent 70%); pointer-events:none; }
    .kpi:hover { transform:translateY(-2px); box-shadow:var(--sombra-2); }
    .kpi .n { position:relative; font-size:28px; line-height:1.15; font-weight:780; letter-spacing:-.04em; color:#0a0e16; font-variant-numeric:tabular-nums; }
    .kpi .l { position:relative; margin-top:8px; font-size:11px; font-weight:650; letter-spacing:.07em; text-transform:uppercase; color:var(--cinza); }
    .kpi.azul { --acc:var(--azul); } .kpi.amar { --acc:var(--laranja); } .kpi.verd { --acc:var(--verde); }
    .kpi.roxo { --acc:var(--ouro); color:#fff; border-color:#202836;
      background:radial-gradient(260px 160px at 100% 0%,rgba(201,165,74,.28),transparent 70%),linear-gradient(160deg,#151b26,#07090d); }
    .kpi.roxo .n { color:var(--ouro-claro); }
    .kpi.roxo .l { color:#9aa4b5; }

    /* ---------- Abas do financeiro ---------- */
    .fin-abas { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px 16px; margin:0 0 22px; padding:6px;
      background:#fff; border:1px solid var(--linha); border-radius:14px; box-shadow:var(--sombra-1); }
    .fin-abas .abas { display:flex; flex-wrap:wrap; gap:4px; }
    .fin-aba { padding:9px 16px; border-radius:10px; font-size:14px; font-weight:650; color:var(--cinza); text-decoration:none; }
    .fin-aba:hover { color:var(--texto); background:var(--linha-2); }
    .fin-aba.ativa { color:#14110a; background:linear-gradient(180deg,#f3dc93,#cfa94c); box-shadow:0 6px 14px -8px rgba(143,111,31,.8); }
    .fin-acoes { display:flex; flex-wrap:wrap; align-items:center; gap:8px; padding-right:4px; }
    .fin-acoes .rot { font-size:11px; font-weight:700; letter-spacing:.07em; text-transform:uppercase; color:var(--cinza-2); }
    .fin-acoes a { padding:7px 12px; font-size:13px; font-weight:650; color:var(--texto-2); text-decoration:none; background:#fff; border:1px solid var(--linha); border-radius:9px; }
    .fin-acoes a:hover { color:var(--texto); border-color:var(--ouro); }

    /* ---------- Bloco de fechamento ---------- */
    .fech-topo { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:12px; margin-bottom:16px; padding:16px 18px;
      background:linear-gradient(135deg,#fdfaf1,#f7f8fa); border:1px solid #efe6cc; border-radius:13px; }
    .fech-topo strong { font-size:18px; letter-spacing:-.015em; }
    .fech-rot { display:block; margin-bottom:4px; font-size:10.5px; font-weight:700; letter-spacing:.07em; text-transform:uppercase; color:var(--cinza); }
    .fech-grid { display:grid; grid-template-columns:1fr auto 1fr auto 1fr; gap:10px 8px; align-items:stretch; }
    .fech-item { min-width:0; padding:13px 15px; background:#fff; border:1px solid var(--linha); border-radius:12px; }
    .fech-item .fech-val { font-size:18px; font-weight:750; letter-spacing:-.02em; font-variant-numeric:tabular-nums; }
    .fech-item.sec { background:#f8f9fb; }
    .fech-item.destaque { background:#fffdf6; border-color:#ecd99f; box-shadow:inset 0 3px var(--ouro); }
    .fech-item.destaque .fech-val { font-size:22px; }
    .fech-item.liquido { background:#f0fdf6; border-color:#abefc6; box-shadow:inset 0 3px var(--verde); }
    .fech-item.liquido .fech-val { font-size:22px; color:#067647; }
    .fech-sinal { display:flex; align-items:center; justify-content:center; font-size:20px; font-weight:700; color:var(--cinza-2); }
    .fech-form { margin:18px 0 0; padding:15px 17px; background:#f8f9fb; border:1px solid var(--linha); border-radius:12px; }
    .fech-form-titulo { margin-bottom:2px; font-size:13px; font-weight:700; }
    .fech-form-campos { display:flex; flex-wrap:wrap; gap:14px; align-items:flex-end; }
    .fech-form-campos > div { flex:1 1 180px; }
    .fech-form-campos .fech-btn { flex:0 0 auto; }

    /* ---------- Menu lateral ---------- */
    .sidebar { position:sticky; top:0; z-index:30; width:264px; flex:0 0 264px; height:100vh; display:flex; flex-direction:column;
      overflow-x:hidden; overflow-y:auto; color:#e6e9ef; scrollbar-width:thin; scrollbar-color:rgba(201,165,74,.35) transparent;
      background:radial-gradient(420px 260px at 0% 0%,rgba(201,165,74,.14),transparent 70%),linear-gradient(180deg,#0b0f16 0%,#0e131c 55%,#07090d 100%);
      border-right:1px solid rgba(241,217,140,.14); box-shadow:10px 0 40px -20px rgba(7,9,13,.6);
      transition:width .24s ease,flex-basis .24s ease,transform .24s ease; }
    .sidebar::before { content:""; position:absolute; inset:0; pointer-events:none; opacity:.5;
      background-image:linear-gradient(rgba(255,255,255,.022) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.022) 1px,transparent 1px);
      background-size:24px 24px; -webkit-mask-image:linear-gradient(180deg,#000,transparent 70%); mask-image:linear-gradient(180deg,#000,transparent 70%); }
    .sidebar > * { position:relative; z-index:1; }
    .sidebar .marca { position:relative; display:flex; align-items:center; gap:12px; min-height:82px; padding:16px 18px 12px; }
    .sidebar .marca img { width:46px; height:46px !important; object-fit:contain; border-radius:12px !important;
      box-shadow:0 0 0 1px rgba(241,217,140,.18),0 8px 24px -6px rgba(201,165,74,.35); }
    .brand-copy { min-width:0; display:flex; flex-direction:column; }
    .brand-copy strong { font-size:15px; font-weight:800; letter-spacing:.2em; color:#f4e3ab; }
    .brand-copy span { margin-top:3px; font-size:10px; font-weight:600; letter-spacing:.18em; color:#6f7a8c; text-transform:uppercase; }
    .sidebar-toggle { position:absolute; right:12px; top:28px; width:28px !important; height:28px; min-height:0; padding:0 !important;
      border-radius:9px; color:#aab3c1; background:rgba(255,255,255,.05); border:1px solid rgba(255,255,255,.10); box-shadow:none; }
    .sidebar-toggle:hover { color:#14110a; background:linear-gradient(180deg,#f3dc93,#cfa94c); border-color:#d9b75d; transform:none; box-shadow:none; }
    .sidebar-toggle .ic { width:16px; height:16px; }
    .sidebar-toggle .seta-expandir { display:none; }
    .sidebar .modulos { display:flex; gap:4px; margin:4px 14px 18px; padding:4px; border-radius:12px; background:rgba(255,255,255,.04); border:1px solid rgba(255,255,255,.07); }
    .sidebar .modulos a { flex:1; display:flex; align-items:center; justify-content:center; gap:7px; padding:8px 6px; border-radius:9px;
      font-size:13.5px; font-weight:650; color:#8f99aa; text-decoration:none; white-space:nowrap; }
    .sidebar .modulos a .ic { width:16px; height:16px; }
    .sidebar .modulos a:hover { color:#fff; background:rgba(255,255,255,.05); }
    .sidebar .modulos a.ativo { color:#14110a; background:linear-gradient(180deg,#f3dc93,#cfa94c); box-shadow:0 6px 16px -8px rgba(201,165,74,.8); }
    .sidebar .menu-titulo, .sidebar .rodape-titulo { padding:0 24px 8px; font-size:10.5px; font-weight:700; letter-spacing:.16em; text-transform:uppercase; color:#5d6879; }
    .sidebar .rodape-titulo { padding:12px 12px 6px; }
    .sidebar nav { display:flex; flex-direction:column; gap:2px; padding:0 12px; }
    .sidebar a { position:relative; display:flex; align-items:center; gap:12px; padding:10px 12px; border-radius:10px;
      font-size:14px; font-weight:550; color:#a7b0bf; text-decoration:none; }
    .sidebar .ico { display:inline-flex; align-items:center; justify-content:center; width:20px; flex:0 0 20px; color:#7c8798; }
    .sidebar nav a:hover, .sidebar .user-options a:hover { color:#fff; background:rgba(255,255,255,.05); }
    .sidebar nav a:hover .ico, .sidebar .user-options a:hover .ico { color:var(--ouro-claro); }
    .sidebar nav a.ativo, .sidebar .user-options a.ativo { color:#f6e6b0; font-weight:650;
      background:linear-gradient(90deg,rgba(201,165,74,.22),rgba(201,165,74,.04)); box-shadow:inset 0 0 0 1px rgba(241,217,140,.10); }
    .sidebar nav a.ativo::before, .sidebar .user-options a.ativo::before { content:""; position:absolute; left:-12px; top:9px; bottom:9px; width:3px;
      border-radius:0 3px 3px 0; background:var(--ouro); box-shadow:0 0 12px rgba(201,165,74,.8); }
    .sidebar nav a.ativo .ico, .sidebar .user-options a.ativo .ico { color:var(--ouro-claro); }
    .nav-text { flex:1; min-width:0; display:flex; align-items:center; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .sidebar .rodape { margin-top:auto; padding:12px; border-top:1px solid rgba(255,255,255,.06); background:linear-gradient(180deg,transparent,rgba(0,0,0,.25)); }
    .sidebar .usuario { width:100% !important; min-height:56px; display:flex; align-items:center; gap:11px; padding:9px 10px; text-align:left; cursor:pointer;
      color:#e6e9ef; background:rgba(255,255,255,.035); border:1px solid rgba(255,255,255,.07); border-radius:12px; box-shadow:none; }
    .sidebar .usuario:hover { color:#fff; background:rgba(255,255,255,.06); border-color:rgba(241,217,140,.25); transform:none; box-shadow:none; }
    .sidebar .usuario .avatar { flex:0 0 36px; width:36px; height:36px; display:flex; align-items:center; justify-content:center; border-radius:11px;
      font-size:15px; font-weight:800; color:#14110a; background:linear-gradient(145deg,#f5e09c,#c49c3c); box-shadow:0 0 0 3px rgba(201,165,74,.14); }
    .sidebar .usuario .u-txt { flex:1; min-width:0; display:flex; flex-direction:column; line-height:1.25; }
    .sidebar .usuario strong { font-size:13.5px; font-weight:650; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .sidebar .usuario .u-txt span { font-size:11.5px; color:#8a94a5; }
    .sidebar .usuario-seta { display:inline-flex; color:#7c8798; transition:transform .22s ease,color .22s ease; }
    .sidebar .usuario-seta .ic { width:16px; height:16px; }
    .sidebar .user-options { max-height:0; overflow:hidden; opacity:0; visibility:hidden; pointer-events:none; transform:translateY(6px);
      transition:max-height .28s ease,opacity .2s ease,transform .22s ease,visibility .22s; }
    .sidebar .user-options a { margin:0 0 2px; }
    .sidebar .rodape.usuario-aberto .user-options { max-height:360px; opacity:1; visibility:visible; pointer-events:auto; transform:none; }
    .sidebar .rodape.usuario-aberto .usuario-seta { color:var(--ouro-claro); transform:rotate(180deg); }
    .sidebar .rodape.usuario-aberto .usuario { border-color:rgba(241,217,140,.28); }
    .sidebar .rodape-acoes { display:flex; gap:6px; margin-top:8px; }
    .sidebar .rodape-acoes a { flex:1; justify-content:center; gap:7px; padding:8px 6px; font-size:13px; white-space:nowrap;
      background:rgba(255,255,255,.03); border:1px solid rgba(255,255,255,.08); }
    .sidebar .rodape-acoes a .ic { width:16px; height:16px; }
    .sidebar .rodape-acoes a:hover { color:#fff; border-color:rgba(241,217,140,.35); background:rgba(255,255,255,.06); }
    .sidebar .rodape-acoes a.ativo { color:#f6e6b0; border-color:rgba(241,217,140,.35); }
    .acao-ico { display:inline-flex; }

    /* Menu minimizado (computador) */
    .sidebar.recolhida { width:84px; flex-basis:84px; }
    .sidebar.recolhida .marca { flex-direction:column; justify-content:center; gap:10px; padding:16px 10px 10px; min-height:0; }
    .sidebar.recolhida .sidebar-toggle { position:static; }
    .sidebar.recolhida .sidebar-toggle .seta-recolher { display:none; }
    .sidebar.recolhida .sidebar-toggle .seta-expandir { display:inline-flex; }
    .sidebar.recolhida .brand-copy, .sidebar.recolhida .menu-titulo, .sidebar.recolhida .nav-text, .sidebar.recolhida .rodape-titulo,
    .sidebar.recolhida .u-txt, .sidebar.recolhida .module-text, .sidebar.recolhida .acao-text, .sidebar.recolhida .usuario-seta { display:none; }
    .sidebar.recolhida .modulos { flex-direction:column; margin:4px 12px 16px; }
    .sidebar.recolhida .modulos a { min-height:36px; padding:8px 4px; }
    .sidebar.recolhida nav { padding:0 12px; }
    .sidebar.recolhida nav a, .sidebar.recolhida .user-options a { justify-content:center; padding:11px 6px; }
    .sidebar.recolhida .ico { width:22px; flex-basis:22px; }
    .sidebar.recolhida .ico .ic { width:20px; height:20px; }
    .sidebar.recolhida .rodape { padding:10px; }
    .sidebar.recolhida .usuario { justify-content:center; padding:8px 4px; }
    .sidebar.recolhida .rodape-acoes { flex-direction:column; }

    /* ---------- Barra superior ---------- */
    .topbar { position:sticky; top:0; z-index:20; display:flex; align-items:center; gap:14px; min-height:64px; padding:10px 32px;
      background:rgba(255,255,255,.78); -webkit-backdrop-filter:saturate(1.4) blur(12px); backdrop-filter:saturate(1.4) blur(12px);
      border-bottom:1px solid rgba(15,23,42,.07); }
    .topbar .menu-btn, .topbar .topbar-logo { display:none; }
    .topbar-copy { min-width:0; display:flex; align-items:center; gap:8px; font-size:13.5px; }
    .topbar-copy .crumb { color:var(--cinza); font-weight:550; }
    .topbar-copy .sep { color:#c3c9d3; }
    .topbar-copy strong { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--texto); font-weight:650; }
    .voltar { min-height:36px; padding:7px 14px 7px 10px; gap:6px; font-size:13px; font-weight:650; color:var(--texto); background:#fff; border:1px solid #d6dbe4; box-shadow:var(--sombra-1); }
    .voltar .ic { width:16px; height:16px; }
    .voltar:hover { color:var(--texto); background:#fffdf6; border-color:var(--ouro); box-shadow:0 0 0 3px rgba(201,165,74,.12); transform:none; }
    .topbar-acoes { margin-left:auto; display:flex; align-items:center; gap:10px; }
    .topbar-data { display:inline-flex; align-items:center; gap:7px; padding:7px 12px; font-size:12.5px; font-weight:600; color:var(--texto-2);
      background:#fff; border:1px solid var(--linha); border-radius:999px; white-space:nowrap; }
    .topbar-data .ic { width:15px; height:15px; color:var(--ouro-escuro); }
    .overlay { display:none; }

    /* ---------- Páginas externas (parceiro / cliente) ---------- */
    .externo header { display:flex; align-items:center; gap:14px; min-height:76px; padding:12px max(24px,env(safe-area-inset-left));
      color:#fff; border-bottom:1px solid rgba(241,217,140,.18);
      background:radial-gradient(500px 200px at 0% 0%,rgba(201,165,74,.20),transparent 70%),linear-gradient(135deg,#07090d,#161d29); }
    .externo header .marca { display:flex; align-items:center; gap:12px; }
    .externo header .marca img { height:46px !important; border-radius:11px !important; box-shadow:0 0 0 1px rgba(241,217,140,.18),0 8px 24px -6px rgba(201,165,74,.35); }
    .externo header .marca strong { font-size:15px; font-weight:800; letter-spacing:.2em; color:#f4e3ab; }
    .externo .container { max-width:1080px; padding-top:34px; }

    /* ---------- Login e senha ---------- */
    .auth { display:grid; grid-template-columns:minmax(0,1.05fr) minmax(0,1fr); min-height:100vh; }
    .auth-hero { position:relative; overflow:hidden; display:flex; flex-direction:column; justify-content:space-between; padding:48px 56px; color:#fff;
      background:radial-gradient(700px 420px at 10% 0%,rgba(201,165,74,.28),transparent 65%),radial-gradient(600px 500px at 100% 100%,rgba(46,64,110,.35),transparent 60%),
        linear-gradient(160deg,#0c1119,#05070a); }
    .auth-hero::before { content:""; position:absolute; inset:0; opacity:.6; pointer-events:none;
      background-image:linear-gradient(rgba(255,255,255,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.035) 1px,transparent 1px);
      background-size:44px 44px; -webkit-mask-image:radial-gradient(circle at 30% 40%,#000,transparent 75%); mask-image:radial-gradient(circle at 30% 40%,#000,transparent 75%); }
    .auth-hero > * { position:relative; }
    .auth-marca { display:flex; align-items:center; gap:14px; }
    .auth-marca img { height:56px !important; border-radius:14px !important; box-shadow:0 0 0 1px rgba(241,217,140,.2),0 12px 32px -8px rgba(201,165,74,.5); }
    .auth-marca strong { display:block; font-size:17px; font-weight:800; letter-spacing:.22em; color:#f4e3ab; }
    .auth-marca span { display:block; margin-top:2px; font-size:11px; letter-spacing:.2em; text-transform:uppercase; color:#7d889a; }
    .auth-titulo { max-width:520px; margin:0; font-size:40px; line-height:1.12; font-weight:800; letter-spacing:-.04em; color:#fff; }
    .auth-titulo::after { display:none; }
    .auth-titulo em { font-style:normal; background:linear-gradient(90deg,#f6e3a6,#cfa94c); -webkit-background-clip:text; background-clip:text; color:transparent; }
    .auth-sub { max-width:470px; margin:18px 0 30px; font-size:15.5px; line-height:1.6; color:#a3adbd; }
    .auth-lista { display:grid; gap:12px; margin:0; padding:0; list-style:none; }
    .auth-lista li { display:flex; align-items:center; gap:12px; font-size:14px; color:#d4d9e2; }
    .auth-lista .ic { width:34px; height:34px; padding:8px; color:var(--ouro-claro); background:rgba(201,165,74,.12); border:1px solid rgba(241,217,140,.20); border-radius:10px; }
    .auth-rodape { font-size:12px; letter-spacing:.04em; color:#5f6a7b; }
    .auth-form { display:flex; align-items:center; justify-content:center; padding:40px 24px; }
    .auth-card { width:100%; max-width:410px; }
    .auth-card h1 { font-size:28px; }
    .auth-card .muted { font-size:14px; }
    .auth-card form button[type="submit"] { width:100%; min-height:46px; margin-top:8px; font-size:15px; }
    .auth-card .auth-link { margin:18px 0 0; text-align:center; font-size:14px; }

    /* ---------- Responsivo ---------- */
    @media (max-width:1100px) { .auth-hero { padding:40px; } .auth-titulo { font-size:34px; } }
    @media (max-width:860px) {
      .app { display:block; }
      .sidebar { position:fixed; left:0; top:0; z-index:60; width:284px; max-width:86vw; transform:translateX(-102%); }
      .sidebar.aberto { transform:none; box-shadow:30px 0 60px rgba(7,9,13,.45); }
      .sidebar.aberto + .overlay { display:block; position:fixed; inset:0; z-index:55; background:rgba(7,9,13,.55); -webkit-backdrop-filter:blur(2px); backdrop-filter:blur(2px); }
      .sidebar-toggle { display:none; }
      .topbar { min-height:60px; padding:8px 14px; color:#fff; border-bottom:1px solid rgba(241,217,140,.18);
        background:linear-gradient(135deg,#07090d,#161d29); -webkit-backdrop-filter:none; backdrop-filter:none; }
      .topbar .menu-btn { display:inline-flex; width:42px !important; height:42px; min-height:0; padding:0; border-radius:11px; }
      .topbar .topbar-logo { display:block; }
      .topbar .topbar-logo img { height:36px !important; border-radius:9px !important; }
      .topbar-copy .crumb, .topbar-copy .sep, .topbar-data { display:none; }
      .voltar { width:auto; min-height:42px; padding:0 12px; color:#f4e3ab; background:rgba(255,255,255,.08); border-color:rgba(241,217,140,.28); box-shadow:none; }
      .voltar .txt { display:none; }
      .topbar-copy strong { color:#f4e3ab; font-size:14.5px; }
      .topbar-acoes .btn { min-height:36px; padding:7px 12px; font-size:13px; }
      .container { padding:22px 18px 34px; }
      .auth { grid-template-columns:1fr; }
      .auth-hero { padding:30px 24px 34px; }
      .auth-titulo { font-size:28px; }
      .auth-sub { margin-bottom:20px; font-size:14.5px; }
      .auth-lista, .auth-rodape { display:none; }
    }
    @media (max-width:700px) {
      .fech-grid { grid-template-columns:1fr; } .fech-sinal { display:none; }
      .fech-form-campos .fech-btn { flex:1 1 100%; } .fech-form-campos .fech-btn button { width:100%; }
    }
    @media (max-width:640px) {
      body { font-size:14px; }
      .container { padding:18px 12px 30px; }
      h1 { font-size:22px; margin-bottom:18px; }
      .card { padding:17px 16px; border-radius:14px; }
      .row { gap:10px; }
      .row > div { flex:1 1 100%; min-width:0; }
      .kpis { grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
      .kpis > .kpi:last-child:nth-child(odd) { grid-column:1 / -1; }
      .kpi { min-height:100px; padding:17px 15px 15px; }
      .kpi .n { font-size:22px; }
      button, .btn { width:100%; min-height:44px; }
      .btn-sm, .senha-wrap .olho, .sidebar-toggle, .topbar .menu-btn, .topbar-acoes .btn, .voltar { width:auto; }
      .topbar-acoes .btn .txt { display:none; }
      .fin-abas { flex-wrap:nowrap; overflow-x:auto; }
      .fin-abas .abas { flex-wrap:nowrap; }
      .fin-aba { white-space:nowrap; padding:8px 12px; }
      table { font-size:13px; }
      th, td { padding:10px 10px; }
    }
    @media print {
      header, footer, .sidebar, .topbar, .overlay, .no-print { display:none !important; }
      .app { display:block; }
      body { background:#fff; }
      body::before { display:none; }
      .card { break-inside:avoid; box-shadow:none; border:1px solid #ccc; }
    }
    @media (prefers-reduced-motion:reduce) { *, *::before, *::after { scroll-behavior:auto !important; transition:none !important; } }
  </style>
</head>
<body class="${externo === 'auth' ? 'externo auth-page' : externo ? 'externo' : 'interno'}" data-inicio="${modulo === 'leads' ? '/leads/painel' : '/'}">
  ${externo === 'auth' ? limparTitulos(body) : externo ? `
  <header>
    <div class="marca">${logoSvg()}<strong>STRACTTON</strong></div>
  </header>
  <div class="container">${limparTitulos(body)}</div>
  <footer>Stractton Group · Plataforma de Gestão</footer>
  ` : `
  <div class="app">
    <aside class="sidebar" id="sidebar">
      <div class="marca"><div class="brand-logo">${logoSvg()}</div><div class="brand-copy"><strong>STRACTTON</strong><span>Group</span></div><button type="button" class="sidebar-toggle" onclick="toggleSidebarSize()" aria-label="Minimizar menu" title="Minimizar menu"><span class="seta-recolher">${ic('esquerda')}</span><span class="seta-expandir">${ic('direita')}</span></button></div>
      <div class="modulos">
        <a href="/leads/painel" class="${modulo === 'leads' ? 'ativo' : ''}" title="Leads">${ic('alvo')}<span class="module-text">Leads</span></a>
        <a href="/" class="${modulo === 'cotacao' ? 'ativo' : ''}" title="Cotação">${ic('pacote')}<span class="module-text">Cotação</span></a>
      </div>
      <div class="menu-titulo">${nomeModulo}</div>
      <nav>${menuModulo}</nav>
      <div class="rodape">${rodapeLateral}
      </div>
    </aside>
    <div class="overlay" onclick="toggleMenu()"></div>
    <div class="conteudo">
      <header class="topbar">
        <button type="button" class="menu-btn" onclick="toggleMenu()" aria-label="Abrir menu">${ic('menu')}</button>
        <div class="topbar-logo">${logoSvg()}</div>
        ${(caminho === '/' || caminho === '/leads/painel') ? '' : `<button type="button" class="voltar" onclick="voltarPagina()" aria-label="Voltar para a página anterior" title="Voltar para a página anterior">${ic('esquerda')}<span class="txt">Voltar</span></button>`}
        <div class="topbar-copy"><span class="crumb">${nomeModulo}</span><span class="sep">/</span><strong>${esc(title)}</strong></div>
        <div class="topbar-acoes"><span class="topbar-data">${ic('calendario')}${esc(dataHoje)}</span>${atalho}</div>
      </header>
      <main class="container">${limparTitulos(body)}</main>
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
        if (document.querySelector('.editar-dados[open]')) return true;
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
    // volta para a pagina anterior do sistema; se a pessoa chegou direto (sem historico), vai para o inicio do modulo
    function voltarPagina() {
      var daqui = false;
      try { daqui = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch (e) {}
      if (daqui && history.length > 1) history.back();
      else location.href = document.body.getAttribute('data-inicio') || '/';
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
      var mostrar = input.type === 'password';
      input.type = mostrar ? 'text' : 'password';
      btn.classList.toggle('mostrando', mostrar);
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
const dataParaInput = (d) => {
  if (!d) return '';
  const iso = d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : '';
};
// Instante (UTC) -> "YYYY-MM-DDTHH:MM" no fuso da empresa, para o campo datetime-local
const prazoParaInput = (v, tz = -3) => {
  if (!v) return '';
  const d = new Date(v instanceof Date ? v : (String(v).includes('T') ? v : String(v).replace(' ', 'T') + 'Z'));
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() + tz * 3600 * 1000).toISOString().slice(0, 16);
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
      &nbsp;<a class="btn btn-sec" href="/cotacoes">Ver todas as cotações</a>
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

// Botao "Colunas": cada usuario escolhe quais colunas da tabela aparecem (salvo em /preferencias/colunas).
// colunas = [[chave, rotulo, ...], ...]; ocultas = Set com as chaves escondidas. A tabela precisa ter id="tab-<tabela>"
// e cada <th>/<td> do tipo escolhivel com data-col="<chave>" (e class="col-oculta" quando escondida).
function seletorColunas(tabela, colunas, ocultas) {
  return `
    <details class="colunas-menu" data-tabela="${tabela}">
      <summary class="btn btn-sec">Colunas</summary>
      <div class="colunas-caixa">
        <p class="muted" style="margin:0 0 8px">Escolha o que aparece. Vale só para você.</p>
        ${colunas.map(([k, nome]) => `<label><input type="checkbox" value="${k}" ${ocultas.has(k) ? '' : 'checked'}> ${nome}</label>`).join('')}
        <button type="button" class="btn btn-sec colunas-padrao">Mostrar todas</button>
      </div>
    </details>
    <script>
    (function(){
      var menu=document.currentScript.previousElementSibling; if(!menu) return;
      var boxes=[].slice.call(menu.querySelectorAll('input[type=checkbox]'));
      function aplicar(){
        var tab=document.getElementById('tab-${tabela}'); /* a tabela vem depois do botao: procurar so na hora do clique */
        var ocultas=[];
        boxes.forEach(function(b){
          if(!b.checked) ocultas.push(b.value);
          if(tab) tab.querySelectorAll('[data-col="'+b.value+'"]').forEach(function(el){ el.classList.toggle('col-oculta',!b.checked); });
        });
        fetch('/preferencias/colunas',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'tabela=${tabela}&ocultas='+encodeURIComponent(ocultas.join(','))}).catch(function(){});
      }
      boxes.forEach(function(b){ b.addEventListener('change',aplicar); });
      menu.querySelector('.colunas-padrao').addEventListener('click',function(){ boxes.forEach(function(b){b.checked=true;}); aplicar(); });
      document.addEventListener('click',function(e){ if(menu.open && !menu.contains(e.target)) menu.open=false; });
    })();
    </script>`;
}

export function paginaListaCotacoes(cotacoes, filtros = {}, opcoes = {}) {
  const veiculoCel = (c) => {
    if (c.status !== 'fechada') return '<span class="muted">—</span>';
    if (c.veiculo_placa) return `<span class="tag fechada">🚚 ${esc(c.veiculo_placa)}</span>`;
    return '<span class="tag em_andamento">⏳ Aguardando</span>';
  };
  const pendenciasCel = (c) => {
    if (c.registro_historico === 'sim') {
      return c.status === 'cancelada'
        ? '<span class="tag cancelada">Cancelada no histórico</span>'
        : (c.lancamento_manual === 'sim' ? '<span class="tag aberta">✍ Lançamento</span>' : '<span class="tag aberta">📚 Registro histórico</span>');
    }
    const lista = pendenciasDe(c);
    if (lista.length === 0) return '<span class="tag fechada">✅ Tudo em dia</span>';
    const aguardando = c.status !== 'fechada';
    return lista.map((t) => `<span class="tag ${aguardando ? 'aberta' : 'em_andamento'}" style="margin:0 4px 4px 0;display:inline-block">${aguardando ? '⏳' : '❗'} ${esc(t)}</span>`).join('');
  };
  const COLUNAS = [
    ['cliente', 'Cliente', (c) => c.cliente ? `<a href="/leads/${Number(c.leadId)}"><strong>${esc(c.cliente)}</strong></a>` : '<span class="muted">Cotação avulsa</span>'],
    ['trajeto', 'Trajeto', (c) => `${esc(c.origem)} → ${esc(c.destino)}`],
    ['comercial', 'Comercial', (c) => esc(c.comercial) || '—'],
    ['respostas', 'Respostas', (c) => `${c.respondidas}/${c.convidados}`],
    ['prazo', 'Prazo de resposta', (c) => fmtData(c.prazo_resposta)],
    ['coleta', 'Coleta prevista', (c) => c.data_coleta ? fmtDataSimples(c.data_coleta) : '<span class="muted">—</span>'],
    ['entrega', 'Entrega prevista', (c) => fmtEntrega(c.data_entrega)],
    ['status', 'Status', (c) => `<span class="tag ${c.status}">${rotuloStatus[c.status] || c.status}</span>`],
    ['veiculo', 'Veículo', (c) => veiculoCel(c)],
    ['faturamento', 'Faturamento', (c) => c.status === 'fechada' ? fmtMoeda(c.faturamento) : '<span class="muted">—</span>'],
    ['pendencias', 'Pendências', (c) => pendenciasCel(c)],
  ];
  const ocultas = new Set(opcoes.colunasOcultas || []);
  const cls = (k) => (ocultas.has(k) ? ' class="col-oculta"' : '');
  const linhas = cotacoes.map(c => `
    <tr>
      <td><a href="/cotacoes/${c.id}">#${c.id}</a></td>
      ${COLUNAS.map(([k, , fn]) => `<td data-col="${k}"${cls(k)}>${fn(c)}</td>`).join('')}
    </tr>`).join('') || `<tr><td colspan="12" class="muted">${opcoes.total ? 'Nenhuma cotação encontrada com estes filtros.' : 'Nenhuma cotação criada ainda.'}</td></tr>`;
  const cabecalho = `<th>#</th>${COLUNAS.map(([k, nome]) => `<th data-col="${k}"${cls(k)}>${nome}</th>`).join('')}`;
  const menuColunas = seletorColunas('cotacoes', COLUNAS, ocultas);
  const f = filtros;
  const temFiltro = Boolean(f.q || f.cliente || f.status || f.comercial);
  const optCli = ['<option value="">Todos os clientes</option>']
    .concat((opcoes.clientes || []).map((n) => `<option value="${esc(n)}" ${f.cliente === n ? 'selected' : ''}>${esc(n)}</option>`))
    .concat(opcoes.haAvulsas ? [`<option value="__sem" ${f.cliente === '__sem' ? 'selected' : ''}>Cotações avulsas (sem cliente)</option>`] : []).join('');
  const optSta = ['<option value="">Todas as situações</option>']
    .concat(Object.entries(rotuloStatus).map(([k, v]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${esc(v)}</option>`)).join('');
  const optCom = ['<option value="">Todos os comerciais</option>']
    .concat((opcoes.comerciais || []).map((n) => `<option value="${esc(n)}" ${f.comercial === n ? 'selected' : ''}>${esc(n)}</option>`)).join('');

  return layout('Cotações', `
    <h1>Cotações</h1>
    <div class="card">
      <div class="filtros-topo">
        <span style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn btn-ouro" href="/cotacoes/nova">+ Nova cotação</a><a class="btn btn-sec" href="/operacoes/nova">✍ Lançar operação</a></span>
        <span class="muted">${temFiltro ? `<strong>${cotacoes.length}</strong> de ${opcoes.total || 0} cotações` : `${opcoes.total || 0} cotações`}</span>
        ${menuColunas}
      </div>
      <form method="get" action="/cotacoes" class="filtros">
        <div class="filtro-busca"><label>Buscar</label><input type="search" name="q" value="${esc(f.q || '')}" placeholder="Cliente, cidade, produto ou nº da cotação"></div>
        <div><label>Cliente</label><select name="cliente" onchange="this.form.submit()">${optCli}</select></div>
        <div><label>Situação</label><select name="status" onchange="this.form.submit()">${optSta}</select></div>
        <div><label>Comercial</label><select name="comercial" onchange="this.form.submit()">${optCom}</select></div>
        <div class="filtro-acoes"><button type="submit">Filtrar</button>${temFiltro ? '<a class="btn btn-sec" href="/cotacoes">Limpar filtros</a>' : ''}</div>
      </form>
      <div class="tabela-wrap"><table id="tab-cotacoes">
        <thead><tr>${cabecalho}</tr></thead>
        <tbody>${linhas}</tbody>
      </table></div>
    </div>
  `);
}

// ---------------- DETALHE (INTERNO) ----------------
export function paginaDetalheCotacao(c, convites, info) {
  const { status, faturamento, vencedorNome, percFixo, baseFrete, baseIR = 0, liquidoDetalhe = 0, tz = -3, comerciais = [], expirada, aviso, lead, leadsLista } = info;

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

  const veiculosEd = ['Fiorino', 'VUC', 'Van', 'Caminhão 3/4', 'Caminhão Toco', 'Caminhão Truck', 'Carreta', 'Bitrem'];
  if (c.tipo_veiculo && !veiculosEd.includes(c.tipo_veiculo)) veiculosEd.push(c.tipo_veiculo);
  const optsVeicEd = ['<option value="">—</option>'].concat(veiculosEd.map((v) => `<option value="${esc(v)}" ${v === c.tipo_veiculo ? 'selected' : ''}>${esc(v)}</option>`)).join('');
  const optsComEd = comerciais.map((n) => `<option value="${esc(n)}" ${n === c.comercial ? 'selected' : ''}>${esc(n)}</option>`).join('');

  // bloco de fechamento/faturamento (INTERNO - nunca exibido ao parceiro)
  let blocoFechamento = '';
  if (status === 'fechada') {
    const baseCalc = baseFrete != null ? baseFrete : Number(c.valor_fechado || 0);
    const fixo = baseCalc * percFixo;
    const rotuloPerc = (percFixo * 100).toLocaleString('pt-BR', { maximumFractionDigits: 4 });
    blocoFechamento = `
    <div class="card">
      <h2>💰 Fechamento (interno)</h2>
      <div class="fech-topo">
        <div><span class="fech-rot">🏆 Vencedor (menor valor)</span><strong>${esc(vencedorNome) || '—'}</strong></div>
        <div><span class="fech-rot">${c.registro_historico === 'sim' && c.valor_frete_sem_profit_historico != null ? 'Frete sem Profit (base)' : 'Valor do frete fechado'}</span><strong>${fmtMoeda(c.valor_fechado)}</strong></div>
      </div>
      <div class="fech-grid">
        <div class="fech-item"><span class="fech-rot">Ganho (${rotuloPerc}% sobre ${fmtMoeda(baseCalc)})</span><span class="fech-val">${fmtMoeda(fixo)}</span></div>
        <div class="fech-sinal">+</div>
        <div class="fech-item"><span class="fech-rot">Profit Stractton</span><span class="fech-val">${fmtMoeda(c.comissao_variavel)}</span></div>
        <div class="fech-sinal">=</div>
        <div class="fech-item sec"><span class="fech-rot">Ganho + Profit Stractton</span><span class="fech-val">${fmtMoeda(baseIR)}</span></div>
        <div class="fech-item sec"><span class="fech-rot">Ganho + Profit Stractton</span><span class="fech-val">${fmtMoeda(baseIR)}</span></div>
        <div class="fech-sinal">+</div>
        <div class="fech-item"><span class="fech-rot">Profit do parceiro</span><span class="fech-val">${fmtMoeda(c.bonificacao)}</span></div>
        <div class="fech-sinal">=</div>
        <div class="fech-item destaque"><span class="fech-rot">Faturamento bruto</span><span class="fech-val">${fmtMoeda(faturamento)}</span></div>
        <div class="fech-item sec"><span class="fech-rot">Faturamento bruto</span><span class="fech-val">${fmtMoeda(faturamento)}</span></div>
        <div class="fech-sinal">−</div>
        <div class="fech-item"><span class="fech-rot">IR (10% de ${fmtMoeda(baseIR)})</span><span class="fech-val">${fmtMoeda(baseIR * 0.1)}</span></div>
        <div class="fech-sinal">−</div>
        <div class="fech-item"><span class="fech-rot">Profit do parceiro (repasse)</span><span class="fech-val">${fmtMoeda(c.bonificacao)}</span></div>
        <div class="fech-item liquido" style="grid-column:1 / -1"><span class="fech-rot">Líquido (bruto − IR − Profit do parceiro)</span><span class="fech-val">${fmtMoeda(liquidoDetalhe)}</span></div>
      </div>
      <p class="muted" style="margin:10px 0 0">O Profit do parceiro entra no faturamento bruto e é repassado ao parceiro, por isso sai no líquido. O IR incide só sobre o ganho + Profit Stractton.</p>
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
      ${c.lancamento_manual === 'sim' ? `<a class="btn btn-ouro" href="/operacoes/${c.id}/editar">✏ Editar operação (valores)</a> ` : ''}<a class="btn btn-sec" href="/cotacoes/${c.id}/relatorio" target="_blank">📄 Ver relatório (sem financeiro)</a>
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
      <details class="editar-dados">
        <summary class="btn btn-sec">✏ Editar dados da cotação</summary>
        <form method="post" action="/cotacoes/${c.id}/editar" class="form-editar">
          <div class="row">
            <div><label>Origem</label><input name="origem" required value="${esc(c.origem)}"></div>
            <div><label>Destino</label><input name="destino" required value="${esc(c.destino)}"></div>
          </div>
          <div class="row">
            <div><label>Produto</label><input name="produto" value="${esc(c.produto || '')}"></div>
            <div><label>Tipo de veículo</label><select name="tipo_veiculo">${optsVeicEd}</select></div>
            <div><label>Comercial responsável</label><select name="comercial" required>${optsComEd}</select></div>
          </div>
          <div class="row">
            <div><label>Peso da carga (kg)</label><input name="peso_kg" type="number" step="0.01" min="0" value="${Number(c.peso_kg || 0)}"></div>
            <div><label>Volume</label><input name="volume" value="${esc(c.volume || '')}"></div>
            <div><label>Valor da mercadoria (R$)</label><input name="valor_mercadoria" type="number" step="0.01" min="0" value="${Number(c.valor_mercadoria || 0)}"></div>
          </div>
          <div class="row">
            <div><label>Data da coleta</label><input name="data_coleta" type="date" value="${dataParaInput(c.data_coleta)}"></div>
            <div><label>Data da entrega <span class="muted">(vazio = a combinar)</span></label><input name="data_entrega" type="date" value="${dataParaInput(c.data_entrega)}"></div>
            <div><label>Prazo para resposta</label><input name="prazo_resposta" type="datetime-local" value="${prazoParaInput(c.prazo_resposta, tz)}"></div>
          </div>
          <label>Observações</label>
          <textarea name="observacoes" rows="3">${esc(c.observacoes || '')}</textarea>
          <label class="check"><input type="checkbox" name="produto_quimico" value="sim" ${c.produto_quimico === 'sim' ? 'checked' : ''}> ⚠ Produto químico <span class="muted">(parceiro vencedor anexa CNH e curso MOPP)</span></label>
          <p class="muted">Os parceiros que já receberam o e-mail não são avisados da mudança.</p>
          <button type="submit">Salvar alterações</button>
        </form>
      </details>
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

const COLUNAS_RECEBER = [
  ['trajeto', 'Trajeto'], ['cliente', 'Cliente'], ['parceiro', 'Parceiro'], ['comercial', 'Comercial'],
  ['fechamento', 'Data do fechamento'], ['frete', 'Valor do frete'], ['bruto', 'Faturamento bruto'],
  ['situacao', 'Situação (recebido)'], ['vencimento', 'Vencimento'], ['ir', 'IR (10% de ganho + Profit Stractton)'],
  ['profit', 'Profit do parceiro'], ['liquido', 'Líquido'], ['controle', 'Controle (recebimento e vencimento)'],
];
export function paginaFinanceiro(fin, msg, filtros = {}, opcoes = {}) {
  const { itens, totais } = fin;
  const ocultasR = new Set(opcoes.colunasOcultas || []);
  const f = filtros;
  const temFiltro = Boolean(f.q || f.cliente || f.parceiro || f.situacao || f.comercial || f.mes);
  const sel = (lista, atual, vazio) => [`<option value="">${vazio}</option>`].concat(lista.map((n) => `<option value="${esc(n)}" ${atual === n ? 'selected' : ''}>${esc(n)}</option>`)).join('');
  const optSit = [['', 'Todas as situações'], ['a_receber', 'A receber'], ['atrasado', 'Atrasadas'], ['recebido', 'Recebidas']]
    .map(([v, r]) => `<option value="${v}" ${f.situacao === v ? 'selected' : ''}>${r}</option>`).join('');
  const fl = opcoes.filtrado || { qtd: itens.length, bruto: 0, aReceber: 0, recebido: 0 };
  const barraFiltros = `
      <form method="get" action="/financeiro" class="filtros filtros-6">
        <div class="filtro-busca"><label>Buscar</label><input type="search" name="q" value="${esc(f.q || '')}" placeholder="Cliente, parceiro, cidade ou nº da cotação"></div>
        <div><label>Cliente</label><select name="cliente" onchange="this.form.submit()">${sel(opcoes.clientes || [], f.cliente, 'Todos os clientes')}</select></div>
        <div><label>Parceiro</label><select name="parceiro" onchange="this.form.submit()">${sel(opcoes.parceiros || [], f.parceiro, 'Todos os parceiros')}</select></div>
        <div><label>Situação</label><select name="situacao" onchange="this.form.submit()">${optSit}</select></div>
        <div><label>Comercial</label><select name="comercial" onchange="this.form.submit()">${sel(opcoes.comerciais || [], f.comercial, 'Todos os comerciais')}</select></div>
        <div><label>Vencimento (mês)</label><input type="month" name="mes" value="${esc(f.mes || '')}" onchange="this.form.submit()"></div>
        <div class="filtro-acoes"><button type="submit">Filtrar</button>${temFiltro ? '<a class="btn btn-sec" href="/financeiro">Limpar filtros</a>' : ''}</div>
      </form>
      ${temFiltro ? `<p class="muted"><strong>${fl.qtd}</strong> de ${opcoes.total || 0} cotações</p>` : ''}`;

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
            <label style="margin:0 0 2px">Data do recebimento</label>
            <input type="date" name="recebido_em" value="${paraInputData(c.recebido_em)}" style="padding:6px">
          </div>
          <div>
            <label style="margin:0 0 2px">Vencimento</label>
            <input type="date" name="vencimento_receber" value="${paraInputData(c.vencimento)}" style="padding:6px">
          </div>
          <button type="submit" style="padding:7px 14px;font-size:13px">Salvar</button>
        </div>
      </form>`;

    const celulas = {
      trajeto: `${esc(c.origem)} → ${esc(c.destino)}`,
      cliente: esc(c.clienteNome),
      parceiro: esc(c.parceiroNome),
      comercial: esc(c.comercial) || '—',
      fechamento: c.diaFechamento ? fmtDataSimples(c.diaFechamento) : '—',
      frete: fmtMoeda(c.valor_fechado),
      bruto: fmtMoeda(c.bruto),
      situacao: recebCel,
      vencimento: `${c.vencimento ? fmtDataSimples(c.vencimento) : '<span class="muted">—</span>'}${c.atrasado ? '<br><span class="tag cancelada">Atrasado</span>' : ''}`,
      ir: fmtMoeda(c.ir),
      profit: bonifCel,
      liquido: `<strong>${fmtMoeda(c.liquidoAposIR)}</strong>`,
      controle: form,
    };
    return `
    <tr>
      <td><a href="/cotacoes/${c.id}">#${c.id}</a></td>
      ${COLUNAS_RECEBER.map(([k]) => `<td data-col="${k}"${ocultasR.has(k) ? ' class="col-oculta"' : ''}>${celulas[k]}</td>`).join('')}
    </tr>`;
  }).join('') || `<tr><td colspan="13" class="muted">${temFiltro ? 'Nenhuma cotação encontrada com estes filtros.' : 'Nenhuma cotação fechada ainda.'}</td></tr>`;

  return layout('Financeiro', `
    <h1>💳 Financeiro</h1>
    ${abasFinanceiro('receber')}
    ${msg ? `<div class="ok">${msg}</div><br>` : ''}
    ${temFiltro ? '<p class="aviso-filtro">🔎 Os valores abaixo mostram <strong>só o que está filtrado</strong>. <a href="/financeiro">Ver o geral</a></p>' : ''}
    <div class="kpis">
      <div class="kpi roxo"><div class="n">${fmtMoeda(totais.bruto)}</div><div class="l">Faturamento bruto</div><div class="kpi-nota">Ganho de 2% sobre (frete − Profit Stractton − Profit do parceiro) + Profit Stractton + Profit do parceiro</div></div>
      <div class="kpi amar"><div class="n">${fmtMoeda(totais.ir)}</div><div class="l">Imposto de renda (10% de ganho + Profit Stractton)</div></div>
      <div class="kpi amar"><div class="n">${fmtMoeda(totais.profitParceiro)}</div><div class="l">Profit do parceiro (repasse)</div></div>
      <div class="kpi verd"><div class="n">${fmtMoeda(totais.liquidoAposIR)}</div><div class="l">Líquido (bruto − IR − Profit do parceiro)</div></div>
    </div>
    <br>
    <div class="kpis">
      <div class="kpi verd"><div class="n">${fmtMoeda(totais.recebido)}</div><div class="l">Já recebido (bruto)</div><div class="l" style="margin-top:6px;text-transform:none;letter-spacing:0;font-size:13px;color:#047857"><strong>Líquido: ${fmtMoeda(totais.recebidoLiquido)}</strong></div></div>
      <div class="kpi roxo"><div class="n">${fmtMoeda(totais.atrasado)}</div><div class="l">Atrasado</div></div>
    </div>
    <br>
    <div class="card">
      <h2>Cotações fechadas</h2>
      <p class="muted">Marque se já recebemos o faturamento do parceiro. O vencimento padrão é o dia 10 do mês seguinte ao fechamento (pode ser trocado em cada cotação). O pagamento do profit do parceiro é controlado na aba <a href="/financeiro/contas">Contas a pagar</a>.</p>
      <div style="display:flex;justify-content:flex-end;margin-bottom:10px">${seletorColunas('receber', COLUNAS_RECEBER, ocultasR)}</div>
      ${barraFiltros}
      <div class="tabela-wrap"><table id="tab-receber">
        <thead><tr><th>#</th>${COLUNAS_RECEBER.map(([k, nome]) => `<th data-col="${k}"${ocultasR.has(k) ? ' class="col-oculta"' : ''}>${nome}</th>`).join('')}</tr></thead>
        <tbody>${linhas}</tbody>
      </table></div>
    </div>
  `);
}



// ---------------- CONTAS A PAGAR (despesas da empresa - so ADM) ----------------
export const FORMAS_PAGAMENTO_VIEW = ['Pix', 'Boleto', 'Transferência (TED/DOC)', 'Cartão de crédito', 'Débito automático', 'Dinheiro', 'Outro'];
const CATEGORIAS_DESPESA = ['Alvará / Taxas', 'Internet / Telefone', 'Aluguel', 'Salários / Encargos', 'Impostos', 'Contador', 'Sistemas / Software', 'Marketing', 'Outros'];
const COLUNAS_PROFIT = [
  ['trajeto', 'Trajeto'], ['parceiro', 'Parceiro'], ['cliente', 'Cliente'], ['comercial', 'Comercial'],
  ['fechamento', 'Data do fechamento'], ['profit', 'Profit'], ['situacao', 'Situação'], ['acoes', 'Ações'],
];
export function paginaContasPagar({ colunasOcultas = [], lista, resumo, situacao, mes, busca = '', visao = 'mes', hoje, msg, profits = [], profitTotais = { aPagar: 0, pago: 0 } }) {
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
      <td>${gk ? '<span class="muted">↳</span> ' : ''}<strong>${esc(d.descricao)}</strong><br><span class="muted">${esc(d.categoria) || 'Sem categoria'}${d.forma_pagamento ? ' · ' + esc(d.forma_pagamento) : ''}</span></td>
      <td>${fmtMoeda(d.valor)}</td>
      <td>${situ}</td>
      <td>${acao}${excluir}</td></tr>`;
  };

  // Agrupa as contas pelo NOME (e categoria): parcelas "Nome (i/n)" e lancamentos mensais com o mesmo nome.
  // Grupos e contas avulsas ficam em ordem alfabetica; dentro do grupo, por vencimento.
  const semParcela = (txt) => String(txt).replace(/ \(\d+\/\d+\)$/, '').replace(/\s+/g, ' ').trim();
  const chaveNome = (d) => semParcela(d.descricao).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') + '|' + String(d.categoria || '').toLowerCase();
  const grupos = new Map();
  for (const d of lista) {
    const k = chaveNome(d);
    if (!grupos.has(k)) grupos.set(k, { chave: k, nome: semParcela(d.descricao), categoria: d.categoria, itens: [] });
    grupos.get(k).itens.push(d);
  }
  const ordem = [...grupos.values()]
    .map((g) => g.itens.length === 1 ? { nome: g.nome, unica: g.itens[0] } : { nome: g.nome, grupo: g })
    .sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR', { sensitivity: 'base' }));
  const cabecalhoGrupo = (g) => {
    const itens = g.itens;
    const pagas = itens.filter((d) => d.pagoDia).length;
    const abertas = itens.filter((d) => !d.pagoDia);
    const venc = abertas.filter((d) => d.venc < hoje).length;
    const proxima = abertas[0];
    const soma = itens.reduce((s, d) => s + Number(d.valor), 0);
    const parcelado = itens.every((d) => /\(\d+\/\d+\)$/.test(String(d.descricao)));
    const totalParcelas = parcelado ? Number((String(itens[0].descricao).match(/\/(\d+)\)$/) || [])[1]) || itens.length : 0;
    const detalhe = parcelado
      ? `${itens.length} parcela(s) listada(s) de ${totalParcelas}`
      : `${itens.length} lançamento(s)`;
    const situ = abertas.length === 0
      ? '<span class="tag fechada">✅ Todas pagas</span>'
      : venc > 0 ? `<span class="tag" style="background:#fee2e2;color:#991b1b">⚠ ${venc} vencida(s)</span>`
      : `<span class="tag em_andamento">⏳ ${abertas.length} a pagar</span>`;
    return `<tr class="grupo-cab" data-g="${esc(g.chave)}" data-k="${esc(g.chave)}" style="background:#faf8f2;cursor:pointer" onclick="alternarGrupo(this.dataset.k)">
      <td>${proxima ? fmtDataSimples(proxima.venc) : '—'}<br><span class="muted">${proxima ? 'próximo vencimento' : ''}</span></td>
      <td><strong><span class="seta">▶</span> ${esc(g.nome)}</strong><br><span class="muted">${detalhe} · ${pagas} paga(s) · ${esc(g.categoria) || 'Sem categoria'}</span></td>
      <td>${proxima ? fmtMoeda(proxima.valor) : fmtMoeda(itens[itens.length - 1].valor)}<br><span class="muted">total ${fmtMoeda(soma)}</span></td>
      <td>${situ}</td>
      <td><button type="button" class="rot" style="padding:6px 12px;font-size:13px;background:#fff;color:#111317;border:1px solid #cbd5e1" onclick="event.stopPropagation();alternarGrupo(this.closest('tr').dataset.k)">Expandir</button></td></tr>`;
  };
  const linhas = ordem.map((o) => o.unica
    ? linhaConta(o.unica, null)
    : cabecalhoGrupo(o.grupo) + o.grupo.itens.map((d) => linhaConta(d, o.grupo.chave)).join('')
  ).join('') || '<tr><td colspan="5" class="muted">Nenhuma conta encontrada.</td></tr>';
  const temGrupos = ordem.some((o) => o.grupo);

  const ocultasP = new Set(colunasOcultas);
  const linhasProfit = profits.map((i) => {
    const paga = Boolean(i.bonifPaga);
    const cel = {
      trajeto: `${esc(i.origem)} → ${esc(i.destino)}`,
      parceiro: esc(i.parceiroNome),
      cliente: esc(i.clienteNome),
      comercial: esc(i.comercial) || '—',
      fechamento: i.diaFechamento ? fmtDataSimples(i.diaFechamento) : '—',
      profit: fmtMoeda(i.bonificacao),
      situacao: paga ? `<span class="tag fechada">✅ Pago em ${fmtDataSimples(i.bonificacao_paga_em)}</span>` : '<span class="tag em_andamento">⏳ A pagar</span>',
      acoes: `<form method="post" action="/financeiro/contas/profit/${i.id}" style="margin:0;display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          <input type="hidden" name="pago" value="${paga ? 'nao' : 'sim'}">
          ${paga ? '' : `<input type="date" name="pago_em" value="${esc(hoje)}" style="padding:5px">`}
          <button type="submit" style="padding:6px 12px;font-size:13px">${paga ? '↩ Desfazer pagamento' : '✔ Marcar como pago'}</button>
        </form>`,
    };
    return `<tr>
      <td><a href="/cotacoes/${i.id}">#${i.id}</a></td>
      ${COLUNAS_PROFIT.map(([k]) => `<td data-col="${k}"${ocultasP.has(k) ? ' class="col-oculta"' : ''}>${cel[k]}</td>`).join('')}
    </tr>`;
  }).join('') || '<tr><td colspan="9" class="muted">Nenhuma cotação com profit do parceiro.</td></tr>';

  const totalLista = lista.reduce((s, d) => s + Number(d.valor), 0);
  const opt = (v, t) => `<option value="${v}" ${situacao === v ? 'selected' : ''}>${t}</option>`;
  const cats = CATEGORIAS_DESPESA.map((c) => `<option value="${esc(c)}">`).join('');

  // ===== Visao "Por mes": cada conta numa linha e os meses em colunas (como a planilha) =====
  const MES_CURTO = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const ymRotulo = (ym) => `${MES_CURTO[Number(ym.slice(5, 7)) - 1]}/${ym.slice(2, 4)}`;
  const statusDe = (d) => (d.pagoDia ? 'paga' : d.venc < hoje ? 'vencida' : 'aberta');
  const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  const mesesCols = [...new Set(lista.map((d) => d.venc.slice(0, 7)))].sort();
  const mesAtual = hoje.slice(0, 7);
  const celula = (d) => {
    const st = statusDe(d);
    const nota = st === 'paga' ? `✓ paga ${ddmm(d.pagoDia)}` : st === 'vencida' ? `! venceu ${ddmm(d.venc)}` : `vence ${ddmm(d.venc)}`;
    return `<button type="button" class="mx-cell ${st}" onclick="abrirConta(this)" data-id="${Number(d.id)}" data-nome="${esc(d.descricao)}" data-cat="${esc(d.categoria || 'Sem categoria')}" data-catraw="${esc(d.categoria || '')}" data-valnum="${esc(Number(d.valor).toFixed(2))}" data-vencisso="${esc(d.venc)}" data-valor="${esc(fmtMoeda(d.valor))}" data-st="${st}" data-venc="${esc(fmtDataSimples(d.venc))}" data-pago="${d.pagoDia ? esc(fmtDataSimples(d.pagoDia)) : ''}" data-pagoiso="${esc(d.pagoDia || '')}" data-forma="${esc(d.forma_pagamento || '')}" data-dados="${esc(d.dados_pagamento || '')}">
      <span class="mx-v">${fmtMoeda(d.valor)}</span><span class="mx-s">${nota}</span></button>`;
  };
  const linhasMx = [...grupos.values()].sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR', { sensitivity: 'base' })).map((g) => {
    const total = g.itens.reduce((a, d) => a + Number(d.valor), 0);
    const cels = mesesCols.map((ym) => {
      const its = g.itens.filter((d) => d.venc.slice(0, 7) === ym);
      return `<td class="mx-td${ym === mesAtual ? ' mx-hoje' : ''}">${its.length ? its.map(celula).join('') : '<span class="mx-vazio">—</span>'}</td>`;
    }).join('');
    const comForma = g.itens.find((d) => d.forma_pagamento);
    const formaTag = comForma ? `<em class="mx-forma">${esc(comForma.forma_pagamento)}${g.itens.some((d) => d.dados_pagamento) ? ' · dados salvos' : ''}</em>` : '<em class="mx-forma vazio">Sem forma de pagamento</em>';
    return `<tr><th scope="row" class="mx-nome"><strong>${esc(g.nome)}</strong><span>${esc(g.categoria || 'Sem categoria')}</span>${formaTag}</th>${cels}<td class="mx-total">${fmtMoeda(total)}</td></tr>`;
  }).join('');
  const somaMes = (ym, filtro) => lista.filter((d) => d.venc.slice(0, 7) === ym && filtro(d)).reduce((a, d) => a + Number(d.valor), 0);
  const cabMx = mesesCols.map((ym) => `<th class="mx-mes${ym === mesAtual ? ' mx-hoje' : ''}">${ymRotulo(ym)}${ym === mesAtual ? '<em>mês atual</em>' : ''}</th>`).join('');
  const rodTotal = mesesCols.map((ym) => `<td class="${ym === mesAtual ? 'mx-hoje' : ''}">${fmtMoeda(somaMes(ym, () => true))}</td>`).join('');
  const rodFalta = mesesCols.map((ym) => { const v = somaMes(ym, (d) => !d.pagoDia); return `<td class="${ym === mesAtual ? 'mx-hoje' : ''}${v > 0 ? ' mx-falta' : ''}">${v > 0 ? fmtMoeda(v) : '<span class="mx-vazio">—</span>'}</td>`; }).join('');
  const contar = (st) => lista.filter((d) => statusDe(d) === st);
  const soma = (arr) => arr.reduce((a, d) => a + Number(d.valor), 0);
  const [cPagas, cVenc, cAbertas] = [contar('paga'), contar('vencida'), contar('aberta')];
  const qs = (extra) => '?' + new URLSearchParams({ ...(situacao !== 'todas' ? { situacao } : {}), ...(mes ? { mes } : {}), ...(busca ? { q: busca } : {}), ...extra }).toString();
  const matriz = lista.length ? `
      <div class="mx-resumo">
        <div class="mx-chip vencida"><b>${cVenc.length}</b><span>Vencidas</span><i>${fmtMoeda(soma(cVenc))}</i></div>
        <div class="mx-chip aberta"><b>${cAbertas.length}</b><span>A pagar</span><i>${fmtMoeda(soma(cAbertas))}</i></div>
        <div class="mx-chip paga"><b>${cPagas.length}</b><span>Pagas</span><i>${fmtMoeda(soma(cPagas))}</i></div>
      </div>
      <p class="mx-dica"><strong>Como usar:</strong> cada linha é uma conta e cada coluna é um mês. <strong>Clique em um valor</strong> para marcar como paga, desfazer o pagamento ou excluir.</p>
      <div class="mx-legenda"><span class="mx-leg paga"></span> Paga <span class="mx-leg aberta"></span> A pagar (ainda no prazo) <span class="mx-leg vencida"></span> Vencida (passou do prazo e não foi paga)</div>
      <div class="tabela-wrap"><table class="mx">
        <thead><tr><th class="mx-nome">Conta</th>${cabMx}<th class="mx-total">Total</th></tr></thead>
        <tbody>${linhasMx}</tbody>
        <tfoot>
          <tr><th class="mx-nome">Total do mês</th>${rodTotal}<td class="mx-total">${fmtMoeda(soma(lista))}</td></tr>
          <tr><th class="mx-nome">Falta pagar</th>${rodFalta}<td class="mx-total mx-falta">${fmtMoeda(soma(cVenc) + soma(cAbertas))}</td></tr>
        </tfoot>
      </table></div>` : '<p class="muted">Nenhuma conta encontrada para este filtro.</p>';
  const dialogoConta = `
    <dialog id="dlg-conta" class="dlg" aria-labelledby="dlg-nome">
      <div class="dlg-corpo">
        <button type="button" class="dlg-x" onclick="fecharConta()" aria-label="Fechar">×</button>
        <div class="muted" id="dlg-cat"></div>
        <h3 id="dlg-nome"></h3>
        <div class="dlg-valor" id="dlg-valor"></div>
        <p class="dlg-info" id="dlg-info"></p>
        <div class="dlg-como" id="dlg-como">
          <div class="dlg-como-t">Como pagar</div>
          <div id="dlg-forma" class="dlg-forma"></div>
          <pre id="dlg-dados" class="dlg-dados"></pre>
          <button type="button" id="dlg-copiar" class="btn-sec btn-sm" onclick="copiarDados()">Copiar dados</button>
        </div>
        <form id="dlg-pagar" method="post">
          <input type="hidden" name="pago" id="dlg-pago">
          <div id="dlg-campo-data"><label>Data do pagamento</label><input type="date" name="pago_em" id="dlg-data"></div>
          <button type="submit" id="dlg-btn" class="btn-ouro"></button>
        </form>
        <details class="dlg-edit" id="dlg-edit">
          <summary>✏ Editar esta conta</summary>
          <form id="dlg-form-pagto" method="post">
            <label>Nome da conta</label>
            <input name="descricao" id="dlg-ed-nome" required maxlength="200">
            <div class="row">
              <div><label>Categoria</label><input name="categoria" id="dlg-ed-cat" list="cats-despesa" maxlength="80" placeholder="Escolha ou digite"></div>
              <div><label>Valor (R$)</label><input name="valor" id="dlg-ed-valor" type="number" step="0.01" min="0.01" required></div>
            </div>
            <label>Vencimento</label>
            <input name="vencimento" id="dlg-ed-venc" type="date" required>
            <label>Forma de pagamento</label>
            <select name="forma_pagamento" id="dlg-sel-forma"><option value="">Não informada</option>${FORMAS_PAGAMENTO_VIEW.map((f) => `<option>${esc(f)}</option>`).join('')}</select>
            <label>Dados para pagamento</label>
            <textarea name="dados_pagamento" id="dlg-txt-dados" maxlength="600" placeholder="Chave Pix, ou banco / agência / conta / favorecido, ou código de barras do boleto"></textarea>
            <label class="check"><input type="checkbox" name="aplicar_nome" value="sim"> Aplicar o nome e a categoria a todos os meses desta conta</label>
            <label class="check"><input type="checkbox" name="aplicar_todos" value="sim" checked> Usar a mesma forma e dados de pagamento em todos os meses</label>
            <p class="muted" style="margin:6px 0 10px">Nome, valor e vencimento mudam só neste mês. O pagamento já registrado não é alterado.</p>
            <button type="submit" class="btn-sm btn-ouro">Salvar alterações</button>
          </form>
        </details>
        <form id="dlg-excluir" method="post" onsubmit="return confirm('Excluir esta conta? Isso não pode ser desfeito.')">
          <button type="submit" class="btn-sec btn-sm" style="color:#b42318 !important">Excluir conta</button>
        </form>
      </div>
    </dialog>
    <script>
      (function () {
        // abre a tabela já mostrando o mês atual (útil quando há muitos meses)
        var atual = document.querySelector('table.mx .mx-mes.mx-hoje');
        var wrap = document.querySelector('.tabela-wrap');
        if (atual && wrap && wrap.scrollWidth > wrap.clientWidth) wrap.scrollLeft = Math.max(0, atual.offsetLeft - wrap.clientWidth + atual.offsetWidth + 140);
        var dlg = document.getElementById('dlg-conta');
        var hoje = '${esc(hoje)}';
        window.abrirConta = function (b) {
          var d = b.dataset, paga = d.st === 'paga';
          document.getElementById('dlg-cat').textContent = d.cat;
          document.getElementById('dlg-nome').textContent = d.nome;
          document.getElementById('dlg-valor').textContent = d.valor;
          document.getElementById('dlg-info').textContent = paga ? 'Paga em ' + d.pago + ' · vencimento ' + d.venc
            : (d.st === 'vencida' ? 'Venceu em ' + d.venc + ' e ainda não foi paga.' : 'Vence em ' + d.venc + '.');
          var f = document.getElementById('dlg-pagar');
          f.action = '/financeiro/contas/' + d.id + '/pagar';
          document.getElementById('dlg-pago').value = paga ? 'nao' : 'sim';
          document.getElementById('dlg-campo-data').style.display = paga ? 'none' : 'block';
          document.getElementById('dlg-data').value = hoje;
          var btn = document.getElementById('dlg-btn');
          btn.textContent = paga ? 'Desfazer pagamento' : 'Marcar como paga';
          btn.className = paga ? 'btn-sec' : 'btn-ouro';
          document.getElementById('dlg-excluir').action = '/financeiro/contas/' + d.id + '/excluir';
          document.getElementById('dlg-form-pagto').action = '/financeiro/contas/' + d.id + '/editar';
          document.getElementById('dlg-ed-nome').value = d.nome;
          document.getElementById('dlg-ed-cat').value = d.catraw;
          document.getElementById('dlg-ed-valor').value = d.valnum;
          document.getElementById('dlg-ed-venc').value = d.vencisso;
          var temDados = Boolean(d.forma || d.dados);
          document.getElementById('dlg-forma').textContent = d.forma || 'Forma de pagamento não informada';
          document.getElementById('dlg-dados').textContent = d.dados || 'Ainda sem dados de pagamento. Use “Editar esta conta” abaixo para cadastrar a chave Pix, o banco ou o boleto.';
          document.getElementById('dlg-dados').className = 'dlg-dados' + (d.dados ? '' : ' vazio');
          document.getElementById('dlg-copiar').style.display = d.dados ? 'inline-flex' : 'none';
          document.getElementById('dlg-copiar').textContent = 'Copiar dados';
          document.getElementById('dlg-sel-forma').value = d.forma || '';
          document.getElementById('dlg-txt-dados').value = d.dados || '';
          document.getElementById('dlg-edit').open = false;
          if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
        };
        window.copiarDados = function () {
          var txt = document.getElementById('dlg-dados').textContent, b = document.getElementById('dlg-copiar');
          var ok = function () { b.textContent = '✓ Copiado'; };
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok, function () {});
          else { var a = document.createElement('textarea'); a.value = txt; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); ok(); } catch (e) {} a.remove(); }
        };
        window.fecharConta = function () { if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); };
        dlg.addEventListener('click', function (e) { if (e.target === dlg) window.fecharConta(); });
      })();
    </script>`;

  return layout('Contas a pagar', `
    <h1>💳 Financeiro</h1>
    ${abasFinanceiro('pagar')}
    ${msg ? `<div class="ok">${msg}</div><br>` : ''}
    ${resumo.filtrado ? '<p class="aviso-filtro">🔎 Os valores abaixo mostram <strong>só o que está filtrado</strong>. <a href="/financeiro/contas">Ver o geral</a></p>' : ''}
    <div class="kpis">
      <div class="kpi verd"><div class="n">${fmtMoeda(resumo.aReceber)}</div><div class="l">Já recebido${resumo.filtrado && resumo.rotuloFiltro ? ' (vencimento em ' + esc(resumo.rotuloFiltro) + ')' : ''}</div></div>
      <div class="kpi amar"><div class="n">${fmtMoeda(resumo.despesasMes)}</div><div class="l">${resumo.filtrado ? 'A pagar (filtro): contas da empresa' : `A pagar em ${esc(resumo.mesRotulo)}: contas da empresa`}</div></div>
      <div class="kpi amar"><div class="n">${fmtMoeda(resumo.profitParceiros)}</div><div class="l">A pagar: profit dos parceiros${resumo.filtrado && resumo.rotuloFiltro ? ' (vencimento em ' + esc(resumo.rotuloFiltro) + ')' : ''}</div></div>
      <div class="kpi ${resumo.saldo >= 0 ? 'verd' : 'amar'}"><div class="n" style="${resumo.saldo < 0 ? 'color:#b91c1c' : ''}">${fmtMoeda(resumo.saldo)}</div><div class="l">${resumo.filtrado ? 'Saldo do filtro' : `Saldo de ${esc(resumo.mesRotulo)}`} (já recebido − contas − profit)</div></div>
    </div>
    <p class="muted" style="margin-top:8px">${resumo.filtrado ? `Pago no filtro: ${fmtMoeda(resumo.pagasFiltro)}. ` : ''}${resumo.qtdVencidas > 0 ? `⚠ <strong>${resumo.qtdVencidas} conta(s) vencida(s)</strong> somando ${fmtMoeda(resumo.vencidas)}. ` : ''}${resumo.filtrado ? '' : `Pago neste mês: ${fmtMoeda(resumo.pagasMes)}.`} ${!resumo.filtrado && resumo.despesasProximos > 0 ? `Contas de meses seguintes (fora do saldo): ${fmtMoeda(resumo.despesasProximos)}. ` : ''}O já recebido é o faturamento bruto das cotações que você marcou como recebidas (o mesmo valor da aba Contas a receber). O saldo desconta dele as contas da empresa que vencem até o fim do mês (inclui as atrasadas) e o profit dos parceiros ainda não pago.</p>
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
        <div class="row">
          <div style="flex:1"><label>Forma de pagamento <span class="muted">(opcional)</span></label><select name="forma_pagamento"><option value="">Não informada</option>${FORMAS_PAGAMENTO_VIEW.map((f) => `<option>${esc(f)}</option>`).join('')}</select></div>
          <div style="flex:2"><label>Dados para pagamento <span class="muted">(chave Pix, banco/agência/conta ou boleto)</span></label><textarea name="dados_pagamento" maxlength="600" style="min-height:44px"></textarea></div>
        </div>
        <br><button type="submit">Adicionar</button>
      </form>
    </div>
    <br>
    <div class="card">
      <div class="mx-topo">
        <h2 style="margin:0">Contas lançadas</h2>
        <div class="mx-visao"><a class="${visao === 'mes' ? 'ativa' : ''}" href="/financeiro/contas${qs({ visao: 'mes' })}">Por mês</a><a class="${visao === 'lista' ? 'ativa' : ''}" href="/financeiro/contas${qs({ visao: 'lista' })}">Lista</a></div>
      </div>
      <form method="get" action="/financeiro/contas" style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin:0 0 14px">
        <input type="hidden" name="visao" value="${visao}">
        <div><label style="margin:0 0 2px">Buscar</label><input type="search" name="q" value="${esc(busca)}" placeholder="Conta, categoria ou forma" style="padding:6px;min-width:200px"></div>
        <div><label style="margin:0 0 2px">Situação</label><select name="situacao" style="padding:6px">${opt('todas', 'Todas')}${opt('aberto', 'Em aberto')}${opt('pago', 'Pagas')}</select></div>
        <div><label style="margin:0 0 2px">Mês de vencimento</label><input type="month" name="mes" value="${esc(mes)}" style="padding:6px"></div>
        <button type="submit" style="padding:7px 14px;font-size:13px">Filtrar</button>
        <a class="btn btn-sec" href="/financeiro/contas?visao=${visao}">Limpar</a>
      </form>
      ${visao === 'mes' ? matriz : `
      ${temGrupos ? `<p style="margin:0 0 10px"><button type="button" onclick="todosGrupos(true)" class="btn-sec btn-sm">▼ Expandir todas as contas</button>
        <button type="button" onclick="todosGrupos(false)" class="btn-sec btn-sm">▶ Recolher todas as contas</button></p>` : ''}
      <div class="tabela-wrap"><table>
        <thead><tr><th>Vencimento</th><th>Conta</th><th>Valor</th><th>Situação</th><th>Ações</th></tr></thead>
        <tbody>${linhas}
        <tr><td colspan="2"><strong>Total listado</strong></td><td><strong>${fmtMoeda(totalLista)}</strong></td><td colspan="2"></td></tr></tbody>
      </table></div>`}
    </div>
    ${visao === 'mes' ? dialogoConta : ''}
    <br>
    <div class="card">
      <h2>🤝 Profit dos parceiros (cotações fechadas)</h2>
      <p class="muted">A pagar: <strong>${fmtMoeda(profitTotais.aPagar)}</strong> · Já pago: <strong>${fmtMoeda(profitTotais.pago)}</strong>. O valor do profit é definido no fechamento de cada cotação.</p>
      <div style="display:flex;justify-content:flex-end;margin-bottom:10px">${seletorColunas('profit_parceiros', COLUNAS_PROFIT, ocultasP)}</div>
      <div class="tabela-wrap"><table id="tab-profit_parceiros">
        <thead><tr><th>Cotação</th>${COLUNAS_PROFIT.map(([k, nome]) => `<th data-col="${k}"${ocultasP.has(k) ? ' class="col-oculta"' : ''}>${nome}</th>`).join('')}</tr></thead>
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
      ${kpi('verd', fmtMoeda(ind.liquido), 'Líquido (bruto − IR − Profit do parceiro)')}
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
      <a class="btn btn-sec" href="/solicitacoes">← Voltar</a>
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
        ${lead ? `<a class="btn btn-sec" href="/leads/${lead.id}">🎯 Ver lead</a>` : ''}
      </div>
    </div>
  `);
}


// ---------------- ADMIN: IMPORTACAO DO HISTORICO (so ADM) ----------------
export function paginaImportarHistorico({ previa = null, contas = null, pagasAteSugerido = '', token = '', erro = null, resultado = null, contasResultado = null, mapeamento = [] } = {}) {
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
  const blocoResultado = (resultado || contasResultado) ? `
    <div class="ok"><strong>✅ Importação concluída.</strong>
      ${resultado ? `<br>Operações: ${resultado.criadas} criadas · ${resultado.canceladas} canceladas preservadas · ${resultado.duplicadas} duplicadas ignoradas
      ${resultado.atualizadas ? ` · ${resultado.atualizadas} existentes atualizadas com os dados financeiros completos` : ''}.` : ''}
      ${contasResultado ? `<br>Contas a pagar: ${contasResultado.criadas} criadas · ${contasResultado.pagas} marcadas como pagas · ${contasResultado.atualizadas} atualizadas · ${contasResultado.iguais} sem alteração. <a href="/financeiro/contas">Ver contas a pagar</a>` : ''}
    </div><br>` : '';
  const avisosContas = (contas?.avisos || []).map((a) => `<li>${a.linha ? `<strong>Linha ${a.linha}:</strong> ` : ''}${esc(a.texto)}</li>`).join('');
  const linhasContas = (contas?.registros || []).map((r) => `
    <tr><td>${fmtDataSimples(r.vencimento)}</td><td><strong>${esc(r.descricao)}</strong><br><span class="muted">${esc(r.categoria)}${r.observacao ? ' · ' + esc(r.observacao) : ''}</span></td>
    <td>${fmtMoeda(r.valor)}</td><td>${r.quitado ? '<span class="tag fechada">Quitado na planilha</span>' : '<span class="muted">—</span>'}</td></tr>`).join('');
  const resumoMeses = (contas?.porMes || []).map((m) => `<span class="tag aberta" style="margin:0 6px 6px 0">${esc(m.nome)}: ${fmtMoeda(m.total)}</span>`).join('');
  const blocoContas = contas ? `
    <div class="card">
      <h2 style="margin-top:0">Contas a pagar da empresa — ${contas.ano}</h2>
      <div class="kpis">
        <div class="kpi verd"><div class="n">${contas.resumo.encontradas}</div><div class="l">Contas prontas para importar</div></div>
        <div class="kpi roxo"><div class="n">${fmtMoeda(contas.resumo.total)}</div><div class="l">Total das contas</div></div>
        <div class="kpi"><div class="n">${contas.resumo.quitadas}</div><div class="l">Já quitadas na planilha</div></div>
      </div>
      <p style="margin:14px 0 6px"><strong>Total por mês:</strong></p><div>${resumoMeses}</div>
      ${avisosContas ? `<div style="background:#fff7ed;border:1px solid #fed7aa;padding:12px;border-radius:8px;margin-top:12px"><strong>Avisos:</strong><ul>${avisosContas}</ul></div>` : ''}
      <div class="tabela-wrap" style="margin-top:16px"><table>
        <thead><tr><th>Vencimento</th><th>Conta</th><th>Valor</th><th>Situação na planilha</th></tr></thead>
        <tbody>${linhasContas}</tbody>
      </table></div>
    </div>` : '';
  const blocoOperacoes = previa ? `
    <div class="card">
      <h2 style="margin-top:0">Operações (fretes)</h2>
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
    </div>` : '';
  const blocoPrevia = (previa || contas) ? `
    <h2 style="margin:6px 0 12px">2. Conferência antes de gravar</h2>
    ${blocoOperacoes}
    ${blocoContas}
    <div class="card">
      <h2 style="margin-top:0">3. Confirmar a importação</h2>
      <p class="muted">Operações: “Pago” será marcado como recebido na data da operação; o pagamento do Profit do parceiro fica pendente. Registros cancelados ficam no histórico e não entram no faturamento.</p>
      <form method="post" action="/admin/importar/confirmar" onsubmit="return confirm('Importar os registros conferidos para o sistema?');">
        <input type="hidden" name="token" value="${esc(token)}">
        ${previa ? `<label class="check"><input type="checkbox" name="importar_operacoes" value="sim" checked> Importar as ${resumo.encontradas} operações (fretes)</label>` : ''}
        ${contas ? `<label class="check"><input type="checkbox" name="importar_contas" value="sim" checked> Importar as ${contas.resumo.encontradas} contas a pagar</label>
        <div style="margin:4px 0 10px 26px;max-width:420px">
          <label>Marcar como PAGAS as contas com vencimento até</label>
          <input type="date" name="pagas_ate" value="${esc(pagasAteSugerido)}">
          <p class="muted" style="margin:6px 0 0">Sugestão: o fim do mês passado. Contas “quitadas” na planilha entram como pagas sempre. Apague a data para importar tudo como “a pagar”.</p>
        </div>` : ''}
        <label class="check"><input type="checkbox" name="backup" value="sim" required> Confirmo que baixei e guardei o backup JSON antes da importação.</label>
        <div class="row">
          <div><label>Digite <strong>IMPORTAR</strong></label><input name="confirmacao" autocomplete="off" placeholder="IMPORTAR" required></div>
          <div><label>Sua senha</label><input name="senha" type="password" autocomplete="current-password" required></div>
        </div>
        <br><button type="submit">📥 Importar selecionados</button>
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
    <p class="muted">A mesma planilha pode trazer as operações (fretes) e a tabela “Financeiro Stractton” (contas a pagar da empresa). Reenviar o arquivo não duplica nada: contas e operações já importadas são apenas atualizadas.</p>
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
    <p class="muted">Apenas cotações fechadas. Bruto = percentual da cotação sobre o frete (nas novas cotações, o frete total menos o Profit Stractton e menos o Profit do parceiro) + Profit Stractton. O percentual padrão é 2%; registros históricos preservam a planilha. Bruto = ganho + Profit Stractton + Profit do parceiro. IR = 10% sobre (ganho + Profit Stractton). Líquido = bruto − IR − Profit do parceiro.</p>
    <div class="card">
      <form method="get" action="/financeiro/relatorio" style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin:0">
        <div><label style="margin:0 0 2px">Agrupar por</label>
          <select name="por" style="padding:6px"><option value="cliente" ${r.por === 'cliente' ? 'selected' : ''}>Cliente</option><option value="parceiro" ${r.por === 'parceiro' ? 'selected' : ''}>Parceiro</option></select></div>
        <div><label style="margin:0 0 2px">${rotulo}</label><select name="nome" style="padding:6px">${opts}</select></div>
        <button type="submit" style="padding:7px 14px;font-size:13px">Filtrar</button>
        <a class="btn" href="/financeiro/relatorio.csv?${qs}">⬇️ Baixar planilha (Excel/CSV)</a>
        <a class="btn btn-sec" href="/financeiro">← Financeiro</a>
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
    <div class="card"><a class="btn" href="/leads/novo">+ Novo lead</a> &nbsp;<a class="btn btn-sec" href="/leads">Ver todos os leads</a></div>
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
        <br><button type="submit">Filtrar</button> &nbsp;<a class="btn btn-sec" href="/leads/novo">+ Novo lead</a>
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
      <a class="btn btn-sec" href="/leads">← Voltar à lista</a>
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
const HTML_LOGIN = readFileSync(new URL('./telaLogin.html', import.meta.url), 'utf8');
// Tela de login institucional (pagina propria, sem menu). Erros e avisos chegam por ?erro=1 / ?senha=ok
// e sao lidos pela propria pagina; o envio do formulario usa fetch (JSON) com fallback para POST normal.
export function paginaLogin() {
  return HTML_LOGIN;
}


// ---------------- SENHA: esqueci / redefinir / trocar ----------------
const campoSenha = (nome, rotulo, auto = 'new-password') => `
  <label>${rotulo}</label>
  <div class="senha-wrap">
    <input name="${nome}" type="password" required autocomplete="${auto}" placeholder="••••••••">
    <button type="button" class="olho" onclick="toggleSenha(this)" aria-label="Mostrar/ocultar senha">${ic('olho')}${ic('olhoFechado')}</button>
  </div>`;

export function paginaEsqueciSenha({ enviado = false } = {}) {
  return layout('Esqueci minha senha', telaAuth(`
        <h1>Esqueci minha senha</h1>
        ${enviado
          ? `<div class="ok">Se este e-mail estiver cadastrado, enviamos um link para criar uma nova senha. Ele vale por 1 hora. Confira também a caixa de spam.</div>
             <p class="auth-link"><a href="/login">← Voltar para o login</a></p>`
          : `<p class="muted">Digite o e-mail do seu acesso. Vamos enviar um link para você criar uma nova senha.</p>
             <form method="post" action="/esqueci-senha">
               <label>E-mail</label>
               <input name="email" type="email" required autofocus placeholder="voce@empresa.com">
               <button type="submit" class="btn-ouro">Enviar link</button>
               <p class="auth-link"><a href="/login">← Voltar para o login</a></p>
             </form>`}
  `), 'auth');
}

export function paginaRedefinirSenha({ token = '', erro = null, invalido = false } = {}) {
  return layout('Nova senha', telaAuth(`
        <h1>Criar nova senha</h1>
        ${invalido
          ? `<div class="warn">Este link não é mais válido (já foi usado ou expirou).</div>
             <p class="auth-link"><a href="/esqueci-senha">Pedir um novo link</a></p>`
          : `${erro ? `<div class="warn">${esc(erro)}</div><br>` : ''}
             <form method="post" action="/redefinir-senha/${esc(token)}">
               ${campoSenha('nova', 'Nova senha <span class="muted">(mínimo 8 caracteres)</span>')}
               ${campoSenha('confirmacao', 'Repita a nova senha')}
               <button type="submit" class="btn-ouro">Salvar nova senha</button>
             </form>`}
  `), 'auth');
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
              <button type="button" class="olho" onclick="toggleSenha(this)" aria-label="Mostrar/ocultar senha">${ic('olho')}${ic('olhoFechado')}</button>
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

// ---------------- LANCAR OPERACAO (substitui a planilha) ----------------
export function paginaLancarOperacao({ valores = {}, opcoes = {}, erro = null, ok = null, duplicado = false, edicao = null } = {}) {
  const v = (k) => esc(valores[k] ?? '');
  const lista = (id, arr) => `<datalist id="${id}">${(arr || []).map((x) => `<option value="${esc(x)}">`).join('')}</datalist>`;
  const optCom = ['<option value="">Selecione...</option>'].concat(['Carlos', 'Everton', 'Tiago'].map((c) => `<option value="${c}" ${valores.comercial === c ? 'selected' : ''}>${c}</option>`)).join('');
  const sits = [['pago', 'Pago (já recebido)'], ['a_receber', 'A receber'], ['falta_pagamento', 'Falta de pagamento'], ['cancelada', 'Cancelada']];
  const optSit = sits.map(([k, t]) => `<option value="${k}" ${(valores.situacao || 'pago') === k ? 'selected' : ''}>${t}</option>`).join('');
  const ufs = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];
  const optUf = (atual) => ['<option value="">UF</option>'].concat(ufs.map((u) => `<option ${atual === u ? 'selected' : ''}>${u}</option>`)).join('');
  return layout(edicao ? 'Editar operação' : 'Lançar operação', `
    <h1>${edicao ? `Editar operação #${Number(edicao)}` : 'Lançar operação'}</h1>
    <p class="muted">${edicao ? 'Corrija os dados e salve.' : '<a class="btn btn-sec btn-sm" href="/operacoes/lote">📋 Tenho várias linhas: colar da planilha</a><br>Preencha como uma linha da planilha. A operação entra pronta no sistema, sem importar arquivo, e já aparece em Cotações, Contas a receber e Indicadores.'}</p>
    ${ok ? `<div class="ok">✅ Operação <a href="/cotacoes/${Number(ok)}">#${Number(ok)}</a> lançada. Os dados repetidos já estão preenchidos para a próxima.</div><br>` : ''}
    ${erro ? `<div class="warn">${esc(erro)}</div><br>` : ''}
    ${duplicado ? '<div class="warn">Já existe uma operação igual (mesma data, cliente, parceiro, rota e valor). Se for outra operação mesmo, marque a caixa abaixo e salve de novo.<br><label class="check" style="margin-top:8px"><input type="checkbox" name="forcar" value="sim" form="form-operacao"> Lançar mesmo assim</label></div><br>' : ''}
    <div class="card">
      <form method="post" action="${edicao ? `/operacoes/${Number(edicao)}/editar` : '/operacoes'}" id="form-operacao" autocomplete="off">
        <div class="row">
          <div><label>Data</label><input type="date" name="data" required value="${v('data')}"></div>
          <div><label>Cliente</label><input name="cliente" required list="lista-clientes" value="${v('cliente')}" placeholder="Digite ou escolha"></div>
          <div><label>Comercial</label><select name="comercial" required>${optCom}</select></div>
          <div><label>Parceiro</label><input name="parceiro" required list="lista-parceiros" value="${v('parceiro')}" placeholder="Digite ou escolha"></div>
        </div>
        <div class="row">
          <div><label>Origem (cidade)</label><input name="origem" required value="${v('origem')}"></div>
          <div style="max-width:110px"><label>UF</label><select name="uf_origem">${optUf(valores.uf_origem)}</select></div>
          <div><label>Destino (cidade)</label><input name="destino" required value="${v('destino')}"></div>
          <div style="max-width:110px"><label>UF</label><select name="uf_destino">${optUf(valores.uf_destino)}</select></div>
        </div>
        <div class="row">
          <div><label>Serviço</label><input name="servico" list="lista-servicos" value="${v('servico')}" placeholder="Transporte, Cabotagem..."></div>
          <div><label>Veículo</label><input name="veiculo" list="lista-veiculos" value="${v('veiculo')}" placeholder="Carreta Sider, CNTR..."></div>
          <div><label>Situação</label><select name="situacao" id="op-situacao">${optSit}</select></div>
          <div id="op-recebido-box"><label>Data do recebimento <span class="muted">(vazio = data da operação)</span></label><input type="date" name="recebido_em" value="${v('recebido_em')}"></div>
        </div>
        <div id="op-valores">
          <div class="row">
            <div><label>Valor do frete (R$)</label><input name="valor_frete" id="op-frete" inputmode="decimal" value="${v('valor_frete')}" placeholder="4.100,00"></div>
            <div><label>Percentual (%)</label><input name="percentual" id="op-perc" inputmode="decimal" value="${v('percentual') || '2'}"></div>
            <div><label>Profit Stractton (R$)</label><input name="profit_stractton" id="op-ps" inputmode="decimal" value="${v('profit_stractton')}" placeholder="0,00"></div>
            <div><label>Profit do parceiro (R$)</label><input name="profit_parceiro" id="op-pp" inputmode="decimal" value="${v('profit_parceiro')}" placeholder="0,00"></div>
          </div>
          <div class="op-previa" id="op-previa" aria-live="polite"></div>
        </div>
        <label>Observação</label>
        <textarea name="observacoes" rows="2" maxlength="600">${v('observacoes')}</textarea>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px">
          <button type="submit" class="btn-ouro">${edicao ? 'Salvar alterações' : 'Salvar e lançar outra'}</button>
          <a class="btn btn-sec" href="${edicao ? `/cotacoes/${Number(edicao)}` : '/cotacoes'}">${edicao ? 'Cancelar' : 'Terminei'}</a>
        </div>
      </form>
      ${lista('lista-clientes', opcoes.clientes)}${lista('lista-parceiros', opcoes.parceiros)}${lista('lista-servicos', opcoes.servicos)}${lista('lista-veiculos', opcoes.veiculos)}
    </div>
    <style>
      .op-previa { display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:10px; margin:14px 0 4px; }
      .op-previa div { background:#f8f9fb; border:1px solid var(--linha); border-radius:12px; padding:10px 14px; }
      .op-previa b { display:block; font-size:18px; margin-top:2px; }
      .op-previa span { font-size:12px; color:#667085; text-transform:uppercase; letter-spacing:.04em; }
    </style>
    <script>
    (function () {
      function num(t) {
        t = String(t || '').split('R$').join('').split(' ').join('');
        if (!t) return 0;
        if (t.indexOf(',') >= 0) t = t.split('.').join('').replace(',', '.');
        var n = Number(t); return isFinite(n) ? n : 0;
      }
      function brl(n) { return 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
      var f = document.getElementById('form-operacao');
      function atualizar() {
        var sit = document.getElementById('op-situacao').value;
        var canc = sit === 'cancelada';
        document.getElementById('op-valores').style.display = canc ? 'none' : '';
        document.getElementById('op-recebido-box').style.display = sit === 'pago' ? '' : 'none';
        var frete = num(document.getElementById('op-frete').value), perc = num(document.getElementById('op-perc').value) || 0;
        var ps = num(document.getElementById('op-ps').value), pp = num(document.getElementById('op-pp').value);
        var base = Math.max(0, frete - ps - pp), ganho = base * perc / 100, bruto = ganho + ps + pp, ir = (ganho + ps) * 0.10, liq = bruto - ir - pp;
        var box = document.getElementById('op-previa');
        if (!frete) { box.innerHTML = '<span>Digite o valor do frete para ver o cálculo.</span>'; return; }
        box.innerHTML = '<div><span>Base (frete − Profit Stractton − Profit do parceiro)</span><b>' + brl(base) + '</b></div>'
          + '<div><span>Ganho (' + perc + '% da base)</span><b>' + brl(ganho) + '</b></div>'
          + '<div><span>Faturamento bruto</span><b>' + brl(bruto) + '</b></div>'
          + '<div><span>IR (10% de ganho + Profit Stractton)</span><b>' + brl(ir) + '</b></div>'
          + '<div><span>Líquido (bruto − IR − Profit do parceiro)</span><b>' + brl(liq) + '</b></div>';
      }
      f.addEventListener('input', atualizar); f.addEventListener('change', atualizar); atualizar();
    })();
    </script>
  `);
}

// ---------------- LANCAR VARIAS OPERACOES (colar do Excel) ----------------
export function paginaLoteOperacoes({ colunas = [], texto = '', erro = null, previa = null, resultado = null } = {}) {
  if (resultado) {
    return layout('Operações lançadas', `
      <h1>Operações lançadas</h1>
      <div class="ok">✅ <strong>${resultado.criadas}</strong> operação(ões) lançada(s). ${resultado.puladas ? `${resultado.puladas} linha(s) não foram lançadas (já existiam ou tinham erro).` : ''}</div>
      ${resultado.falhas.length ? `<br><div class="warn"><strong>${resultado.falhas.length} linha(s) falharam ao gravar:</strong><br>${resultado.falhas.map((f) => `Linha ${f.n}: ${esc(f.erro)}`).join('<br>')}</div>` : ''}
      <br><div class="card"><a class="btn btn-ouro" href="/cotacoes">Ver em Cotações</a> <a class="btn btn-sec" href="/financeiro">Ver em Contas a receber</a> <a class="btn btn-sec" href="/operacoes/lote">Colar mais linhas</a></div>`);
  }
  const linhas = previa ? previa.linhas : [];
  const ok = linhas.filter((l) => l.estado === 'ok'), dup = linhas.filter((l) => l.estado === 'duplicada'), err = linhas.filter((l) => l.estado === 'erro');
  const soma = (arr, f) => arr.reduce((a, l) => a + f(l), 0);
  const tag = (l) => l.estado === 'ok' ? '<span class="tag fechada">Vai lançar</span>' : l.estado === 'duplicada' ? '<span class="tag em_andamento">Já existe</span>' : '<span class="tag cancelada">Erro</span>';
  const rotSit = { pago: 'Pago', a_receber: 'A receber', falta_pagamento: 'Falta de pagamento', cancelada: 'Cancelada' };
  const trs = linhas.map((l) => {
    const d = l.dados, c = l.campos;
    return `<tr${l.estado === 'erro' ? ' style="background:#fff7f7"' : ''}>
      <td>${l.n}</td><td>${tag(l)}${l.erro ? `<br><span class="muted" style="color:#b42318">${esc(l.erro)}</span>` : ''}${(l.avisos || []).map((a) => `<br><span class="muted">${esc(a)}</span>`).join('')}</td>
      <td>${esc(c.data) || '—'}</td><td>${esc(c.cliente)}</td><td>${esc(c.comercial) || '—'}</td><td>${esc(c.parceiro)}</td>
      <td>${esc(c.origem)}${c.uf_origem ? '/' + esc(c.uf_origem) : ''} → ${esc(c.destino)}${c.uf_destino ? '/' + esc(c.uf_destino) : ''}</td>
      <td>${d && !d.cancelada ? fmtMoeda(d.valorFrete) : '—'}</td><td>${d && !d.cancelada ? fmtMoeda(d.profitStractton) : '—'}</td><td>${d && !d.cancelada ? fmtMoeda(d.profitParceiro) : '—'}</td>
      <td>${esc(rotSit[c.situacao] || c.situacao)}</td>
      <td>${l.calc && !d.cancelada ? fmtMoeda(l.calc.bruto) : '—'}</td><td>${l.calc && !d.cancelada ? `<strong>${fmtMoeda(l.calc.liquido)}</strong>` : '—'}</td></tr>`;
  }).join('');
  const resumo = previa ? `
    <div class="kpis">
      <div class="kpi verd"><div class="n">${ok.length}</div><div class="l">Vão ser lançadas</div></div>
      <div class="kpi amar"><div class="n">${dup.length}</div><div class="l">Já existem (puladas)</div></div>
      <div class="kpi ${err.length ? 'roxo' : 'amar'}"><div class="n">${err.length}</div><div class="l">Com erro (não entram)</div></div>
      <div class="kpi"><div class="n">${fmtMoeda(soma(ok, (l) => l.dados.cancelada ? 0 : l.dados.valorFrete))}</div><div class="l">Soma do valor dos fretes</div></div>
      <div class="kpi"><div class="n">${fmtMoeda(soma(ok, (l) => l.calc.bruto))}</div><div class="l">Faturamento bruto</div></div>
      <div class="kpi verd"><div class="n">${fmtMoeda(soma(ok, (l) => l.calc.liquido))}</div><div class="l">Líquido (bruto − IR − Profit do parceiro)</div></div>
    </div>
    <p class="muted">Compare estes totais com a planilha antes de confirmar. Se algum valor estiver diferente, não confirme e me avise.</p>` : '';
  return layout('Lançar várias operações', `
    <h1>Lançar várias operações</h1>
    <p class="muted">Na planilha, selecione as linhas (pode incluir o cabeçalho), copie com <strong>Ctrl+C</strong> e cole na caixa abaixo com <strong>Ctrl+V</strong>. Nada é gravado antes da conferência.</p>
    ${erro ? `<div class="warn">${esc(erro)}</div><br>` : ''}
    <div class="card">
      <p class="muted"><strong>Ordem das colunas (como na sua planilha):</strong> ${colunas.map((c) => esc(c)).join(' · ')}. A coluna "2%" é ignorada: o ganho é 2% sobre (frete − Profit Stractton − Profit do parceiro).</p>
      <form method="post" action="/operacoes/lote/previsualizar">
        <textarea name="texto" rows="${previa ? 4 : 12}" placeholder="Cole aqui as linhas copiadas do Excel" style="font-family:monospace;font-size:12px;white-space:pre">${esc(texto)}</textarea>
        <div style="margin-top:12px"><button type="submit" class="btn-ouro">${previa ? 'Conferir de novo' : 'Conferir antes de lançar'}</button> <a class="btn btn-sec" href="/operacoes/nova">Lançar uma só</a></div>
      </form>
    </div>
    ${previa ? `<br>${resumo}
    <div class="card">
      <h2>Conferência</h2>
      <div class="tabela-wrap"><table>
        <thead><tr><th>Linha</th><th>Situação</th><th>Data</th><th>Cliente</th><th>Comercial</th><th>Parceiro</th><th>Rota</th><th>Frete</th><th>Profit Stractton</th><th>Profit parceiro</th><th>Status</th><th>Bruto</th><th>Líquido</th></tr></thead>
        <tbody>${trs}</tbody>
      </table></div>
      ${ok.length ? `<form method="post" action="/operacoes/lote/confirmar" style="margin-top:14px"><input type="hidden" name="previa" value="${esc(previa.id)}"><button type="submit" class="btn-ouro">Lançar ${ok.length} operação(ões)</button></form>` : '<p class="muted" style="margin-top:12px">Nenhuma linha pronta para lançar.</p>'}
    </div>` : ''}
  `);
}
