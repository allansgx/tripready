/**
 * O nome da marca, como ele aparece para quem usa. Fica fora de `t()` porque
 * não se traduz: é o mesmo nos três idiomas.
 *
 * Não derivar chave de armazenamento nem `scheme` de deep link daqui — uma
 * troca de nome apagaria o dado local de todo mundo, em silêncio.
 */
export const APP_NAME = 'Triperi';
