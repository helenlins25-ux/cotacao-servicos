// Validacao e consulta de CNPJ (dados publicos da Receita Federal via BrasilAPI).
// Aceita o CNPJ numerico e o novo alfanumerico (12 caracteres + 2 digitos verificadores).
const API_URL = (process.env.CNPJ_API_URL || 'https://brasilapi.com.br/api/cnpj/v1').replace(/\/$/, '');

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

// Consulta o CNPJ. Retorna { ok, dados } ou { ok:false, status, erro }.
export async function consultarCnpj(entrada) {
  const c = limparCnpj(entrada);
  if (!cnpjValido(c)) return { ok: false, status: 400, erro: 'CNPJ inválido. Confira os números digitados.' };
  let resp;
  try {
    resp = await fetch(`${API_URL}/${c}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(9000) });
  } catch (e) {
    return { ok: false, status: 502, erro: 'Não foi possível consultar a Receita agora. Tente novamente ou preencha manualmente.' };
  }
  if (resp.status === 404) return { ok: false, status: 404, erro: 'CNPJ não encontrado na base da Receita Federal.' };
  if (resp.status === 429) return { ok: false, status: 429, erro: 'Muitas consultas seguidas. Aguarde um minuto e tente de novo.' };
  if (!resp.ok) return { ok: false, status: 502, erro: 'A consulta de CNPJ está indisponível no momento. Preencha manualmente.' };
  let j;
  try { j = await resp.json(); } catch { return { ok: false, status: 502, erro: 'Resposta inesperada da consulta de CNPJ.' }; }

  const razao = titulo(j.razao_social);
  const fantasia = titulo(j.nome_fantasia);
  const logradouro = [titulo(j.descricao_tipo_de_logradouro), titulo(j.logradouro)].filter(Boolean).join(' ');
  const partes = [
    [logradouro, titulo(j.numero), titulo(j.complemento)].filter(Boolean).join(', '),
    titulo(j.bairro),
    [titulo(j.municipio), titulo(j.uf)].filter(Boolean).join('/'),
    titulo(j.cep) ? `CEP ${titulo(j.cep)}` : '',
  ].filter(Boolean);
  return {
    ok: true,
    dados: {
      cnpj: c,
      cnpj_formatado: formatarCnpj(c),
      razao_social: razao,
      nome_fantasia: fantasia,
      empresa: fantasia || razao,
      telefone: formatarTelefone(j.ddd_telefone_1),
      email: titulo(j.email).toLowerCase(),
      endereco: partes.join(' - '),
      atividade: titulo(j.cnae_fiscal_descricao),
      situacao: titulo(j.descricao_situacao_cadastral),
    },
  };
}
