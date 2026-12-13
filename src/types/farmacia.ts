export interface Perfil {
  id: string;
  nombre: string;
  rol: 'admin' | 'empleado';
  activo: boolean;
}

export interface Lote {
  id: string;
  medicamento_id: string;
  numero_lote: string;
  fecha_caducidad: string;
  cantidad_actual: number;
}

export interface Medicamento {
  id: string;
  codigo_barras: string | null;
  nombre_comercial: string;
  sustancia_activa: string | null;
  presentacion: string | null;
  costo_compra: number;
  precio_venta: number;
  stock_minimo: number;
  stock_maximo: number;
  activo: boolean;
  lotes?: Lote[];
}

export interface Movimiento {
  id: string;
  medicamento_id: string;
  lote_id: string | null;
  tipo:
    | 'inventario_inicial'
    | 'venta'
    | 'entrada_proveedor'
    | 'devolucion_cliente'
    | 'merma_caducado'
    | 'ajuste_auditoria'
    | 'venta_perdida';
  cantidad: number;
  precio_unitario: number;
  motivo: string | null;
  usuario_id: string;
  created_at: string;
  medicamentos?: { nombre_comercial: string; presentacion: string | null };
  perfiles?: { nombre: string };
}