'use client';

import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { Medicamento, Perfil } from '@/types/farmacia';
import { Lock, CheckCircle2, ClipboardCheck } from 'lucide-react';

interface ResumenCorteEnviado {
  efectivo: number;
  tarjeta: number;
  totalDeclarado: number;
  totalMostradorSistema: number;
  totalConsultasTurno: number;
  diferencia: number;
}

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
  const [resumenEnviado, setResumenEnviado] = useState<ResumenCorteEnviado | null>(null);

  const storageKey = `arqueo_ciego_${perfil.id}`;

  const stockTotal = (med: Medicamento) =>
    (med.lotes || []).reduce((acc, l) => acc + l.cantidad_actual, 0);

  // Congela los 3 medicamentos sorteados en localStorage hasta que se envíe el corte
  useEffect(() => {
    if (medicamentos.length === 0) return;

    try {
      const guardado = localStorage.getItem(storageKey);
      if (guardado) {
        const idsGuardados: string[] = JSON.parse(guardado);
        const validos = idsGuardados
          .filter((id) => medicamentos.some((m) => m.id === id))
          .slice(0, 3);
        if (validos.length > 0) {
          setIdsSorteados(validos);
          return;
        }
      }
    } catch {
      // Si localStorage falla, genera sorteo nuevo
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
      // Ignorar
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
      const { data: ultimoCorte } = await supabase
        .from('cortes_caja')
        .select('created_at')
        .eq('usuario_id', perfil.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const hace14Horas = new Date(Date.now() - 14 * 60 * 60 * 1000).toISOString();
      const fechaInicio =
        ultimoCorte?.created_at && ultimoCorte.created_at > hace14Horas
          ? ultimoCorte.created_at
          : hace14Horas;

      const { data: ventasTurno, error: errVentas } = await supabase
        .from('movimientos_inventario')
        .select('cantidad, precio_unitario, motivo')
        .eq('usuario_id', perfil.id)
        .eq('tipo', 'venta')
        .gte('created_at', fechaInicio);

      if (errVentas) throw errVentas;

      const listaVentas = ventasTurno || [];

      // Solo se exige dinero por ventas "Fuera de Consulta" (las de consulta las cobró el Doctor)
      const totalMostradorSistema = listaVentas
        .filter((v) => !(v.motivo || '').includes('con consulta'))
        .reduce((acc, v) => acc + Math.abs(v.cantidad) * Number(v.precio_unitario), 0);

      const totalConsultasTurno = listaVentas
        .filter((v) => (v.motivo || '').includes('con consulta'))
        .reduce((acc, v) => acc + Math.abs(v.cantidad) * Number(v.precio_unitario), 0);

      const efecNum = Number(efectivo) || 0;
      const tarjNum = Number(tarjeta) || 0;
      const totalDeclarado = efecNum + tarjNum;
      const diferencia = Number((totalDeclarado - totalMostradorSistema).toFixed(2));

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

      const tieneAlertas = diferencia < -5 || hayDiscrepanciaStock;

      const { error: errInsert } = await supabase.from('cortes_caja').insert({
        usuario_id: perfil.id,
        fecha_inicio: fechaInicio,
        efectivo_declarado: efecNum,
        tarjeta_declarada: tarjNum,
        total_sistema: totalMostradorSistema,
        diferencia,
        arqueo_detalle: detalleArqueo,
        tiene_alertas: tieneAlertas,
        notas: notas.trim() || null,
      });

      if (errInsert) throw errInsert;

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
      setResumenEnviado({
        efectivo: efecNum,
        tarjeta: tarjNum,
        totalDeclarado,
        totalMostradorSistema,
        totalConsultasTurno,
        diferencia,
      });
      onCorteCompletado();
    } catch (err: any) {
      alert('Error al guardar corte: ' + err.message);
    } finally {
      setEnviando(false);
    }
  };

  if (resumenEnviado) {
    return (
      <div className="max-w-lg mx-auto bg-white p-8 rounded-2xl border border-emerald-200 space-y-5 shadow-sm">
        <div className="text-center space-y-2">
          <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
          <h2 className="text-xl font-bold text-slate-900">Cierre de Turno Enviado</h2>
          <p className="text-xs text-slate-500">
            Resumen automático de tu turno registrado en administración:
          </p>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5 text-sm">
          <div className="flex justify-between">
            <span className="text-slate-600">Ventas fuera de consulta (a entregar):</span>
            <span className="font-bold text-slate-900">
              ${resumenEnviado.totalMostradorSistema.toFixed(2)}
            </span>
          </div>
          <div className="flex justify-between text-xs text-slate-500 pl-2">
            <span>• Efectivo entregado:</span>
            <span>${resumenEnviado.efectivo.toFixed(2)}</span>
          </div>
          <div className="flex justify-between text-xs text-slate-500 pl-2">
            <span>• Transferencias / Vouchers:</span>
            <span>${resumenEnviado.tarjeta.toFixed(2)}</span>
          </div>
          <div className="flex justify-between border-t border-slate-200 pt-2">
            <span className="text-slate-700 font-medium">Total entregado:</span>
            <span className="font-bold text-emerald-700">
              ${resumenEnviado.totalDeclarado.toFixed(2)}
            </span>
          </div>
          <div className="flex justify-between border-t border-slate-200 pt-2">
            <span className="text-slate-700 font-medium">Diferencia ventas mostrador:</span>
            <span
              className={`font-bold ${
                resumenEnviado.diferencia < -5
                  ? 'text-red-600'
                  : resumenEnviado.diferencia > 5
                  ? 'text-blue-600'
                  : 'text-emerald-700'
              }`}
            >
              {resumenEnviado.diferencia >= 0
                ? `+$${resumenEnviado.diferencia.toFixed(2)}`
                : `-$${Math.abs(resumenEnviado.diferencia).toFixed(2)}`}
            </span>
          </div>
          <div className="flex justify-between border-t border-slate-200 pt-2 text-xs text-blue-800">
            <span>Salidas con consulta (cobradas por Doctor):</span>
            <span className="font-semibold">
              ${resumenEnviado.totalConsultasTurno.toFixed(2)}
            </span>
          </div>
        </div>

        <p className="text-xs text-slate-500 text-center">
          El conteo físico de los 3 medicamentos quedó enviado para revisión. Ya puedes cerrar tu sesión.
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
          <span>Cierre de Turno y Conteo Rápido</span>
        </div>
        <p className="text-xs text-slate-500 mt-1">
          Declara únicamente el dinero cobrado <strong>fuera de consulta</strong> (si no hubo ventas fuera de consulta, escribe 0) y cuenta los 3 medicamentos del anaquel.
        </p>
      </div>

      {/* Parte 1: Dinero cobrado fuera de consulta */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Efectivo cobrado fuera de consulta ($) *
          </label>
          <input
            type="number"
            step="0.01"
            min={0}
            required
            value={efectivo}
            onChange={(e) => setEfectivo(e.target.value)}
            placeholder="0.00"
            className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-slate-900 font-semibold"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Transferencias / Vouchers fuera de consulta ($)
          </label>
          <input
            type="number"
            step="0.01"
            min={0}
            value={tarjeta}
            onChange={(e) => setTarjeta(e.target.value)}
            placeholder="0.00"
            className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-slate-900 font-semibold"
          />
        </div>
      </div>

      {/* Parte 2: Arqueo sorpresa de 3 productos */}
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
          placeholder="Ej: Todo sin novedad..."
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