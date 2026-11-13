/**
 * Leitura de QR Code a partir de pixels (RGBA), com jsQR: JavaScript puro, funciona em
 * qualquer navegador com <canvas> (Safari/iPhone, Chrome, Firefox, navegadores internos).
 * A BarcodeDetector API, usada antes, não existe no Safari.
 */
import jsQR from 'jsqr';

export function lerQrDePixels(dados: Uint8ClampedArray, largura: number, altura: number): string | null {
  const r = jsQR(dados, largura, altura, { inversionAttempts: 'attemptBoth' });
  const texto = r?.data?.trim();
  return texto ? texto : null;
}

/** Dimensões para analisar um quadro: reduz imagens grandes (mais rápido) sem distorcer. */
export function dimensoesDeAnalise(largura: number, altura: number, maximo = 720) {
  const fator = Math.min(1, maximo / Math.max(largura, altura, 1));
  return { w: Math.max(1, Math.round(largura * fator)), h: Math.max(1, Math.round(altura * fator)) };
}
