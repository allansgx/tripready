# Renomear a marca — de TripReady para Triperi

Levantamento feito em 23/09/2026. O nome escolhido é **Triperi**.

## Estado

Passos 1 a 5 **aplicados** em 23/09/2026: 156 substituições em 18 arquivos,
mais a constante nova e a regeração do site.

Passo 6 **aplicado** em 24/09/2026: `app.json` (`name`, `slug`, `scheme`,
`bundleIdentifier`, `package`), `auth-redirect.ts`, `package.json`,
`package-lock.json` e `README.md`. A allow list do Supabase já tinha
`triperi://auth/callback`, os templates de e-mail já foram trocados e a
consulta sobre o prefixo `TRIP-` foi feita.

**Em aberto — tudo fora do repositório, e tudo antes do primeiro build:**

- **Projeto EAS**: renomear o slug no expo.dev para `triperi`. Com o `slug`
  novo no `app.json` e o projeto ainda como `tripready`, qualquer comando
  `eas` falha por divergência.
- **Sign in with Apple**: o App ID no portal da Apple e o Client ID do
  provedor Apple no Supabase precisam ser `com.triperi.app`. Sem isso o login
  com Apple quebra no build assinado — no Expo Go nada muda.
- Telas de consentimento do Google e da Apple, nome do projeto no painel do
  Supabase (seção 8).
- Domínio e remetente do Resend seguem em `tasks/plano-email-resend.md`.

São **377 ocorrências em cerca de 75 arquivos** — 351 de `TripReady` e 26 de
`tripready`. Não são 377 vezes a mesma tarefa: três dessas categorias mudam o
comportamento do aplicativo e as outras três são só texto.

## O momento é agora

O aplicativo não está publicado, `LEGAL_IDENTITY` ainda está com os
placeholders (`{{RAZAO_SOCIAL}}`, `{{DOMINIO}}`) e as lojas não têm nada com
esse nome. Depois da publicação entram deep links já instalados nos aparelhos,
fichas de loja e a marca registrada — e aí cada item abaixo custa dez vezes
mais. Se a troca vai acontecer, é antes do lançamento.

## 1. Identificadores — mudam comportamento, não aparência

| Onde                                                   | Valor atual           | Consequência                      |
| ------------------------------------------------------ | --------------------- | --------------------------------- |
| `app.json` → `scheme`                                  | `tripready`           | Deep link do OAuth                |
| `src/features/auth/auth-redirect.ts:17`                | `scheme: 'tripready'` | Precisa casar com o de cima       |
| `app.json` → `ios.bundleIdentifier`, `android.package` | `com.tripready.app`   | Identidade do app nas lojas       |
| `app.json` → `name`, `slug`                            | `tripready`           | `slug` está ligado ao projeto EAS |
| `package.json:2` → `name`                              | `tripready`           | Só local, sem efeito externo      |
| `supabase/config.toml:5` → `project_id`                | `tripready`           | Identificador local do CLI        |

Os três primeiros andam juntos ou o login quebra: `app.json`, `auth-redirect.ts`
e a allow list de **Redirect URLs no painel do Supabase** precisam da mesma
string. No Expo Go isso não aparece — o `expo-linking` ignora o `scheme` custom
e monta o retorno a partir do host do dev server, como o comentário do próprio
`auth-redirect.ts` explica. O erro só apareceria em build nativo.

Por isso, e pela regra de não aplicar configuração que só produz efeito em
build: **as linhas de `app.json` ficam para quando houver decisão de build**,
anotadas aqui e não aplicadas por iniciativa própria.

`supabase/.temp/linked-project.json` é estado local do CLI, regenerado sozinho.
Não editar. O `ref` do projeto remoto (`bojskwfmabwtqlcylhfi`) não muda com o
nome; o que muda é o rótulo no painel.

## 2. Chaves de armazenamento local — mudar apaga dado, em silêncio

| Arquivo                                                    | Chave                                    |
| ---------------------------------------------------------- | ---------------------------------------- |
| `src/i18n/storage.ts:5`                                    | `tripready.locale`                       |
| `src/features/trips/data/catalog-cache.ts:12`              | `tripready.catalog.${locale}.${VERSION}` |
| `src/features/notifications/data/reminder-permission.ts:5` | `tripready:reminders-asked`              |
| `src/features/auth/recovery-cooldown.ts:3`                 | `tripready:recovery-last-sent`           |
| `src/features/auth/signup-code-cooldown.ts:3`              | `tripready:signup-code-last-sent`        |

Renomear uma dessas chaves não migra nada: o valor antigo continua no aparelho
sob a chave velha e o aplicativo passa a ler uma chave vazia. Na prática, o
idioma escolhido volta a seguir o aparelho, o aviso de lembretes é perguntado de
novo e os cooldowns de reenvio zeram — este último sem risco real, porque quem
decide o limite é o GoTrue, e o cliente só espelha.

**Recomendação: não renomear.** Elas são namespace interno, ninguém as lê, e a
troca só compra risco. Hoje o custo seria pequeno (só os aparelhos de
desenvolvimento têm dado), mas o hábito é o que importa depois.

Se ainda assim forem renomeadas, cada uma precisa de leitura da chave antiga com
gravação na nova antes de a antiga ser abandonada.

## 3. A constante de marca — o que ela deve e o que ela não deve cobrir

A ideia de centralizar o nome numa variável está certa, mas **só para exibição**.

Criar `src/constants/app-name.ts`:

```ts
/** O nome da marca, como ele aparece para quem usa. */
export const APP_NAME = 'NOVONOME';
```

E usar nos dois únicos pontos onde o nome é exibido solto:

- `src/app/(auth)/login.tsx:41` — hoje `<Text style={styles.title}>TripReady</Text>`
- `src/constants/app-version.ts:11` — hoje `` `TripReady · v${appVersion}` ``

**Onde a constante não deve chegar, e por quê:**

- **Nas chaves de armazenamento.** Se a chave for derivada de `APP_NAME`, a
  próxima troca de nome apaga o dado local de todo mundo sem um erro sequer.
  Chave de storage é namespace, não marca — fica literal.
- **Em `app.json` e `config.toml`.** São JSON e TOML, não leem constante de
  TypeScript. A sincronia com `auth-redirect.ts` continua sendo manual.
- **No texto corrido dos documentos legais.** Ver a seção 5.

## 4. Texto de interface com a marca embutida

Seis strings, duas por idioma, em `src/i18n/messages/{pt-BR,en,es}.ts`:

- `auth.emailLogin.subtitle` — "Use o e-mail e a senha da sua conta TripReady."
- o aviso de comissão de afiliado (perto da linha 476–484 em cada dicionário)

Aqui a substituição é direta no dicionário, nos três idiomas. Interpolar o nome
via `t()` seria possível, mas ver a ressalva de gramática abaixo.

## 5. Documentos legais — 114 ocorrências, e uma armadilha de gramática

`src/features/legal/data/{pt-BR,en,es}.ts`, 38 ocorrências em cada.

A tentação é trocar tudo por um `{{app}}` interpolado. **Não fazer isso.** Em
português o nome vem colado a artigo e contração — "**o** TripReady", "**do**
TripReady", "**pelo** TripReady", "a marca TripReady". Se o nome novo for
feminino ou começar com vogal, a interpolação entrega concordância errada em
dezenas de frases de um documento jurídico, e ninguém revisa 114 ocorrências
procurando artigo trocado.

O certo é substituição literal, seguida de leitura dos três arquivos inteiros
conferindo artigo e contração. É trabalho de uma vez só; a interpolação seria
uma dívida permanente.

## 6. Site legal estático — gerado, não editado

`scripts/build-legal-site.mjs` tem 18 ocorrências e é a **fonte**. Os 150
espalhados por `site/**/*.html` são saída de `npm run site`.

Trocar só no script e rodar `npm run site`. Editar o HTML à mão faz o próximo
build desfazer tudo.

## 7. Comentários e documentação

- `README.md` (2), `AGENTS.md` (2), `tasks/*.md` (14) — trocar.
- `supabase/functions/*/index.ts` (2) — cabeçalho, trocar.
- `supabase/tests/*.sql` (12) — comentário, trocar.
- **`supabase/migrations/*.sql` (41 ocorrências em 39 arquivos) — NÃO trocar.**
  Migration é imutável a partir do momento em que existe, mesmo quando a
  alteração é só um comentário de cabeçalho. Elas são o registro histórico do
  que foi aplicado e ficam com o nome antigo para sempre. Isso é correto, não é
  pendência.

## 8. Fora do repositório

Nada disso está em arquivo nenhum e é o que mais costuma ser esquecido:

1. **Painel do Supabase → Authentication → URL Configuration**: acrescentar
   `NOVONOME://auth/callback` à allow list antes de qualquer build nativo.
2. **Painel do Supabase → templates de e-mail**: confirmação de cadastro e
   recuperação de senha dizem "TripReady" no corpo. Por decisão registrada em
   `AGENTS.md`, o texto de e-mail mora no painel e não no dicionário — então a
   troca é manual, e só em pt-BR, que é o único idioma dos e-mails hoje.
3. **Nome do projeto no painel do Supabase** (cosmético; o `ref` não muda).
4. **Projeto EAS** (`projectId 41c6bd0b-49a4-46b6-97e9-bebf3907fe2c`, owner
   `allansg`) — o `slug` novo precisa bater com o projeto.
5. **Telas de consentimento do Google e da Apple** — é o nome que aparece para
   quem escolhe entrar por eles.
6. **Resend** — domínio e nome do remetente.
7. **Domínio em `LEGAL_IDENTITY.website`** — ainda é `{{DOMINIO}}`, então não há
   o que trocar, mas a escolha do domínio depende do nome.

## Ordem

1. ✅ Criar `src/constants/app-name.ts` e ligar os dois pontos de exibição.
2. ✅ Substituir nos dicionários de `i18n` (6) e nos legais (114). A revisão de
   artigo e contração no pt-BR não precisou de ajuste: `Triperi` é masculino e
   começa com consoante, como `TripReady`, então os 24 usos com artigo
   ("o Triperi", "do Triperi", "pelo Triperi", "no Triperi") seguem corretos.
3. ✅ Trocar em `scripts/build-legal-site.mjs` (18) e rodar `npm run site` — as
   150 ocorrências em `site/` saíram com a regeração.
4. ✅ Trocar em `README.md` (1 de 2), `AGENTS.md` (2), `tasks/` (9), funções (2)
   e cabeçalhos dos testes SQL (4).
5. ✅ Validar. `npm check` não serve de porteiro aqui: ele já falhava antes desta
   mudança, por Prettier, em 19 arquivos que ela não toca. Rodados em separado e
   todos passando: `expo lint`, `tsc --noEmit`, 251 testes e `prettier --check`
   nos arquivos alterados.
6. ✅ `app.json`, `auth-redirect.ts` e a allow list do Supabase, na mesma
   passada (24/09/2026). Falta o lado de fora: projeto EAS e App ID da Apple.
7. 🚫 Não tocar: chaves de armazenamento, migrations,
   `.temp/linked-project.json`.

Nenhum passo quebra o Expo Go, que ignora `scheme`, `bundleIdentifier` e
`package`. O risco do passo 6 é o login no build, e depende dos itens em aberto.

## O que sobrou de `tripready` no repositório, de propósito

Auditoria depois da troca — nenhuma destas é pendência:

| Onde                                  | Quantas | Por quê                                                        |
| ------------------------------------- | ------- | -------------------------------------------------------------- |
| `supabase/migrations/*.sql`           | 41      | Migration é imutável; é registro histórico                     |
| Este documento                        | —       | Descreve a troca, precisa do nome antigo                       |
| Chaves de `AsyncStorage`              | 5       | Namespace interno, não marca                                   |
| `@tripready.test` nos testes SQL      | 8       | Domínio descartável de fixture                                 |
| `supabase/config.toml` → `project_id` | 1       | Nome local dos contêineres do CLI; trocar recria o banco local |
| `tasks/plano-notificacoes.md`         | 1       | Chave `tripready:reminders-asked`                              |
| `.temp/linked-project.json`           | 1       | Estado do CLI, regenerado sozinho                              |
