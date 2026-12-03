import assert from 'node:assert/strict';
import test from 'node:test';

import type { ResolvedRequirement } from '../domain/requirement-matching.ts';
import { detectRuleDrift, type ReviewableRequirement } from '../domain/rule-review.ts';

function stored(overrides: Partial<ReviewableRequirement> = {}): ReviewableRequirement {
  return {
    id: 'r1',
    template_id: 't1',
    group_id: null,
    country_code: 'CN',
    completed: false,
    visa_rule_id: 'v1',
    superseded_at: null,
    description: 'texto',
    source_name: 'Embaixada',
    source_url: 'https://exemplo.test/a',
    ...overrides,
  };
}

function wanted(overrides: Partial<ResolvedRequirement> = {}): ResolvedRequirement {
  return {
    trip_id: 'trip',
    template_id: 't1',
    group_id: null,
    country_code: 'CN',
    visa_rule_id: 'v1',
    title: 'Visto para China',
    description: 'texto',
    priority: 'required',
    category: 'documents',
    source_name: 'Embaixada',
    source_url: 'https://exemplo.test/a',
    ...overrides,
  };
}

test('checklist igual à de hoje não gera revisão', () => {
  assert.equal(detectRuleDrift([stored()], [wanted()]), null);
});

test('item novo no catálogo entra, citando o destino', () => {
  const review = detectRuleDrift([stored()], [wanted(), wanted({ template_id: 't2' })]);
  assert.equal(review?.toInsert.length, 1);
  assert.deepEqual(review?.countryCodes, ['CN']);
});

test('item pendente que deixou de valer sai', () => {
  const review = detectRuleDrift([stored()], []);
  assert.deepEqual(review?.toRemoveIds, ['r1']);
  assert.equal(review?.verifiedAffected, 0);
});

test('item verificado que deixou de valer fica e entra na contagem a conferir', () => {
  const review = detectRuleDrift(
    [stored({ completed: true }), stored({ id: 'r2', template_id: 't2' })],
    [wanted({ template_id: 't3' })],
  );
  assert.deepEqual(review?.toRemoveIds, ['r2']);
  assert.equal(review?.verifiedAffected, 1);
});

test('fonte ou texto da regra alterados atualizam o item', () => {
  const review = detectRuleDrift([stored()], [wanted({ source_url: 'https://exemplo.test/b' })]);
  assert.equal(review?.toUpdate.length, 1);
  assert.equal(review?.toUpdate[0]?.source_url, 'https://exemplo.test/b');
});

test('item verificado com regra alterada é atualizado e conta para conferir de novo', () => {
  const review = detectRuleDrift([stored({ completed: true })], [wanted({ description: 'novo' })]);
  assert.equal(review?.toUpdate.length, 1);
  assert.equal(review?.verifiedAffected, 1);
});

test('texto de item sem regra de visto não gera revisão', () => {
  const review = detectRuleDrift(
    [stored({ visa_rule_id: null })],
    [wanted({ visa_rule_id: null, description: 'copy nova' })],
  );
  assert.equal(review, null);
});

test('item manual e item superado são ignorados', () => {
  const current = [
    stored({ id: 'm', template_id: null }),
    stored({ id: 's', superseded_at: '2026-01-01' }),
  ];
  assert.deepEqual(detectRuleDrift(current, [wanted()])?.toInsert.length, 1);
  assert.deepEqual(detectRuleDrift(current, [wanted()])?.toRemoveIds, []);
});
