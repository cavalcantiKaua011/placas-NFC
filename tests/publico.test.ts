import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import QRCode from 'qrcode';
import { GET } from '@/app/r/[codigo]/route';
import { reiniciarDemo } from '@/lib/data/demo-repo';
import { paginaEstadoHtml } from '@/lib/pagina-estado';
import { destinoSeguro } from '@/lib/destino-login';
import { mensagemErroCamera, plataformaDoUserAgent } from '@/lib/dispositivo';
import { dimensoesDeAnalise, lerQrDePixels } from '@/lib/qr-leitura';
import { matrizQr, QR_MARGEM_MODULOS } from '@/lib/pptx/qr-png';

const UA = {
  iphone16: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  chromeIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  instagramIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 356.0.0.24.108',
  android: 'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  whatsappAndroid: 'Mozilla/5.0 (Linux; Android 14; SM-A546E; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 WhatsApp/2.24',
  desktop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

const acessar = (codigo: string, headers: Record<string, string> = {}) =>
  GET(new NextRequest(`https://plaquinhas.exemplo.com.br/r/${codigo}`, { headers }), { params: Promise.resolve({ codigo }) });

describe('rota pública /r/CODIGO', () => {
  beforeEach(() => {
    process.env.DEMO_MODE = 'true';
    reiniciarDemo();
  });
  afterEach(() => {
    delete process.env.DEMO_MODE;
  });

  it('plaquinha ativa redireciona em todo navegador, sem cookie nem sessão', async () => {
    for (const [nome, ua] of Object.entries(UA)) {
      const res = await acessar('DEMO2K7M', { 'user-agent': ua, 'x-forwarded-for': `10.0.0.${nome.length}` });
      expect(res.status, nome).toBe(302);
      expect(res.headers.get('location'), nome).toContain('/r/DEMO2K7M/demo'); // na demonstração não sai do site
    }
  });

  it('nunca manda o visitante para outro endereço quando não há destino: a página de estado fica em /r/CODIGO', async () => {
    for (const [codigo, status, titulo] of [
      ['DEMO4BQE', 200, 'Plaquinha ainda não ativada'],
      ['DEMO2MKD', 200, 'Plaquinha desativada'],
      ['ZZZZ9999', 404, 'Plaquinha não encontrada'],
      ['a%20b', 404, 'Plaquinha não encontrada'],
    ] as const) {
      const res = await acessar(codigo, { 'user-agent': UA.iphone16 });
      expect(res.status, codigo).toBe(status);
      expect(res.headers.get('location'), codigo).toBeNull();
      expect(res.headers.get('content-type')).toContain('text/html');
      expect(await res.text()).toContain(titulo);
    }
  });

  it('nenhuma resposta pode ser guardada em cache (navegador, CDN ou proxy)', async () => {
    for (const codigo of ['DEMO2K7M', 'DEMO4BQE', 'ZZZZ9999']) {
      const res = await acessar(codigo);
      expect(res.headers.get('cache-control')).toMatch(/no-store/);
      expect(res.headers.get('cache-control')).toMatch(/private/);
      expect(res.headers.get('cdn-cache-control')).toBe('no-store');
      expect(res.headers.get('set-cookie')).toBeNull();
    }
  });

  it('o aparelho que viu "não ativada" passa a ser redirecionado assim que a plaquinha é ativada', async () => {
    const { DemoRepo } = await import('@/lib/data/demo-repo');
    const repo = new DemoRepo();
    const p = (await repo.buscarPorCodigo('DEMO4BQE'))!;
    const cabecalhos = { 'user-agent': UA.iphone16, 'x-forwarded-for': '200.200.200.1' };
    expect((await acessar('DEMO4BQE', cabecalhos)).status).toBe(200);
    expect((await acessar('demo4bqe', cabecalhos)).status).toBe(200);

    // ativação feita "em outro aparelho" (o do administrador)
    await repo.configurar(p.id, {
      clienteId: null,
      novoCliente: { nome_empresa: 'Cliente Novo', responsavel: null, whatsapp: null, observacoes: null },
      destino: { tipo: 'site', valor: 'https://novo.exemplo.com.br', url: 'https://novo.exemplo.com.br' },
    });

    expect((await acessar('DEMO4BQE', cabecalhos)).status).toBe(302); // mesmo aparelho de antes
    expect((await acessar('DEMO4BQE', { 'user-agent': UA.android })).status).toBe(302); // aparelho que nunca acessou
    expect((await acessar('demo4bqe')).status).toBe(302); // minúsculas, sem cabeçalho nenhum
  });
});

describe('página de estado', () => {
  it('é HTML autossuficiente (sem script, sem recurso externo) e não reflete entrada maliciosa', () => {
    const html = paginaEstadoHtml('aguardando', 'ABCD1234');
    expect(html).not.toMatch(/<script|<link|src=/i);
    expect(html).toContain('href="/r/ABCD1234"');
    expect(html).toContain('/painel/configurar?codigo=ABCD1234');
    const sujo = paginaEstadoHtml('nao-encontrada', '"><script>alert(1)</script>' as string);
    expect(sujo).not.toContain('<script>');
    expect(sujo).not.toContain('Código');
  });
  it('só oferece "Configurar agora" quando a plaquinha existe e aguarda configuração', () => {
    expect(paginaEstadoHtml('desativada', 'ABCD1234')).not.toContain('/painel/configurar');
    expect(paginaEstadoHtml('nao-encontrada', 'ABCD1234')).not.toContain('/painel/configurar');
  });
});

describe('volta ao painel depois do login', () => {
  it('aceita só caminhos internos do painel', () => {
    expect(destinoSeguro('/painel/configurar?codigo=K7M2QX9P')).toBe('/painel/configurar?codigo=K7M2QX9P');
    expect(destinoSeguro('/painel/lotes/abc-123')).toBe('/painel/lotes/abc-123');
    for (const ruim of [null, '', 'https://mal.com', '//mal.com', '/painel//mal.com', '/painel/../x', '/login', '/painelx', '/painel?x=<script>', 'javascript:alert(1)']) {
      expect(destinoSeguro(ruim), String(ruim)).toBe('/painel');
    }
  });
});

describe('detecção de aparelho', () => {
  it('reconhece iPhone (Safari, Chrome e navegadores internos), iPad e Android', () => {
    expect(plataformaDoUserAgent(UA.iphone16)).toBe('ios');
    expect(plataformaDoUserAgent(UA.chromeIos)).toBe('ios');
    expect(plataformaDoUserAgent(UA.instagramIos)).toBe('ios');
    expect(plataformaDoUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.1 Safari/605.1.15', 5)).toBe('ios');
    expect(plataformaDoUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.1 Safari/605.1.15', 0)).toBe('outro');
    expect(plataformaDoUserAgent(UA.android)).toBe('android');
    expect(plataformaDoUserAgent(UA.desktop)).toBe('outro');
  });
  it('mensagens de câmera dizem o que fazer em cada caso', () => {
    expect(mensagemErroCamera('NotAllowedError', 'ios')).toMatch(/Ajustes do Site/);
    expect(mensagemErroCamera('NotAllowedError', 'android')).toMatch(/cadeado/);
    expect(mensagemErroCamera('NotFoundError', 'ios')).toMatch(/Nenhuma câmera/);
    expect(mensagemErroCamera('NotReadableError', 'android')).toMatch(/em uso/);
    expect(mensagemErroCamera(undefined, 'outro')).toMatch(/Ler de uma foto/);
  });
});

describe('leitor de QR em JavaScript puro (caminho usado no Safari/iPhone)', () => {
  /** Desenha o QR num "quadro de câmera" RGBA: fundo cinza, QR deslocado, com a escala dada. */
  function quadro(url: string, escala: number, larg: number, alt: number, invertido = false) {
    const m = matrizQr(url);
    const px = new Uint8ClampedArray(larg * alt * 4).fill(invertido ? 30 : 170);
    for (let i = 3; i < px.length; i += 4) px[i] = 255;
    const ox = Math.floor((larg - m.length * escala) / 2) + 7;
    const oy = Math.floor((alt - m.length * escala) / 2) - 5;
    for (let y = 0; y < m.length * escala; y++) {
      for (let x = 0; x < m.length * escala; x++) {
        const preto = m[Math.floor(y / escala)][Math.floor(x / escala)];
        const v = preto !== invertido ? 0 : 255;
        const o = ((oy + y) * larg + ox + x) * 4;
        px[o] = px[o + 1] = px[o + 2] = v;
      }
    }
    return px;
  }
  const url = 'https://plaquinhasnfc-three.vercel.app/r/K7M2QX9P';

  it('lê o link da plaquinha num quadro de vídeo 640 × 480', () => {
    expect(lerQrDePixels(quadro(url, 6, 640, 480), 640, 480)).toBe(url);
  });
  it('lê QR pequeno e QR em cores invertidas', () => {
    expect(lerQrDePixels(quadro(url, 3, 480, 360), 480, 360)).toBe(url);
    expect(lerQrDePixels(quadro(url, 6, 640, 480, true), 640, 480)).toBe(url);
  });
  it('quadro sem QR devolve null (não inventa leitura)', () => {
    expect(lerQrDePixels(new Uint8ClampedArray(320 * 240 * 4).fill(128), 320, 240)).toBeNull();
  });
  it('a matriz usada na impressão é a mesma que a biblioteca qrcode gera', () => {
    const ref = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules;
    const m = matrizQr(url);
    const mg = QR_MARGEM_MODULOS;
    expect(m.length).toBe(ref.size + 2 * mg);
    for (let y = 0; y < ref.size; y++) for (let x = 0; x < ref.size; x++) expect(m[y + mg][x + mg]).toBe(ref.get(y, x) === 1);
  });
  it('reduz fotos grandes mantendo a proporção', () => {
    expect(dimensoesDeAnalise(4032, 3024, 900)).toEqual({ w: 900, h: 675 });
    expect(dimensoesDeAnalise(640, 480)).toEqual({ w: 640, h: 480 });
  });
});
