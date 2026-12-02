import { Clock, FileSpreadsheet, IdCard, KeyRound, LogOut, Store, UserRound, Users, Warehouse } from 'lucide-react'

export default function Encabezado({ sincronizado, errorSync, vista, onVista, piezasCot, onCotizacion, yo, onSalir, onPerfil, onUsuarios, onSucursal, onPassword }) {
  const suc = yo?.sucursales.find(s => s.sucursalId === yo.sucursalId)
  // El admin se muestra como "Admin" (más la sucursal solo si eligió una para cotizar).
  const quien = yo?.usuario.rol === 'admin' ? 'Admin' : yo?.usuario.nombre
  // Al elegir una opción del menú se cierra el <details>.
  const opcion = (fn) => (e) => { e.currentTarget.closest('details')?.removeAttribute('open'); fn?.() }
  return (
    <header className="top"><div className="top-in">
      <img src="/img/logo_nieto.png" alt="Multillantas Nieto" />
      <div className="prod"><b>Stock Nieto</b><span>Existencias y precios en vivo</span></div>
      <div className="sp" />
      <span className={'sync' + (errorSync ? ' err' : '')} title="Hora de la última consulta de existencias">
        <Clock /><span className="txt">{errorSync ? 'Sin conexión' : 'Sincronizado'}</span><b>{sincronizado || '--:--'}</b>
      </span>
      <div className="views" role="group" aria-label="Vista">
        <button type="button" aria-pressed={vista === 'inventario'} onClick={() => onVista('inventario')} aria-label="Inventario"><Warehouse /><span className="txt">Inventario</span></button>
        <button type="button" aria-pressed={vista === 'mostrador'} onClick={() => onVista('mostrador')} aria-label="Mostrador"><Store /><span className="txt">Mostrador</span></button>
      </div>
      <button type="button" className={'btn-cot' + (vista === 'cotizador' || vista === 'cotizaciones' ? ' act' : '')} onClick={onCotizacion} aria-label="Cotización">
        <FileSpreadsheet /><span className="txt">Cotización</span>{piezasCot > 0 && <span className="n">{piezasCot}</span>}
      </button>
      {yo ? (
        <div className="dd usuario-menu">
          <details>
            <summary className="btn-usuario" aria-label="Menú de usuario"><UserRound /><span className="txt">{quien}{suc ? `, ${suc.nombre}` : ''}</span></summary>
            <div className="ddpop r">
              <button onClick={opcion(onPerfil)}><IdCard className="ic-18" />Mi perfil</button>
              {!yo.usuario.credencialSistemaWeb && <button onClick={opcion(onPassword)}><KeyRound className="ic-18" />Cambiar contraseña</button>}
              {yo.sucursales.length > 1 && <button onClick={opcion(onSucursal)}><Store className="ic-18" />Cambiar sucursal</button>}
              {yo.usuario.rol === 'admin' && <button onClick={opcion(onUsuarios)}><Users className="ic-18" />Usuarios</button>}
              <button onClick={opcion(onSalir)}><LogOut className="ic-18" />Cerrar sesión</button>
            </div>
          </details>
        </div>
      ) : null}
    </div></header>
  )
}
