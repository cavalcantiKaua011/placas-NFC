/**
 * Conferência do arquivo de impressão.
 *
 * Abre o .pptx JÁ GERADO e mede o que realmente está lá dentro: quantas
 * unidades, quais URLs, quais imagens de QR Code, quais medidas físicas.
 * Não confia no que o gerador "achou" que fez. O arquivo só é entregue como
 * aprovado para impressão se todas as verificações passarem.
 */
import { createHash } from 'node:crypto';
import JSZip from 'jszip';
import { FORMATO_ALVO_CM, LAYOUT, MEDIDAS, POR_SLIDE, nomeDaArte } from './plano';
import { ARTES } from './plano';
import { MODELO } from './modelo.generated';
import type { UnidadeProducao } from './gerar';

const EMU_POR_CM = 360_000;

export interface Conferencia {
  solicitadas: number;
  geradas: number;
  porModelo: { arte: string; nome: string; solicitadas: number; geradas: number }[];
  identificadoresUnicos: number;
  urlsUnicas: number;
  /** Imagens de QR Code com conteúdo distinto (comparadas byte a byte, por SHA-256). */
  qrCodesUnicos: number;
  paginas: number;
  layout: string;
  cartaoCm: number;
  qrCm: number;
  formatoAlvoCm: number;
  duplicidades: string[];
  problemas: string[];
  /** Quantidades e unicidade corretas (independe do formato da arte). */
  integro: boolean;
  /** A arte carregada está no formato físico alvo. */
  formatoConfere: boolean;
  /** integro && formatoConfere: pode ir para a gráfica. */
  aprovado: boolean;
}

interface UnidadeLida {
  codigo: string;
  url: string;
  arteNome: string;
  midia: string;
  slide: number;
  qrLado: [number, number];
  /** Lado do cartão (EMU) medido a partir do grupo da arte no arquivo. */
  cartaoEmu: number;
}

/** O grupo da arte é mais largo que o cartão (sombra); a proporção vem do modelo original. */
function medirCartao(arteNome: string, grupoCx: number) {
  const arte = MODELO.artes.find((a) => a.nome === arteNome);
  return arte ? (grupoCx * arte.cartao.w) / arte.grupo.chExtX : 0;
}

async function lerUnidades(zip: JSZip) {
  const nomes = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => Number(/\d+/.exec(a.slice(11))![0]) - Number(/\d+/.exec(b.slice(11))![0]));
  const lidas: UnidadeLida[] = [];
  const porSlide: number[] = [];
  for (const [i, nome] of nomes.entries()) {
    const xml = await zip.file(nome)!.async('string');
    const relsXml = (await zip.file(nome.replace('slides/', 'slides/_rels/') + '.rels')?.async('string')) ?? '';
    const rels = new Map(Array.from(relsXml.matchAll(/Id="([^"]+)"[^>]*Target="\.\.\/media\/([^"]+)"/g)).map((m) => [m[1], m[2]]));
    // Cada unidade é um grupo externo "Plaquinha CODIGO — Arte" que termina na imagem "QR CODIGO".
    const grupos = Array.from(xml.matchAll(/name="Plaquinha ([A-Z0-9-]+) — ([^"]+)"\/>[\s\S]*?<a:ext cx="(\d+)" cy="(\d+)"\/>/g));
    const qrs = Array.from(
      xml.matchAll(/name="QR ([A-Z0-9-]+)" descr="([^"]+)"[\s\S]*?r:embed="([^"]+)"[\s\S]*?<a:ext cx="(\d+)" cy="(\d+)"\/>/g),
    );
    porSlide.push(grupos.length);
    for (const [k, g] of grupos.entries()) {
      const q = qrs[k];
      lidas.push({
        codigo: g[1],
        arteNome: g[2],
        url: q && q[1] === g[1] ? q[2].replace(/&amp;/g, '&') : '',
        midia: q ? rels.get(q[3]) ?? '' : '',
        slide: i + 1,
        qrLado: q ? [Number(q[4]), Number(q[5])] : [0, 0],
        cartaoEmu: medirCartao(g[2], Number(g[3])),
      });
    }
    if (qrs.length !== grupos.length) lidas.push({ codigo: `?slide${i + 1}`, arteNome: '', url: '', midia: '', slide: i + 1, qrLado: [0, 0], cartaoEmu: 0 });
  }
  return { lidas, paginas: nomes.length, porSlide };
}

function repetidos(valores: string[]) {
  const vistos = new Set<string>();
  const rep = new Set<string>();
  for (const v of valores) (vistos.has(v) ? rep : vistos).add(v);
  return Array.from(rep);
}

export async function conferirPptx(bytes: Uint8Array, solicitadas: UnidadeProducao[]): Promise<Conferencia> {
  const zip = await JSZip.loadAsync(bytes);
  const { lidas, paginas, porSlide } = await lerUnidades(zip);
  const problemas: string[] = [];
  const duplicidades: string[] = [];

  // Impressão digital de cada imagem de QR realmente embutida
  const hashDaMidia = new Map<string, string>();
  for (const m of new Set(lidas.map((l) => l.midia).filter(Boolean))) {
    const arq = zip.file(`ppt/media/${m}`);
    if (!arq) problemas.push(`Imagem de QR ausente no arquivo: ${m}`);
    else hashDaMidia.set(m, createHash('sha256').update(await arq.async('uint8array')).digest('hex'));
  }

  const codigos = lidas.map((l) => l.codigo);
  const urls = lidas.map((l) => l.url);
  const midias = lidas.map((l) => l.midia);
  const hashes = lidas.map((l) => hashDaMidia.get(l.midia) ?? `ausente:${l.codigo}`);

  for (const c of repetidos(codigos)) duplicidades.push(`Código impresso mais de uma vez: ${c}`);
  for (const u of repetidos(urls.filter(Boolean))) duplicidades.push(`URL em mais de um QR Code: ${u}`);
  for (const m of repetidos(midias.filter(Boolean))) duplicidades.push(`Mesma imagem de QR usada em mais de uma unidade: ${m}`);
  if (new Set(hashes).size !== hashes.length && !duplicidades.length) duplicidades.push('Há QR Codes com imagem idêntica.');

  // Tudo o que foi pedido está no arquivo, com a URL e a arte certas, e nada além disso
  const pedido = new Map(solicitadas.map((u) => [u.codigo, u]));
  const lido = new Map(lidas.map((l) => [l.codigo, l]));
  for (const u of solicitadas) {
    const l = lido.get(u.codigo);
    if (!l) problemas.push(`Unidade ausente no arquivo: ${u.codigo}`);
    else {
      if (l.url !== u.url) problemas.push(`QR de ${u.codigo} aponta para "${l.url}", esperado "${u.url}"`);
      if (l.arteNome !== nomeDaArte(u.arte)) problemas.push(`${u.codigo} saiu na arte "${l.arteNome}", esperado "${nomeDaArte(u.arte)}"`);
      if (l.midia !== `qr_${u.codigo}.png`) problemas.push(`${u.codigo} usa a imagem de QR errada (${l.midia || 'nenhuma'})`);
    }
  }
  for (const l of lidas) if (!pedido.has(l.codigo)) problemas.push(`Unidade não solicitada no arquivo: ${l.codigo}`);

  // Medidas físicas
  const qrEmu = Math.round(MEDIDAS.qrCm * EMU_POR_CM);
  const qrErrado = lidas.filter((l) => l.qrLado[0] !== qrEmu || l.qrLado[1] !== qrEmu).length;
  if (qrErrado) problemas.push(`${qrErrado} QR Code(s) fora da medida de ${MEDIDAS.qrCm} × ${MEDIDAS.qrCm} cm`);
  const cartaoEmu = MEDIDAS.cartaoCm * EMU_POR_CM;
  const cartaoErrado = lidas.filter((l) => Math.abs(l.cartaoEmu - cartaoEmu) > 360).length; // tolerância: 0,001 cm
  if (cartaoErrado) problemas.push(`${cartaoErrado} arte(s) fora da medida de ${MEDIDAS.cartaoCm} × ${MEDIDAS.cartaoCm} cm`);
  if (porSlide.some((n) => n < 1 || n > POR_SLIDE)) problemas.push('Há página vazia ou com unidades além da grade.');
  const pres = (await zip.file('ppt/presentation.xml')?.async('string')) ?? '';
  if ((pres.match(/<p:sldId /g) ?? []).length !== paginas) problemas.push('Páginas registradas não conferem com as páginas do arquivo.');

  if (lidas.length !== solicitadas.length) problemas.push(`Arquivo tem ${lidas.length} unidade(s) para ${solicitadas.length} solicitada(s).`);

  const artesPedidas = Array.from(new Set(solicitadas.map((u) => u.arte)));
  const porModelo = ARTES.filter((a) => artesPedidas.includes(a.id))
    .map((a) => ({
      arte: a.id as string,
      nome: a.nome as string,
      solicitadas: solicitadas.filter((u) => u.arte === a.id).length,
      geradas: lidas.filter((l) => l.arteNome === a.nome).length,
    }));
  for (const m of porModelo) if (m.solicitadas !== m.geradas) problemas.push(`${m.nome}: ${m.geradas} gerada(s) para ${m.solicitadas} solicitada(s).`);

  const integro = problemas.length === 0 && duplicidades.length === 0;
  const formatoConfere = (MEDIDAS.cartaoCm as number) === FORMATO_ALVO_CM;
  return {
    solicitadas: solicitadas.length,
    geradas: lidas.length,
    porModelo,
    identificadoresUnicos: new Set(codigos).size,
    urlsUnicas: new Set(urls.filter(Boolean)).size,
    qrCodesUnicos: new Set(hashes).size,
    paginas,
    layout: LAYOUT.id,
    cartaoCm: MEDIDAS.cartaoCm,
    qrCm: MEDIDAS.qrCm,
    formatoAlvoCm: FORMATO_ALVO_CM,
    duplicidades,
    problemas,
    integro,
    formatoConfere,
    aprovado: integro && formatoConfere,
  };
}

export const sha256Hex = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
