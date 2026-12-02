import { Search, X } from 'lucide-react'

export default function Franja({ catalogos, estado, cambiar, texto, setTexto, onBuscar }) {
  const enviar = (e) => { e.preventDefault(); onBuscar(texto.trim()) }
  return (
    <section className="hero"><div className="hero-in">
      {/* En Inventario no aplica: ahí se ven todas las sucursales a la vez. */}
      {estado.vista !== 'inventario' && <div className="ctx">
        <label>Sucursal
          <select value={estado.sucursal} onChange={(e) => cambiar({ sucursal: e.target.value })}>
            {catalogos.sucursales.map(s => <option key={s.clave} value={s.clave}>{s.nombre}</option>)}
          </select>
        </label>
      </div>}
      <form className="row" onSubmit={enviar} role="search">
        <div className="qbox">
          <Search className="ic-18" />
          <input value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus
            placeholder="Medida, clave, modelo o MSPN. Ej. 265 70 17, KO3, BLT-758" aria-label="Buscar llanta" />
          {texto && <button type="button" className="clear" aria-label="Borrar búsqueda" onClick={() => { setTexto(''); onBuscar('') }}><X className="ic-18" /></button>}
        </div>
        <button className="go" type="submit">Buscar</button>
      </form>
    </div></section>
  )
}
