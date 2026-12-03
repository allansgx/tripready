-- =============================================================================
-- Triperi — revisão da checklist quando a regra de entrada muda
--
-- A checklist é gravada na criação da viagem e não acompanha o catálogo. Quando
-- a regra de um destino muda, o app recalcula o que a viagem teria hoje, mostra
-- a diferença e, só com a confirmação da pessoa, chama esta função.
--
-- Remover, atualizar e inserir só fazem sentido juntos: pelo PostgREST cada
-- chamada é a sua própria transação, e uma falha no meio deixaria a checklist
-- metade antiga, metade nova. A decisão do que entra em cada balde continua em
-- TypeScript (`detectRuleDrift`); a função só aplica uma decisão já tomada.
--
-- `security invoker`: as escritas passam pelas policies, e o `trip_id` repetido
-- em cada comando é a segunda camada — um payload forjado não alcança a viagem
-- de outra pessoa nem outra viagem da mesma pessoa.
--
-- Duas proteções que não dependem do cliente:
--   - item já verificado (`completed`) nunca é removido aqui;
--   - item superado pela troca de passaporte não é atualizado.
--
-- `p_today` vem do cliente pelo mesmo motivo de `apply_trip_passport_change`:
-- `current_date` é UTC, e o app trabalha com a data local do aparelho.
--
-- Códigos de erro, para o cliente traduzir:
--   TR404  viagem não encontrada (ou de outra pessoa — o RLS não distingue)
--   TR403  viagem concluída, que é o registro do que foi preparado
-- =============================================================================

create or replace function public.apply_requirement_review(
  p_trip_id uuid,
  p_today date,
  p_remove_ids uuid[],
  p_updates jsonb,
  p_inserts jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_end_date date;
begin
  select t.end_date
    into v_end_date
  from public.trips t
  where t.id = p_trip_id
  for update;

  if not found then
    raise exception 'viagem inacessível' using errcode = 'TR404';
  end if;

  if v_end_date is not null and v_end_date < p_today then
    raise exception 'viagem concluída' using errcode = 'TR403';
  end if;

  -- Remover antes de inserir mantém o índice único coerente.
  delete from public.trip_requirements
  where trip_id = p_trip_id
    and id = any(coalesce(p_remove_ids, array[]::uuid[]))
    and completed = false
    and template_id is not null;

  -- Sem `title`: ele vem do mesmo template e só mudaria pelo idioma em que o
  -- nome do país foi resolvido.
  update public.trip_requirements r
  set visa_rule_id = (item->>'visa_rule_id')::uuid,
      description = item->>'description',
      source_name = item->>'source_name',
      source_url = item->>'source_url'
  from jsonb_array_elements(coalesce(p_updates, '[]'::jsonb)) as item
  where r.id = (item->>'id')::uuid
    and r.trip_id = p_trip_id
    and r.superseded_at is null;

  -- `trip_id` sai do parâmetro, nunca do payload.
  insert into public.trip_requirements (
    trip_id, template_id, group_id, visa_rule_id, country_code, title,
    description, priority, category, source_name, source_url
  )
  select
    p_trip_id,
    (item->>'template_id')::uuid,
    (item->>'group_id')::uuid,
    (item->>'visa_rule_id')::uuid,
    item->>'country_code',
    item->>'title',
    item->>'description',
    (item->>'priority')::public.requirement_priority,
    (item->>'category')::public.requirement_category,
    item->>'source_name',
    item->>'source_url'
  from jsonb_array_elements(coalesce(p_inserts, '[]'::jsonb)) as item
  on conflict do nothing;
end;
$$;

comment on function public.apply_requirement_review(uuid, date, uuid[], jsonb, jsonb) is
  'Aplica a revisão da checklist de uma viagem (remover, atualizar e inserir) '
  'em uma única transação. Recusa viagem concluída e nunca remove item já '
  'verificado. As linhas passam pelas policies, como qualquer escrita do app.';

revoke execute on function public.apply_requirement_review(uuid, date, uuid[], jsonb, jsonb)
  from public, anon;
grant execute on function public.apply_requirement_review(uuid, date, uuid[], jsonb, jsonb)
  to authenticated;
