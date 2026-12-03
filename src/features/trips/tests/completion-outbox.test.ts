import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyPendingCompletions,
  enqueueCompletion,
  removeCompletion,
  type PendingCompletion,
} from '../domain/completion-outbox.ts';

const a = (completed: boolean, at: number): PendingCompletion => ({
  requirementId: 'a',
  completed,
  at,
});

test('a última marcação do mesmo item substitui a anterior', () => {
  const queue = enqueueCompletion(enqueueCompletion([], a(true, 1)), a(false, 2));
  assert.deepEqual(queue, [a(false, 2)]);
});

test('itens diferentes ficam na ordem em que foram marcados', () => {
  const b: PendingCompletion = { requirementId: 'b', completed: true, at: 2 };
  const queue = enqueueCompletion(enqueueCompletion([], a(true, 1)), b);
  assert.deepEqual(queue, [a(true, 1), b]);
});

test('remover a entrada enviada preserva a marcação nova do mesmo item', () => {
  const queue = enqueueCompletion([a(true, 1)], a(false, 2));
  assert.deepEqual(removeCompletion(queue, a(true, 1)), [a(false, 2)]);
  assert.deepEqual(removeCompletion(queue, a(false, 2)), []);
});

test('a fila vence o servidor, e o que já confere não é copiado', () => {
  const items = [
    { id: 'a', completed: false },
    { id: 'b', completed: true },
    { id: 'c', completed: false },
  ];
  const queue: PendingCompletion[] = [a(true, 1), { requirementId: 'b', completed: true, at: 2 }];

  const result = applyPendingCompletions(items, queue);

  assert.deepEqual(result, [
    { id: 'a', completed: true },
    { id: 'b', completed: true },
    { id: 'c', completed: false },
  ]);
  assert.equal(result[1], items[1]);
});
