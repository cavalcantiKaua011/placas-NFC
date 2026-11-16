import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import { MODELO } from '@/lib/pptx/modelo.generated';
import { ARTES, ARTE_IDS, ErroGeracao, gerarPptx, layoutDaArte, posicoesDaGrade, type UnidadeProducao } from '@/lib/pptx/gerar';
import { MEDIDAS, POR_SLIDE, atribuirArtes, distribuirIgualmente, planejar, validarDistribuicao } from '@/lib/pptx/plano';
import { conferirPptx } from '@/lib/pptx/verificar';
import { qrPng } from '@/lib/pptx/qr-png';
import { gerarCodigoPublico } from '@/lib/codigo';

const CM = 360_000;
const BASE = 'https://plaquinhas.exemplo.com.br';

/** n unidades com códigos reais (mesmo gerador do sistema), distribuídas pelas artes. */
function unidades(dist: { arte: string; quantidade: number }[]): UnidadeProducao[] {
  const total = dist.reduce((a, d) => a + d.quantidade, 0);
  const codigos = new Set<string>();
  while (codigos.size < total) codigos.add(gerarCodigoPublico());
  return atribuirArtes(Array.from(codigos).map((codigo) => ({ codigo, url: `${BASE}/r/${codigo}` })), dist);
}

async function abrir(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes);
  const nomes = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
  return { zip, slides: await Promise.all(nomes.map((n) => zip.file(n)!.async('string'))) };
}

function lerQr(png: Uint8Array) {
  const img = PNG.sync.read(Buffer.from(png));
  // Reduz a imagem embutida (1200 px) para ~300 px por amostragem, só para o teste ser rápido.
  const passo = Math.max(1, Math.floor(img.width / 300));
  const iw = Math.floor(img.width / passo);
  const ih = Math.floor(img.height / passo);
  // O PNG não tem margem (na placa, o branco da arte é a zona de silêncio): simula esse branco em volta.
  const m = Math.round(iw / 8);
  const w = iw + 2 * m;
  const h = ih + 2 * m;
  const dados = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < ih; y++) {
    for (let x = 0; x < iw; x++) {
      const o = (y * passo * img.width + x * passo) * 4;
      dados.set(img.data.subarray(o, o + 4), ((y + m) * w + (x + m)) * 4);
    }
  }
  return jsQR(dados, w, h)?.data ?? null;
}

describe('modelo extraído do PowerPoint de produção', () => {
  it('tem as 6 artes, na mesma ordem e com os mesmos nomes do plano', () => {
    expect(MODELO.artes.map((a) => a.id)).toEqual(ARTE_IDS);
    expect(MODELO.artes.map((a) => a.nome)).toEqual(ARTES.map((a) => a.nome));
  });
});

describe('distribuição das artes', () => {
  it('300 em 6 artes → 50 de cada', () => {
    const d = distribuirIgualmente(300);
    expect(d.map((x) => x.quantidade)).toEqual([50, 50, 50, 50, 50, 50]);
    expect(validarDistribuicao(300, d).ok).toBe(true);
  });
  it('divisão com resto não perde nem inventa unidade', () => {
    const d = distribuirIgualmente(151);
    expect(d.reduce((a, x) => a + x.quantidade, 0)).toBe(151);
    expect(d.map((x) => x.quantidade)).toEqual([26, 25, 25, 25, 25, 25]);
  });
  it('distribuição livre 100/80/60/60 é aceita; artes zeradas saem da lista', () => {
    const r = validarDistribuicao(300, [
      { arte: 'google_azul', quantidade: 100 }, { arte: 'google_preto', quantidade: 80 },
      { arte: 'instagram_colorido', quantidade: 60 }, { arte: 'instagram_preto', quantidade: 0 },
      { arte: 'whatsapp_verde', quantidade: 60 }, { arte: 'whatsapp_preto', quantidade: 0 },
    ]);
    expect(r.ok).toBe(true);
    expect(r.limpa).toHaveLength(4);
  });
  it.each([
    ['soma menor', 300, [{ arte: 'google_azul', quantidade: 299 }], /Faltam 1/],
    ['soma maior', 300, [{ arte: 'google_azul', quantidade: 301 }], /Sobram 1/],
    ['quantidade quebrada', 3, [{ arte: 'google_azul', quantidade: 1.5 }], /inválida/],
    ['negativa', 3, [{ arte: 'google_azul', quantidade: -3 }], /inválida/],
    ['arte desconhecida', 3, [{ arte: 'arte_x', quantidade: 3 }], /desconhecida/],
    ['arte repetida', 4, [{ arte: 'google_azul', quantidade: 2 }, { arte: 'google_azul', quantidade: 2 }], /mais de uma vez/],
    ['total zero', 0, [], /quantidade total/],
    ['acima do limite', 601, [{ arte: 'google_azul', quantidade: 601 }], /Máximo/],
  ])('recusa: %s', (_n, total, d, erro) => {
    const r = validarDistribuicao(total, d);
    expect(r.ok).toBe(false);
    expect(r.erros.join(' ')).toMatch(erro);
  });
  it('"3 de cada arte" são 18 unidades, não 3 plaquinhas × 6 (o defeito antigo)', () => {
    const p = planejar(distribuirIgualmente(18));
    expect(p.unidades).toBe(18);
    expect(p.porArte.every((a) => a.quantidade === 3)).toBe(true);
  });
  it('atribuirArtes não repete nem descarta itens e recusa soma diferente', () => {
    const itens = Array.from({ length: 5 }, (_, i) => ({ codigo: `C${i}` }));
    const r = atribuirArtes(itens, [{ arte: 'a', quantidade: 2 }, { arte: 'b', quantidade: 3 }]);
    expect(r.map((x) => `${x.codigo}:${x.arte}`)).toEqual(['C0:a', 'C1:a', 'C2:b', 'C3:b', 'C4:b']);
    expect(() => atribuirArtes(itens, [{ arte: 'a', quantidade: 4 }])).toThrow(/soma 4/);
  });
  it('plano: 300 unidades em 6 artes → 42 páginas (7 por arte)', () => {
    const p = planejar(distribuirIgualmente(300));
    expect(p).toMatchObject({ unidades: 300, slides: 42 });
    expect(p.porArte.map((a) => a.slides)).toEqual([7, 7, 7, 7, 7, 7]);
  });
});

describe('layout físico', () => {
  it('grade de cartões na medida configurada, toda dentro do slide', () => {
    const g = posicoesDaGrade();
    expect(g).toHaveLength(POR_SLIDE);
    for (const r of g) {
      expect(r.w).toBe(MEDIDAS.cartaoCm * CM);
      expect(r.h).toBe(MEDIDAS.cartaoCm * CM);
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(MODELO.slide.cx);
      expect(r.y + r.h).toBeLessThanOrEqual(MODELO.slide.cy);
    }
  });
  it('QR na medida configurada, centralizado na área reservada de cada arte', () => {
    const alvo = posicoesDaGrade()[0];
    for (const arte of MODELO.artes) {
      const L = layoutDaArte(arte, alvo);
      expect(L.qr.w).toBe(MEDIDAS.qrCm * CM);
      expect(L.qr.h).toBe(MEDIDAS.qrCm * CM);
      const g = arte.grupo;
      const cx = L.off.x + (arte.areaQr.x + arte.areaQr.w / 2 - g.chOffX) * L.escala;
      const cy = L.off.y + (arte.areaQr.y + arte.areaQr.h / 2 - g.chOffY) * L.escala;
      expect(Math.abs(L.qr.x + L.qr.w / 2 - cx)).toBeLessThanOrEqual(1);
      expect(Math.abs(L.qr.y + L.qr.h / 2 - cy)).toBeLessThanOrEqual(1);
      expect(Math.round(arte.cartao.w * L.escala)).toBe(MEDIDAS.cartaoCm * CM);
    }
  });
});

describe('LOTE DE 300: 50 unidades de cada uma das 6 artes', () => {
  const pedido = unidades(distribuirIgualmente(300));
  let bytes: Uint8Array;
  let midias: Map<string, Uint8Array>;

  it('gera o arquivo com QR Codes reais', async () => {
    bytes = await gerarPptx({ unidades: pedido, qrPng });
    const { zip } = await abrir(bytes);
    midias = new Map();
    for (const n of Object.keys(zip.files).filter((x) => x.startsWith('ppt/media/qr_'))) {
      midias.set(n.slice('ppt/media/'.length), await zip.file(n)!.async('uint8array'));
    }
    expect(midias.size).toBe(300);
    console.log(`PPTX de 300 unidades: ${(bytes.byteLength / 1024 / 1024).toFixed(2)} MB`);
    // Cabe na resposta de uma função serverless da Vercel (limite de 4,5 MB)
    expect(bytes.byteLength).toBeLessThan(4.5 * 1024 * 1024);
  }, 120_000);

  it('conferência do arquivo: 300 solicitadas, 300 geradas, 300 identificadores, 300 URLs e 300 imagens de QR distintos', async () => {
    const c = await conferirPptx(bytes, pedido);
    expect(c.problemas).toEqual([]);
    expect(c.duplicidades).toEqual([]);
    expect(c).toMatchObject({ solicitadas: 300, geradas: 300, identificadoresUnicos: 300, urlsUnicas: 300, qrCodesUnicos: 300, paginas: 42, integro: true });
    expect(c.porModelo.map((m) => [m.solicitadas, m.geradas])).toEqual(Array(6).fill([50, 50]));
  });

  it('cada página tem uma só arte e no máximo 8 unidades; 6 páginas cheias + 1 com 2 por arte', async () => {
    const { slides } = await abrir(bytes);
    expect(slides).toHaveLength(42);
    const contagens = slides.map((x) => x.match(/name="Plaquinha /g)!.length);
    expect(contagens).toEqual(Array(6).fill([8, 8, 8, 8, 8, 8, 2]).flat());
    slides.forEach((xml, i) => {
      const artes = new Set(Array.from(xml.matchAll(/name="Plaquinha [A-Z0-9-]+ — ([^"]+)"/g)).map((m) => m[1]));
      expect(Array.from(artes)).toEqual([ARTES[Math.floor(i / 7)].nome]);
      const ids = Array.from(xml.matchAll(/<p:cNvPr id="(\d+)"/g)).map((m) => m[1]);
      expect(new Set(ids).size).toBe(ids.length);
    });
  });

  it('os 300 QR Codes, lidos como um leitor de verdade leria, dão 300 URLs diferentes e corretas', () => {
    const lidas = new Set<string>();
    for (const u of pedido) {
      const texto = lerQr(midias.get(`qr_${u.codigo}.png`)!);
      expect(texto, u.codigo).toBe(u.url);
      lidas.add(texto!);
    }
    expect(lidas.size).toBe(300);
  }, 300_000);
});

describe('conferência detecta arquivo errado', () => {
  const pedido = unidades(distribuirIgualmente(12));
  const qrFalso = async (url: string) => new TextEncoder().encode(url); // conteúdo distinto por URL basta aqui

  it('arquivo correto passa', async () => {
    const c = await conferirPptx(await gerarPptx({ unidades: pedido, qrPng: qrFalso }), pedido);
    expect(c.problemas).toEqual([]);
    expect(c.integro).toBe(true);
  });
  it('unidade faltando ou sobrando é apontada', async () => {
    const bytes = await gerarPptx({ unidades: pedido.slice(1), qrPng: qrFalso });
    const c = await conferirPptx(bytes, pedido);
    expect(c.integro).toBe(false);
    expect(c.problemas.join(' ')).toMatch(/ausente/);
    const c2 = await conferirPptx(await gerarPptx({ unidades: pedido, qrPng: qrFalso }), pedido.slice(1));
    expect(c2.problemas.join(' ')).toMatch(/não solicitada/);
  });
  it('mesma imagem de QR em duas unidades (QR genérico) é apontada como duplicidade', async () => {
    const generico = async () => new TextEncoder().encode('igual');
    const c = await conferirPptx(await gerarPptx({ unidades: pedido, qrPng: generico }), pedido);
    expect(c.integro).toBe(false);
    expect(c.qrCodesUnicos).toBe(1);
    expect(c.duplicidades.length).toBeGreaterThan(0);
  });
  it('arquivo adulterado (QR de uma unidade trocado pelo de outra) é apontado', async () => {
    const zip = await JSZip.loadAsync(await gerarPptx({ unidades: pedido, qrPng: qrFalso }));
    const rels = 'ppt/slides/_rels/slide1.xml.rels';
    const xml = await zip.file(rels)!.async('string');
    zip.file(rels, xml.replace(`qr_${pedido[0].codigo}.png`, `qr_${pedido[1].codigo}.png`));
    const c = await conferirPptx(await zip.generateAsync({ type: 'uint8array' }), pedido);
    expect(c.integro).toBe(false);
    expect(c.duplicidades.join(' ')).toMatch(/Mesma imagem/);
  });
  it('unidade na arte errada é apontada', async () => {
    const trocado = pedido.map((u, i) => (i === 0 ? { ...u, arte: 'whatsapp_preto' } : u));
    const c = await conferirPptx(await gerarPptx({ unidades: trocado, qrPng: qrFalso }), pedido);
    expect(c.problemas.join(' ')).toMatch(/saiu na arte/);
  });
  it('enquanto a arte carregada não for 10 × 10 cm, nada sai como aprovado para impressão', async () => {
    const c = await conferirPptx(await gerarPptx({ unidades: pedido, qrPng: qrFalso }), pedido);
    expect(c.formatoConfere).toBe((MEDIDAS.cartaoCm as number) === c.formatoAlvoCm);
    expect(c.aprovado).toBe(c.integro && c.formatoConfere);
  });
});

describe('gerarPptx recusa entradas que gerariam duplicidade', () => {
  const qr = async () => new Uint8Array([1]);
  const u = (codigo: string, arte = 'google_azul', url = `${BASE}/r/${codigo}`) => ({ codigo, url, arte });
  it('lista vazia, código repetido, URL de outro código, arte inexistente, URL que não é http(s)', async () => {
    await expect(gerarPptx({ unidades: [], qrPng: qr })).rejects.toThrow(ErroGeracao);
    await expect(gerarPptx({ unidades: [u('ABCD1234'), u('ABCD1234', 'google_preto')], qrPng: qr })).rejects.toThrow(/repetido/);
    await expect(gerarPptx({ unidades: [u('ABCD1234', 'google_azul', `${BASE}/r/OUTRO999`)], qrPng: qr })).rejects.toThrow(/não corresponde/);
    await expect(gerarPptx({ unidades: [u('ABCD1234', 'arte_que_nao_existe')], qrPng: qr })).rejects.toThrow(/Arte não encontrada/);
    await expect(gerarPptx({ unidades: [u('ABCD1234', 'google_azul', 'javascript:alert(1)/r/ABCD1234')], qrPng: qr })).rejects.toThrow(/não corresponde/);
  });
});
