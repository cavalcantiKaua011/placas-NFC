'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, ImageUp, Loader2, X } from 'lucide-react';
import { detectarRecursos, mensagemErroCamera, type Recursos } from '@/lib/dispositivo';
import { dimensoesDeAnalise, lerQrDePixels } from '@/lib/qr-leitura';

interface DetectorLike {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
type DetectorCtor = (new (opts: { formats: string[] }) => DetectorLike) & { getSupportedFormats?: () => Promise<string[]> };

/** Detector nativo, quando o navegador tem (Chrome/Android). No Safari não existe: retorna null. */
async function detectorNativo(): Promise<DetectorLike | null> {
  try {
    const Ctor = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
    if (!Ctor) return null;
    const formatos = (await Ctor.getSupportedFormats?.()) ?? ['qr_code'];
    return formatos.includes('qr_code') ? new Ctor({ formats: ['qr_code'] }) : null;
  } catch {
    return null;
  }
}

/**
 * Leitor de QR Code para iPhone e Android.
 * 1. Câmera ao vivo dentro da página: usa o detector nativo quando existe e, sempre que ele
 *    faltar ou falhar, o jsQR (JavaScript puro, funciona no Safari).
 * 2. "Ler de uma foto": abre a câmera/galeria do sistema. Funciona mesmo quando o navegador
 *    não libera a câmera ao vivo (navegadores internos de aplicativos, permissão negada).
 * 3. Câmera nativa do aparelho: abre o link da plaquinha, que traz o atalho "Configurar agora".
 */
export function ScannerQr({ onLeitura }: { onLeitura: (texto: string) => void }) {
  const [rec, setRec] = useState<Recursos | null>(null);
  const [ativo, setAtivo] = useState(false);
  const [iniciando, setIniciando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [lendoFoto, setLendoFoto] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fotoRef = useRef<HTMLInputElement>(null);
  const aoLer = useRef(onLeitura);
  aoLer.current = onLeitura;

  useEffect(() => setRec(detectarRecursos()), []);

  useEffect(() => {
    if (!ativo) return;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelado = false;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    (async () => {
      setIniciando(true);
      try {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        } catch (e) {
          // Alguns aparelhos recusam a restrição de câmera traseira: tenta qualquer câmera.
          if ((e as { name?: string })?.name !== 'OverconstrainedError') throw e;
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
        const video = videoRef.current;
        if (cancelado || !video) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        // Exigências do Safari no iPhone para tocar vídeo dentro da página, sem tela cheia.
        video.setAttribute('playsinline', 'true');
        video.muted = true;
        video.srcObject = stream;
        await video.play();
        setIniciando(false);

        let nativo = await detectorNativo();
        const quadro = async () => {
          if (cancelado) return;
          const v = videoRef.current;
          if (v && v.readyState >= 2 && v.videoWidth > 0) {
            let texto: string | null = null;
            if (nativo) {
              try {
                texto = (await nativo.detect(v))[0]?.rawValue ?? null;
              } catch {
                nativo = null; // detector nativo falhou: segue só com o jsQR
              }
            }
            if (!texto && ctx) {
              const { w, h } = dimensoesDeAnalise(v.videoWidth, v.videoHeight);
              canvas.width = w;
              canvas.height = h;
              ctx.drawImage(v, 0, 0, w, h);
              texto = lerQrDePixels(ctx.getImageData(0, 0, w, h).data, w, h);
            }
            if (texto && !cancelado) {
              aoLer.current(texto);
              setAtivo(false);
              return;
            }
          }
          timer = setTimeout(quadro, 160);
        };
        quadro();
      } catch (e) {
        if (!cancelado) {
          setErro(mensagemErroCamera((e as { name?: string })?.name, detectarRecursos().plataforma));
          setAtivo(false);
        }
      } finally {
        setIniciando(false);
      }
    })();

    return () => {
      cancelado = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [ativo]);

  const lerFoto = useCallback(async (arquivo: File | undefined) => {
    if (!arquivo) return;
    setErro(null);
    setLendoFoto(true);
    const href = URL.createObjectURL(arquivo);
    try {
      const img = new Image();
      await new Promise<void>((ok, falha) => {
        img.onload = () => ok();
        img.onerror = () => falha(new Error('imagem'));
        img.src = href;
      });
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('canvas');
      let texto: string | null = null;
      // Duas tentativas: reduzida (rápida) e maior (QR pequeno dentro da foto).
      for (const maximo of [900, 1800]) {
        const { w, h } = dimensoesDeAnalise(img.naturalWidth, img.naturalHeight, maximo);
        canvas.width = w;
        canvas.height = h;
        ctx.drawImage(img, 0, 0, w, h);
        texto = lerQrDePixels(ctx.getImageData(0, 0, w, h).data, w, h);
        if (texto) break;
      }
      if (texto) aoLer.current(texto);
      else setErro('Não encontramos um QR Code nessa foto. Tire a foto mais de perto, com boa luz e sem reflexo, ou digite o código.');
    } catch {
      setErro('Não foi possível abrir essa imagem. Tente outra foto ou digite o código.');
    } finally {
      URL.revokeObjectURL(href);
      setLendoFoto(false);
      if (fotoRef.current) fotoRef.current.value = '';
    }
  }, []);

  if (!rec) return null;

  return (
    <div>
      {ativo ? (
        <div className="relative overflow-hidden rounded-lg border border-line bg-black">
          <video ref={videoRef} className="aspect-square w-full object-cover sm:aspect-video" muted playsInline autoPlay aria-label="Câmera para leitura do QR Code" />
          <div className="pointer-events-none absolute inset-[18%] rounded-xl border-2 border-accent/80" aria-hidden />
          {iniciando && (
            <p className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-2 text-xs text-zinc-200">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Abrindo a câmera…
            </p>
          )}
          <button type="button" onClick={() => setAtivo(false)} className="btn-secondary absolute right-2 top-2 h-8 px-2">
            <X className="h-4 w-4" aria-hidden /> Fechar
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row">
          {rec.camera && (
            <button type="button" className="btn-secondary w-full sm:w-auto" onClick={() => { setErro(null); setAtivo(true); }}>
              <Camera className="h-4 w-4" aria-hidden /> Escanear QR com a câmera
            </button>
          )}
          <button type="button" className="btn-secondary w-full sm:w-auto" onClick={() => fotoRef.current?.click()} disabled={lendoFoto}>
            {lendoFoto ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ImageUp className="h-4 w-4" aria-hidden />}
            Ler de uma foto
          </button>
          <input
            ref={fotoRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            tabIndex={-1}
            aria-label="Foto do QR Code"
            onChange={(e) => lerFoto(e.target.files?.[0])}
          />
        </div>
      )}
      {erro && <p role="alert" className="mt-2 text-sm text-red-300">{erro}</p>}
      {!ativo && (
        <p className="hint">
          {!rec.camera && (rec.contextoSeguro ? 'Este navegador não libera a câmera dentro da página. ' : 'A câmera dentro da página só funciona em HTTPS. ')}
          Outra opção: abra a câmera do celular, aponte para o QR, toque no link que aparecer e depois em “Configurar agora”.
        </p>
      )}
    </div>
  );
}
