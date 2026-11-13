/**
 * Gerador do PowerPoint de produção.
 *
 * Usa as artes ORIGINAIS do PowerPoint de produção (extraídas por
 * scripts/extrair-modelo-pptx.py para ./modelo.generated.ts): as formas, textos,
 * imagens e fontes são copiados sem alteração. O gerador só:
 *   1. posiciona cada UNIDADE numa grade (um modelo de arte por slide);
 *   2. ajusta a escala do cartão para a medida física de MEDIDAS.cartaoCm;
 *   3. insere o QR Code da unidade centralizado na área reservada (cantoneiras).
 *
 * Cada unidade (= uma plaquinha física, um código) entra no arquivo UMA única vez,
 * com a arte que foi atribuída a ela. Não existe mais "plaquinhas × artes".
 *
 * Todas as medidas são em EMU (unidade física do PowerPoint: 360 000 EMU = 1 cm).
 */
import JSZip from 'jszip';
import { MODELO, BASE_PPTX_BASE64 } from './modelo.generated';
import { ARTE_IDS, LIMITE_UNIDADES, MEDIDAS, POR_SLIDE, isArteId } from './plano';

export const EMU_POR_CM = 360_000;

export { ARTES, ARTE_IDS, isArteId, MEDIDAS, POR_SLIDE, LIMITE_UNIDADES, planejar } from './plano';
export type { ArteId, PlanoProducao } from './plano';

/** Uma plaquinha física: um código, um QR Code, uma arte. */
export interface UnidadeProducao {
  /** Código público permanente (o mesmo de /r/[codigo]). */
  codigo: string;
  /** URL gravada no QR Code e no chip NFC: https://DOMINIO/r/CODIGO */
  url: string;
  /** Modelo de arte desta unidade. */
  arte: string;
}

export interface Retangulo {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Posição (EMU) do cartão em cada posição do slide. */
export function posicoesDaGrade(): Retangulo[] {
  const c = Math.round(MEDIDAS.cartaoCm * EMU_POR_CM);
  const gx = Math.round(MEDIDAS.espacoHorizontalCm * EMU_POR_CM);
  const gy = Math.round(MEDIDAS.espacoVerticalCm * EMU_POR_CM);
  const larguraTotal = MEDIDAS.colunas * c + (MEDIDAS.colunas - 1) * gx;
  const alturaTotal = MEDIDAS.linhas * c + (MEDIDAS.linhas - 1) * gy;
  const x0 = Math.round((MODELO.slide.cx - larguraTotal) / 2);
  const y0 = Math.round((MODELO.slide.cy - alturaTotal) / 2);
  const out: Retangulo[] = [];
  for (let l = 0; l < MEDIDAS.linhas; l++) {
    for (let col = 0; col < MEDIDAS.colunas; col++) {
      out.push({ x: x0 + col * (c + gx), y: y0 + l * (c + gy), w: c, h: c });
    }
  }
  return out;
}

type Arte = (typeof MODELO.artes)[number];

/** Calcula a transformação do grupo da arte e o retângulo do QR para um cartão em `alvo`. */
export function layoutDaArte(arte: Arte, alvo: Retangulo) {
  const g = arte.grupo;
  const s = alvo.w / arte.cartao.w; // escala: cartão original (11,748 cm) → 12 cm
  const off = {
    x: Math.round(alvo.x - (arte.cartao.x - g.chOffX) * s),
    y: Math.round(alvo.y - (arte.cartao.y - g.chOffY) * s),
  };
  const ext = { cx: Math.round(g.chExtX * s), cy: Math.round(g.chExtY * s) };
  const qrLado = Math.round(MEDIDAS.qrCm * EMU_POR_CM);
  const centroX = off.x + (arte.areaQr.x + arte.areaQr.w / 2 - g.chOffX) * s;
  const centroY = off.y + (arte.areaQr.y + arte.areaQr.h / 2 - g.chOffY) * s;
  const qr: Retangulo = {
    x: Math.round(centroX - qrLado / 2),
    y: Math.round(centroY - qrLado / 2),
    w: qrLado,
    h: qrLado,
  };
  return { escala: s, off, ext, qr };
}

const escXml = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CT_SLIDE = 'application/vnd.openxmlformats-officedocument.presentationml.slide+xml';
const REL_SLIDE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide';
const REL_IMAGE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image';
const REL_LAYOUT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout';

export interface OpcoesGeracao {
  unidades: UnidadeProducao[];
  /** Gera o PNG do QR Code para uma URL. */
  qrPng: (url: string) => Promise<Uint8Array>;
  titulo?: string;
}

export class ErroGeracao extends Error {}

/**
 * Recusa qualquer conjunto de unidades que não seja 1 código = 1 URL = 1 unidade.
 * É a primeira barreira contra QR Code repetido; verificar.ts confere o arquivo pronto.
 */
export function validarUnidades(unidades: UnidadeProducao[]) {
  if (!unidades.length) throw new ErroGeracao('Nenhuma unidade para gerar.');
  if (unidades.length > LIMITE_UNIDADES) throw new ErroGeracao(`Máximo de ${LIMITE_UNIDADES} unidades por arquivo.`);
  const codigos = new Set<string>();
  const urls = new Set<string>();
  for (const u of unidades) {
    if (!/^[A-Z0-9-]{4,32}$/.test(u.codigo)) throw new ErroGeracao(`Código inválido: ${u.codigo}`);
    if (codigos.has(u.codigo)) throw new ErroGeracao(`Código repetido: ${u.codigo}`);
    if (!/^https?:\/\/[^\s/]+\/r\/[A-Z0-9-]+$/.test(u.url) || !u.url.endsWith(`/r/${u.codigo}`)) {
      throw new ErroGeracao(`URL não corresponde ao código ${u.codigo}`);
    }
    if (urls.has(u.url)) throw new ErroGeracao(`URL repetida: ${u.url}`);
    if (!isArteId(u.arte) || !MODELO.artes.some((a) => a.id === u.arte)) {
      throw new ErroGeracao(`Arte não encontrada no modelo: ${u.arte} (código ${u.codigo})`);
    }
    codigos.add(u.codigo);
    urls.add(u.url);
  }
}

/** Gera o .pptx e devolve os bytes. Cada unidade aparece exatamente uma vez. */
export async function gerarPptx({ unidades, qrPng, titulo = 'Plaquinhas para impressão' }: OpcoesGeracao): Promise<Uint8Array> {
  validarUnidades(unidades);

  const zip = await JSZip.loadAsync(BASE_PPTX_BASE64, { base64: true });

  // 1 arquivo de QR por unidade, usado uma única vez
  const qrArquivo = new Map<string, string>();
  for (const u of unidades) {
    const nome = `qr_${u.codigo}.png`;
    zip.file(`ppt/media/${nome}`, await qrPng(u.url));
    qrArquivo.set(u.codigo, nome);
  }

  const grade = posicoesDaGrade();
  const slides: { xml: string; rels: string }[] = [];

  // Agrupa por arte (ordem padrão), mantendo a ordem das unidades dentro de cada arte.
  for (const arteId of ARTE_IDS) {
    const itens = unidades.filter((u) => u.arte === arteId);
    if (!itens.length) continue;
    const arte = MODELO.artes.find((a) => a.id === arteId)!;
    for (let inicio = 0; inicio < itens.length; inicio += POR_SLIDE) {
      const lote = itens.slice(inicio, inicio + POR_SLIDE);
      const rels = new Map<string, string>(); // arquivo de mídia -> rId
      const rId = (arquivo: string) => {
        if (!rels.has(arquivo)) rels.set(arquivo, `rId${rels.size + 2}`); // rId1 = layout
        return rels.get(arquivo)!;
      };
      let proximoId = 2;
      const formas: string[] = [];

      lote.forEach((item, i) => {
        const L = layoutDaArte(arte, grade[i]);
        const idExterno = proximoId++;
        const base = proximoId;
        proximoId += arte.qtdIds;
        const idQr = proximoId++;

        const grupoArte = arte.xml
          .replace(/\{\{ID:(\d+)\}\}/g, (_, k: string) => String(base + Number(k)))
          .replace('{{NOME}}', escXml(`Arte ${arte.nome}`))
          .replace('{{X}}', String(L.off.x))
          .replace('{{Y}}', String(L.off.y))
          .replace('{{CX}}', String(L.ext.cx))
          .replace('{{CY}}', String(L.ext.cy))
          .replace(/\{\{IMG:([^}]+)\}\}/g, (_, arq: string) => rId(arq));

        const qr =
          `<p:pic><p:nvPicPr><p:cNvPr id="${idQr}" name="${escXml(`QR ${item.codigo}`)}" descr="${escXml(item.url)}"/>` +
          `<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>` +
          `<p:blipFill><a:blip r:embed="${rId(qrArquivo.get(item.codigo)!)}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
          `<p:spPr><a:xfrm><a:off x="${L.qr.x}" y="${L.qr.y}"/><a:ext cx="${L.qr.w}" cy="${L.qr.h}"/></a:xfrm>` +
          `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;

        // Grupo externo (escala 1) junta arte + QR: dá para mover a plaquinha inteira no PowerPoint.
        const ext = `<a:off x="${L.off.x}" y="${L.off.y}"/><a:ext cx="${L.ext.cx}" cy="${L.ext.cy}"/>`;
        formas.push(
          `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${idExterno}" name="${escXml(`Plaquinha ${item.codigo} — ${arte.nome}`)}"/>` +
            `<p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm>${ext}` +
            `<a:chOff x="${L.off.x}" y="${L.off.y}"/><a:chExt cx="${L.ext.cx}" cy="${L.ext.cy}"/></a:xfrm></p:grpSpPr>` +
            grupoArte +
            qr +
            `</p:grpSp>`,
        );
      });

      const xml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
        `<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
        `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>` +
        formas.join('') +
        `</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;

      const relsXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="${REL_LAYOUT}" Target="../slideLayouts/slideLayout1.xml"/>` +
        Array.from(rels.entries())
          .map(([arq, id]) => `<Relationship Id="${id}" Type="${REL_IMAGE}" Target="../media/${arq}"/>`)
          .join('') +
        `</Relationships>`;

      slides.push({ xml, rels: relsXml });
    }
  }

  // Registra os slides no pacote
  let pres = await zip.file('ppt/presentation.xml')!.async('string');
  let presRels = await zip.file('ppt/_rels/presentation.xml.rels')!.async('string');
  let tipos = await zip.file('[Content_Types].xml')!.async('string');

  const ids: string[] = [];
  const novasRels: string[] = [];
  const novosTipos: string[] = [];
  slides.forEach((s, i) => {
    const n = i + 1;
    zip.file(`ppt/slides/slide${n}.xml`, s.xml);
    zip.file(`ppt/slides/_rels/slide${n}.xml.rels`, s.rels);
    ids.push(`<p:sldId id="${256 + i}" r:id="rIdSlide${n}"/>`);
    novasRels.push(`<Relationship Id="rIdSlide${n}" Type="${REL_SLIDE}" Target="slides/slide${n}.xml"/>`);
    novosTipos.push(`<Override PartName="/ppt/slides/slide${n}.xml" ContentType="${CT_SLIDE}"/>`);
  });

  if (/<p:sldIdLst\s*\/>/.test(pres)) pres = pres.replace(/<p:sldIdLst\s*\/>/, `<p:sldIdLst>${ids.join('')}</p:sldIdLst>`);
  else if (pres.includes('<p:sldIdLst>')) pres = pres.replace('<p:sldIdLst>', `<p:sldIdLst>${ids.join('')}`);
  else pres = pres.replace(/(<p:sldMasterIdLst>[\s\S]*?<\/p:sldMasterIdLst>)/, `$1<p:sldIdLst>${ids.join('')}</p:sldIdLst>`);
  presRels = presRels.replace('</Relationships>', `${novasRels.join('')}</Relationships>`);
  for (const [ext, ct] of [
    ['png', 'image/png'],
    ['jpeg', 'image/jpeg'],
    ['jpg', 'image/jpeg'],
  ]) {
    if (!new RegExp(`Extension="${ext}"`, 'i').test(tipos)) {
      tipos = tipos.replace('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">', (m) => `${m}<Default Extension="${ext}" ContentType="${ct}"/>`);
    }
  }
  tipos = tipos.replace('</Types>', `${novosTipos.join('')}</Types>`);

  zip.file('ppt/presentation.xml', pres);
  zip.file('ppt/_rels/presentation.xml.rels', presRels);
  zip.file('[Content_Types].xml', tipos);
  zip.file(
    'docProps/app.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>Placas NFC</Application><Slides>${slides.length}</Slides></Properties>`,
  );
  const agora = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  zip.file(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${escXml(titulo)}</dc:title><dc:creator>Placas NFC</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${agora}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${agora}</dcterms:modified></cp:coreProperties>`,
  );

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}
