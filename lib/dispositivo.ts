/**
 * Detecção de plataforma e de recursos REAIS do navegador (sem dependências de servidor).
 * Nada aqui "simula" suporte: cada recurso só é dado como disponível se a API existir.
 */
export type Plataforma = 'ios' | 'android' | 'outro';

export function plataformaDoUserAgent(ua: string, maxTouchPoints = 0): Plataforma {
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  // iPadOS se apresenta como Mac; a diferença é a tela de toque.
  if (/Macintosh/i.test(ua) && maxTouchPoints > 1) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'outro';
}

export interface Recursos {
  plataforma: Plataforma;
  /** Página em HTTPS (ou localhost): exigido para câmera e NFC. */
  contextoSeguro: boolean;
  /** getUserMedia existe: dá para abrir a câmera dentro da página. */
  camera: boolean;
  /** Web NFC (NDEFReader) existe: hoje, só Chrome no Android. Safari/iPhone não tem. */
  webNfc: boolean;
}

/** Só chame no navegador (dentro de useEffect). */
export function detectarRecursos(): Recursos {
  const w = window as unknown as { NDEFReader?: unknown; isSecureContext?: boolean };
  const contextoSeguro = w.isSecureContext === true;
  return {
    plataforma: plataformaDoUserAgent(navigator.userAgent, navigator.maxTouchPoints),
    contextoSeguro,
    camera: contextoSeguro && typeof navigator.mediaDevices?.getUserMedia === 'function',
    webNfc: contextoSeguro && typeof w.NDEFReader === 'function',
  };
}

/** Mensagem clara para cada falha de câmera (nomes de erro padronizados do getUserMedia). */
export function mensagemErroCamera(nome: string | undefined, plataforma: Plataforma): string {
  switch (nome) {
    case 'NotAllowedError':
    case 'SecurityError':
      return plataforma === 'ios'
        ? 'A câmera está bloqueada para este site. No iPhone: toque em "aA" (ou no ícone à esquerda do endereço) → Ajustes do Site → Câmera → Permitir. Depois toque em "Escanear" de novo.'
        : 'A câmera está bloqueada para este site. Toque no cadeado ao lado do endereço → Permissões → Câmera → Permitir. Depois toque em "Escanear" de novo.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'Nenhuma câmera encontrada neste aparelho. Use "Ler de uma foto" ou digite o código.';
    case 'NotReadableError':
    case 'AbortError':
      return 'A câmera está em uso por outro aplicativo. Feche o outro app e tente de novo, ou use "Ler de uma foto".';
    default:
      return 'Não foi possível abrir a câmera neste navegador. Use "Ler de uma foto" ou digite o código.';
  }
}
