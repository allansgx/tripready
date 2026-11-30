<div align="center">

<img src="assets/images/icon.png" alt="Logo do Triperi" width="112" />

# Triperi

**Tudo o que você precisa antes de viajar, organizado em um só lugar.**

Um app mobile que transforma uma viagem em uma checklist do que conferir antes
de embarcar — documentos, visto, saúde, dinheiro, conectividade e bagagem —
de acordo com o destino, as datas e o passaporte de quem viaja.

[![Check](https://github.com/allansgx/tripready/actions/workflows/check.yml/badge.svg)](https://github.com/allansgx/tripready/actions/workflows/check.yml)
[![Banco](https://github.com/allansgx/tripready/actions/workflows/database.yml/badge.svg)](https://github.com/allansgx/tripready/actions/workflows/database.yml)
![React Native](https://img.shields.io/badge/React_Native-Expo-000020?logo=expo)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL_+_RLS-3FCF8E?logo=supabase&logoColor=white)

</div>

## Telas

<table>
  <tr>
    <td align="center"><img src=".github/screenshots/home-inverno.jpg" width="240" alt="Início de uma viagem no inverno" /></td>
    <td align="center"><img src=".github/screenshots/home-verao.jpg" width="240" alt="Início de uma viagem no verão, com progresso" /></td>
    <td align="center"><img src=".github/screenshots/viagens.jpg" width="240" alt="Lista de viagens" /></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Início</b> — contagem e próximo passo</sub></td>
    <td align="center"><sub>O fundo acompanha a estação do destino</sub></td>
    <td align="center"><sub><b>Minhas viagens</b> — status e pendências</sub></td>
  </tr>
  <tr>
    <td align="center"><img src=".github/screenshots/nova-viagem.jpg" width="240" alt="Conferência antes de criar a viagem" /></td>
    <td align="center"><img src=".github/screenshots/checklist.jpg" width="240" alt="Checklist da viagem por categoria" /></td>
    <td align="center"><img src=".github/screenshots/item.jpg" width="240" alt="Detalhe de um item obrigatório" /></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Nova viagem</b> — conferência antes de criar</sub></td>
    <td align="center"><sub><b>Checklist</b> — por categoria e prioridade</sub></td>
    <td align="center"><sub><b>Item</b> — o que verificar, em tópicos</sub></td>
  </tr>
</table>

<sub>Capturas feitas num iPhone 14, com o app rodando pelo Expo Go. A barra de
abas é a nativa do iOS.</sub>

## O problema

Quem viaja para fora descobre tarde demais que precisava de visto, de um
certificado de vacina ou de um formulário de chegada. A informação existe, mas
está espalhada em sites de consulados e muda conforme o **par passaporte ×
destino**. O Triperi junta isso numa lista única, com prioridade, e mostra o
quanto falta para a viagem estar pronta.

## Como funciona

```mermaid
flowchart LR
    A[Cadastra o passaporte] --> B[Cria a viagem<br/>destinos · cidades · datas]
    B --> C{Motor de regras}
    C -->|passaporte × destino| D[Visto e entrada]
    C -->|país e estação| E[Saúde, dinheiro,<br/>conectividade, bagagem]
    D --> F[Checklist priorizada]
    E --> F
    F --> G[Progresso e<br/>'viagem pronta']
    F --> H[Lembretes antes<br/>do embarque]
```

1. **Passaporte primeiro.** O país do passaporte decide as regras de entrada,
   então o app pede um antes de qualquer coisa. Nunca assume que o viajante é
   brasileiro.
2. **Nova viagem em etapas.** Países, cidades, datas, passaporte usado e um
   resumo de conferência antes de criar.
3. **Checklist gerada.** Cada item tem prioridade — `obrigatório`,
   `recomendado` ou `informativo` — e uma categoria. A viagem está **pronta**
   quando todos os obrigatórios estão verificados.
4. **Acompanhamento.** A Início mostra a contagem regressiva da próxima viagem,
   o progresso e o próximo passo; lembretes locais avisam do que ainda falta.

## Funcionalidades

|                            |                                                                                                                      |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| ✈️ **Viagens**             | vários destinos e cidades por viagem; status derivado das datas (próxima, em andamento, concluída); até 10 por conta |
| ✅ **Checklist**           | itens por categoria, progresso, próximo passo sugerido e comemoração quando tudo fica pronto                         |
| 🛂 **Vistos**              | regras por par passaporte × destino, com fonte oficial e data de conferência                                         |
| 🔁 **Troca de passaporte** | revisa a checklist sem perder o que já foi marcado; o que deixou de valer continua visível, nunca some calado        |
| 🔔 **Lembretes**           | notificações locais na aproximação e na véspera, citando o que está pendente                                         |
| 🌍 **Três idiomas**        | português, inglês e espanhol, inclusive o conteúdo do catálogo, que vem do banco                                     |
| 🔐 **Conta**               | e-mail e senha com código de 6 dígitos, Google e Apple; exclusão de conta pelo próprio app                           |
| ⚖️ **Documentos legais**   | Política de Privacidade e Termos no app e num site estático gerado da mesma fonte                                    |

## Decisões técnicas

Algumas escolhas que valem a leitura para quem avalia o código:

- **Sem backend próprio, com segurança no banco.** O app fala direto com o
  PostgreSQL pelo Supabase, então quem protege os dados é a **Row Level
  Security**: toda tabela tem RLS, policies por operação filtrando pelo dono e
  `anon` revogado. Testes pgTAP no CI conferem que uma conta não enxerga o
  dado de outra e que o acesso anônimo não lê nada.
- **Escritas atômicas.** Operações que tocam várias tabelas — trocar o
  passaporte de uma viagem e revisar a checklist, remover um passaporte e
  promover outro — são funções transacionais no Postgres, não várias chamadas
  do cliente. A **regra** continua em TypeScript, testável sem banco; a função só
  aplica a decisão.
- **Domínio sem texto.** A camada de regras devolve `kind`, `tone` e
  contagens; quem escolhe as palavras é a interface. Assim, trocar o idioma
  nunca altera uma regra de negócio, e nenhuma comparação depende de string
  traduzida.
- **Dado derivado não é gravado.** O status da viagem sai das datas, com a data
  local do aparelho — o banco trabalha em UTC e concluiria a viagem no dia
  errado.
- **Dado de visto com critério.** Uma regra errada é um viajante barrado no
  aeroporto. Cada linha exige a fonte oficial do país de destino e a data em que
  uma pessoa leu a página; na dúvida, o item genérico manda consultar a fonte.
- **Plataforma primeiro.** Recursos nativos (login com Apple, notificações
  locais, diálogos do sistema) em vez de reimplementações em JavaScript.

## Arquitetura

```mermaid
flowchart TB
    subgraph App["App — React Native + Expo Router"]
        UI[Telas e componentes] --> H[Hooks e contextos]
        H --> DOM[Domínio<br/>regras puras, testadas]
        H --> SVC[services/<br/>acesso a dados]
    end
    SVC -->|PostgREST + JWT| PG[(PostgreSQL<br/>RLS · funções)]
    SVC --> EF[Edge Functions<br/>exclusão de conta<br/>recuperação de senha]
    EF --> AUTH[Supabase Auth]
    AUTH --> SMTP[Resend SMTP]
```

```
src/
  app/                rotas (Expo Router): (auth), (app) com as abas, fluxos de viagem
  features/           um domínio por pasta — auth, trips, passports, notifications, legal
    trips/
      components/     UI da feature
      domain/         regras puras: status, progresso, matching de requisitos, vistos
      data/           persistência e cache
      hooks/
      tests/
  components/ui/      componentes visuais reutilizáveis
  services/           acesso a dados, um por entidade — telas não chamam o Supabase direto
  i18n/               dicionários pt-BR, en, es
supabase/
  migrations/         schema, RLS, funções e o catálogo de regras, versionados
  functions/          Edge Functions (Deno)
  tests/              testes pgTAP de RLS, funções e índices
site/                 site público estático, gerado a partir do app
```

## Qualidade

- **CI em todo PR**: ESLint, TypeScript, Prettier e testes do app, mais a
  checagem das Edge Functions em Deno. Quando `supabase/` muda, um workflow à
  parte sobe o Postgres e roda os testes pgTAP.
- **Testes de domínio** com o runner nativo do Node (`node --test`), sem
  bundler: status e ordenação de viagens, progresso, troca de passaporte,
  matching de requisitos, cobertura de vistos, lembretes, cooldowns de e-mail.
- **Testes de banco** com pgTAP: uma conta não lê nem altera o dado de outra,
  o acesso anônimo não lê nada, o limite de viagens é aplicado pela policy e as
  funções transacionais de passaporte se comportam como esperado.
- **Sem atalhos de tipo**: `any`, `@ts-ignore` e `@ts-nocheck` ficam de fora.

## Stack

| Camada  | Tecnologias                                             |
| ------- | ------------------------------------------------------- |
| Mobile  | React Native, Expo, Expo Router, TypeScript, Reanimated |
| Backend | Supabase — PostgreSQL, Auth, Edge Functions (Deno)      |
| E-mail  | Resend (SMTP do Supabase Auth)                          |
| Testes  | `node --test`, pgTAP                                    |
| CI      | GitHub Actions                                          |

## Status

Em desenvolvimento, ainda não publicado nas lojas. As regras de visto cobrem
hoje passaportes brasileiros; a arquitetura já suporta outros países, e a
interface avisa quando as regras de um passaporte ainda estão em preparação.

---

<details>
<summary><strong>Rodando localmente</strong></summary>

### Requisitos

- Node 22+ — os testes e o gerador do site rodam TypeScript direto no Node, sem
  passo de build
- Conta e projeto no [Supabase](https://supabase.com)
- Supabase CLI (`npx supabase`) para aplicar as migrations e publicar as Edge
  Functions
- [Deno](https://deno.com) apenas para checar as Edge Functions
  (`npm run functions:check`)

### Configuração

1. Instale as dependências:

   ```bash
   npm install
   ```

2. Copie `.env.example` para `.env` e preencha:

   ```
   EXPO_PUBLIC_SUPABASE_URL=...
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
   ```

   Só entram aqui chaves públicas (`EXPO_PUBLIC_*`). A `service_role key` e os
   client secrets do Google/Apple ficam apenas no painel do Supabase.

3. Aplique as migrations no projeto Supabase:

   ```bash
   npx supabase init          # apenas na primeira vez (cria supabase/config.toml)
   npx supabase link --project-ref <ref-do-projeto>
   npx supabase db push
   ```

4. Publique as Edge Functions:

   ```bash
   npx supabase functions deploy delete-account
   npx supabase functions deploy request-password-reset
   ```

   Sem a primeira o botão **Excluir conta** não funciona; sem a segunda, a
   recuperação de senha não filtra contas só-Google/Apple (ver seção
   "Autenticação" do [AGENTS.md](AGENTS.md)). A chave de serviço que as duas
   usam é injetada pelo runtime do Supabase e nunca chega ao aplicativo.

5. Configure o envio de e-mail em **Supabase → Authentication → Emails**:

   - **SMTP customizado**, apontando para o [Resend](https://resend.com) —
     sem isso, os e-mails de confirmação de cadastro e de recuperação de
     senha saem pelo remetente de teste do Supabase, com limites bem menores.
   - **Confirm signup** habilitado (`enable_confirmations`), para exigir a
     confirmação de e-mail antes do primeiro login por e-mail/senha.
   - Os templates "Confirm signup" e "Reset password" precisam exibir
     `{{ .Token }}` (o código de 6 dígitos) — o app usa código, não link, pelo
     comportamento do Expo Go (ver [AGENTS.md](AGENTS.md)).

6. Em **Supabase → Authentication → Providers**, habilite Google e Apple com os
   respectivos client id/secret.

7. Em **Supabase → Authentication → URL Configuration → Redirect URLs**,
   adicione:

   - `triperi://auth/callback` (development/production build)
   - `exp://**` (Expo Go — o IP/porta do dev server muda a cada máquina/rede,
     por isso o curinga; opcionalmente use a URL exata mostrada na tela de
     login em modo dev)
   - `http://localhost:8081/auth/callback` (web)

   Se a URL de retorno não estiver nessa lista, o Supabase ignora o
   `redirect_to` e manda o navegador para a **Site URL** (que por padrão é
   `http://localhost:3000`) — é exatamente o sintoma de "o login termina em
   localhost e não volta para o app". Essa lista só vale para o login por
   Google/Apple: os e-mails de confirmação e recuperação usam código, não
   link, e não passam por nenhuma dessas URLs.

   Nada precisa mudar no Google Cloud Console: o Google só enxerga o callback
   do Supabase (`https://<ref>.supabase.co/auth/v1/callback`).

8. Rode o app:

   ```bash
   npx expo start
   ```

   O login com Apple nativo exige build de desenvolvimento em iOS
   (`npx expo run:ios` ou EAS); nas demais plataformas usa-se o fluxo OAuth
   pelo navegador.

### Scripts

```bash
npm run check             # eslint + tsc + prettier + testes
npm test                  # testes unitários das regras de negócio
npm run db:start          # Postgres local para os testes de banco
npm run db:test           # testes pgTAP
npm run site              # gera o site público em site/
npm run functions:check   # checa as Edge Functions (precisa de Deno)
```

### Site público

As lojas exigem uma URL pública de política de privacidade, e a App Store exige
também uma URL de suporte. `npm run site` gera as páginas em `site/` a partir
dos mesmos arquivos de `src/features/legal/data/` que alimentam as telas do
app — não existe segunda cópia do texto.

O que vai para o ar é apenas a pasta `site/`: HTML e CSS, sem bundle do
aplicativo. Na Vercel, basta apontar o **Root Directory** para `site`, sem build
command.

> **Antes de apontar um domínio:** a identidade do responsável (razão social,
> CNPJ, e-mail, domínio e foro) ainda está preenchida com marcadores `{{...}}`.
> Substitua-os em `LEGAL_IDENTITY`, rode `npm run site` de novo e confira que
> `grep -r "{{" site/` não devolve nada. Detalhes em
> [tasks/plano-legal.md](tasks/plano-legal.md).

</details>
