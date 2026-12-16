'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Medicamento, Movimiento, Perfil } from '@/types/farmacia';
import EscanerCamara from './EscanerCamara';
import {
  PackagePlus,
  TrendingUp,
  TrendingDown,
  ClipboardList,
  ShieldAlert,
  Copy,
  Receipt,
  Truck,
  CalendarClock,
  DollarSign,
} from 'lucide-react';

export default function PanelAdmin({
  perfil,
  medicamentos,
  movimientos,
  cortes,
  onRecargar,
}: {
  perfil: Perfil;
  medicamentos: Medicamento[];
  movimientos: Movimiento[];
  cortes: any[];
  onRecargar: () => void;
}) {
  // Fecha seleccionada para el resumen diario (por defecto hoy en formato YYYY-MM-DD)
  const [fechaResumen, setFechaResumen] = useState(() =>
    new Date().toLocaleDateString('en-CA')
  );

  // Estados Alta Inicial
  const [nombre, setNombre] = useState('');
  const [sustancia, setSustancia] = useState('');
  const [presentacion, setPresentacion] = useState('');
  const [codigo, setCodigo] = useState('');
  const [costo, setCosto] = useState('');
  const [precio, setPrecio] = useState('');
  const [minimo, setMinimo] = useState('5');
  const [maximo, setMaximo] = useState('25');
  const [loteNum, setLoteNum] = useState('');
  const [caducidad, setCaducidad] = useState('');
  const [cantidadInicial, setCantidadInicial] = useState('');
  const [guardando, setGuardando] = useState(false);

  // Estados Surtido de Proveedor
  const [medSurtidoId, setMedSurtidoId] = useState('');
  const [folioFactura, setFolioFactura] = useState('');
  const [loteSurtido, setLoteSurtido] = useState('');
  const [caducidadSurtido, setCaducidadSurtido] = useState('');
  const [cantidadSurtido, setCantidadSurtido] = useState('');
  const [costoSurtido, setCostoSurtido] = useState('');

  const stockTotal = (med: Medicamento) =>
    (med.lotes || []).reduce((acc, l) => acc + l.cantidad_actual, 0);

  // Cálculo automático de ventas del día seleccionado (separado por Consulta vs Mostrador)
  const ventasDelDia = movimientos.filter(
    (m) =>
      m.tipo === 'venta' &&
      new Date(m.created_at).toLocaleDateString('en-CA') === fechaResumen
  );

  const ventasConsultaDia = ventasDelDia.filter((m) =>
    (m.motivo || '').includes('con consulta')
  );
  const ventasMostradorDia = ventasDelDia.filter(
    (m) => !(m.motivo || '').includes('con consulta')
  );

  const totalConsultaDia = ventasConsultaDia.reduce(
    (acc, m) => acc + Math.abs(m.cantidad) * Number(m.precio_unitario),
    0
  );

  const totalMostradorDia = ventasMostradorDia.reduce(
    (acc, m) => acc + Math.abs(m.cantidad) * Number(m.precio_unitario),
    0
  );

  const totalVendidoDia = totalConsultaDia + totalMostradorDia;

  const cajasVendidasDia = ventasDelDia.reduce(
    (acc, m) => acc + Math.abs(m.cantidad),
    0
  );

  const gananciaEstimadaDia = ventasDelDia.reduce((acc, m) => {
    const med = medicamentos.find((item) => item.id === m.medicamento_id);
    const costoUnit = Number(med?.costo_compra) || 0;
    const margen = Number(m.precio_unitario) - costoUnit;
    return acc + Math.abs(m.cantidad) * margen;
  }, 0);

  const ventasPorUsuario = Object.values(
    ventasDelDia.reduce<
      Record<
        string,
        { nombre: string; consulta: number; mostrador: number; cajas: number }
      >
    >((acc, m) => {
      const nombreUsuario = m.perfiles?.nombre || 'Usuario sin nombre';
      if (!acc[nombreUsuario]) {
        acc[nombreUsuario] = {
          nombre: nombreUsuario,
          consulta: 0,
          mostrador: 0,
          cajas: 0,
        };
      }
      const monto = Math.abs(m.cantidad) * Number(m.precio_unitario);
      if ((m.motivo || '').includes('con consulta')) {
        acc[nombreUsuario].consulta += monto;
      } else {
        acc[nombreUsuario].mostrador += monto;
      }
      acc[nombreUsuario].cajas += Math.abs(m.cantidad);
      return acc;
    }, {})
  ).sort((a, b) => b.consulta + b.mostrador - (a.consulta + a.mostrador));

  // 1. Alta rápida de medicamento + inventario inicial físico
  const crearMedicamentoConLote = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardando(true);

    try {
      const { data: medData, error: medErr } = await supabase
        .from('medicamentos')
        .insert({
          nombre_comercial: nombre.trim(),
          sustancia_activa: sustancia.trim() || null,
          presentacion: presentacion.trim() || null,
          codigo_barras: codigo.trim() || null,
          costo_compra: Number(costo) || 0,
          precio_venta: Number(precio) || 0,
          stock_minimo: Number(minimo) || 5,
          stock_maximo: Number(maximo) || 25,
        })
        .select()
        .single();

      if (medErr) throw medErr;

      const cant = Number(cantidadInicial);
      if (cant > 0 && loteNum && caducidad) {
        const { data: loteData, error: loteErr } = await supabase
          .from('lotes')
          .insert({
            medicamento_id: medData.id,
            numero_lote: loteNum.trim(),
            fecha_caducidad: caducidad,
            cantidad_actual: 0,
          })
          .select()
          .single();

        if (loteErr) throw loteErr;

        const { error: movErr } = await supabase.from('movimientos_inventario').insert({
          medicamento_id: medData.id,
          lote_id: loteData.id,
          tipo: 'inventario_inicial',
          cantidad: cant,
          precio_unitario: Number(costo) || 0,
          motivo: 'Conteo físico inicial por administrador',
          usuario_id: perfil.id,
        });

        if (movErr) throw movErr;
      }

      setNombre('');
      setSustancia('');
      setPresentacion('');
      setCodigo('');
      setCosto('');
      setPrecio('');
      setLoteNum('');
      setCaducidad('');
      setCantidadInicial('');
      alert('Medicamento e inventario inicial guardados.');
      onRecargar();
    } catch (err: any) {
      alert('Error: ' + err.message);
    } finally {
      setGuardando(false);
    }
  };

  // 2. Registrar entrada de mercancía de proveedor (Surtido)
  const registrarEntradaProveedor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!medSurtidoId || !loteSurtido || !caducidadSurtido || !cantidadSurtido) return;
    setGuardando(true);

    try {
      const med = medicamentos.find((m) => m.id === medSurtidoId);
      const cant = Number(cantidadSurtido);
      const stockActual = med ? stockTotal(med) : 0;
      const excedeMaximo = med && stockActual + cant > med.stock_maximo;

      let loteId = med?.lotes?.find(
        (l) => l.numero_lote.toLowerCase() === loteSurtido.trim().toLowerCase()
      )?.id;

      if (!loteId) {
        const { data: nuevoLote, error: errLote } = await supabase
          .from('lotes')
          .insert({
            medicamento_id: medSurtidoId,
            numero_lote: loteSurtido.trim(),
            fecha_caducidad: caducidadSurtido,
            cantidad_actual: 0,
          })
          .select()
          .single();

        if (errLote) throw errLote;
        loteId = nuevoLote.id;
      }

      const notaExceso = excedeMaximo
        ? `[ALERTA: Supera stock máximo de ${med?.stock_maximo}] `
        : '';

      const { error: errMov } = await supabase.from('movimientos_inventario').insert({
        medicamento_id: medSurtidoId,
        lote_id: loteId,
        tipo: 'entrada_proveedor',
        cantidad: cant,
        precio_unitario: Number(costoSurtido) || Number(med?.costo_compra) || 0,
        motivo: `${notaExceso}Factura/Remisión: ${folioFactura.trim() || 'Sin folio'} | Lote: ${loteSurtido.trim()}`,
        usuario_id: perfil.id,
      });

      if (errMov) throw errMov;

      setMedSurtidoId('');
      setFolioFactura('');
      setLoteSurtido('');
      setCaducidadSurtido('');
      setCantidadSurtido('');
      setCostoSurtido('');
      alert(
        excedeMaximo
          ? 'Entrada registrada CON ALERTA: la cantidad ingresada supera el stock máximo autorizado.'
          : 'Surtido de proveedor sumado al inventario.'
      );
      onRecargar();
    } catch (err: any) {
      alert('Error al registrar entrada: ' + err.message);
    } finally {
      setGuardando(false);
    }
  };

  // Analítica de ventas por medicamento
  const conteoVentas: Record<string, number> = {};
  movimientos
    .filter((m) => m.tipo === 'venta')
    .forEach((m) => {
      conteoVentas[m.medicamento_id] = (conteoVentas[m.medicamento_id] || 0) + Math.abs(m.cantidad);
    });

  const ranking = medicamentos
    .map((m) => ({
      ...m,
      vendidos: conteoVentas[m.id] || 0,
      stock: stockTotal(m),
    }))
    .sort((a, b) => b.vendidos - a.vendidos);

  const masVendidos = ranking.slice(0, 5);
  const menosVendidos = [...ranking].reverse().slice(0, 5);
  const paraPedir = ranking.filter((m) => m.stock <= m.stock_minimo);

  // Semáforo de Caducidades (lotes con stock > 0 que vencen en <= 90 días)
  const hoy = new Date();
  const en90Dias = new Date(hoy.getTime() + 90 * 24 * 60 * 60 * 1000);
  const lotesPorCaducar = medicamentos
    .flatMap((m) =>
      (m.lotes || [])
        .filter((l) => l.cantidad_actual > 0 && new Date(l.fecha_caducidad) <= en90Dias)
        .map((l) => ({
          ...l,
          nombre_comercial: m.nombre_comercial,
          yaCaduco: new Date(l.fecha_caducidad) < hoy,
        }))
    )
    .sort((a, b) => a.fecha_caducidad.localeCompare(b.fecha_caducidad));

  const copiarPedidoWhatsApp = () => {
    if (paraPedir.length === 0) return;
    const lineas = paraPedir.map((m) => {
      const pedir = Math.max(1, m.stock_maximo - m.stock);
      return `• ${m.nombre_comercial} (${m.presentacion || 'Estándar'}) -> Pedir: ${pedir} cajas (Hay: ${m.stock})`;
    });
    const texto = `*PEDIDO FARMACIA CONSULTORIO*\n${lineas.join('\n')}`;
    navigator.clipboard.writeText(texto);
    alert('Lista de pedido copiada. Lista para pegar en WhatsApp.');
  };

  const alertasAuditor = movimientos.filter(
    (m) =>
      m.tipo === 'venta_perdida' ||
      m.tipo === 'ajuste_auditoria' ||
      m.tipo === 'devolucion_cliente' ||
      (m.motivo || '').includes('[ALERTA')
  );

  return (
    <div className="space-y-8">
      {/* 0. Resumen Automático de Salidas y Ventas del Día (En Vivo) */}
      <div className="bg-white p-6 rounded-xl shadow-sm border border-emerald-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-bold text-slate-900 text-lg">
            <DollarSign className="w-5 h-5 text-emerald-600" />
            <span>Resumen Automático del Día (En Vivo)</span>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-600">Fecha:</label>
            <input
              type="date"
              value={fechaResumen}
              onChange={(e) => setFechaResumen(e.target.value)}
              className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm text-slate-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-slate-900 text-white rounded-xl p-4">
            <p className="text-xs text-slate-300">Total Salidas del Día</p>
            <p className="text-2xl font-bold mt-1">${totalVendidoDia.toFixed(2)}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">{cajasVendidasDia} cajas en total</p>
          </div>
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
            <p className="text-xs font-semibold text-blue-800">Con Consulta (Cobró Doctor)</p>
            <p className="text-2xl font-bold text-blue-700 mt-1">
              ${totalConsultaDia.toFixed(2)}
            </p>
            <p className="text-[11px] text-blue-600 mt-0.5">Ingreso directo consultorio</p>
          </div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
            <p className="text-xs font-semibold text-emerald-800">Fuera de Consulta (Mostrador)</p>
            <p className="text-2xl font-bold text-emerald-700 mt-1">
              ${totalMostradorDia.toFixed(2)}
            </p>
            <p className="text-[11px] text-emerald-600 mt-0.5">A entregar en cierre de turno</p>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
            <p className="text-xs font-semibold text-amber-800">Ganancia Estimada del Día</p>
            <p className="text-2xl font-bold text-amber-700 mt-1">
              ${gananciaEstimadaDia.toFixed(2)}
            </p>
            <p className="text-[11px] text-amber-600 mt-0.5">Sobre precio venta vs costo</p>
          </div>
        </div>

        {ventasPorUsuario.length > 0 ? (
          <div className="pt-2 border-t border-slate-100">
            <p className="text-xs font-semibold text-slate-600 mb-2">
              Desglose por persona que registró salidas ese día:
            </p>
            <div className="flex flex-wrap gap-2">
              {ventasPorUsuario.map((u) => (
                <div
                  key={u.nombre}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs flex flex-wrap items-center gap-2"
                >
                  <span className="font-bold text-slate-900">{u.nombre}:</span>
                  <span className="text-blue-700 font-semibold">
                    Consulta ${u.consulta.toFixed(2)}
                  </span>
                  <span className="text-slate-300">|</span>
                  <span className="text-emerald-700 font-semibold">
                    Mostrador ${u.mostrador.toFixed(2)}
                  </span>
                  <span className="text-slate-500">({u.cajas} cajas)</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-400">
            No hay movimientos registrados en la fecha seleccionada.
          </p>
        )}
      </div>

      {/* 1. Formulario Levantamiento Físico Inicial */}
      <form
        onSubmit={crearMedicamentoConLote}
        className="bg-white p-6 rounded-xl shadow-sm border border-slate-200 space-y-4"
      >
        <div className="flex items-center gap-2 font-bold text-slate-900 text-lg">
          <PackagePlus className="w-5 h-5 text-emerald-600" />
          <span>1. Alta de Medicamento Nuevo y Conteo Físico Inicial</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            required
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Nombre comercial *"
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
          />
          <input
            value={sustancia}
            onChange={(e) => setSustancia(e.target.value)}
            placeholder="Sustancia activa"
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
          />
          <input
            value={presentacion}
            onChange={(e) => setPresentacion(e.target.value)}
            placeholder="Presentación (ej. 20 tabs 500mg)"
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
          />
          <div className="flex gap-2">
            <input
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              placeholder="Código de barras"
              className="w-full min-w-0 border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
            />
            <EscanerCamara textoBoton="Cámara" onDetectado={(cod) => setCodigo(cod)} />
          </div>
          <input
            required
            type="number"
            step="0.01"
            value={costo}
            onChange={(e) => setCosto(e.target.value)}
            placeholder="Costo compra $ *"
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
          />
          <input
            required
            type="number"
            step="0.01"
            value={precio}
            onChange={(e) => setPrecio(e.target.value)}
            placeholder="Precio venta $ *"
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
          />
          <input
            type="number"
            value={minimo}
            onChange={(e) => setMinimo(e.target.value)}
            placeholder="Stock mínimo (ej. 5)"
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
          />
          <input
            type="number"
            value={maximo}
            onChange={(e) => setMaximo(e.target.value)}
            placeholder="Stock máximo (ej. 25)"
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
          <input
            value={loteNum}
            onChange={(e) => setLoteNum(e.target.value)}
            placeholder="Número de Lote físico"
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
          />
          <input
            type="date"
            value={caducidad}
            onChange={(e) => setCaducidad(e.target.value)}
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
          />
          <input
            type="number"
            value={cantidadInicial}
            onChange={(e) => setCantidadInicial(e.target.value)}
            placeholder="Cajas contadas físicamente"
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
          />
        </div>

        <button
          type="submit"
          disabled={guardando}
          className="bg-slate-900 hover:bg-slate-800 text-white px-5 py-2.5 rounded-lg text-sm font-medium"
        >
          {guardando ? 'Guardando...' : 'Guardar en Catálogo e Inventario'}
        </button>
      </form>

      {/* 2. Surtido / Entrada de Mercancía de Proveedor */}
      <form
        onSubmit={registrarEntradaProveedor}
        className="bg-white p-6 rounded-xl shadow-sm border border-slate-200 space-y-4"
      >
        <div className="flex items-center gap-2 font-bold text-slate-900 text-lg">
          <Truck className="w-5 h-5 text-blue-600" />
          <span>2. Registrar Surtido de Proveedor (Entrada con Factura)</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="flex gap-2">
            <select
              required
              value={medSurtidoId}
              onChange={(e) => setMedSurtidoId(e.target.value)}
              className="w-full min-w-0 border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 bg-white"
            >
              <option value="">Selecciona medicamento existente... *</option>
              {medicamentos.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nombre_comercial} (Actual: {stockTotal(m)} / Máx: {m.stock_maximo})
                </option>
              ))}
            </select>
            <EscanerCamara
              textoBoton="Escanear"
              onDetectado={(cod) => {
                const encontrado = medicamentos.find((m) => m.codigo_barras === cod);
                if (encontrado) {
                  setMedSurtidoId(encontrado.id);
                } else {
                  alert(`No hay ningún medicamento registrado con el código ${cod}. Dalo de alta primero arriba.`);
                }
              }}
            />
          </div>

          <input
            required
            value={folioFactura}
            onChange={(e) => setFolioFactura(e.target.value)}
            placeholder="Folio de Factura o Remisión *"
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
          />

          <input
            required
            type="number"
            min={1}
            value={cantidadSurtido}
            onChange={(e) => setCantidadSurtido(e.target.value)}
            placeholder="Cajas recibidas *"
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
          />

          <input
            required
            value={loteSurtido}
            onChange={(e) => setLoteSurtido(e.target.value)}
            placeholder="Número de Lote *"
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
          />

          <input
            required
            type="date"
            value={caducidadSurtido}
            onChange={(e) => setCaducidadSurtido(e.target.value)}
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
          />

          <input
            type="number"
            step="0.01"
            value={costoSurtido}
            onChange={(e) => setCostoSurtido(e.target.value)}
            placeholder="Costo unitario factura $ (opcional)"
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
          />
        </div>

        <button
          type="submit"
          disabled={guardando}
          className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-lg text-sm font-medium"
        >
          {guardando ? 'Registrando...' : 'Sumar Entrada al Inventario'}
        </button>
      </form>

      {/* 3. Semáforo de Caducidades Próximas */}
      {lotesPorCaducar.length > 0 && (
        <div className="bg-white p-6 rounded-xl border border-amber-300 space-y-3">
          <div className="flex items-center gap-2 font-bold text-amber-800">
            <CalendarClock className="w-5 h-5 text-amber-600" />
            <span>Semáforo de Caducidades (Vencidos o próximos 90 días)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {lotesPorCaducar.map((l) => (
              <div
                key={l.id}
                className={`p-3 rounded-lg border ${
                  l.yaCaduco
                    ? 'bg-red-50 border-red-300 text-red-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <p className="font-bold">{l.nombre_comercial}</p>
                <p>
                  Lote: <span className="font-mono">{l.numero_lote}</span> • {l.cantidad_actual} cajas
                </p>
                <p className="font-semibold mt-1">
                  {l.yaCaduco ? 'CADUCADO:' : 'Caduca:'} {l.fecha_caducidad}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. Resultados de Cortes Ciegos y Arqueo Relámpago */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <div className="flex items-center gap-2 font-bold text-slate-900">
          <Receipt className="w-5 h-5 text-amber-600" />
          <span>Historial de Cierres de Turno y Arqueos Rápidos</span>
        </div>

        {cortes.length === 0 ? (
          <p className="text-sm text-slate-400">Aún no hay cierres registrados.</p>
        ) : (
          <div className="space-y-3 max-h-96 overflow-y-auto">
            {cortes.map((c) => {
              const declarado = Number(c.efectivo_declarado) + Number(c.tarjeta_declarada);
              const diff = Number(c.diferencia);
              const detalleArqueo = Array.isArray(c.arqueo_detalle) ? c.arqueo_detalle : [];

              return (
                <div
                  key={c.id}
                  className={`p-4 rounded-xl border text-sm space-y-2 ${
                    c.tiene_alertas
                      ? 'bg-red-50/70 border-red-300'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <div>
                      <span className="font-bold text-slate-900">
                        {c.perfiles?.nombre || 'Empleado'}
                      </span>{' '}
                      <span className="text-xs text-slate-500">
                        - {new Date(c.created_at).toLocaleString('es-MX')}
                      </span>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        c.tiene_alertas
                          ? 'bg-red-600 text-white'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {c.tiene_alertas ? 'CON ALERTA' : 'CUADRADO'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs bg-white p-2.5 rounded-lg border border-slate-200">
                    <div>
                      <span className="text-slate-500">Mostrador esperaba: </span>
                      <span className="font-bold text-slate-900">
                        ${Number(c.total_sistema).toFixed(2)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Entregado (Efec + Transf): </span>
                      <span className="font-bold text-slate-900">${declarado.toFixed(2)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Diferencia mostrador: </span>
                      <span
                        className={`font-bold ${
                          diff < -5
                            ? 'text-red-600'
                            : diff > 5
                            ? 'text-blue-600'
                            : 'text-emerald-700'
                        }`}
                      >
                        {diff >= 0 ? `+$${diff.toFixed(2)}` : `-$${Math.abs(diff).toFixed(2)}`}
                      </span>
                    </div>
                  </div>

                  {detalleArqueo.length > 0 && (
                    <div className="text-xs space-y-1 pt-1">
                      <p className="font-semibold text-slate-700">Arqueo sorpresa de anaquel:</p>
                      <div className="flex flex-wrap gap-2">
                        {detalleArqueo.map((item: any, idx: number) => (
                          <span
                            key={idx}
                            className={`px-2.5 py-1 rounded-md border ${
                              item.diferencia !== 0
                                ? 'bg-red-100 border-red-300 text-red-900 font-semibold'
                                : 'bg-white border-slate-200 text-slate-700'
                            }`}
                          >
                            {item.nombre}: contó {item.contado_fisico} / sist. {item.esperado_sistema}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {c.notas && <p className="text-xs text-slate-600 italic">Nota: "{c.notas}"</p>}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. Más Vendidos vs Menos Vendidos */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="flex items-center gap-2 font-bold text-emerald-700 mb-3">
            <TrendingUp className="w-5 h-5" />
            <span>Top Más Vendidos</span>
          </div>
          <ul className="space-y-2 text-sm">
            {masVendidos.map((m) => (
              <li key={m.id} className="flex justify-between border-b border-slate-100 pb-1.5">
                <span className="font-medium text-slate-800">{m.nombre_comercial}</span>
                <span className="text-emerald-700 font-semibold">{m.vendidos} vendidas</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="flex items-center gap-2 font-bold text-amber-700 mb-3">
            <TrendingDown className="w-5 h-5" />
            <span>Menos Vendidos (Baja rotación)</span>
          </div>
          <ul className="space-y-2 text-sm">
            {menosVendidos.map((m) => (
              <li key={m.id} className="flex justify-between border-b border-slate-100 pb-1.5">
                <span className="font-medium text-slate-800">{m.nombre_comercial}</span>
                <span className="text-slate-500">
                  {m.vendidos} vendidas (Stock: {m.stock})
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* 6. Pedido Sugerido a Proveedor */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <ClipboardList className="w-5 h-5 text-blue-600" />
            <span>Pedido Automático Sugerido (Stock debajo del mínimo)</span>
          </div>
          <button
            onClick={copiarPedidoWhatsApp}
            className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium"
          >
            <Copy className="w-4 h-4" />
            <span>Copiar pedido para WhatsApp</span>
          </button>
        </div>

        {paraPedir.length === 0 ? (
          <p className="text-sm text-slate-500">Todo el inventario está por encima del mínimo.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="p-2.5">Medicamento</th>
                  <th className="p-2.5">Stock Actual</th>
                  <th className="p-2.5">Mín / Máx</th>
                  <th className="p-2.5">Sugerido Pedir</th>
                  <th className="p-2.5">Costo Est.</th>
                </tr>
              </thead>
              <tbody>
                {paraPedir.map((m) => {
                  const pedir = Math.max(1, m.stock_maximo - m.stock);
                  return (
                    <tr key={m.id} className="border-t border-slate-100">
                      <td className="p-2.5 font-medium text-slate-900">{m.nombre_comercial}</td>
                      <td className="p-2.5 text-red-600 font-bold">{m.stock}</td>
                      <td className="p-2.5 text-slate-500">
                        {m.stock_minimo} / {m.stock_maximo}
                      </td>
                      <td className="p-2.5 font-bold text-blue-700">{pedir} cajas</td>
                      <td className="p-2.5 text-slate-700">
                        ${(pedir * Number(m.costo_compra)).toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 7. Bitácora Anti-Robo (Negados, Alertas y Movimientos Recientes) */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-3">
        <div className="flex items-center gap-2 font-bold text-red-700">
          <ShieldAlert className="w-5 h-5" />
          <span>Auditoría: Medicamentos No Vendidos y Alertas</span>
        </div>
        <div className="space-y-2 max-h-64 overflow-y-auto text-sm">
          {alertasAuditor.length === 0 ? (
            <p className="text-slate-400">Sin incidencias registradas.</p>
          ) : (
            alertasAuditor.map((mov) => (
              <div
                key={mov.id}
                className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap justify-between gap-2"
              >
                <div>
                  <span className="font-semibold text-slate-900">
                    {mov.medicamentos?.nombre_comercial || 'Medicamento'}
                  </span>{' '}
                  — <span className="text-slate-700">{mov.motivo}</span>
                </div>
                <div className="text-xs text-slate-500">
                  {mov.perfiles?.nombre} • {new Date(mov.created_at).toLocaleString('es-MX')}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}