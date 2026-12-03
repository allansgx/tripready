-- =============================================================================
-- Triperi — revisão da checklist (`apply_requirement_review`)
--
-- Cenário: A tem uma viagem futura e uma concluída; B tem a sua. A viagem
-- futura de A tem três itens do catálogo: um pendente, um verificado e um
-- manual (sem template). B tem um item pendente do catálogo.
-- =============================================================================

begin;

create extension if not exists pgtap with schema extensions;
set local search_path to extensions, public;

select plan(9);

insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'a@tripready.test'),
  ('22222222-2222-2222-2222-222222222222', 'b@tripready.test');

insert into public.trips (id, user_id, name, start_date, end_date, passport_country_code)
values
  ('7a1b0000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
   'Futura', '2030-01-10', '2030-01-20', 'BR'),
  ('7a1b0000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111',
   'Concluída', '2020-01-10', '2020-01-20', 'BR'),
  ('7a1b0000-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222222',
   'De B', '2030-03-10', '2030-03-20', 'AR');

insert into public.trip_countries (trip_id, country_code)
values
  ('7a1b0000-0000-0000-0000-000000000001', 'CN'),
  ('7a1b0000-0000-0000-0000-000000000002', 'CN'),
  ('7a1b0000-0000-0000-0000-000000000003', 'CN');

-- `template_id` precisa existir: pega um template qualquer do catálogo semeado.
create temporary table modelo as
select id from public.requirement_templates limit 1;

insert into public.trip_requirements
  (id, trip_id, country_code, title, description, priority, category, completed, template_id)
values
  ('4e900000-0000-0000-0000-000000000001', '7a1b0000-0000-0000-0000-000000000001',
   'CN', 'Pendente', 'texto antigo', 'required', 'documents', false, (select id from modelo)),
  ('4e900000-0000-0000-0000-000000000002', '7a1b0000-0000-0000-0000-000000000001',
   null, 'Verificado', null, 'required', 'documents', true, (select id from modelo)),
  ('4e900000-0000-0000-0000-000000000003', '7a1b0000-0000-0000-0000-000000000001',
   null, 'Manual', null, 'recommended', 'documents', false, null),
  ('4e900000-0000-0000-0000-000000000004', '7a1b0000-0000-0000-0000-000000000003',
   'CN', 'De B', null, 'required', 'documents', false, (select id from modelo));

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

-- Viagem concluída é o registro do que foi preparado.
select throws_ok(
  $$ select public.apply_requirement_review(
       '7a1b0000-0000-0000-0000-000000000002', '2026-09-21',
       array[]::uuid[], '[]'::jsonb, '[]'::jsonb) $$,
  'TR403', null, 'a viagem concluída recusa a revisão'
);

-- Viagem de outra pessoa é indistinguível de uma que não existe.
select throws_ok(
  $$ select public.apply_requirement_review(
       '7a1b0000-0000-0000-0000-000000000003', '2026-09-21',
       array[]::uuid[], '[]'::jsonb, '[]'::jsonb) $$,
  'TR404', null, 'A não revisa a viagem de B'
);

-- Remove o pendente e o verificado, mais o item de B: só o pendente de A sai.
select lives_ok(
  $$ select public.apply_requirement_review(
       '7a1b0000-0000-0000-0000-000000000001', '2026-09-21',
       array['4e900000-0000-0000-0000-000000000001',
             '4e900000-0000-0000-0000-000000000002',
             '4e900000-0000-0000-0000-000000000003',
             '4e900000-0000-0000-0000-000000000004']::uuid[],
       '[]'::jsonb, '[]'::jsonb) $$,
  'a revisão roda com ids de itens verificados, manuais e de outra viagem'
);

set local role postgres;

select is(
  (select count(*)::int from public.trip_requirements
   where id = '4e900000-0000-0000-0000-000000000001'),
  0, 'o item pendente do catálogo foi removido'
);

select is(
  (select count(*)::int from public.trip_requirements
   where id in ('4e900000-0000-0000-0000-000000000002',
                '4e900000-0000-0000-0000-000000000003')),
  2, 'o item verificado e o manual continuam'
);

select is(
  (select count(*)::int from public.trip_requirements
   where id = '4e900000-0000-0000-0000-000000000004'),
  1, 'o item de B não foi alcançado'
);

-- Atualização de conteúdo e insert com `trip_id` forjado.
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select lives_ok(
  $$ select public.apply_requirement_review(
       '7a1b0000-0000-0000-0000-000000000001', '2026-09-21',
       array[]::uuid[],
       '[{"id":"4e900000-0000-0000-0000-000000000002","visa_rule_id":null,"description":"texto novo","source_name":"Fonte","source_url":"https://exemplo.test"},
         {"id":"4e900000-0000-0000-0000-000000000004","visa_rule_id":null,"description":"forjado","source_name":null,"source_url":null}]'::jsonb,
       '[{"trip_id":"7a1b0000-0000-0000-0000-000000000003","country_code":"CN","title":"Novo","priority":"required","category":"documents"}]'::jsonb) $$,
  'a revisão atualiza e insere com um payload apontando para a viagem de B'
);

set local role postgres;

select is(
  (select description from public.trip_requirements
   where id = '4e900000-0000-0000-0000-000000000002'),
  'texto novo', 'o conteúdo do item da viagem foi atualizado'
);

select is(
  (select count(*)::int from public.trip_requirements
   where trip_id = '7a1b0000-0000-0000-0000-000000000003'
     and (title = 'Novo' or description = 'forjado')),
  0, 'nem o insert nem o update forjados chegaram à viagem de B'
);

select * from finish();

rollback;
