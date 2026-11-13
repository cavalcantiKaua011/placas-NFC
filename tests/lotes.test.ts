import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { DemoRepo, reiniciarDemo } from '@/lib/data/demo-repo';
import { exportarAvulsas, exportarLote } from '@/lib/pptx/exportar';
import { distribuirIgualmente } from '@/lib/pptx/plano';
import { resolverCodigo } from '@/lib/redirect';
import { etapasDaPlaquinha } from '@/lib/etapas';

const BASE = 'https://plaquinhas.exemplo.com.br';
const novo = (quantidade: number, chave: string, dist = distribuirIgualmente(quantidade)) => ({
  quantidade, distribuicao: dist, chave, siteUrl: BASE, formatoCm: 10, observacoes: null,
});

async function codigosNoArquivo(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes);
  const out: string[] = [];
  for (const n of Object.keys(zip.files).filter((x) => /^ppt\/slides\/slide\d+\.xml$/.test(x))) {
    const xml = await zip.file(n)!.async('string');
    out.push(...Array.from(xml.matchAll(/name="QR ([A-Z0-9-]+)"/g)).map((m) => m[1]));
  }
  return out.sort();
}

beforeEach(() => {
  process.env.DEMO_MODE = 'true';
  reiniciarDemo();
});
afterEach(() => {
  delete process.env.DEMO_MODE;
});

describe('fluxo completo: lote de 300 → arquivo de impressão', () => {
  it('cria 300 plaquinhas sem cliente, exporta, confere e registra a exportação', async () => {
    const repo = new DemoRepo();
    const antes = (await repo.stats()).total;
    const lote = await repo.criarLote(novo(300, 'pedido-teste-300'));
    expect(lote).toMatchObject({ codigo: 'LOTE-0001', quantidade: 300, unidades: 300, codigos_distintos: 300, vinculadas: 0, nfc_gravadas: 0, status: 'gerado' });
    expect((await repo.stats()).total).toBe(antes + 300);

    const unidades = await repo.plaquinhasDoLote(lote.id);
    expect(new Set(unidades.map((u) => u.codigo_publico)).size).toBe(300);
    expect(unidades.every((u) => u.status === 'aguardando' && !u.cliente_id && !u.nfc_gravado_em)).toBe(true);

    const arq = await exportarLote(repo, lote.id, BASE, true);
    expect(arq.conferencia).toMatchObject({ solicitadas: 300, geradas: 300, identificadoresUnicos: 300, urlsUnicas: 300, qrCodesUnicos: 300, paginas: 42, integro: true });
    expect(arq.conferencia.porModelo.map((m) => m.geradas)).toEqual([50, 50, 50, 50, 50, 50]);
    expect(arq.nome).toMatch(/^LOTE-0001_300un_/);
    // Enquanto a arte de 10 × 10 não é integrada, o nome do arquivo já avisa que não é para a gráfica.
    if (!arq.conferencia.aprovado) expect(arq.nome).toContain('NAO-ENVIAR');
    expect(await codigosNoArquivo(arq.bytes)).toEqual(unidades.map((u) => u.codigo_publico).sort());

    const exps = await repo.listarExportacoes(lote.id);
    expect(exps).toHaveLength(1);
    expect(exps[0]).toMatchObject({ unidades: 300, paginas: 42, arquivo_nome: arq.nome });
    expect(exps[0].sha256).toMatch(/^[0-9a-f]{64}$/);
    expect((await repo.obterLote(lote.id))!.status).toBe('exportado');
  }, 60_000);

  it('exportar de novo usa exatamente os mesmos códigos e não cria plaquinhas', async () => {
    const repo = new DemoRepo();
    const lote = await repo.criarLote(novo(24, 'pedido-reexportar'));
    const total = (await repo.stats()).total;
    const a = await codigosNoArquivo((await exportarLote(repo, lote.id, BASE, true)).bytes);
    const b = await codigosNoArquivo((await exportarLote(repo, lote.id, BASE, true)).bytes);
    expect(b).toEqual(a);
    expect((await repo.stats()).total).toBe(total);
    expect(await repo.listarExportacoes(lote.id)).toHaveLength(2);
  });

  it('repetir o pedido de criação (mesma chave) não emite um segundo conjunto de códigos', async () => {
    const repo = new DemoRepo();
    const l1 = await repo.criarLote(novo(60, 'duplo-clique'));
    const l2 = await repo.criarLote(novo(60, 'duplo-clique'));
    expect(l2.id).toBe(l1.id);
    expect(await repo.listarLotes()).toHaveLength(1);
    expect(await repo.plaquinhasDoLote(l1.id)).toHaveLength(60);
  });

  it('dois lotes seguidos nunca compartilham código, entre si nem com as plaquinhas antigas', async () => {
    const repo = new DemoRepo();
    const a = await repo.criarLote(novo(300, 'lote-a'));
    const b = await repo.criarLote(novo(300, 'lote-b'));
    const todos = (await repo.listarPlaquinhas({ pagina: 1, porPagina: 5000 })).itens.map((p) => p.codigo_publico);
    expect(todos.length).toBe(14 + 600);
    expect(new Set(todos).size).toBe(todos.length);
    expect(b.codigo).toBe('LOTE-0002');
    expect(a.id).not.toBe(b.id);
  });

  it('soma errada ou arte repetida é recusada sem criar nada', async () => {
    const repo = new DemoRepo();
    const total = (await repo.stats()).total;
    await expect(repo.criarLote(novo(300, 'errado-1', distribuirIgualmente(299)))).rejects.toThrow(/soma das artes/);
    await expect(repo.criarLote(novo(4, 'errado-2', [{ arte: 'google_azul', quantidade: 2 }, { arte: 'google_azul', quantidade: 2 }]))).rejects.toThrow(/mais de uma vez/);
    expect((await repo.stats()).total).toBe(total);
    expect(await repo.listarLotes()).toHaveLength(0);
  });

  it('lote adulterado (unidade a mais no banco) tem a exportação bloqueada', async () => {
    const repo = new DemoRepo();
    const lote = await repo.criarLote(novo(12, 'adulterado'));
    const g = globalThis as unknown as { __placasDemoDB: { plaquinhas: { lote_id: string | null; arte: string | null }[] } };
    const intrusa = g.__placasDemoDB.plaquinhas.find((p) => !p.lote_id)!;
    intrusa.lote_id = lote.id;
    intrusa.arte = 'google_azul';
    await expect(exportarLote(repo, lote.id, BASE, true)).rejects.toThrow(/Exportação bloqueada/);
    expect(await repo.listarExportacoes(lote.id)).toHaveLength(0);
  });

  it('lote cancelado não é exportado', async () => {
    const repo = new DemoRepo();
    const lote = await repo.criarLote(novo(6, 'cancelado'));
    await repo.alterarStatusLote(lote.id, 'cancelado');
    await expect(exportarLote(repo, lote.id, BASE, true)).rejects.toThrow(/cancelado/);
  });
});

describe('reimpressão avulsa (plaquinhas anteriores aos lotes)', () => {
  it('"3 de cada arte" com 18 plaquinhas → 18 unidades, cada código uma vez (antes saíam 108)', async () => {
    const repo = new DemoRepo();
    const criadas = await repo.criarPlaquinhas(18, BASE);
    const arq = await exportarAvulsas(repo, criadas.map((p) => p.id), distribuirIgualmente(18), BASE, true);
    expect(arq.conferencia).toMatchObject({ solicitadas: 18, geradas: 18, identificadoresUnicos: 18, qrCodesUnicos: 18, integro: true });
    expect(arq.conferencia.porModelo.map((m) => m.geradas)).toEqual([3, 3, 3, 3, 3, 3]);
    const cods = await codigosNoArquivo(arq.bytes);
    expect(new Set(cods).size).toBe(18);
  });

  it('distribuição que não fecha com a seleção é recusada', async () => {
    const repo = new DemoRepo();
    const criadas = await repo.criarPlaquinhas(5, BASE);
    await expect(exportarAvulsas(repo, criadas.map((p) => p.id), distribuirIgualmente(18), BASE, true)).rejects.toThrow(/Sobram/);
  });

  it('id repetido na seleção não duplica a unidade', async () => {
    const repo = new DemoRepo();
    const [p] = await repo.criarPlaquinhas(1, BASE);
    const arq = await exportarAvulsas(repo, [p.id, p.id, p.id], [{ arte: 'google_azul', quantidade: 1 }], BASE, true);
    expect(arq.conferencia.geradas).toBe(1);
  });

  it('plaquinha de lote mantém a arte do lote na reimpressão', async () => {
    const repo = new DemoRepo();
    const lote = await repo.criarLote(novo(2, 'reimp', [{ arte: 'whatsapp_preto', quantidade: 2 }]));
    const us = await repo.plaquinhasDoLote(lote.id);
    const arq = await exportarAvulsas(repo, us.map((u) => u.id), [], BASE, true);
    expect(arq.conferencia.porModelo).toEqual([{ arte: 'whatsapp_preto', nome: 'WhatsApp preto', solicitadas: 2, geradas: 2 }]);
  });
});

describe('cadastro unificado QR + NFC e ativação', () => {
  it('uma identidade só: mesmo link para QR e NFC; etapas distinguem cadastro, gravação, vínculo e ativação', async () => {
    const repo = new DemoRepo();
    const lote = await repo.criarLote(novo(1, 'unificado', [{ arte: 'google_azul', quantidade: 1 }]));
    let [p] = await repo.plaquinhasDoLote(lote.id);
    const feitas = (x: typeof p) => etapasDaPlaquinha(x).filter((e) => e.feito).map((e) => e.id);

    expect(feitas(p)).toEqual(['identidade', 'qr']);

    // gravar o chip NÃO ativa nem vincula
    await repo.registrarNfc(p.id, 'web_nfc', true);
    [p] = await repo.plaquinhasDoLote(lote.id);
    expect(p).toMatchObject({ nfc_metodo: 'web_nfc', nfc_verificado: true, status: 'aguardando', cliente_id: null });
    expect(feitas(p)).toEqual(['identidade', 'qr', 'nfc', 'preparada']);
    expect(await resolverCodigo(p.codigo_publico, { ip: null, userAgent: 'iPhone' })).toEqual({ tipo: 'estado', motivo: 'aguardando' });

    // configurar: cliente + destino + ativa
    await repo.configurar(p.id, {
      clienteId: null,
      novoCliente: { nome_empresa: 'Loja Unificada', responsavel: null, whatsapp: null, observacoes: null },
      destino: { tipo: 'site', valor: 'https://loja.exemplo.com.br', url: 'https://loja.exemplo.com.br' },
    });
    [p] = await repo.plaquinhasDoLote(lote.id);
    expect(feitas(p)).toEqual(['identidade', 'qr', 'nfc', 'preparada', 'vinculada', 'ativa']);

    // qualquer aparelho, qualquer rede, sem sessão: mesmo destino
    for (const [ip, ua] of [['1.1.1.1', 'iPhone'], ['2.2.2.2', 'Android'], [null, 'Mozilla/5.0 (Windows NT 10.0)'], [null, null]] as const) {
      expect(await resolverCodigo(p.codigo_publico, { ip, userAgent: ua })).toEqual({ tipo: 'redirecionar', url: 'https://loja.exemplo.com.br' });
    }

    await repo.alterarStatus(p.id, 'desativada');
    expect(await resolverCodigo(p.codigo_publico, { ip: '3.3.3.3', userAgent: 'Android' })).toEqual({ tipo: 'estado', motivo: 'desativada' });
    await repo.alterarStatus(p.id, 'ativa');
    expect((await resolverCodigo(p.codigo_publico, { ip: '4.4.4.4', userAgent: 'iPhone' })).tipo).toBe('redirecionar');

    // desfazer a marcação de NFC volta para pendente
    await repo.registrarNfc(p.id, null, false);
    [p] = await repo.plaquinhasDoLote(lote.id);
    expect(p).toMatchObject({ nfc_gravado_em: null, nfc_metodo: null, nfc_verificado: false });
  });

  it('configurar com dado inválido não cria cliente nem ativa', async () => {
    const repo = new DemoRepo();
    const [p] = await repo.criarPlaquinhas(1, BASE);
    const clientes = (await repo.listarClientes()).length;
    await expect(
      repo.configurar(p.id, {
        clienteId: null,
        novoCliente: { nome_empresa: 'Fantasma', responsavel: null, whatsapp: null, observacoes: null },
        destino: { tipo: 'site', valor: 'http://x.com', url: 'http://x.com' },
      }),
    ).rejects.toThrow();
    expect((await repo.listarClientes()).length).toBe(clientes);
    expect((await repo.obterPlaquinha(p.id))!).toMatchObject({ status: 'aguardando', cliente_id: null, destino_url: null });
  });

  it('confirmação manual em lote (fornecedor) marca só as pendentes e nunca como conferida', async () => {
    const repo = new DemoRepo();
    const lote = await repo.criarLote(novo(6, 'fornecedor'));
    const us = await repo.plaquinhasDoLote(lote.id);
    await repo.registrarNfc(us[0].id, 'web_nfc', true);
    expect(await repo.registrarNfcLote(lote.id, 'fornecedor')).toBe(5);
    const depois = await repo.plaquinhasDoLote(lote.id);
    expect(depois.filter((u) => u.nfc_metodo === 'fornecedor' && !u.nfc_verificado)).toHaveLength(5);
    expect(depois.find((u) => u.id === us[0].id)).toMatchObject({ nfc_metodo: 'web_nfc', nfc_verificado: true });
    expect(await repo.registrarNfcLote(lote.id, 'fornecedor')).toBe(0);
  });
});

describe('preservação e proteção dos códigos', () => {
  it('criar lotes não altera as plaquinhas, clientes e destinos que já existiam', async () => {
    const repo = new DemoRepo();
    const retrato = async () =>
      JSON.stringify({
        p: (await repo.listarPlaquinhas({ pagina: 1, porPagina: 5000 })).itens.filter((x) => !x.lote_id).map((x) => [x.id, x.codigo, x.codigo_publico, x.status, x.cliente_id, x.destino_url, x.total_leituras]),
        c: (await repo.listarClientes()).map((c) => [c.id, c.nome_empresa, c.whatsapp, c.total_plaquinhas]),
      });
    const antes = await retrato();
    const lote = await repo.criarLote(novo(300, 'preserva'));
    await exportarLote(repo, lote.id, BASE, true);
    expect(await retrato()).toBe(antes);
    expect(await resolverCodigo('DEMO2K7M', { ip: '9.9.9.9', userAgent: 'iPhone' })).toEqual({ tipo: 'redirecionar', url: 'https://g.page/r/EXEMPLO-PADARIA/review' });
  }, 60_000);

  it('código de plaquinha excluída nunca é reimportado; plaquinha de lote não é excluída', async () => {
    const repo = new DemoRepo();
    const [p] = await repo.criarPlaquinhas(1, BASE);
    await repo.excluirPlaquinha(p.id);
    const r = await repo.importarCodigos([p.codigo_publico, 'NOVO2345'], BASE);
    expect(r).toEqual({ criadas: ['NOVO2345'], existentes: [p.codigo_publico] });

    const lote = await repo.criarLote(novo(1, 'nao-exclui', [{ arte: 'google_azul', quantidade: 1 }]));
    const [u] = await repo.plaquinhasDoLote(lote.id);
    await expect(repo.excluirPlaquinha(u.id)).rejects.toThrow(/não pode ser excluída/);
  });
});
