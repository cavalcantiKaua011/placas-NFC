import type { PlaquinhaItem } from '@/lib/types';

/**
 * Etapas de preparação de uma plaquinha, sempre derivadas do que está gravado no banco.
 * Criar o cadastro NÃO significa que o chip foi gravado nem que a arte foi impressa.
 */
export interface Etapa {
  id: 'identidade' | 'qr' | 'nfc' | 'preparada' | 'vinculada' | 'ativa';
  rotulo: string;
  feito: boolean;
  detalhe: string;
}

type Dados = Pick<PlaquinhaItem, 'codigo_publico' | 'status' | 'cliente_id' | 'nome_empresa' | 'nfc_gravado_em' | 'nfc_verificado' | 'lote_codigo'>;

export function etapasDaPlaquinha(p: Dados): Etapa[] {
  const nfc = Boolean(p.nfc_gravado_em);
  return [
    { id: 'identidade', rotulo: 'Identidade criada', feito: true, detalhe: p.lote_codigo ? `Código ${p.codigo_publico} · ${p.lote_codigo}` : `Código ${p.codigo_publico}` },
    { id: 'qr', rotulo: 'QR Code gerado', feito: true, detalhe: 'Gerado a partir do link permanente' },
    { id: 'nfc', rotulo: nfc ? 'NFC gravado' : 'NFC pendente de gravação', feito: nfc, detalhe: nfc ? (p.nfc_verificado ? 'Conferido por leitura' : 'Sem leitura de conferência') : 'O chip ainda não recebeu o link' },
    { id: 'preparada', rotulo: 'Plaquinha preparada', feito: nfc, detalhe: nfc ? 'QR e NFC apontam para o mesmo link' : 'Falta gravar o NFC' },
    { id: 'vinculada', rotulo: 'Vinculada a cliente', feito: Boolean(p.cliente_id), detalhe: p.nome_empresa ?? 'Sem cliente' },
    { id: 'ativa', rotulo: 'Ativa', feito: p.status === 'ativa', detalhe: p.status === 'ativa' ? 'Redirecionando para o destino' : p.status === 'desativada' ? 'Desativada' : 'Aguardando configuração' },
  ];
}
