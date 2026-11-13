import 'server-only';
import { urlPublica } from '@/lib/site';
import type { Repo } from '@/lib/data/repo';
import type { PlaquinhaItem } from '@/lib/types';
import { ErroGeracao, gerarPptx, type UnidadeProducao } from './gerar';
import { FORMATO_ALVO_CM, LIMITE_UNIDADES, MEDIDAS, atribuirArtes, validarDistribuicao, type Distribuicao } from './plano';
import { conferirPptx, sha256Hex, type Conferencia } from './verificar';
import { qrPng } from './qr-png';

export interface ArquivoImpressao {
  bytes: Uint8Array;
  nome: string;
  conferencia: Conferencia;
}

const carimbo = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })
    .format(new Date())
    .replace(/[^0-9]/g, '')
    .slice(0, 12);

/** Sufixo do arquivo: deixa explícito, no próprio nome, se pode ou não ir para a gráfica. */
function situacao(c: Conferencia) {
  if (c.aprovado) return `APROVADO-${c.cartaoCm}cm`;
  if (c.integro) return `CONFERENCIA-modelo-${c.cartaoCm}cm-NAO-ENVIAR`;
  return 'REPROVADO';
}

async function gerarEConferir(unidades: UnidadeProducao[], rotulo: string, demo: boolean): Promise<ArquivoImpressao> {
  const bytes = await gerarPptx({ unidades, qrPng, titulo: `${rotulo} — ${unidades.length} unidade(s)` });
  const conferencia = await conferirPptx(bytes, unidades);
  // Arquivo com duplicidade ou quantidade errada nunca é entregue.
  if (!conferencia.integro) {
    throw new ErroGeracao(
      `Arquivo reprovado na conferência e não foi liberado: ${[...conferencia.duplicidades, ...conferencia.problemas].slice(0, 3).join(' | ')}`,
    );
  }
  const nome = `${rotulo}_${unidades.length}un_${situacao(conferencia)}_${carimbo()}${demo ? '_DEMONSTRACAO' : ''}.pptx`;
  return { bytes, nome, conferencia };
}

const paraUnidade = (base: string) => (p: PlaquinhaItem & { arte: string }) => ({
  codigo: p.codigo_publico,
  url: urlPublica(base, p.codigo_publico),
  arte: p.arte,
});

/**
 * Arquivo de impressão de um lote. Usa SEMPRE as unidades já gravadas no lote:
 * exportar de novo nunca emite códigos novos. Cada exportação fica registrada.
 */
export async function exportarLote(repo: Repo, loteId: string, base: string, demo: boolean): Promise<ArquivoImpressao> {
  const lote = await repo.obterLote(loteId);
  if (!lote) throw new ErroGeracao('Lote não encontrado.');
  if (lote.status === 'cancelado') throw new ErroGeracao('Lote cancelado não pode ser exportado.');
  const plaquinhas = await repo.plaquinhasDoLote(loteId);
  if (plaquinhas.length !== lote.quantidade) {
    throw new ErroGeracao(`O lote ${lote.codigo} tem ${plaquinhas.length} unidade(s) no banco para ${lote.quantidade} registradas. Exportação bloqueada.`);
  }
  for (const d of lote.distribuicao) {
    const n = plaquinhas.filter((p) => p.arte === d.arte).length;
    if (n !== d.quantidade) throw new ErroGeracao(`O lote ${lote.codigo} tem ${n} unidade(s) da arte ${d.arte} para ${d.quantidade} registradas. Exportação bloqueada.`);
  }
  if (plaquinhas.some((p) => !p.arte)) throw new ErroGeracao('Há unidades do lote sem arte definida. Exportação bloqueada.');

  const arquivo = await gerarEConferir(plaquinhas.map((p) => paraUnidade(base)({ ...p, arte: p.arte! })), lote.codigo, demo);
  await repo.registrarExportacao(loteId, {
    arquivo_nome: arquivo.nome,
    sha256: sha256Hex(arquivo.bytes),
    unidades: arquivo.conferencia.geradas,
    paginas: arquivo.conferencia.paginas,
    layout: arquivo.conferencia.layout,
    cartao_cm: arquivo.conferencia.cartaoCm,
    aprovado: arquivo.conferencia.aprovado,
  });
  return arquivo;
}

/**
 * Reimpressão avulsa de plaquinhas já existentes (ex.: os códigos anteriores aos lotes).
 * Cada plaquinha entra UMA vez; a distribuição diz quantas vão em cada arte.
 */
export async function exportarAvulsas(repo: Repo, ids: string[], distribuicao: Distribuicao[], base: string, demo: boolean): Promise<ArquivoImpressao> {
  const unicos = Array.from(new Set(ids));
  if (!unicos.length) throw new ErroGeracao('Selecione pelo menos uma plaquinha.');
  if (unicos.length > LIMITE_UNIDADES) throw new ErroGeracao(`Máximo de ${LIMITE_UNIDADES} unidades por arquivo.`);
  const plaquinhas = await repo.obterPorIds(unicos);
  if (plaquinhas.length !== unicos.length) throw new ErroGeracao('Algumas plaquinhas selecionadas não existem mais. Atualize a página.');

  // Plaquinha de lote já tem arte: ela não pode ser reimpressa com outra.
  const comArte = plaquinhas.filter((p) => p.arte);
  const semArte = plaquinhas.filter((p) => !p.arte);
  const v = validarDistribuicao(Math.max(semArte.length, 1), semArte.length ? distribuicao : [{ arte: 'google_azul', quantidade: 1 }]);
  if (semArte.length && !v.ok) throw new ErroGeracao(v.erros[0]);
  const unidades = [
    ...comArte.map((p) => paraUnidade(base)({ ...p, arte: p.arte! })),
    ...(semArte.length ? atribuirArtes(semArte, v.limpa).map(paraUnidade(base)) : []),
  ];
  return gerarEConferir(unidades, 'REIMPRESSAO', demo);
}

export const FORMATO = { alvoCm: FORMATO_ALVO_CM, cartaoCm: MEDIDAS.cartaoCm };
