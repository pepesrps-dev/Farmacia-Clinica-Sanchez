'use client';

import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { Medicamento, Perfil } from '@/types/farmacia';
import { Lock, CheckCircle2, ClipboardCheck } from 'lucide-react';

export default function CorteCiego({
  perfil,
  medicamentos,
  onCorteCompletado,
}: {
  perfil: Perfil;
  medicamentos: Medicamento[];
  onCorteCompletado: () => void;
}) {
  const [efectivo, setEfectivo] = useState('');
  const [tarjeta, setTarjeta] = useState('');
  const [notas, setNotas] = useState('');
  const [conteosFisicos, setConteosFisicos] = useState<Record<string, string>>({});
  const [idsSorteados, setIdsSorteados] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [enviadoOk, setEnviadoOk] = useState(false);

  const storageKey = `arqueo_ciego_${perfil.id}`;

  const stockTotal = (med: Medicamento) =>
    (med.lotes || []).reduce((acc, l) => acc + l.cantidad_actual, 0);

  // Congela los 5 medicamentos sorteados en localStorage hasta que se envíe el corte
  useEffect(() => {
    if (medicamentos.length === 0) return;

    try {
      const guardado = localStorage.getItem(storageKey);
      if (guardado) {
        const idsGuardados: string[] = JSON.parse(guardado);
        const validos = idsGuardados.filter((id) =>
          medicamentos.some((m) => m.id === id)
        );
        if (validos.length > 0) {
          setIdsSorteados(validos);
          return;
        }
      }
    } catch {
      // Si localStorage falla o tiene datos corruptos, genera un sorteo nuevo
    }

    const conStock = medicamentos.filter((m) => stockTotal(m) > 0);
    const copia = [...conStock];
    for (let i = copia.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copia[i], copia[j]] = [copia[j], copia[i]];
    }

    const elegidos = copia.slice(0, 3).map((m) => m.id);
    setIdsSorteados(elegidos);

    try {
      localStorage.setItem(storageKey, JSON.stringify(elegidos));
    } catch {
      // Ignorar si el navegador restringe almacenamiento
    }
  }, [medicamentos, storageKey]);

  const muestraSorpresa = useMemo(() => {
    return idsSorteados
      .map((id) => medicamentos.find((m) => m.id === id))
      .filter((m): m is Medicamento => Boolean(m));
  }, [idsSorteados, medicamentos]);

  const registrarCorte = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnviando(true);

    try {
      // 1. Obtener ventas registradas por este usuario desde su último corte (o últimas 14 hrs)
      const hace14Horas = new Date(Date.now() - 14 * 60 * 60 * 1000).toISOString();

      const { data: ventasTurno, error: errVentas } = await supabase
        .from('movimientos_inventario')
        .select('cantidad, precio_unitario')
        .eq('usuario_id', perfil.id)
        .eq('tipo', 'venta')
        .gte('created_at', hace14Horas);

      if (errVentas) throw errVentas;

      const totalSistema = (ventasTurno || []).reduce(
        (acc, v) => acc + Math.abs(v.cantidad) * Number(v.precio_unitario),
        0
      );

      const efecNum = Number(efectivo) || 0;
      const tarjNum = Number(tarjeta) || 0;
      const totalDeclarado = efecNum + tarjNum;
      const diferencia = Number((totalDeclarado - totalSistema).toFixed(2));

      // 2. Evaluar los 5 medicamentos del arqueo sorpresa contra el stock real actual
      let hayDiscrepanciaStock = false;
      const detalleArqueo = muestraSorpresa.map((med) => {
        const esperado = stockTotal(med);
        const contado = Number(conteosFisicos[med.id] ?? 0);
        const diff = contado - esperado;
        if (diff !== 0) hayDiscrepanciaStock = true;
        return {
          medicamento_id: med.id,
          nombre: med.nombre_comercial,
          esperado_sistema: esperado,
          contado_fisico: contado,
          diferencia: diff,
        };
      });

      const tieneAlertas = diferencia < -5 || hayDiscrepanciaStock; // Tolerancia $5 pesos por redondeo

      const { error: errInsert } = await supabase.from('cortes_caja').insert({
        usuario_id: perfil.id,
        fecha_inicio: hace14Horas,
        efectivo_declarado: efecNum,
        tarjeta_declarada: tarjNum,
        total_sistema: totalSistema,
        diferencia,
        arqueo_detalle: detalleArqueo,
        tiene_alertas: tieneAlertas,
        notas: notas.trim() || null,
      });

      if (errInsert) throw errInsert;

      // Liberar el sorteo congelado solo hasta que el corte quedó guardado en BD
      try {
        localStorage.removeItem(storageKey);
      } catch {
        // Ignorar
      }

      setEfectivo('');
      setTarjeta('');
      setNotas('');
      setConteosFisicos({});
      setIdsSorteados([]);
      setEnviadoOk(true);
      onCorteCompletado();
    } catch (err: any) {
      alert('Error al guardar corte: ' + err.message);
    } finally {
      setEnviando(false);
    }
  };

  if (enviadoOk) {
    return (
      <div className="max-w-lg mx-auto bg-white p-8 rounded-2xl border border-emerald-200 text-center space-y-3">
        <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
        <h2 className="text-xl font-bold text-slate-900">Corte y Arqueo Enviados</h2>
        <p className="text-sm text-slate-600">
          Tu cierre de turno quedó registrado en la bitácora de administración. Ya puedes cerrar tu sesión.
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={registrarCorte}
      className="max-w-2xl mx-auto bg-white p-6 rounded-2xl shadow-sm border border-slate-200 space-y-6"
    >
      <div className="border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2 font-bold text-slate-900 text-lg">
          <Lock className="w-5 h-5 text-slate-700" />
          <span>Corte de Caja Ciego y Conteo Rápido</span>
        </div>
        <p className="text-xs text-slate-500 mt-1">
          Cuenta el dinero físico en caja y las cajas de los medicamentos solicitados antes de cerrar turno.
        </p>
      </div>

      {/* Parte 1: Dinero contado */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Efectivo contado en caja ($) *
          </label>
          <input
            type="number"
            step="0.01"
            required
            value={efectivo}
            onChange={(e) => setEfectivo(e.target.value)}
            placeholder="0.00"
            className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-slate-900 font-semibold"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Vouchers / Transferencias ($)
          </label>
          <input
            type="number"
            step="0.01"
            value={tarjeta}
            onChange={(e) => setTarjeta(e.target.value)}
            placeholder="0.00"
            className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-slate-900 font-semibold"
          />
        </div>
      </div>

      {/* Parte 2: Arqueo sorpresa congelado */}
      {muestraSorpresa.length > 0 && (
        <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
          <div className="flex items-center gap-2 font-semibold text-slate-800 text-sm">
            <ClipboardCheck className="w-4 h-4 text-emerald-600" />
            <span>Arqueo Físico Obligatorio (Cuenta cuántas cajas hay en anaquel):</span>
          </div>
          <div className="space-y-2.5">
            {muestraSorpresa.map((med) => (
              <div
                key={med.id}
                className="flex items-center justify-between gap-3 bg-white p-2.5 rounded-lg border border-slate-200"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">{med.nombre_comercial}</p>
                  <p className="text-xs text-slate-400">{med.presentacion}</p>
                </div>
                <input
                  type="number"
                  required
                  min={0}
                  value={conteosFisicos[med.id] ?? ''}
                  onChange={(e) =>
                    setConteosFisicos((prev) => ({ ...prev, [med.id]: e.target.value }))
                  }
                  placeholder="Cajas"
                  className="w-24 border border-slate-300 rounded-lg px-3 py-1.5 text-sm text-center font-bold text-slate-900"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Observaciones del turno (opcional)
        </label>
        <input
          type="text"
          value={notas}
          onChange={(e) => setNotas(e.target.value)}
          placeholder="Ej: Se dejó fondo de $500 en caja..."
          className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
        />
      </div>

      <button
        type="submit"
        disabled={enviando}
        className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl transition"
      >
        {enviando ? 'Enviando cierre...' : 'Finalizar Turno y Enviar Corte'}
      </button>
    </form>
  );
}