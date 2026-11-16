/**
 * Constantes e cálculo do plano de produção. Sem dependências pesadas:
 * pode ser usado no navegador (prévia na tela) e no servidor.
 *
 * REGRA CENTRAL: o plano é feito em UNIDADES. Cada unidade é uma plaquinha
 * física com seu próprio código. Uma arte nunca "multiplica" uma plaquinha.
 */

export const ARTES = [
  { id: 'google_azul', nome: 'Google azul' },
  { id: 'google_preto', nome: 'Google preto' },
  { id: 'instagram_colorido', nome: 'Instagram colorido' },
  { id: 'instagram_preto', nome: 'Instagram preto' },
  { id: 'whatsapp_verde', nome: 'WhatsApp verde' },
  { id: 'whatsapp_preto', nome: 'WhatsApp preto' },
] as const;

export type ArteId = (typeof ARTES)[number]['id'];
export const ARTE_IDS: ArteId[] = ARTES.map((a) => a.id);

export function isArteId(v: unknown): v is ArteId {
  return typeof v === 'string' && (ARTE_IDS as string[]).includes(v);
}

export function nomeDaArte(id: string | null | undefined): string {
  return ARTES.find((a) => a.id === id)?.nome ?? (id || '—');
}

/**
 * Padrão físico que a operação quer imprimir. Se um dia MEDIDAS.cartaoCm for
 * diferente deste valor, nenhum arquivo sai como "aprovado para impressão".
 */
export const FORMATO_ALVO_CM = 10;

/**
 * Modelo de arte carregado em modelo.generated.ts: arte HD 10 × 10 cm de 16/11/2026
 * (imagens 1200 dpi com cantos arredondados de 6 mm, cantoneiras do QR em vetor).
 * Origem das artes: impressao/v2-HD-10x10/_gerador (fora deste repositório).
 */
export const LAYOUT = {
  id: 'v2-10cm',
  descricao: 'Arte HD 10 × 10 cm',
  origem: 'assets/pptx/referencia-producao.pptx',
} as const;

/** Medidas físicas de produção (cm) do modelo carregado. */
export const MEDIDAS = {
  cartaoCm: 10,
  qrCm: 3, // módulos do QR: 3 × 3 cm (sem margem dentro da imagem; a arte é branca em volta)
  colunas: 4,
  linhas: 2,
  espacoHorizontalCm: 1.5,
  espacoVerticalCm: 1.5,
} as const;

export const POR_SLIDE = MEDIDAS.colunas * MEDIDAS.linhas;

/** O modelo carregado está no padrão físico que a operação quer imprimir? */
export const LAYOUT_NO_FORMATO_ALVO: boolean = (MEDIDAS.cartaoCm as number) === FORMATO_ALVO_CM;

/** Máximo de unidades por lote / por arquivo. */
export const LIMITE_UNIDADES = 600;

export interface Distribuicao {
  arte: string;
  quantidade: number;
}

export interface PlanoProducao {
  /** Total de unidades físicas = total de códigos = total de QR Codes. */
  unidades: number;
  porArte: { arte: string; quantidade: number; slides: number }[];
  slides: number;
}

/** Cada slide tem uma única arte (facilita separar e conferir na gráfica). */
export function planejar(distribuicao: Distribuicao[]): PlanoProducao {
  const porArte = distribuicao
    .filter((d) => d.quantidade > 0)
    .map((d) => ({ arte: d.arte, quantidade: d.quantidade, slides: Math.ceil(d.quantidade / POR_SLIDE) }));
  return {
    unidades: porArte.reduce((a, d) => a + d.quantidade, 0),
    porArte,
    slides: porArte.reduce((a, d) => a + d.slides, 0),
  };
}

export interface ResultadoDistribuicao {
  ok: boolean;
  soma: number;
  erros: string[];
  /** Só as artes com quantidade > 0, na ordem padrão. */
  limpa: Distribuicao[];
}

/** Valida a distribuição digitada: artes conhecidas, inteiros ≥ 0, sem repetição e soma = total. */
export function validarDistribuicao(total: number, distribuicao: Distribuicao[]): ResultadoDistribuicao {
  const erros: string[] = [];
  const vistos = new Set<string>();
  let soma = 0;
  for (const d of distribuicao) {
    if (!isArteId(d.arte)) erros.push(`Arte desconhecida: ${d.arte}.`);
    else if (vistos.has(d.arte)) erros.push(`A arte ${nomeDaArte(d.arte)} aparece mais de uma vez.`);
    vistos.add(d.arte);
    if (!Number.isInteger(d.quantidade) || d.quantidade < 0) erros.push(`Quantidade inválida para ${nomeDaArte(d.arte)}.`);
    else soma += d.quantidade;
  }
  if (!Number.isInteger(total) || total < 1) erros.push('Informe a quantidade total do lote.');
  else if (total > LIMITE_UNIDADES) erros.push(`Máximo de ${LIMITE_UNIDADES} unidades por lote. Para mais, crie outro lote.`);
  if (!erros.length && soma !== total) {
    const dif = total - soma;
    erros.push(
      dif > 0
        ? `Faltam ${dif} unidade(s): as artes somam ${soma} e o lote tem ${total}.`
        : `Sobram ${-dif} unidade(s): as artes somam ${soma} e o lote tem ${total}.`,
    );
  }
  const limpa = ARTE_IDS.map((arte) => ({ arte, quantidade: distribuicao.find((d) => d.arte === arte)?.quantidade ?? 0 })).filter(
    (d) => d.quantidade > 0,
  );
  return { ok: erros.length === 0, soma, erros, limpa };
}

/** Divide o total igualmente entre as artes; o resto vai para as primeiras. */
export function distribuirIgualmente(total: number, artes: string[] = ARTE_IDS): Distribuicao[] {
  if (!artes.length || total < 0) return [];
  const base = Math.floor(total / artes.length);
  const resto = total % artes.length;
  return artes.map((arte, i) => ({ arte, quantidade: base + (i < resto ? 1 : 0) }));
}

/**
 * Atribui uma arte a cada item, na ordem recebida, sem repetir nem descartar itens.
 * Lança erro se a soma da distribuição for diferente da quantidade de itens.
 */
export function atribuirArtes<T>(itens: T[], distribuicao: Distribuicao[]): (T & { arte: string })[] {
  const soma = distribuicao.reduce((a, d) => a + d.quantidade, 0);
  if (soma !== itens.length) throw new Error(`Distribuição soma ${soma}, mas há ${itens.length} plaquinha(s).`);
  const out: (T & { arte: string })[] = [];
  let i = 0;
  for (const d of distribuicao) for (let k = 0; k < d.quantidade; k++) out.push({ ...itens[i++], arte: d.arte });
  return out;
}
