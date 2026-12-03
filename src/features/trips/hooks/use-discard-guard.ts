import { usePreventRemove } from 'expo-router';
import { useState } from 'react';

import { showDialog } from '@/components/ui/dialog';

type DiscardTexts = { title: string; message: string; keep: string; discard: string };

/**
 * Barra a saída da tela enquanto houver o que perder — botão, gesto de descer o
 * modal ou voltar do Android — e pergunta antes. Devolve a função que desliga a
 * trava para quem sai de propósito, por exemplo depois de gravar.
 */
export function useDiscardGuard(hasUnsavedWork: boolean, texts: DiscardTexts) {
  const [discarding, setDiscarding] = useState(false);

  return usePreventRemove(hasUnsavedWork && !discarding, ({ repeat }) => {
    showDialog(texts.title, texts.message, [
      { text: texts.keep, style: 'cancel' },
      {
        text: texts.discard,
        style: 'destructive',
        onPress: () => {
          setDiscarding(true);
          repeat();
        },
      },
    ]);
  });
}
