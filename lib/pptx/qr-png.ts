import { deflateSync } from 'node:zlib';
import QRCode from 'qrcode';

/**
 * QR Code em PNG para impressão: módulos pretos puros sobre branco, sem suavização.
 * - ~1200 px de lado → acima de 1000 dpi em 3 cm (impressão nítida).
 * - Sem margem dentro da imagem: os módulos ocupam os 3 × 3 cm inteiros. A zona de silêncio
 *   é o branco da arte entre o QR e as cantoneiras (3 mm de cada lado, ~3 módulos).
 * - Correção de erro "M" (15%): bom equilíbrio entre tamanho do módulo e tolerância a riscos.
 * - PNG de 1 bit (preto/branco) escrito direto: é exato (sem cinza nas bordas), pesa ~2 KB e
 *   leva ~1 ms, o que permite gerar centenas de unidades por arquivo dentro do tempo do servidor.
 */
export const QR_MARGEM_MODULOS = 0;
const LADO_ALVO_PX = 1200;

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function bloco(tipo: string, dados: Uint8Array) {
  const out = Buffer.alloc(12 + dados.length);
  out.writeUInt32BE(dados.length, 0);
  out.write(tipo, 4, 'ascii');
  out.set(dados, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + dados.length)), 8 + dados.length);
  return out;
}

/** Matriz do QR (true = módulo preto) com a margem já incluída. */
export function matrizQr(url: string): boolean[][] {
  const { modules } = QRCode.create(url, { errorCorrectionLevel: 'M' });
  const n = modules.size;
  const lado = n + 2 * QR_MARGEM_MODULOS;
  return Array.from({ length: lado }, (_, y) =>
    Array.from({ length: lado }, (_, x) => {
      const mx = x - QR_MARGEM_MODULOS;
      const my = y - QR_MARGEM_MODULOS;
      return mx >= 0 && my >= 0 && mx < n && my < n && modules.get(my, mx) === 1;
    }),
  );
}

export async function qrPng(url: string): Promise<Uint8Array> {
  const matriz = matrizQr(url);
  const lado = matriz.length;
  const escala = Math.max(8, Math.ceil(LADO_ALVO_PX / lado));
  const px = lado * escala;
  const bytesLinha = Math.ceil(px / 8);

  // Escala de cinza de 1 bit: 0 = preto, 1 = branco. Cada linha começa com o byte de filtro 0.
  const bruto = Buffer.alloc((bytesLinha + 1) * px);
  const linha = Buffer.alloc(bytesLinha + 1);
  for (let y = 0; y < lado; y++) {
    linha.fill(0);
    for (let x = 0; x < lado; x++) {
      if (matriz[y][x]) continue; // preto: bits ficam 0
      for (let p = x * escala; p < (x + 1) * escala; p++) linha[1 + (p >> 3)] |= 0x80 >> (p & 7);
    }
    for (let k = 0; k < escala; k++) linha.copy(bruto, (y * escala + k) * (bytesLinha + 1));
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(px, 0);
  ihdr.writeUInt32BE(px, 4);
  ihdr[8] = 1; // 1 bit por pixel
  ihdr[9] = 0; // escala de cinza
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloco('IHDR', ihdr),
    bloco('IDAT', deflateSync(bruto, { level: 9 })),
    bloco('IEND', new Uint8Array(0)),
  ]);
  return new Uint8Array(png);
}
