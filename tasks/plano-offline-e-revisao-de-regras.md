# Plano — checklist offline e aviso de regra revisada

Duas features, nesta ordem. A primeira cria o cache local de viagens; a segunda
usa a lista já carregada para comparar a checklist com o catálogo.

Status: **implementado** nas issues #9 a #18. Faltam o que só um aparelho e o banco
remoto confirmam: o teste em modo avião (parte A), `db push` da migration
`20260921120000_apply_requirement_review.sql` e a execução do pgTAP (parte B).
Este documento sai da pasta quando isso fechar.

---

# Parte A — Checklist offline

## A.1 Objetivo

Quem está no aeroporto, sem rede, abre o app e vê a checklist da viagem. Marca
itens como verificados, e a marcação chega ao servidor quando a rede volta.

Entra:

- abrir o app, a lista, a checklist e o detalhe de um item sem rede;
- marcar e desmarcar item offline;
- aviso discreto de que os dados são os da última sincronização.

Não entra (pede conexão, com mensagem clara do próximo passo):

- criar, editar ou excluir viagem;
- trocar passaporte, gerenciar passaportes, excluir conta;
- qualquer escrita que não seja `completed` de um item.

Fila offline só para `completed`: é idempotente e a resolução de conflito é
trivial. Estender a fila para escritas estruturais (viagem, passaporte) exigiria
reconciliar RPCs atômicas e não vale para o MVP.

## A.2 Situação verificada

| Ponto              | Situação                                                                                                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Lista de viagens   | [trips-store.ts](src/features/trips/data/trips-store.ts) guarda `rows` só em memória. Sem rede e sem `rows`, vira `failed`. Com `rows` já na tela, a falha de recarga já é tolerada. |
| Telas de detalhe   | `trips/[id].tsx`, `trip-edit.tsx` e `item/[requirementId].tsx` buscam direto no servidor (`tripsService.getDetail`, `tripRequirementsService.getById`), ignorando o store.           |
| Marcar item        | `toggle` em `trips/[id].tsx` é otimista, mas na falha **reverte** e mostra aviso. Não distingue "sem rede" de "recusado".                                                            |
| Catálogo traduzido | [catalog-cache.ts](src/features/trips/data/catalog-cache.ts) já persiste em AsyncStorage (TTL 24h, `VERSION`). Falta o mesmo para `loadVisaRuleNotes`.                               |
| Lembretes          | Já são locais e funcionam offline.                                                                                                                                                   |
| Sessão             | `authService` responde `true` para a sessão em caso de falha de rede: o app abre offline.                                                                                            |
| Dependências       | `@react-native-async-storage/async-storage` já existe. Não há biblioteca de estado de rede.                                                                                          |

## A.3 Decisões

1. **Persistência: AsyncStorage, não SQLite.** São no máximo 10 viagens (limite
   da conta) com algumas dezenas de itens cada, bem abaixo do teto do
   AsyncStorage. Nenhuma dependência nativa nova, e o Expo Go continua
   funcionando.
2. **O store é a fonte das telas de viagem.** `trips/[id].tsx` e o detalhe do
   item leem da lista em memória; só vão à rede se a viagem não estiver lá.
   Isso também elimina buscas repetidas.
3. **Cache por usuário.** A chave leva o `userId`, e `SIGNED_OUT` apaga cache e
   fila, junto do cancelamento de lembretes que já existe.
4. **Último a escrever vence.** A marcação local é intenção explícita do
   usuário; sobrescreve o que outro aparelho tenha feito no mesmo item.
5. **Distinguir falha de rede de recusa.** Rede: entra na fila e o item fica
   como o usuário marcou. Recusa (RLS, item apagado): reverte e avisa, como hoje.
6. **Detecção de rede: `expo-network`** (compatível com o Expo Go) para soltar a
   fila na hora em que a conexão volta. Alternativa sem dependência: tentar ao
   voltar para o primeiro plano e a cada `loadTrips`. É a decisão a confirmar.

## A.4 Etapas e commits

1. **`feat(viagens): guarda a lista de viagens no aparelho`**
   - Novo `data/trips-cache.ts`: `read(userId)`, `write(userId, rows, at)`,
     `clear()`. Chave `triperi.trips.<userId>.v1`, formato com `savedAt`.
   - `trips-store`: ao primeiro `loadTrips`, publica o cache como `ready` com
     `source: 'cache'` e `savedAt`, e só então busca. Sucesso grava no cache.
   - Falha com cache: mantém `ready` e marca `offline: true`. Falha sem cache:
     `failed`, como hoje.
   - `useTrips` passa a expor `isOffline` e `lastSyncedAt`.

2. **`refactor(viagens): as telas leem a viagem do store`**
   - `trips/[id].tsx`: acha a viagem em `rows` antes de chamar `getDetail`.
   - Detalhe do item: o item sai de `rows`; conferir se `TripWithRelations` traz
     o grupo de destino, senão incluí-lo no `select` da lista.
   - Edição de viagem continua exigindo rede.

3. **`feat(checklist): marcações feitas sem rede entram numa fila`**
   - Domínio puro `domain/completion-outbox.ts`: `enqueue`, `coalesce` (uma
     entrada por item, vence a última), `remove`. Testável sob `node --test`.
   - `data/completion-outbox.ts`: persistência em AsyncStorage e `flush()`, que
     envia em ordem e para na primeira falha de rede.
   - `DataAccessError` ganha a distinção rede/recusa (hoje só há a mensagem).
   - `toggle`: erro de rede enfileira e mantém o item marcado; recusa reverte.
   - `flush()` roda ao abrir o app, ao voltar ao primeiro plano, quando a rede
     volta e antes de cada `loadTrips`, para a lista nunca sobrescrever uma
     marcação pendente. O `rows` do store incorpora a fila por cima do servidor.

4. **`feat(viagens): avisa quando os dados são os do último acesso`**
   - Faixa discreta nas telas de lista e checklist: "Sem conexão. Mostrando o
     que foi salvo em 12/03." com "Tentar de novo". Tom positivo, sem erro.
   - Contador de marcações pendentes só se houver, sem alarme.
   - Botões que exigem rede mostram o próximo passo ("Conecte-se para editar").
   - Três idiomas.

5. **`feat(checklist): guarda os textos das regras de visto para uso offline`**
   - `loadVisaRuleNotes` passa pelo mesmo padrão do `catalogCache`, por idioma.
     Sem isso o item offline cai no texto gravado em pt-BR.

6. **`fix(sessao): apaga o cache e a fila ao sair da conta`**
   - `SIGNED_OUT` chama `tripsCache.clear()` e `completionOutbox.clear()`.

## A.5 Riscos a verificar antes de começar

- **Partida a frio sem rede.** Confirmar que nada antes das viagens trava o
  app: `passports-context` distingue falha de carga de "sem passaporte", e a
  guarda do onboarding pode barrar quem está offline. Se barrar, os passaportes
  precisam do mesmo cache.
- **Tamanho.** Medir o JSON de 10 viagens cheias; o AsyncStorage do Android tem
  teto de 6 MB no total.
- **Cache velho.** `VERSION` na chave e descarte se `savedAt` passar de 30 dias,
  para a checklist antiga de uma regra revisada não ser tratada como atual.
- **Relógio do aparelho.** `savedAt` só informa, nunca decide regra.

## A.6 Testes

- Domínio da fila: coalescência, ordem, remoção, idempotência.
- `trips-cache`: leitura de formato antigo ou corrompido devolve `null`.
- `trips-store`: cache publicado antes da rede; falha mantém `ready` com
  `offline`; troca de usuário não vaza dados.
- Manual em aparelho, modo avião: abrir, marcar, fechar o app, reabrir, voltar
  a rede e conferir no servidor. Nada disso foi testado em aparelho até aqui.

---

# Parte B — Aviso de regra revisada

## B.1 Objetivo

Uma viagem futura foi montada com as regras de entrada de um dia. Se a regra
daquele destino mudar depois, a pessoa descobre dentro do app, com o que mudou e
um botão para aplicar. Hoje a checklist só se atualiza quando a viagem é editada
ou o passaporte muda.

## B.2 Situação verificada

- A checklist é **gravada** em `trip_requirements` na criação. Ela não acompanha
  o catálogo sozinha.
- [requirement-matching.ts](src/features/trips/domain/requirement-matching.ts)
  já tem `resolveTripRequirements` e `diffForPassportChange`, e o servidor tem
  `apply_requirement_diff` e `apply_trip_passport_change`.
- `needsContentUpdate` compara só `visa_rule_id`. Uma regra editada **no mesmo
  registro** (visto passou a ser exigido, mantendo o id) não é detectada.
- `visa_rules.updated_at` existe, mas o item da checklist não guarda a versão da
  regra com que foi criado. `verified_at` responde "quando foi conferida", não
  "o que mudou".
- Sem push remoto: o app só pode detectar a mudança **quando é aberto**. Não há
  aviso com o app fechado nesta etapa.

## B.3 Decisões

1. **Detectar no cliente, com o motor que já existe.** Recalcular o desejado
   (`resolveChecklist`) e comparar com o gravado. Sem Edge Function nem cron.
2. **Sem coluna nova.** O item já grava `description`, `source_name`,
   `source_url` e `visa_rule_id`, todos vindos da regra. A comparação é entre o
   que está gravado e o que o motor geraria hoje, e só vale para item de visto:
   texto de template e título, que dependem de idioma, ficam de fora. O banco
   ganha só a função `apply_requirement_review`, atômica e `security invoker`.
3. **Nunca aplicar sozinho.** A revisão é oferecida, com o resumo. Item já
   verificado pelo usuário nunca é desmarcado em silêncio: se a regra o afeta, o
   resumo diz isso e a pessoa decide.
4. **Só viagens futuras e em andamento.** Concluída é registro do que foi
   preparado e não é revisada, igual à regra de troca de passaporte.
5. **Reaproveitar `describePassportChange`** para o resumo em números, e a frase
   continua sendo da tela, com `t()`.

## B.4 Etapas e commits

1. **`feat(banco): aplica a revisão da checklist numa transação só`**
   - Migration com `apply_requirement_review` (remover, atualizar, inserir),
     que nunca remove item verificado e recusa viagem concluída.
   - Teste pgTAP, tipo em `src/types/database.ts` e `applyRuleReview` no serviço.

2. **`feat(viagens): detecta quando a regra de um destino mudou`**
   - Domínio puro `detectRuleDrift(current, desired)`: devolve um `kind`
     (`new`, `changed`, `removed`) por item, e nenhum texto.
   - `data/rule-review.ts`: monta a entrada, chama `resolveChecklist`, compara.
   - Execução: no `loadTrips` bem-sucedido, para viagens futuras e em andamento,
     com no máximo uma checagem por viagem e por sessão, sem bloquear a lista.
   - Resultado fica no store: `reviewByTripId`.

3. **`feat(viagens): mostra o que mudou e aplica a revisão`**
   - Faixa no card da lista e no topo da checklist: "As regras de entrada de
     {país} foram atualizadas. Ver o que mudou."
   - Folha de confirmação com contagens e, se houver item verificado afetado, a
     frase explícita. "Aplicar" chama `apply_requirement_diff`, depois
     `markTripsStale()`.
   - Sem rede, a faixa não aparece e a ação fica desabilitada.
   - Três idiomas.

4. **`feat(lembretes): inclui a revisão pendente no lembrete da véspera`** (opcional)
   - O D-1 já existe; uma revisão pendente vira motivo para ele chegar com o
     texto de revisão. Só se couber sem criar notificação nova.

## B.5 Riscos

- **Falso alarme.** Comparar só o que é fato (`visa_rule_id`, fonte e texto da regra,
  tipo de resultado), nunca título ou descrição, para trocar o idioma não gerar
  aviso (regra já registrada no AGENTS.md).
- **Aviso sem o que citar.** Só aparece quando há diferença real a mostrar.
- **Custo.** A checagem usa as mesmas consultas de catálogo da criação; medir
  com 10 viagens e limitar a uma por viagem e por sessão.
- **Dependência da parte A.** Com o cache de viagens, a faixa também aparece na
  abertura offline, mas a aplicação exige rede.

## B.6 Testes

- Domínio: drift para cada `kind`, concluída ignorada, item verificado
  preservado, troca de idioma não gera drift.
- pgTAP: colunas e funções novas, RLS inalterada.
- Manual: editar uma regra no banco de desenvolvimento e conferir a faixa, o
  resumo e a aplicação.

---

## Ordem de entrega

A.1–A.6 em um PR, B em outro. Cada etapa fecha com `npm run check` e, na parte A,
com teste em aparelho em modo avião.

## Perguntas em aberto

1. `expo-network` (soltar a fila na hora) ou só no primeiro plano (sem dependência)?
2. A faixa de regra revisada também no Início, ou só na lista e na checklist?
3. O D-1 deve citar a revisão pendente (B.4, etapa 4)?
