export type Status = 'aguardando' | 'ativa' | 'desativada';
export const STATUS_LIST: Status[] = ['aguardando', 'ativa', 'desativada'];

export type DestinoTipo = 'google_reviews' | 'instagram' | 'whatsapp' | 'cardapio' | 'site' | 'personalizado';

export interface PlaquinhaItem {
  id: string;
  codigo: string; // etiqueta interna (NFC-0001)
  codigo_publico: string; // usado no QR/NFC (/r/CODIGO)
  status: Status;
  data_venda: string | null;
  valor_venda: number | null;
  total_leituras: number;
  ultimo_acesso: string | null;
  data_criacao: string;
  cliente_id: string | null;
  nome_empresa: string | null;
  responsavel: string | null;
  whatsapp: string | null;
  destino_tipo: DestinoTipo | null;
  destino_url: string | null;
  /** Lote de produção (null = plaquinha anterior aos lotes ou criada avulsa). */
  lote_id: string | null;
  lote_codigo: string | null;
  /** Modelo de arte com que a unidade foi/será impressa. */
  arte: string | null;
  /** Gravação do chip NFC: null = pendente. */
  nfc_gravado_em: string | null;
  nfc_metodo: NfcMetodo | null;
  /** true = a URL foi lida de volta do chip depois de gravar. */
  nfc_verificado: boolean;
}

export type NfcMetodo = 'web_nfc' | 'app_externo' | 'fornecedor';
export const NFC_METODOS: NfcMetodo[] = ['web_nfc', 'app_externo', 'fornecedor'];

export type LoteStatus = 'gerado' | 'exportado' | 'enviado' | 'recebido' | 'cancelado';
export const LOTE_STATUS_LIST: LoteStatus[] = ['gerado', 'exportado', 'enviado', 'recebido', 'cancelado'];

export interface ItemDistribuicao {
  arte: string;
  quantidade: number;
}

export interface Lote {
  id: string;
  codigo: string;
  quantidade: number;
  distribuicao: ItemDistribuicao[];
  formato_cm: number;
  status: LoteStatus;
  observacoes: string | null;
  criado_em: string;
  unidades: number;
  codigos_distintos: number;
  nfc_gravadas: number;
  vinculadas: number;
  ativas: number;
  exportacoes: number;
  ultima_exportacao: string | null;
}

export interface Exportacao {
  id: string;
  arquivo_nome: string;
  sha256: string;
  unidades: number;
  paginas: number;
  layout: string;
  cartao_cm: number;
  aprovado: boolean;
  criado_em: string;
}

export interface PlaquinhaDetalhe extends PlaquinhaItem {
  destino_valor: string | null;
}

export interface Cliente {
  id: string;
  nome_empresa: string;
  responsavel: string | null;
  whatsapp: string | null;
  observacoes: string | null;
  data_criacao: string;
  total_plaquinhas: number;
}

export interface ClienteDados {
  nome_empresa: string;
  responsavel: string | null;
  whatsapp: string | null;
  observacoes: string | null;
}

export interface Acesso {
  id: string;
  data_hora: string;
  dispositivo: string | null;
  plaque_id: string;
  codigo: string;
  codigo_publico: string;
  nome_empresa: string | null;
}

export interface Evento {
  id: string;
  tipo: 'criada' | 'cliente' | 'destino' | 'status' | 'venda' | 'nfc';
  descricao: string;
  criado_em: string;
}

export interface Stats {
  total: number;
  ativas: number;
  aguardando: number;
  desativadas: number;
  leituras: number;
}

export interface ActionState {
  ok?: boolean;
  error?: string;
  message?: string;
}

/** Comércio encontrado na busca do Google. */
export interface Lugar {
  placeId: string;
  nome: string;
  endereco: string;
}
