// Validacao e consulta de CNPJ (dados publicos da Receita Federal via BrasilAPI).
// Aceita o CNPJ numerico e o novo alfanumerico (12 caracteres + 2 digitos verificadores).
// Fontes publicas e gratuitas (tentadas em ordem). As URLs podem ser trocadas por variavel de ambiente.
const URL_BRASILAPI = (process.env.CNPJ_API_URL || 'https://brasilapi.com.br/api/cnpj/v1').replace(/\/$/, '');
const URL_OPENCNPJ = (process.env.CNPJ_API_URL2 || 'https://api.opencnpj.org').replace(/\/$/, '');
const URL_CNPJWS = (process.env.CNPJ_API_URL3 || 'https://publica.cnpj.ws/cnpj').replace(/\/$/, '');

// Remove mascara e deixa so letras/numeros em maiusculo.
export const limparCnpj = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// Valida o formato (12 alfanumericos + 2 numericos) e os digitos verificadores.
export function cnpjValido(entrada) {
  const c = limparCnpj(entrada);
  if (!/^[A-Z0-9]{12}\d{2}$/.test(c)) return false;
  if (/^(\d)\1{13}$/.test(c)) return false; // todos iguais
  const valor = (ch) => ch.charCodeAt(0) - 48; // '0'..'9' => 0..9, 'A' => 17...
  const dv = (base, pesos) => {
    const soma = base.split('').reduce((s, ch, i) => s + valor(ch) * pesos[i], 0);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const d1 = dv(c.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = dv(c.slice(0, 12) + d1, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return c.endsWith(`${d1}${d2}`);
}

export const formatarCnpj = (s) => {
  const c = limparCnpj(s);
  return c.length === 14 ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}` : c;
};

function formatarTelefone(bruto) {
  const d = String(bruto ?? '').replace(/\D/g, '');
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  return d;
}

const titulo = (s) => String(s ?? '').trim();
const juntar = (...p) => p.map(titulo).filter(Boolean).join(', ');

function montarEndereco({ logradouro, numero, complemento, bairro, municipio, uf, cep }) {
  const partes = [
    juntar(logradouro, numero, complemento),
    titulo(bairro),
    [titulo(municipio), titulo(uf)].filter(Boolean).join('/'),
    titulo(cep) ? `CEP ${titulo(cep)}` : '',
  ].filter(Boolean);
  return partes.join(' - ');
}

// Cada fonte tem: nome, url(c) e normalizar(json) -> dados padronizados.
const FONTES = [
  {
    nome: 'BrasilAPI',
    url: (c) => `${URL_BRASILAPI}/${c}`,
    normalizar: (j) => ({
      razao_social: titulo(j.razao_social), nome_fantasia: titulo(j.nome_fantasia),
      telefone: formatarTelefone(j.ddd_telefone_1), email: titulo(j.email),
      endereco: montarEndereco({
        logradouro: [titulo(j.descricao_tipo_de_logradouro), titulo(j.logradouro)].filter(Boolean).join(' '),
        numero: j.numero, complemento: j.complemento, bairro: j.bairro, municipio: j.municipio, uf: j.uf, cep: j.cep,
      }),
      atividade: titulo(j.cnae_fiscal_descricao), situacao: titulo(j.descricao_situacao_cadastral),
    }),
  },
  {
    nome: 'OpenCNPJ',
    url: (c) => `${URL_OPENCNPJ}/${c}`,
    normalizar: (j) => {
      const t = Array.isArray(j.telefones) ? j.telefones.find((x) => x && !x.is_fax && x.numero) || j.telefones[0] : null;
      return {
        razao_social: titulo(j.razao_social), nome_fantasia: titulo(j.nome_fantasia),
        telefone: t ? formatarTelefone(`${t.ddd ?? ''}${t.numero ?? ''}`) : '', email: titulo(j.email),
        endereco: montarEndereco({ logradouro: j.logradouro, numero: j.numero, complemento: j.complemento, bairro: j.bairro, municipio: j.municipio, uf: j.uf, cep: j.cep }),
        atividade: j.cnae_principal ? `CNAE ${titulo(j.cnae_principal)}` : '', situacao: titulo(j.situacao_cadastral),
      };
    },
  },
  {
    nome: 'CNPJ.ws',
    url: (c) => `${URL_CNPJWS}/${c}`,
    normalizar: (j) => {
      const e = j.estabelecimento || {};
      return {
        razao_social: titulo(j.razao_social), nome_fantasia: titulo(e.nome_fantasia),
        telefone: formatarTelefone(`${e.ddd1 ?? ''}${e.telefone1 ?? ''}`), email: titulo(e.email),
        endereco: montarEndereco({
          logradouro: [titulo(e.tipo_logradouro), titulo(e.logradouro)].filter(Boolean).join(' '),
          numero: e.numero, complemento: e.complemento, bairro: e.bairro, municipio: e.cidade?.nome, uf: e.estado?.sigla, cep: e.cep,
        }),
        atividade: titulo(e.atividade_principal?.descricao), situacao: titulo(e.situacao_cadastral),
      };
    },
  },
];

// Consulta uma fonte. Retorna { fonte, status, ms, dados?, erro? } (nunca lanca excecao).
async function consultarFonte(fonte, c) {
  const ini = Date.now();
  try {
    const resp = await fetch(fonte.url(c), {
      headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; StracttonCotacoes/1.0)' },
      signal: AbortSignal.timeout(7000),
    });
    const ms = Date.now() - ini;
    if (!resp.ok) {
      const corpo = (await resp.text().catch(() => '')).slice(0, 160).replace(/\s+/g, ' ');
      return { fonte: fonte.nome, status: resp.status, ms, erro: `HTTP ${resp.status} ${corpo}` };
    }
    const j = await resp.json();
    const dados = fonte.normalizar(j || {});
    if (!dados.razao_social && !dados.nome_fantasia) return { fonte: fonte.nome, status: 502, ms, erro: 'resposta sem razao social' };
    return { fonte: fonte.nome, status: 200, ms, dados };
  } catch (e) {
    return { fonte: fonte.nome, status: 0, ms: Date.now() - ini, erro: e.name === 'TimeoutError' ? 'tempo esgotado' : `${e.name}: ${e.message}` };
  }
}

// Consulta o CNPJ nas fontes, em ordem, ate uma responder. Retorna { ok, dados } ou { ok:false, status, erro }.
export async function consultarCnpj(entrada) {
  const c = limparCnpj(entrada);
  if (!cnpjValido(c)) return { ok: false, status: 400, erro: 'CNPJ inválido. Confira os números digitados.' };

  const falhas = [];
  for (const fonte of FONTES) {
    const r = await consultarFonte(fonte, c);
    if (r.status === 200) {
      const d = r.dados;
      return {
        ok: true,
        fonte: r.fonte,
        dados: {
          cnpj: c, cnpj_formatado: formatarCnpj(c),
          razao_social: d.razao_social, nome_fantasia: d.nome_fantasia,
          empresa: d.nome_fantasia || d.razao_social,
          telefone: d.telefone, email: d.email.toLowerCase(),
          endereco: d.endereco, atividade: d.atividade, situacao: d.situacao,
        },
      };
    }
    falhas.push(r);
  }
  // Ninguem respondeu com dados: registra o motivo real no log do servidor (para diagnostico)
  console.error('[CNPJ] Consulta falhou em todas as fontes:', falhas.map((f) => `${f.fonte}=${f.erro}`).join(' | '));
  const naoEncontrado = falhas.some((f) => f.status === 404) && falhas.every((f) => f.status === 404);
  if (naoEncontrado) return { ok: false, status: 404, erro: 'CNPJ não encontrado na base da Receita Federal.' };
  if (falhas.every((f) => f.status === 429 || f.status === 404)) {
    return { ok: false, status: 429, erro: 'Muitas consultas seguidas. Aguarde um minuto e tente de novo.' };
  }
  return { ok: false, status: 502, erro: 'Não foi possível consultar a Receita agora. Tente novamente em instantes ou preencha manualmente.' };
}

// Diagnostico (ADM): testa cada fonte e devolve o status/tempo/erro, para entender falhas em producao.
export async function diagnosticarFontes(entrada = '00000000000191') {
  const c = limparCnpj(entrada);
  const out = [];
  for (const fonte of FONTES) {
    const r = await consultarFonte(fonte, c);
    out.push({ fonte: r.fonte, status: r.status, ms: r.ms, resultado: r.status === 200 ? `OK (${r.dados.razao_social || r.dados.nome_fantasia})` : r.erro });
  }
  return out;
}
