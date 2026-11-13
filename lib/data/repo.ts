import type {
  Acesso, Cliente, ClienteDados, DestinoTipo, Evento, Exportacao, ItemDistribuicao, Lote, LoteStatus, NfcMetodo,
  PlaquinhaDetalhe, PlaquinhaItem, Stats, Status,
} from '@/lib/types';

export interface FiltroPlaquinhas {
  busca?: string;
  status?: Status | '';
  pagina: number;
  porPagina: number;
}

export interface FiltroAcessos {
  de?: string; // YYYY-MM-DD (fuso São Paulo)
  ate?: string;
  codigo?: string;
  pagina: number;
  porPagina: number;
}

export interface DestinoDados {
  tipo: DestinoTipo;
  valor: string;
  url: string;
}

export interface NovoLote {
  quantidade: number;
  distribuicao: ItemDistribuicao[];
  /** Chave de idempotência: o mesmo pedido repetido devolve o mesmo lote. */
  chave: string;
  siteUrl: string;
  formatoCm: number;
  observacoes: string | null;
}

export interface NovaExportacao {
  arquivo_nome: string;
  sha256: string;
  unidades: number;
  paginas: number;
  layout: string;
  cartao_cm: number;
  aprovado: boolean;
}

export interface Configuracao {
  /** Cliente existente, ou null para criar `novoCliente`. */
  clienteId: string | null;
  novoCliente: ClienteDados | null;
  destino: DestinoDados;
}

/** Operações de dados do painel. Implementadas pelo Supabase (real) e em memória (demonstração). */
export interface Repo {
  readonly modo: 'supabase' | 'demo';
  stats(): Promise<Stats>;
  contagemPorStatus(): Promise<Record<Status, number>>;
  leiturasPorDia(dias: number): Promise<{ dia: string; total: number }[]>;

  listarPlaquinhas(f: FiltroPlaquinhas): Promise<{ itens: PlaquinhaItem[]; total: number }>;
  obterPlaquinha(id: string): Promise<PlaquinhaDetalhe | null>;
  /** Várias plaquinhas por id (ordem: etiqueta interna). Ids inexistentes são ignorados. */
  obterPorIds(ids: string[]): Promise<PlaquinhaItem[]>;
  buscarPorCodigo(codigo: string): Promise<PlaquinhaDetalhe | null>;
  criarPlaquinhas(quantidade: number, siteUrl: string): Promise<PlaquinhaItem[]>;
  importarCodigos(codigos: string[], siteUrl: string): Promise<{ criadas: string[]; existentes: string[] }>;
  vincularCliente(id: string, clienteId: string | null): Promise<void>;
  salvarVenda(id: string, dados: { data_venda: string | null; valor_venda: number | null }): Promise<void>;
  salvarDestino(id: string, destino: DestinoDados): Promise<void>;
  alterarStatus(id: string, status: Status): Promise<void>;
  /** Cliente + destino + ativação numa única operação: ou grava tudo, ou não grava nada. */
  configurar(id: string, c: Configuracao): Promise<{ clienteId: string }>;
  /** Registra (ou desfaz, com metodo = null) a gravação do chip NFC. */
  registrarNfc(id: string, metodo: NfcMetodo | null, verificado: boolean): Promise<void>;

  /** Cria o lote e todas as suas unidades de uma vez (transacional e idempotente pela chave). */
  criarLote(d: NovoLote): Promise<Lote>;
  listarLotes(): Promise<Lote[]>;
  obterLote(id: string): Promise<Lote | null>;
  /** Todas as unidades do lote, na ordem de criação. */
  plaquinhasDoLote(id: string): Promise<PlaquinhaItem[]>;
  alterarStatusLote(id: string, status: LoteStatus): Promise<void>;
  registrarExportacao(loteId: string, e: NovaExportacao): Promise<void>;
  listarExportacoes(loteId: string): Promise<Exportacao[]>;
  /** Marca como gravadas as unidades do lote ainda pendentes. Devolve quantas mudaram. */
  registrarNfcLote(loteId: string, metodo: NfcMetodo): Promise<number>;
  excluirPlaquinha(id: string): Promise<void>;
  listarEventos(id: string): Promise<Evento[]>;
  ultimasLeituras(limite: number): Promise<Acesso[]>;

  listarClientes(busca?: string): Promise<Cliente[]>;
  obterCliente(id: string): Promise<Cliente | null>;
  plaquinhasDoCliente(id: string): Promise<PlaquinhaItem[]>;
  criarCliente(dados: ClienteDados): Promise<Cliente>;
  atualizarCliente(id: string, dados: ClienteDados): Promise<void>;
  excluirCliente(id: string): Promise<void>;
  clienteDuplicado(dados: ClienteDados, ignorarId?: string): Promise<Cliente | null>;

  listarAcessos(f: FiltroAcessos): Promise<{ itens: Acesso[]; total: number }>;
}

/** Erro com mensagem que pode ser exibida ao usuário. */
export class ErroDeNegocio extends Error {}
