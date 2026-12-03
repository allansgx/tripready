/**
 * Identidade do responsável, igual nos três idiomas: o foro continua brasileiro em inglês e
 * espanhol. Valores entre chaves duplas ainda não foram definidos e não podem ir para a loja.
 */
export const LEGAL_IDENTITY = {
  companyName: '{{RAZAO_SOCIAL}}',
  cnpj: '{{CNPJ}}',
  contactEmail: '{{EMAIL_CONTATO}}',
  website: '{{DOMINIO}}',
  jurisdiction: '{{FORO}}',
  effectiveDate: '{{DATA_VIGENCIA}}',
} as const;
