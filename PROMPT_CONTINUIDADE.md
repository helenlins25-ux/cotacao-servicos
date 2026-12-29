# 📋 Briefing de continuidade — Plataforma Stractton (Leads + Cotação + Financeiro)

> Documento para uma **nova sessão/conta da Kiro** assumir o projeto sem perder contexto.
> **Não contém senhas nem chaves.** Os valores secretos ficam apenas nas variáveis de ambiente do Render
> (e no painel do Supabase/Brevo). Nunca grave segredos neste repositório.
> Atualizado no commit `29a9cf8` (após os PRs #1 a #20).

---

## 1. Prompt de abertura (cole na nova sessão)

```
Vou te passar a continuação de um projeto que já está no ar. O código está no GitHub
(repositório PRIVADO helenlins25-ux/cotacao-servicos, branch main). Antes de qualquer coisa, clone o
repositório e leia por inteiro o arquivo PROMPT_CONTINUIDADE.md e o README.md. Eles descrevem a
arquitetura, as regras de negócio, as armadilhas já encontradas e como testar.
Se não conseguir clonar, me avise: significa que o GitHub ainda não está conectado nesta conta
(Settings → Integrations → Connect to GitHub, com acesso ao repositório acima).

Regras de trabalho:
- Responda sempre em português do Brasil, em linguagem simples (a usuária não é desenvolvedora).
- Em pedidos ambíguos, confirme as decisões antes de construir; em pedidos claros, implemente.
- Fluxo de entrega: trabalhe numa branch nova (`feature/...`), teste localmente (`npm test` + navegador
  headless quando for tela), faça commit, push e abra um Pull Request (`gh api repos/.../pulls`; os
  subcomandos `gh pr` NÃO funcionam no sandbox). Explique em linguagem simples o que mudou e pergunte
  "posso publicar?". Só depois do "pode fazer" dela, faça o merge (`gh api .../pulls/N/merge -X PUT
  -f merge_method=merge`) e avise o que conferir no Render (aguardar ficar Live e dar Ctrl+Shift+R).
- Quando o pedido for mudar muitos arquivos, mostre antes a lista de arquivos que vai alterar.
- Nunca coloque senhas/chaves no código ou no GitHub. Se ela colar uma credencial no chat,
  avise que vale trocá-la depois.
- Dados financeiros, de leads e de contas da empresa NUNCA podem aparecer para o parceiro nem para o cliente.
- Ações que apagam dados (limpeza, exclusões em massa) só com backup oferecido e confirmação explícita.

Meu próximo pedido é: <escreva aqui o que você quer>
```

---

## 2. O que é o sistema

Plataforma web **interna da Stractton Group** (transporte/frete) com **login único** e módulos:

| Módulo | Para que serve |
|---|---|
| 🎯 **Leads** | Funil comercial: Novo → Em contato → Proposta enviada → Negociação → Ganho/Perdido; histórico de contatos; próximo contato (follow-up); painel por comercial; cadastro automático pelo **CNPJ**. |
| 📦 **Cotação** | Cotar fretes com transportadoras parceiras por e-mail, fechar pelo menor valor, acompanhar a viagem (veículo, coleta, entrega, documentos) e receber **solicitações de cotação dos clientes** por link. |
| 💳 **Financeiro** (dentro de Cotação) | 3 abas: **Contas a receber** (cotações), **Contas a pagar** (empresa, só ADM) e **Indicadores**. |

Os módulos se ligam: uma cotação pode nascer de um lead ou de uma solicitação do cliente, e o painel de Leads mostra quantos leads fecham negócio.

**Quem usa**
- **ADM** (a dona do projeto): tudo + usuários + Contas a pagar da empresa + Limpar dados.
- **Comercial** (Carlos, Everton, Tiago): usa tudo, **inclusive vê faturamento**, mas não gerencia usuários, não vê Contas a pagar da empresa nem as contas da empresa nos Indicadores.
- **Parceiro (transportadora)**: **sem login**; só acessa os links únicos que recebe por e-mail.
- **Cliente**: **sem login**; só acessa o link público `/solicitar` para pedir cotação.

---

## 3. Stack, hospedagem e limites (importante)

- **Node.js 22**, `http` nativo (sem Express). Única dependência: `pg`. `type: module`.
- Início: `node --experimental-sqlite src/server.js` (o `node:sqlite` só serve para testes locais).
- **Render** (plano free): hiberna após ~15 min (tela "waking up" é do Render); deploy automático a cada push na `main`; serviço "Blueprint managed" (`render.yaml`). **App dormindo não envia e-mail nem roda tarefas**: por isso existe o "despertador" externo (ver seção 6, Lembrete de coleta).
- **Supabase** (free, São Paulo): PostgreSQL permanente. **Usar a string do Transaction Pooler** (host `aws-1-sa-east-1.pooler.supabase.com`, porta `6543`, usuário `postgres.<ref-do-projeto>`). A conexão direta (5432) usa IPv6 e **falha no Render** (`ENETUNREACH`). Projeto free **pausa após ~1 semana sem uso** (Restore project).
- **Supabase Storage**: bucket **público** `comprovantes` (comprovantes de coleta/entrega, CNH e MOPP). Chave `sb_secret_...` funciona com `Authorization: Bearer` + `apikey`.
- **Brevo** (e-mail): enviar pela **API HTTP** (`MAIL_MODE=brevo`). **SMTP na porta 587 é bloqueado no Render.** Plano free = 300 e-mails/dia. Remetente verificado no Brevo = e-mail de `MAIL_FROM`.
- **Consulta de CNPJ**: APIs públicas gratuitas (BrasilAPI → OpenCNPJ → CNPJ.ws), chamadas pelo servidor.
- **Fuso**: Brasília (UTC-3); o servidor roda em UTC → datas/horas convertidas (`TZ_OFFSET_HORAS`, padrão -3).

---

## 4. Estrutura do código

```
src/server.js            rotas HTTP, autenticação, e-mails, uploads multipart, tarefas periódicas, inicialização resiliente
src/db.js                tabelas + migrações idempotentes + consultas
src/database-adapter.js  Postgres em produção (DATABASE_URL) OU SQLite local (DB_ENGINE=sqlite), mesma interface
src/negocio.js           status, fechamento automático, faturamento, financeiro (IR, líquido), pendências, assinatura p/ auto-atualização
src/indicadores.js       cálculo da aba Financeiro > Indicadores (função pura)
src/leads.js             etapas do funil, origens, painel de Leads, indicadores do vínculo Lead×Cotação
src/cnpj.js              validação (numérico e alfanumérico) e consulta de CNPJ com 3 fontes e diagnóstico
src/views.js             TODAS as telas (HTML em template string), menu lateral, CSS
src/telaLogin.html       tela de login institucional (mapa animado); lida por views.paginaLogin()
src/auth.js              hash de senha (scrypt), sessões em memória, cookies
src/mailer.js            envio: mock | brevo (API) | smtp
src/importacao.js       leitura/validação do CSV histórico, datas Excel, percentuais e mapa Cliente×Comercial
src/storage.js           upload ao Supabase Storage
public/logo.png          logo oficial · public/sw.js  service worker (PWA)
```

**Tabelas:** `parceiros`, `cotacoes`, `convites`, `usuarios`, `leads`, `lead_contatos`, `despesas`, `solicitacoes`, `redefinicoes_senha`.

**Nomes de tela × nomes no banco (não renomeie colunas!):**
- "Profit Stractton" (antes "comissão variável") = `cotacoes.comissao_variavel`
- "Profit do parceiro" (antes "bonificação") = `cotacoes.bonificacao`; pagamento em `bonificacao_paga_em`
- A coluna `motorista_telefone` ainda existe, mas **o telefone do motorista foi removido da interface**.
- Colunas `outros_custos` / `outros_custos_desc` podem existir no banco de produção (de uma tentativa revertida); o código atual **não as cria nem usa**. Ignore-as.
- Importação histórica usa `percentual_faturamento` (novas cotações continuam em 2%), `registro_historico`, `situacao_historica` e `chave_importacao` (impede duplicação), além de `valor_frete_cliente_historico`, `valor_frete_sem_profit_historico`, `valor_frete_apos_percentual_historico` e `profit_total_historico`.

**Rotas internas (exigem login):** `/`, `/cotacoes`, `/cotacoes/nova` (aceita `?lead=` e `?solicitacao=`), `/cotacoes/:id` (+ `/financeiro`, `/comissao`, `/lembrete`, `/quimico`, `/lead`, `/notificar`, `/relatorio`), `/parceiros`, `/solicitacoes`, `/solicitacoes/:id`, `/financeiro`, `/financeiro/indicadores`, `/financeiro/relatorio` e `.csv`, `/leads`, `/leads/painel`, `/leads/novo`, `/leads/:id`, `/minha-senha`, `/api/atualizacao`, `/api/cnpj`.
**Só ADM:** `/usuarios`, `/financeiro/contas` (+ `/profit/:id`, `/:id/pagar`, `/:id/excluir`), `/admin/dados`, `/admin/backup.json`, `/admin/importar` (+ `/previsualizar`, `/confirmar`), `/api/cnpj/diagnostico`.
**Rotas novas desta fase:** `POST /preferencias/colunas` (colunas escolhidas por usuário), `POST /cotacoes/:id/editar` (editar dados da cotação), `/financeiro/contas/:id/editar` (editar conta a pagar), `/parceiros/:id/email`. `POST /login` e `POST /esqueci-senha` respondem JSON quando o cabeçalho `Accept: application/json` é enviado (usado pela tela de login nova); sem isso mantêm os redirecionamentos de sempre.
**Rotas públicas (sem login):** `/responder/:token`, `/veiculo/:token` (+ `/andamento`, `/documentos`), `/solicitar` (+ `/solicitar/ok/:protocolo`), `/esqueci-senha`, `/redefinir-senha/:token`, `/login`, `/static/*`, `/manifest.webmanifest`, `/sw.js`, `/api/tarefas?chave=` (exige `CRON_SECRET`).

---

## 5. Regras de negócio (já decididas com a usuária)

**Cotação**
- Campos: origem, destino, produto, **produto químico (sim/não)**, peso, volume, valor da mercadoria, tipo de veículo, comercial responsável (**Carlos, Everton, Tiago**, lista fixa em `negocio.js`), data da coleta, data da entrega (vazia = "A combinar"), prazo para resposta, observações, parceiros convidados, lead de origem (opcional).
- Cada parceiro recebe um **link único** por e-mail e responde valor, prazo de entrega e comentário. **Após o prazo, respostas são bloqueadas** (403).
- **Status automáticos:** Aberta → Em andamento (≥1 resposta) → **Fechada** (prazo vencido: vence o **menor valor**). Vencida sem proposta = "Encerrada (sem proposta)".
- O fechamento acontece por tarefa periódica ou quando alguém abre as telas. **Reenviar/Cancelar convite:** só para quem não respondeu e dentro do prazo.
- **Notificação de resultado (automática ao fechar):** vencedor recebe "Você ganhou" + link `/veiculo/:token`; quem respondeu e perdeu recebe "não foi desta vez". Anti-duplicação em `resultado_notificado_em`.
- **Vencedor (link `/veiculo`):** passo 1 = placa (obrigatória) e nome do motorista (**sem telefone**). **Se a cotação é de produto químico, o passo 1 também exige CNH e curso MOPP** (foto/PDF, até 8 MB cada) e há um bloco depois para trocar os arquivos. Passo 2 = coletou? entregou? + comprovante (foto/PDF, até 8 MB). Arquivos de documentos usam nome aleatório (bucket é público).
- **"Produto químico"** pode ser marcado na nova cotação e depois, no detalhe da cotação (checkbox + Salvar).
- **Lembrete de coleta:** no dia da coleta (data de Brasília, a partir de `LEMBRETE_HORA`, padrão 7h) o vencedor recebe e-mail com o **mesmo link `/veiculo`**; uma vez por cotação (`lembrete_coleta_em`); não envia se a coleta já foi marcada; só no dia exato (não dispara para datas antigas). Botão manual no detalhe da cotação.
- **Lista de cotações** tem a coluna **Pendências** (`pendenciasDe` em `negocio.js`): respostas faltando, placa/motorista, CNH, MOPP, coleta, entrega, comprovante, ou "Tudo em dia".
- **Auto-atualização:** as telas Dashboard, Cotações, detalhe da cotação, Financeiro e Solicitações consultam `/api/atualizacao` a cada 8 s e recarregam quando algo muda (se a pessoa está digitando, mostra aviso em vez de recarregar).

**Financeiro — Contas a receber (cotações)**
- **Faturamento bruto** = percentual do frete vencedor + **Profit Stractton**. Novas cotações usam **2% fixos**; registros históricos importados preservam o percentual da planilha (inclusive 0%, 1% ou 3%).
- **IR = 10% do bruto.** **Líquido = bruto − IR − Profit do parceiro.**
- Controle por cotação: **recebido** (com data). O pagamento do Profit do parceiro **não** fica mais aqui.
- **Relatórios** por **Cliente** e por **Parceiro** (tela + CSV Excel, filtro por nome). **Cliente = empresa do lead vinculado à cotação**; sem lead = "Sem cliente (cotação avulsa)".
- **Dashboard** (`/`) ainda usa o líquido antigo (bruto − profit do parceiro, **sem IR**). Pergunta em aberto se deve mudar.
- **Relatório da cotação** (`/cotacoes/:id/relatorio`): página compartilhável **sem nada financeiro**.

**Financeiro — Contas a pagar (só ADM)**
- Contas da empresa (alvará, internet, aluguel...): descrição, categoria, valor, vencimento, **repetir por N meses** (cria parcelas "Nome (i/N)"). Marcar paga/desfazer/excluir (sem edição). Parcelas da mesma conta ficam **agrupadas e recolhíveis** (estado salvo no navegador).
- **Profit dos parceiros**: lista **automática** das cotações fechadas com profit > 0, com "marcar como pago" (`bonificacao_paga_em`).
- Cartões: **Já recebido** (bruto das cotações marcadas como recebidas) · **A pagar no mês: contas da empresa** (vencem até o fim do mês atual, inclui atrasadas) · **A pagar: profit dos parceiros** (só o não pago) · **Saldo do mês = já recebido − contas do mês − profit a pagar**.

**Financeiro — Indicadores**
- Filtro de período (mês, 3, 6, 12 meses, tudo) por data de fechamento. Mostra: líquido, bruto, IR, profit, nº de cotações, margem líquida, líquido médio, valor movimentado, recebido/a receber/% recebido, profit pago/a pagar, evolução de 12 meses (gráfico + tabela) e rankings (comercial, top 5 clientes, top 5 parceiros). **Comercial não vê** contas da empresa/resultado; ADM vê tudo.

**Leads**
- Cadastro (empresa, contato, telefone, e-mail, origem, comercial, etapa, próximo contato, observações) + **dados da Receita**: CNPJ, razão social, situação cadastral, atividade, endereço (campos editáveis; aparecem no bloco "Dados da empresa" do lead e o CNPJ na lista; busca por CNPJ/razão social).
- **Busca por CNPJ**: ao digitar 14 caracteres (aceita o novo CNPJ **alfanumérico**) consulta as fontes em ordem (BrasilAPI → OpenCNPJ → CNPJ.ws). Preenche empresa/telefone/e-mail só se vazios ou se vieram de consulta anterior (nunca sobrescreve o que a pessoa digitou). Avisa CNPJ duplicado e situação ≠ ATIVA. Se tudo falhar, o motivo vai ao log (`[CNPJ] Consulta falhou...`) e o ADM pode abrir `/api/cnpj/diagnostico`.
- **Vínculo Lead×Cotação:** escolher o lead ao criar a cotação, botão "Gerar cotação" no lead, vincular/desvincular no detalhe. **"Negócio fechado" = lead com ≥1 cotação fechada.** A etapa do lead **nunca muda sozinha** (o detalhe sugere "Marcar como Ganho"). Excluir lead não apaga cotações.

**Solicitação de cotação pelo cliente (`/solicitar`)**
- Link geral (rodízio entre os 3 comerciais) e links diretos `/solicitar?c=Tiago`. Cliente preenche empresa, CNPJ (opcional, validado), contato, rota, carga, químico, peso/valor (opcionais), veículo, datas, observações.
- Ao enviar: cria o **lead** (origem "Link de cotação", etapa Novo, próximo contato hoje) ou **reaproveita** lead com mesmo CNPJ/e-mail (registra no histórico), grava a **solicitação** (`solicitacoes`, protocolo aleatório) e **avisa por e-mail** o comercial (usuário cujo **primeiro nome** = nome do comercial) + todos os ADM; confirma ao cliente se informou e-mail.
- Menu **Solicitações** com selo de novas; detalhe com Assumir/Descartar/Reabrir e **"Gerar cotação com estes dados"** (abre `/cotacoes/nova?solicitacao=ID` preenchida; ao criar a cotação a solicitação vira "Cotação criada").
- Proteções: campo-armadilha, 8 envios/hora/IP, tudo escapado, página pública sem nada interno.

**Senhas**
- **Esqueci minha senha** (login): link por e-mail, uso único, 1 h, só o hash SHA-256 fica no banco, resposta sempre igual, limites (3/e-mail e 8/IP por hora). **Minha senha** (logado): exige a atual. Mínimo 8 caracteres. Ao redefinir/trocar, as outras sessões do usuário são encerradas.

**Administração (só ADM)**
- **Importar histórico** (`/admin/importar`): recebe CSV UTF-8 do "Controle Stractton" (vírgula, ponto e vírgula ou tabulação), mostra prévia sem gravar, converte datas numéricas do Excel e valores brasileiros, usa o Comercial informado em cada linha (Carlos Costa→Carlos, Everton Prazeres→Everton, Tiago Santana→Tiago), cria leads/parceiros sem duplicar operações e mantém canceladas fora do faturamento. Preserva Valor Frete, frete sem Profit (base dos 2%), valor após 2%, Profit total, Profit Stractton e Profit do parceiro. Exige backup, digitar `IMPORTAR` e senha. Parceiros novos entram sem e-mail e ficam bloqueados para convites até o e-mail ser preenchido. A mesma planilha também pode trazer a tabela **"Financeiro Stractton - 2026"** (contas a pagar da empresa, meses em colunas): cada mês com valor vira uma conta em Financeiro > Contas a pagar (chave estável em `despesas.chave_importacao`, reenviar não duplica; só acrescenta pagamento, nunca desfaz). O ADM escolhe a data "marcar como pagas até" (sugestão: fim do mês passado); observação com "quitado" entra como paga. Os quadros-resumo continuam sem importar. Linhas "Pago" marcam o recebimento; como o pagamento do Profit do parceiro não foi confirmado, ele fica pendente.
- **Limpar dados** (`/admin/dados`): baixa **backup JSON** (sem senhas) e apaga por grupo (cotações+solicitações, leads+contatos, contas a pagar, parceiros opcional) exigindo digitar `LIMPAR` + senha. **Usuários nunca são apagados**; parceiros só junto com as cotações; numeração recomeça do #1; arquivos do Storage **não** são apagados.

---

## 5B. Regras e telas criadas depois (PRs #9 a #20)

- **Faturamento (PR #18):** novas cotações = 2% × (valor total do frete − Profit Stractton) + Profit Stractton (`baseFreteDe()` em `negocio.js`). **Histórico importado (`registro_historico='sim'`) não desconta o profit de novo**, pois o "frete sem Profit" da planilha já vem sem ele. Cotações novas já fechadas passaram a ser recalculadas.
- **Lista de Cotações (PRs #14 a #17):** coluna **Cliente** (empresa do lead; sem lead = "Cotação avulsa"); filtros Buscar / Cliente / Situação / Comercial (selects enviam sozinhos), contador "N de M" e "Limpar filtros". Botão **Colunas**: cada usuário escolhe quais colunas ver, salvo em `usuarios.preferencias` (JSON), sem afetar os outros. Colunas: Cliente, Trajeto, Comercial, Respostas, Prazo de resposta, Coleta prevista, Entrega prevista ("A combinar" se vazia), Status, Veículo, Faturamento, Pendências. A coluna `#` é fixa. "Prazo de resposta" = limite para os parceiros enviarem proposta.
- **Editar cotação (PR #19):** botão "Editar dados da cotação" no detalhe (origem, destino, produto, veículo, comercial, peso, volume, valor, datas, prazo, observações, químico). Parceiros já convidados não são avisados; mudar o prazo de cotação já fechada não a reabre.
- **Contas a pagar (PRs #9 a #12):** importação da tabela "Financeiro Stractton - 2026" (meses em colunas); tela padrão **"Por mês"** (linhas = conta, colunas = meses, clique no valor abre janela para pagar/desfazer/editar/excluir) e visão "Lista" agrupada por nome. Cada conta tem forma de pagamento e dados bancários/Pix (`despesas.forma_pagamento`, `dados_pagamento`). Conta editada manualmente fica `editado_manual='sim'` e a reimportação não a sobrescreve.
- **Botão Voltar (PR #13):** na barra superior, usa `history.back()` com plano B para a página inicial; some em `/` e `/leads/painel`.
- **Desempenho (PR #8):** consultas em lote (`convites.todos()`), gzip nas páginas e fonte sem bloquear o carregamento. Evite consultas dentro de laço (N+1).
- **Login novo (PR #20):** `src/telaLogin.html` (página própria, fundo escuro, mapa do Brasil animado, símbolo e nome Stractton). A senha só é validada no servidor, não vai para log/localStorage; erros e "senha alterada" chegam por `?erro=1` / `?senha=ok`. As telas "Esqueci minha senha" e "Nova senha" ainda usam o visual antigo (`telaAuth()`); pode-se refazê-las no mesmo estilo. Não há limite de tentativas no `POST /login` (só na recuperação de senha): oferecer.
- **Testes automáticos:** `npm test` (27 testes: importação, faturamento, login).

---

## 6. Segurança (regras que não podem quebrar)

1. Parceiro/cliente **nunca** vê: faturamento, profit, IR, vencedor/valores de outros parceiros, dados de leads, contas da empresa, menu interno. Páginas externas usam `layout(..., externo=true)`.
2. **Todo texto digitado** é escapado com `esc()` em `views.js` (e `escH()` em e-mails HTML no `server.js`). Em tela nova, escape tudo que vier de usuário/parceiro/cliente. Dados externos (API de CNPJ) também.
3. Estado do usuário/módulo é **por requisição** (`AsyncLocalStorage` em `views.contexto`) — nunca variável global.
4. Senhas com scrypt; cookie `sid` HttpOnly; **sessões ficam em memória** (reiniciar o app desloga todos).
5. `/usuarios`, `/admin/*` e `/financeiro/contas*` só para ADM (checagem no servidor, antes das rotas). `/api/tarefas` só com `CRON_SECRET` (comparação em tempo constante); sem a variável a rota responde 404.
6. `.env` está no `.gitignore`. Nunca versionar segredos.
7. Rotas públicas novas devem entrar na regex `ehRotaParceiro` em `server.js` e ter proteção anti-abuso (rate limit/honeypot) se gravarem dados.

---

## 7. Variáveis de ambiente (só nomes — valores ficam no Render)

| Variável | Função |
|---|---|
| `DATABASE_URL` | String do Transaction Pooler do Supabase |
| `MAIL_MODE` | `brevo` (produção) · `mock` (testes, imprime no log) · `smtp` |
| `BREVO_API_KEY` | Chave da API do Brevo (`xkeysib-...`) — colar **inteira** |
| `MAIL_FROM` | Remetente, ex.: `Stractton Cotações <carlos.costa@stractton.com.br>` |
| `ADMIN_EMAIL` `ADMIN_SENHA` `ADMIN_NOME` | Cria o 1º administrador (só se o e-mail ainda não existir; depois a senha muda pela tela) |
| `SUPABASE_URL` `SUPABASE_SERVICE_KEY` `SUPABASE_BUCKET` | Upload de anexos (bucket `comprovantes`) |
| `CRON_SECRET` | Senha da chamada externa `/api/tarefas?chave=...` (despertador/agendador) |
| `LEMBRETE_HORA` | Hora (Brasília) a partir da qual sai o lembrete de coleta (padrão 7) |
| `BASE_URL` | Opcional; o app detecta a URL pública sozinho (`RENDER_EXTERNAL_URL` nas tarefas sem requisição) |
| `TZ_OFFSET_HORAS` | Padrão `-3` |
| `DB_RETRY_MS` | Intervalo de nova tentativa do banco (padrão 10000) |
| `CNPJ_API_URL`, `CNPJ_API_URL2`, `CNPJ_API_URL3` | Opcionais: trocam a URL base de BrasilAPI / OpenCNPJ / CNPJ.ws (usado em testes) |
| `NODE_VERSION` | `22` |
| `DB_ENGINE=sqlite`, `DATA_DIR`, `PORT` | Só para testes locais |

`SMTP_*` existem no código, mas **não são usadas** em produção.

⚠️ **Cuidado com o `render.yaml`:** ele define `MAIL_MODE: mock`. Como o serviço é "Blueprint managed", ao **editar o `render.yaml`** confira em *Environment* se `MAIL_MODE` continua `brevo`. Não coloque valores secretos nesse arquivo. (Nenhuma das últimas entregas alterou o `render.yaml`.)

**Despertador do Render (pendência de configuração da usuária):** criar `CRON_SECRET` no Render e agendar em cron-job.org/UptimeRobot, a cada 10 min, `GET https://<app>.onrender.com/api/tarefas?chave=<CRON_SECRET>`. Sem isso o lembrete de coleta e o fechamento automático só rodam quando alguém abre o sistema. **Confirme com ela se já foi feito.**

---

## 8. Como rodar e testar localmente

```bash
# servidor de teste (SQLite local, e-mails só no log)
DB_ENGINE=sqlite DATABASE_URL= MAIL_MODE=mock ADMIN_EMAIL=h@x.com ADMIN_SENHA=x \
  DATA_DIR=$PWD/.tmpdata PORT=3999 node --experimental-sqlite src/server.js
```

Armadilhas já encontradas:
- **O sandbox da Kiro não alcança a internet** (nem npm, nem BrasilAPI/Supabase/Brevo; `web_fetch` dessas APIs retorna 403). Teste lógica com SQLite e **servidores falsos locais** (ex.: um `http.createServer` imitando Supabase Storage ou BrasilAPI, apontado por `SUPABASE_URL`/`CNPJ_API_URL*`). Integrações reais só dá para confirmar no Render.
- **Processos em segundo plano e `/tmp` não persistem entre chamadas**: suba o servidor, rode o teste e encerre **no mesmo comando** (`kill $PID`). Guarde scripts auxiliares em `.tmpdata/` ou na raiz do projeto e **apague depois** (`rm -rf .tmpdata data seed-t.mjs`). Nunca deixe `data/` ou arquivos de teste no commit. Para encerrar o Chrome use `pkill chrome-headless` (sem `-f`).
- **Sessões em memória**: reiniciar o servidor invalida o cookie; refaça o login no mesmo comando de teste.
- **Prazos**: o campo de prazo é interpretado como horário de Brasília. Para simular vencimento, grave `prazo_resposta` antigo direto no banco/seed (`2020-01-01T00:00:00.000Z`). Para simular meses diferentes nos indicadores, atualize `fechado_em` por SQL.
- **Postgres devolve `DATE` como objeto `Date`** (SQLite devolve texto): use `fmtDataSimples` / `isoDia` / `diaIso` / `paraInputData`.
- O adaptador SQLite traduz SQL de Postgres (`$1`→`?`, `RETURNING *`, `ALTER ... ADD COLUMN IF NOT EXISTS`, `SERIAL`, `TIMESTAMPTZ`, `now()`, `::int`). Para SQL novo, rode no SQLite **e** pense no Postgres (não dá para testar Postgres no sandbox). Exemplo: reinício de numeração usa `ALTER SEQUENCE IF EXISTS <tabela>_id_seq RESTART WITH 1` no Postgres e `sqlite_sequence` no SQLite.
- Em template strings JS: **não** coloque comentário SQL `--` fora da crase; regex em `<script>` dentro de template precisa de **`\\d`** (barra dupla), senão dá erro de "octal escape". Ao escrever código por script Python, cuide dos escapes.
- Migrações novas: `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` (ou `CREATE TABLE IF NOT EXISTS`) em `inicializarBanco()`; bancos existentes não podem perder dados.
- Não dispare numa mesma chamada uma edição de arquivo e o `git commit` dela.
- **Nunca use `pkill -f`** (mata o próprio shell): encerre o node pelo PID e o Chrome com `pkill chrome-headless`. Testes com Chrome podem travar: use `timeout` e rode servidor + Chrome num mesmo comando com limpeza no final. Salve capturas em `/projects/sandbox/.kiro/artifacts/screenshots/`, nunca dentro do repositório.
- **Capturas de tela / teste de JavaScript no navegador:** Chrome em `/inner_container/opt/playwright/chromium_headless_shell-1232/chrome-headless-shell-linux64/chrome-headless-shell` (`--no-sandbox --disable-breakpad --disable-gpu`). Para páginas autenticadas, use `--remote-debugging-port=9333` e o protocolo DevTools via `WebSocket` do Node 22 (definir cookie `sid`, navegar, `Runtime.evaluate`, `Page.captureScreenshot`). **O Chrome do sandbox não tem fonte de emoji** (ícones somem nas capturas, mas aparecem no navegador real) e a logo aparece quebrada em HTML aberto como arquivo.
- Respostas do `/api/atualizacao` e outras mudam a cada dado novo; testes que comparam saída devem usar dados fixos.

---

## 9. Estado atual (último commit: `29a9cf8`; PRs #1 a #20 mesclados na main)

**Entregue:** tudo da lista anterior (cotações, e-mail Brevo, fechamento automático, veículo/motorista, produto químico, lembrete de coleta, Pendências, auto-atualização, Financeiro com IR, relatórios, Contas a pagar, Indicadores, Leads, CNPJ, solicitação pelo cliente, senhas, limpeza com backup) **mais**: importação do histórico por CSV (`/admin/importar`) com todas as colunas financeiras; novo layout premium (menu lateral recolhível, menu do usuário recolhível, ícones SVG); correção de lentidão; contas a pagar (importação, matriz por mês, forma de pagamento, edição); botão Voltar; lista de cotações com Cliente, filtros e colunas personalizáveis; nova base dos 2%; edição de cotação; tela de login institucional.

**Problemas operacionais já vistos (não são bugs do código):** projeto do Supabase **pausado** ("Restore project"); erro `tenant/user postgres.<ref> not found` = `DATABASE_URL` com a string errada (usar Transaction pooler, porta 6543, copiada do painel do Supabase). Link do sistema: https://cotacao-servicos.onrender.com

**Não confirmado em produção:** envio real de e-mails, consulta real de CNPJ, upload de CNH/MOPP, despertador do Render (`CRON_SECRET` + cron-job.org em `/api/tarefas?chave=`). **Perguntar à usuária o que já foi feito.** Também confirmar se ela já importou todos os CSVs e se limpou os dados de teste.

**Pendências / ideias não feitas:**
- Trocar credenciais coladas no chat em algum momento (senha do banco, do ADM, chave Brevo, secret key do Supabase).
- Limite de tentativas no login; refazer "Esqueci minha senha" e "Nova senha" no estilo do login novo.
- Colunas personalizáveis também em Leads, Financeiro e Parceiros; editar conta a pagar também na visão "Lista"; avisar quando o CSV não trouxer a tabela de contas.
- Dados de Pix/banco dos parceiros; despachante/cron-job.org.
- Bucket privado + link temporário para CNH/MOPP; IR no "Já recebido" do saldo; Dashboard (`/`) com líquido incluindo IR; botões Aceitar/Recusar proposta; e-mail quando o parceiro marcar coleta/entrega; e-mail diário de follow-up de leads.
- Autenticar o domínio no Brevo (DKIM/DMARC); planos pagos (Render evita hibernar; Supabase Pro evita pausa).
- Sessões em memória: se houver mais de uma instância, mover para o banco.

---

## 10. Como a usuária gosta de trabalhar

- Português do Brasil, passo a passo simples, com **prints** quando precisar configurar algo no Render/Supabase/Brevo (ela envia capturas de tela, e usa imagens para pedir ajustes de layout).
- Ela decide por **respostas curtas** ("pode seguir", "opção A"): ofereça uma recomendação clara e liste só as decisões que realmente mudam o resultado.
- Os pedidos costumam ser curtos; quando houver mais de uma leitura possível, **implemente a mais provável, diga qual escolheu e como mudar**.
- Identidade visual: **dourado e preto**, estilo tecnológico Stractton (logo em `public/logo.png`), com menu escuro minimizável no computador (preferência salva no navegador). As opções de Administração/conta ficam recolhidas e abrem ao clicar no cartão com o nome do usuário. Cartões claros, detalhes dourados e layout responsivo.
- Sistema visual único no `<style>` de `layout()` em `views.js` (variáveis CSS no `:root`, fonte Inter). Ícones são SVG de linha no objeto `ICONES` (use `ic('nome')`); emojis no início de `<h1>`/`<h2>` são removidos automaticamente por `limparTitulos()`. Botões: padrão escuro, `btn-ouro` (ação principal), `btn-sec` (secundário), `btn-sm`. Barra superior no computador mostra trilha da página, data de Brasília e atalho "Nova cotação"/"Novo lead". O login usa `src/telaLogin.html`; as telas de senha (esqueci/nova) usam `telaAuth()` com `layout(..., 'auth')`.
- Sempre dizer **o que ela precisa fazer** (ex.: "aguarde o deploy e dê Ctrl+Shift+R") e **o que não foi possível verificar**.
- Ela confunde endereços de exemplo com reais: ao citar URLs, oriente a **copiar o link pronto de dentro do sistema** (ex.: menu Solicitações) em vez de usar placeholders como `seu-app.onrender.com`.
