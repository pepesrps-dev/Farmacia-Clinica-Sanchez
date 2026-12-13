'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Medicamento, Movimiento, Perfil } from '@/types/farmacia';
import MostradorPOS from '@/components/MostradorPOS';
import CorteCiego from '@/components/CorteCiego';
import PanelAdmin from '@/components/PanelAdmin';
import { LogOut, Store, ShieldCheck, Lock } from 'lucide-react';

export default function HomePage() {
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [cargando, setCargando] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorLogin, setErrorLogin] = useState('');

  const [vista, setVista] = useState<'mostrador' | 'corte' | 'admin'>('mostrador');
  const [medicamentos, setMedicamentos] = useState<Medicamento[]>([]);
  const [movimientos, setMovimientos] = useState<Movimiento[]>([]);
  const [cortes, setCortes] = useState<any[]>([]);

  const cargarDatos = async () => {
    const [{ data: meds }, { data: movs }, { data: cortesData }] = await Promise.all([
      supabase
        .from('medicamentos')
        .select('*, lotes(*)')
        .eq('activo', true)
        .order('nombre_comercial'),
      supabase
        .from('movimientos_inventario')
        .select('*, medicamentos(nombre_comercial, presentacion), perfiles(nombre)')
        .order('created_at', { ascending: false })
        .limit(300),
      supabase
        .from('cortes_caja')
        .select('*, perfiles(nombre)')
        .order('created_at', { ascending: false })
        .limit(50),
    ]);

    if (meds) setMedicamentos(meds as Medicamento[]);
    if (movs) setMovimientos(movs as Movimiento[]);
    if (cortesData) setCortes(cortesData);
  };

  const verificarSesion = async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      setPerfil(null);
      setCargando(false);
      return;
    }

    const { data: perf } = await supabase
      .from('perfiles')
      .select('*')
      .eq('id', user.id)
      .single();

    if (perf && perf.activo) {
      setPerfil(perf as Perfil);
      await cargarDatos();
    } else {
      await supabase.auth.signOut();
      setPerfil(null);
    }
    setCargando(false);
  };

  useEffect(() => {
    verificarSesion();
  }, []);

  const iniciarSesion = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorLogin('');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setErrorLogin('Correo o contraseña incorrectos.');
      return;
    }
    setCargando(true);
    await verificarSesion();
  };

  const cerrarSesion = async () => {
    await supabase.auth.signOut();
    setPerfil(null);
  };

  if (cargando) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 text-slate-600">
        Cargando sistema de farmacia...
      </div>
    );
  }

  if (!perfil) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4">
        <form
          onSubmit={iniciarSesion}
          className="bg-white p-8 rounded-2xl shadow-md border border-slate-200 w-full max-w-sm space-y-4"
        >
          <h1 className="text-xl font-bold text-slate-900 text-center">
            Inventario Farmacia Consultorio
          </h1>
          <p className="text-xs text-slate-500 text-center">
            Inicia sesión con tu usuario asignado
          </p>
          {errorLogin && (
            <p className="text-xs text-red-600 bg-red-50 p-2 rounded text-center">{errorLogin}</p>
          )}
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Correo electrónico"
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
          />
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Contraseña"
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
          />
          <button
            type="submit"
            className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2.5 rounded-lg transition"
          >
            Entrar
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-white border-b border-slate-200 px-6 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="font-bold text-slate-900 text-lg">Farmacia Consultorio</span>
          <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
            {perfil.nombre} ({perfil.rol})
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setVista('mostrador')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition ${
              vista === 'mostrador'
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Store className="w-4 h-4" />
            <span>Mostrador</span>
          </button>

          <button
            onClick={() => setVista('corte')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition ${
              vista === 'corte'
                ? 'bg-amber-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Lock className="w-4 h-4" />
            <span>Corte de Turno</span>
          </button>

          {perfil.rol === 'admin' && (
            <button
              onClick={() => setVista('admin')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition ${
                vista === 'admin'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Admin y Pedidos</span>
            </button>
          )}

          <button
            onClick={cerrarSesion}
            className="p-2 text-slate-500 hover:text-red-600 rounded-lg"
            title="Cerrar sesión"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-6">
        {vista === 'mostrador' && (
          <MostradorPOS
            perfil={perfil}
            medicamentos={medicamentos}
            onRecargar={cargarDatos}
          />
        )}

        {vista === 'corte' && (
          <CorteCiego
            perfil={perfil}
            medicamentos={medicamentos}
            onCorteCompletado={cargarDatos}
          />
        )}

        {vista === 'admin' && perfil.rol === 'admin' && (
          <PanelAdmin
            perfil={perfil}
            medicamentos={medicamentos}
            movimientos={movimientos}
            cortes={cortes}
            onRecargar={cargarDatos}
          />
        )}
      </main>
    </div>
  );
}