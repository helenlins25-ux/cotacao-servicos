# 📦 App de Cotação de Serviços de Transporte

Sistema para solicitar cotações de frete a parceiros (transportadoras). O comercial cria uma
cotação, o sistema **dispara e-mails** aos parceiros, cada parceiro responde a proposta por um
**link exclusivo**, e ao fim do prazo a cotação **fecha automaticamente pelo menor valor**.
Inclui **dashboard de indicadores** e controle de **faturamento** interno.

- **App (backend):** Node.js — hospedado no **Render**
- **Banco de dados:** **PostgreSQL (Supabase)** — dados permanentes 🇧🇷

---

## ✨ Funcionalidades

**Cotação**
- Campos: Origem → Destino, Peso, Valor da mercadoria, Tipo de veículo, Observações, Prazo
- 🆕 **Comercial responsável** (Carlos / Everton / Tiago)
- Disparo de e-mail aos parceiros selecionados, cada um com link único

**Produto químico**
- Ao criar a cotação, marque "Produto químico". O parceiro vencedor passa a anexar a **CNH do motorista** e o **curso MOPP** (foto ou PDF) no link dele; o sistema interno mostra os anexos ou "Pendente".

**Resposta do parceiro** (via link, sem login)
- Informa valor do frete, prazo de entrega e comentário
- Após o prazo, respostas são **bloqueadas** (o parceiro vê "prazo encerrado")
- 🔒 O parceiro **nunca** vê faturamento, profit Stractton, vencedor ou valores de outros parceiros

**Status automáticos**
| Status | Quando |
|--------|--------|
| 🔵 **Aberta** | Dentro do prazo, sem respostas |
| 🟡 **Em andamento** | Dentro do prazo, com ≥1 proposta |
| 🟢 **Fechada** | Prazo encerrado → vence **automaticamente o menor valor** |

**Faturamento** (interno)
- Novas cotações: **Ganho de 2%** sobre (valor total do frete vencedor − **Profit Stractton** − **Profit do parceiro**); faturamento bruto = ganho + Profit Stractton + Profit do parceiro; IR = 10% sobre (ganho + Profit Stractton); líquido = bruto − IR − Profit do parceiro (editável no fechamento)
- Histórico importado: preserva o percentual informado na planilha (0%, 1%, 2%, 3% etc.)

**Dashboard de indicadores**
- Contadores: abertas / em andamento / fechadas
- **Faturamento total**
- **Tempo médio de resposta** dos parceiros
- **Parceiro com mais fechamentos**
- **Desempenho por comercial** (cotações, fechamentos e faturamento de Carlos/Everton/Tiago)

---

## ▶️ Rodar localmente

Requer **Node.js 22+**.

**Com banco Supabase (produção):**
```bash
export DATABASE_URL="postgresql://postgres:SENHA@db.xxxxx.supabase.co:5432/postgres"
npm install
npm start
```

**Modo de teste sem internet (SQLite local):**
```bash
DB_ENGINE=sqlite npm start
```
Abra: **http://localhost:3000**

> O app usa uma camada de banco que funciona com **PostgreSQL (Supabase)** em produção e com
> **SQLite embutido** localmente — a lógica de negócio é idêntica nos dois.

---

## 🚀 Deploy (Render + Supabase)

1. Crie um projeto no **Supabase** (região São Paulo) e pegue a *connection string* (URI).
2. No **Render**: New → **Blueprint** → selecione este repositório → **Apply**.
3. Em **Environment**, defina a variável **`DATABASE_URL`** com a string do Supabase.
4. O deploy roda `npm install` (instala o driver `pg`) e sobe o app.
5. Acesse a URL pública gerada (ex: `https://cotacao-servicos.onrender.com`).

> As tabelas são criadas automaticamente na primeira execução.

---

## ✉️ Envio de e-mail

Modos (variável `MAIL_MODE`):
- `mock` — simulado (links aparecem no log). Bom para testes.
- `brevo` — **recomendado para o Render**: envia pela API HTTP do Brevo (porta 443, não é
  bloqueada). Defina `BREVO_API_KEY` e `MAIL_FROM`.
- `smtp` — SMTP nativo. Alguns hosts (como o Render) podem bloquear a porta 587.

**Para usar o Brevo:**
1. Crie conta grátis em brevo.com (300 e-mails/dia no plano free).
2. Verifique o remetente (ex: `carlos.costa@stractton.com.br`) em Settings → Senders.
3. Gere uma API key em Settings → SMTP & API → API Keys (começa com `xkeysib-`).
4. No Render, defina: `MAIL_MODE=brevo`, `BREVO_API_KEY=xkeysib-...`,
   `MAIL_FROM=Stractton Cotações <carlos.costa@stractton.com.br>`.

> O envio é tolerante a falha: se o e-mail não sair, a cotação é criada do mesmo jeito e o
> link de resposta fica disponível no painel da cotação.

---

## 🗂️ Estrutura

```
src/
  server.js            # servidor HTTP + rotas
  db.js                # camada de dados (consultas)
  database-adapter.js  # adaptador: PostgreSQL (prod) ou SQLite (teste)
  negocio.js           # regras: status, fechamento, faturamento, dashboard
  mailer.js            # envio de e-mail (mock ou SMTP)
  views.js             # páginas HTML
render.yaml            # configuração de deploy
```

| Variável      | Descrição |
|---------------|-----------|
| `DATABASE_URL`| String de conexão do Supabase (PostgreSQL) |
| `DB_ENGINE`   | `sqlite` força o modo de teste local |
| `MAIL_MODE`   | `mock` (simulado) ou `smtp` (envio real) |
| `BASE_URL`    | URL pública (detectada automaticamente se omitida) |

---

## 🧩 Módulos do sistema

O sistema é uma plataforma com **login único** e módulos selecionáveis no topo da tela:

| Módulo | Rotas | O que faz |
|--------|-------|-----------|
| 📦 **Cotação** | `/`, `/cotacoes`, `/financeiro`, `/parceiros` | Cotações de frete, parceiros, fechamento, financeiro e relatórios |
| 🎯 **Leads** | `/leads/painel`, `/leads`, `/leads/novo` | Funil de vendas (Novo → Em contato → Proposta enviada → Negociação → Ganho/Perdido), histórico de contatos, próximo contato/follow-up e painel por comercial |

- Usuários e perfis (ADM / Comercial) valem para todos os módulos.
- Todo texto digitado é escapado antes de ser exibido (proteção contra injeção de HTML).
- Estado de usuário/módulo é isolado por requisição (`AsyncLocalStorage`).

### 🔗 Vínculo Lead × Cotação

- Ao criar uma cotação é possível escolher o **lead de origem** (opcional); no lead há o botão **"Gerar cotação"**, que já abre o formulário com o lead e o comercial preenchidos. Cotações existentes podem ser vinculadas/desvinculadas no detalhe da cotação.
- **Negócio fechado** = lead com pelo menos uma cotação **fechada** (parceiro vencedor definido).
- O **Painel de Leads** mostra: leads com cotação, leads com negócio fechado (e %), cotações fechadas/geradas, faturamento gerado (total e líquido) e a lista dos leads que fecharam, além das colunas "Com cotação" e "Negócio fechado" por comercial.
- Quando um lead tem cotação fechada e ainda não está em "Ganho", o detalhe do lead sugere **"Marcar lead como Ganho"** (ação manual; a etapa nunca muda sozinha).
- Excluir um lead **não apaga** as cotações vinculadas (elas ficam avulsas).
- Dados do lead nunca aparecem para o parceiro (página de resposta, e-mails, relatório compartilhável).

---

## 📧 Lembrete de coleta (automático)

No **dia da coleta** (a partir das 7h de Brasília, ajustável por `LEMBRETE_HORA`) o parceiro vencedor recebe
de novo um e-mail com o **mesmo link** (`/veiculo/...`) para informar coleta, entrega e anexar o comprovante.
Cada cotação recebe o lembrete uma única vez (`lembrete_coleta_em`); não envia se a coleta já foi marcada como feita.
No detalhe da cotação há o botão **"Enviar lembrete de coleta agora"**.

Como o Render (plano free) hiberna, o envio roda: (1) num timer a cada 10 min enquanto o app estiver acordado,
(2) quando alguém usa o sistema, e (3) por uma chamada externa que acorda o app:
`GET https://SEU-APP.onrender.com/api/tarefas?chave=<CRON_SECRET>` (agendar a cada 10 min em cron-job.org ou UptimeRobot).
A rotina também fecha cotações vencidas e envia as notificações de resultado pendentes.

| Variável | Função |
|---|---|
| `CRON_SECRET` | Senha da chamada externa `/api/tarefas` (sem ela, a rota não existe) |
| `LEMBRETE_HORA` | Hora de Brasília a partir da qual o lembrete sai (padrão 7) |

---

## 🔎 Cadastro do lead pelo CNPJ

No formulário do lead, ao digitar o CNPJ (ou clicar em "Buscar dados") o sistema consulta os dados públicos da
Receita Federal pela **BrasilAPI** (gratuita, sem chave) e preenche empresa, telefone, e-mail, razão social, atividade,
situação cadastral e endereço. Aceita o CNPJ numérico e o novo alfanumérico. Avisa se o CNPJ já existe em outro lead
e se a situação cadastral não é "ATIVA". Se a consulta falhar, o cadastro manual continua funcionando.
A consulta tenta, em ordem, **BrasilAPI → OpenCNPJ → CNPJ.ws** (todas gratuitas) e usa a primeira que responder.
Se todas falharem, o motivo real aparece no log do Render (`[CNPJ] Consulta falhou...`) e o ADM pode abrir
`/api/cnpj/diagnostico` para ver o status de cada fonte. Variáveis opcionais: `CNPJ_API_URL`, `CNPJ_API_URL2`,
`CNPJ_API_URL3` (trocam a URL base de cada fonte). Código em `src/cnpj.js`.

---

## 📨 Solicitação de cotação pelo cliente (link público)

O cliente abre `https://SEU-APP.onrender.com/solicitar` (sem login) e preenche empresa, contato, rota, carga, veículo e datas.
Ao enviar, o sistema **cadastra o lead automaticamente** (origem "Link de cotação", etapa Novo, próximo contato = hoje; se já
existir lead com o mesmo CNPJ ou e-mail, reaproveita e registra o contato no histórico), grava a **solicitação** e
**avisa o comercial responsável por e-mail** (e os ADM, em cópia). Se o cliente informar e-mail, recebe uma confirmação.

- **Link geral** divide os pedidos em rodízio entre Carlos, Everton e Tiago. **Links diretos** (`/solicitar?c=Tiago`) atribuem ao comercial.
- O e-mail do comercial é o do usuário cujo nome começa com o nome dele (ex.: usuário "Tiago Silva" recebe os pedidos do Tiago).
- Menu **Solicitações** (com selo de novas): lista, detalhe, assumir/descartar e **"Gerar cotação com estes dados"** (abre a nova cotação já preenchida e marca a solicitação como "Cotação criada").
- Proteções: campo-armadilha anti-robô, limite de 8 envios por hora por IP, textos escapados, a página pública não mostra nada interno.

---

## 📥 Importação do histórico

O ADM pode abrir **Administração → Importar histórico** e enviar o CSV UTF-8 do "Controle Stractton". O sistema primeiro mostra uma conferência e só grava depois de exigir backup, senha e a confirmação `IMPORTAR`.

- Converte datas numéricas do Excel e valores em reais.
- Aplica o comercial definido para cada cliente.
- Preserva o percentual e os valores de cada operação: Valor Frete, frete sem Profit, valor após 2%, Profit total, Profit Stractton e Profit do parceiro.
- Usa o comercial informado em cada linha e reduz os nomes completos para Carlos, Everton ou Tiago.
- Cria leads e parceiros necessários; parceiros sem e-mail não podem receber novos convites até o e-mail ser preenchido.
- Usa uma chave estável para não duplicar registros quando o mesmo arquivo for enviado novamente.
- Linhas com erro ficam fora da importação e aparecem na conferência.
- A tabela "Financeiro Stractton - 2026" da mesma planilha é importada como **contas a pagar da empresa** (um lançamento por mês com valor; pagas até a data escolhida; "quitado" na observação entra como pago). Os quadros-resumo não são importados.

---

## 🔑 Senhas

- **Esqueci minha senha** (tela de login): o usuário informa o e-mail e recebe um link de uso único, válido por 1 hora, para criar uma nova senha (mínimo 8 caracteres). A resposta é sempre a mesma, exista ou não o e-mail. Limites: 3 pedidos por e-mail e 8 por IP por hora. Só o hash do link fica no banco.
- **Minha senha** (menu lateral): quem está logado troca a senha informando a atual.
- Ao redefinir ou trocar a senha, as outras sessões abertas desse usuário são encerradas.
- O e-mail de redefinição depende do envio de e-mails (Brevo) estar funcionando.
