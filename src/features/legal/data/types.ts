/** Trechos entre `**` saem em negrito. */
export type LegalBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'subheading'; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; items: readonly string[] };

export type LegalDocument = {
  title: string;
  version: string;
  effectiveDate: string;
  blocks: readonly LegalBlock[];
};

/**
 * Documento traduzido. `sourceVersion` é a versão do pt-BR usada na tradução: o teste
 * `legal-version.test.ts` falha quando diverge, para mudança no pt-BR não passar muda.
 */
export type TranslatedLegalDocument = LegalDocument & { sourceVersion: string };
