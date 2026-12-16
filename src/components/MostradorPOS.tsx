'use client';

import { useState, useRef, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { Medicamento, Perfil } from '@/types/farmacia';
import EscanerCamara from './EscanerCamara';
import {
  Search,
  ShoppingCart,
  AlertTriangle,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  ClipboardCheck,
  DollarSign,
} from 'lucide-react';

interface ItemCarrito {
  medicamento: Medicamento;
  cantidad: number;
}

export default function MostradorPOS({
  perfil,
  medicamentos,
  onRecargar,
}: {
  perfil: Perfil;
  medicamentos: Medicamento[];
  onRecargar: () => void;
}) {
  const [busqueda, setBusqueda] = useState('');
  const [carrito, setCarrito] = useState<ItemCarrito[]>([]);
  const [tipoSalida, setTipoSalida] = useState<'consulta' | 'mostrador'>('consulta');
  const [procesando, setProcesando] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'err'; texto: string } | null>(null);
  const [negadoTexto, setNegadoTexto] = useState('');
  const [medNegadoId, setMedNegadoId] = useState('');
  const inputBusquedaRef = useRef<HTMLInputElement>(null);

  const esAdmin = perfil.rol === 'admin';

  useEffect(() => {
    inputBusquedaRef.current?.focus();
  }, []);

  const stockTotal = (med: Medicamento) =>
    (med.lotes || []).reduce((acc, l) => acc + l.cantidad_actual, 0);

  const filtrados = medicamentos.filter((m) => {
    const q = busqueda.toLowerCase().trim();
    if (!q) return true;
    return (
      m.nombre_comercial.toLowerCase().includes(q) ||
      (m.sustancia_activa || '').toLowerCase().includes(q) ||
      (m.codigo_barras || '').includes(q)
    );
  });

  // Escaneo rápido con Enter (para lector de código de barras USB)
  const manejarEnterBusqueda = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const q = busqueda.trim();
    if (!q) return;
    const exacto = medicamentos.find((m) => m.codigo_barras === q);
    if (exacto) {
      agregarAlCarrito(exacto);
      setBusqueda('');
    }
  };

  // Escaneo con cámara del celular
  const manejarEscaneoCamara = (cod: string) => {
    const exacto = medicamentos.find((m) => m.codigo_barras === cod);
    if (exacto) {
      agregarAlCarrito(exacto);
      setBusqueda('');
    } else {
      setBusqueda(cod);
      setMensaje({
        tipo: 'err',
        texto: `No se encontró ningún medicamento registrado con el código ${cod}.`,
      });
    }
  };

  const agregarAlCarrito = (med: Medicamento) => {
    const disponible = stockTotal(med);
    if (disponible <= 0) {
      setMensaje({
        tipo: 'err',
        texto: `Sin existencia de ${med.nombre_comercial}. Regístralo como "No había".`,
      });
      return;
    }

    setCarrito((prev) => {
      const existe = prev.find((i) => i.medicamento.id === med.id);
      if (existe) {
        if (existe.cantidad + 1 > disponible) {
          setMensaje({
            tipo: 'err',
            texto: esAdmin
              ? `Solo hay ${disponible} cajas disponibles de ${med.nombre_comercial}.`
              : `No hay más cajas disponibles de ${med.nombre_comercial} en el sistema.`,
          });
          return prev;
        }
        return prev.map((i) =>
          i.medicamento.id === med.id ? { ...i, cantidad: i.cantidad + 1 } : i
        );
      }
      return [...prev, { medicamento: med, cantidad: 1 }];
    });
    setMensaje(null);
  };

  const cambiarCantidad = (id: string, delta: number) => {
    setCarrito((prev) =>
      prev
        .map((item) => {
          if (item.medicamento.id !== id) return item;
          const nueva = item.cantidad + delta;
          const max = stockTotal(item.medicamento);
          if (nueva > max) {
            setMensaje({
              tipo: 'err',
              texto: esAdmin
                ? `Solo hay ${max} cajas disponibles de ${item.medicamento.nombre_comercial}.`
                : `No hay más cajas disponibles de ${item.medicamento.nombre_comercial} en el sistema.`,
            });
            return item;
          }
          return { ...item, cantidad: nueva };
        })
        .filter((item) => item.cantidad > 0)
    );
  };

  const totalVenta = carrito.reduce(
    (acc, i) => acc + i.medicamento.precio_venta * i.cantidad,
    0
  );

  // Registrar salida y descontar lotes por caducidad más próxima (FEFO)
  const confirmarVenta = async () => {
    if (carrito.length === 0) return;
    setProcesando(true);
    setMensaje(null);

    const motivoSalida =
      tipoSalida === 'consulta'
        ? 'Venta con consulta (Cobró Doctor)'
        : 'Venta fuera de consulta (Cobro en mostrador)';

    try {
      const movimientosInsertar: any[] = [];

      for (const item of carrito) {
        let restante = item.cantidad;
        const lotesOrdenados = [...(item.medicamento.lotes || [])]
          .filter((l) => l.cantidad_actual > 0)
          .sort((a, b) => a.fecha_caducidad.localeCompare(b.fecha_caducidad));

        for (const lote of lotesOrdenados) {
          if (restante <= 0) break;
          const tomar = Math.min(restante, lote.cantidad_actual);
          movimientosInsertar.push({
            medicamento_id: item.medicamento.id,
            lote_id: lote.id,
            tipo: 'venta',
            cantidad: -tomar,
            precio_unitario: item.medicamento.precio_venta,
            motivo: motivoSalida,
            usuario_id: perfil.id,
          });
          restante -= tomar;
        }

        if (restante > 0) {
          throw new Error(`Stock insuficiente para ${item.medicamento.nombre_comercial}`);
        }
      }

      const { error } = await supabase
        .from('movimientos_inventario')
        .insert(movimientosInsertar);

      if (error) throw error;

      setCarrito([]);
      setMensaje({
        tipo: 'ok',
        texto:
          tipoSalida === 'consulta'
            ? 'Salida por consulta registrada (cobrada por el Doctor).'
            : 'Venta fuera de consulta registrada y sumada a tu corte.',
      });
      setTipoSalida('consulta');
      onRecargar();
      inputBusquedaRef.current?.focus();
    } catch (err: any) {
      setMensaje({ tipo: 'err', texto: err.message || 'Error al registrar salida' });
    } finally {
      setProcesando(false);
    }
  };

  // Candado Anti-Robo: registrar producto negado/no vendido
  const registrarVentaPerdida = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!medNegadoId) return;
    setProcesando(true);

    const med = medicamentos.find((m) => m.id === medNegadoId);
    const stockEnSistema = med ? stockTotal(med) : 0;

    const etiquetaAlerta =
      stockEnSistema > 0
        ? `[ALERTA: Sistema marcaba ${stockEnSistema} pzas] ${negadoTexto || 'Negado en mostrador'}`
        : negadoTexto || 'Sin stock en farmacia';

    const { error } = await supabase.from('movimientos_inventario').insert({
      medicamento_id: medNegadoId,
      lote_id: null,
      tipo: 'venta_perdida',
      cantidad: 0,
      precio_unitario: med?.precio_venta || 0,
      motivo: etiquetaAlerta,
      usuario_id: perfil.id,
    });

    setProcesando(false);
    if (error) {
      setMensaje({ tipo: 'err', texto: error.message });
    } else {
      setMedNegadoId('');
      setNegadoTexto('');
      setMensaje({ tipo: 'ok', texto: 'Registro de medicamento no vendido guardado.' });
      onRecargar();
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Columna Izquierda: Buscador y Catálogo */}
      <div className="lg:col-span-2 space-y-4">
        <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200">
          <div className="flex gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-5 h-5 text-slate-400 absolute left-3 top-3" />
              <input
                ref={inputBusquedaRef}
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                onKeyDown={manejarEnterBusqueda}
                placeholder="Escanea código o escribe nombre / sustancia..."
                className="w-full pl-10 pr-4 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 text-slate-900"
              />
            </div>
            <EscanerCamara textoBoton="Escanear" onDetectado={manejarEscaneoCamara} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[540px] overflow-y-auto pr-1">
          {filtrados.map((med) => {
            const stock = stockTotal(med);
            const sinStock = stock <= 0;
            return (
              <button
                key={med.id}
                onClick={() => agregarAlCarrito(med)}
                disabled={sinStock}
                className={`text-left p-4 rounded-xl border transition ${
                  sinStock
                    ? 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
                    : 'bg-white border-slate-200 hover:border-emerald-500 hover:shadow-sm'
                }`}
              >
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <h3 className="font-semibold text-slate-900">{med.nombre_comercial}</h3>
                    <p className="text-xs text-slate-500">{med.sustancia_activa}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{med.presentacion}</p>
                  </div>
                  <span className="font-bold text-emerald-700 text-lg">
                    ${Number(med.precio_venta).toFixed(2)}
                  </span>
                </div>
                <div className="mt-3 flex items-center justify-between text-xs">
                  <span
                    className={`px-2 py-0.5 rounded-full font-medium ${
                      sinStock
                        ? 'bg-red-100 text-red-700'
                        : stock <= med.stock_minimo
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {esAdmin
                      ? `Existencia: ${stock} cajas`
                      : sinStock
                      ? 'Agotado'
                      : stock <= med.stock_minimo
                      ? 'Disponible (Pocas)'
                      : 'Disponible'}
                  </span>
                  {med.codigo_barras && (
                    <span className="text-slate-400 font-mono">{med.codigo_barras}</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Módulo de Registro de Venta Perdida / No había */}
        <form
          onSubmit={registrarVentaPerdida}
          className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3"
        >
          <div className="flex items-center gap-2 text-amber-900 font-semibold text-sm">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <span>¿Pidieron un medicamento y no se vendió / no había? Regístralo aquí:</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              value={medNegadoId}
              onChange={(e) => setMedNegadoId(e.target.value)}
              className="border border-amber-300 bg-white rounded-lg px-3 py-2 text-sm text-slate-800"
              required
            >
              <option value="">Selecciona medicamento...</option>
              {medicamentos.map((m) => (
                <option key={m.id} value={m.id}>
                  {esAdmin
                    ? `${m.nombre_comercial} (${stockTotal(m)} en sist.)`
                    : m.nombre_comercial}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={negadoTexto}
              onChange={(e) => setNegadoTexto(e.target.value)}
              placeholder="Ej: Pidió 2 cajas, no había..."
              className="border border-amber-300 bg-white rounded-lg px-3 py-2 text-sm text-slate-800"
            />
            <button
              type="submit"
              disabled={procesando}
              className="bg-amber-600 hover:bg-amber-700 text-white font-medium rounded-lg px-4 py-2 text-sm transition"
            >
              Registrar No Vendido
            </button>
          </div>
        </form>
      </div>

      {/* Columna Derecha: Ticket Actual */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5 flex flex-col justify-between h-fit">
        <div>
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
            <div className="flex items-center gap-2 font-bold text-slate-800">
              <ShoppingCart className="w-5 h-5 text-emerald-600" />
              <span>Salida de Medicamento</span>
            </div>
            <span className="text-xs text-slate-500">Atiende: {perfil.nombre}</span>
          </div>

          {mensaje && (
            <div
              className={`mb-4 p-3 rounded-lg text-sm flex items-center gap-2 ${
                mensaje.tipo === 'ok'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-red-50 text-red-800 border border-red-200'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{mensaje.texto}</span>
            </div>
          )}

          {carrito.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-12">
              Escanea o selecciona medicamentos para dar salida
            </p>
          ) : (
            <div className="space-y-3 max-h-[300px] overflow-y-auto">
              {carrito.map((item) => (
                <div
                  key={item.medicamento.id}
                  className="flex items-center justify-between border-b border-slate-100 pb-2"
                >
                  <div className="pr-2">
                    <p className="text-sm font-medium text-slate-800">
                      {item.medicamento.nombre_comercial}
                    </p>
                    <p className="text-xs text-slate-500">
                      ${Number(item.medicamento.precio_venta).toFixed(2)} c/u
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => cambiarCantidad(item.medicamento.id, -1)}
                      className="p-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-6 text-center text-sm font-semibold">{item.cantidad}</span>
                    <button
                      onClick={() => cambiarCantidad(item.medicamento.id, 1)}
                      className="p-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => cambiarCantidad(item.medicamento.id, -item.cantidad)}
                      className="p-1 rounded text-red-500 hover:bg-red-50 ml-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-slate-200 pt-4 mt-5 space-y-3">
          {/* Selector: Con Consulta vs Fuera de Consulta */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-600">¿Cómo se cobró este medicamento?</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTipoSalida('consulta')}
                className={`p-2.5 rounded-xl border text-left transition ${
                  tipoSalida === 'consulta'
                    ? 'bg-blue-50 border-blue-600 text-blue-900 ring-1 ring-blue-600'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-xs">
                  <ClipboardCheck className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>Con Consulta</span>
                </div>
                <p className="text-[11px] opacity-80 mt-0.5">Cobró el Doctor directo</p>
              </button>

              <button
                type="button"
                onClick={() => setTipoSalida('mostrador')}
                className={`p-2.5 rounded-xl border text-left transition ${
                  tipoSalida === 'mostrador'
                    ? 'bg-emerald-50 border-emerald-600 text-emerald-900 ring-1 ring-emerald-600'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-xs">
                  <DollarSign className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Fuera de Consulta</span>
                </div>
                <p className="text-[11px] opacity-80 mt-0.5">Cobro aquí en mostrador</p>
              </button>
            </div>
          </div>

          <div className="flex justify-between items-center text-lg font-bold text-slate-900 pt-1">
            <span>Total Medicamentos:</span>
            <span className="text-2xl text-emerald-700">${totalVenta.toFixed(2)}</span>
          </div>

          <button
            onClick={confirmarVenta}
            disabled={carrito.length === 0 || procesando}
            className={`w-full py-3 disabled:bg-slate-300 text-white font-semibold rounded-xl transition shadow-sm ${
              tipoSalida === 'consulta'
                ? 'bg-blue-600 hover:bg-blue-700'
                : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {procesando
              ? 'Registrando...'
              : tipoSalida === 'consulta'
              ? 'Registrar Salida de Consulta'
              : 'Cobrar Fuera de Consulta'}
          </button>
        </div>
      </div>
    </div>
  );
}