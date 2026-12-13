'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';

interface EscanerCamaraProps {
  onDetectado: (codigo: string) => void;
  textoBoton?: string;
}

export default function EscanerCamara({
  onDetectado,
  textoBoton = 'Escanear con cámara',
}: EscanerCamaraProps) {
  const [abierto, setAbierto] = useState(false);
  const [errorCamara, setErrorCamara] = useState('');
  const corriendoRef = useRef(false);

  const reproducirBeep = () => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1046.5, ctx.currentTime);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } catch {
      // Ignorar si el navegador bloquea audio sin interacción extra
    }
  };

  useEffect(() => {
    if (!abierto) return;

    let cancelado = false;
    let html5QrCode: import('html5-qrcode').Html5Qrcode | null = null;

    const iniciar = async () => {
      setErrorCamara('');
      try {
        const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import('html5-qrcode');
        if (cancelado) return;

        html5QrCode = new Html5Qrcode('lector-camara-farmacia', {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.QR_CODE,
          ],
          verbose: false,
        });

        await html5QrCode.start(
          { facingMode: 'environment' },
          {
            fps: 12,
            qrbox: { width: 280, height: 130 },
          },
          async (codigoLeido) => {
            if (!corriendoRef.current) return;
            corriendoRef.current = false;
            reproducirBeep();

            try {
              await html5QrCode?.stop();
              html5QrCode?.clear();
            } catch {
              // Evita error si ya se estaba deteniendo
            }

            setAbierto(false);
            onDetectado(codigoLeido.trim());
          },
          () => {
            // Frame sin código detectado; continuar escaneando
          }
        );

        corriendoRef.current = true;
      } catch (err: any) {
        setErrorCamara(
          err?.message || 'No se pudo abrir la cámara. Verifica los permisos del navegador.'
        );
      }
    };

    iniciar();

    return () => {
      cancelado = true;
      if (html5QrCode && corriendoRef.current) {
        corriendoRef.current = false;
        html5QrCode
          .stop()
          .then(() => html5QrCode?.clear())
          .catch(() => {});
      }
    };
  }, [abierto, onDetectado]);

  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="inline-flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-700 text-white px-3.5 py-2 rounded-lg text-sm font-medium shrink-0"
      >
        <Camera className="w-4 h-4" />
        <span>{textoBoton}</span>
      </button>

      {abierto && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-4 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900 text-sm">
                Apunta al código de barras de la caja
              </span>
              <button
                type="button"
                onClick={() => setAbierto(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorCamara ? (
              <p className="text-xs text-red-600 bg-red-50 p-3 rounded-lg border border-red-200">
                {errorCamara}
              </p>
            ) : (
              <div
                id="lector-camara-farmacia"
                className="w-full overflow-hidden rounded-xl bg-black min-h-[240px]"
              />
            )}

            <p className="text-xs text-slate-500 text-center">
              Mantén la caja a unos 15–20 cm con buena luz hasta escuchar el pitido.
            </p>
          </div>
        </div>
      )}
    </>
  );
}