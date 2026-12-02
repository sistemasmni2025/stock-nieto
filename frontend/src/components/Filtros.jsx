import { useEffect, useRef, useState } from 'react'
import { Bike, Car, ChevronDown, CircleDot, Construction, Database, Filter, Forklift, LayoutGrid, Sheet, Tag, Tractor, Truck, X } from 'lucide-react'
import { api } from '../api'

const ICONOS = { car: Car, truck: Truck, tractor: Tractor, forklift: Forklift, construction: Construction, bike: Bike, 'circle-dot': CircleDot }

function Desplegable({ boton, children, derecha }) {
  const [abierto, setAbierto] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!abierto) return
    const cerrar = (e) => { if (!ref.current?.contains(e.target)) setAbierto(false) }
    const esc = (e) => { if (e.key === 'Escape') setAbierto(false) }
    document.addEventListener('mousedown', cerrar)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', cerrar); document.removeEventListener('keydown', esc) }
  }, [abierto])
  return (
    <div className="dd" ref={ref}>
      <button type="button" className="ddbtn" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>{boton}</button>
      {abierto && <div className={'ddpop' + (derecha ? ' r' : '')} onClick={(e) => e.target.closest('a') && setAbierto(false)}>{children}</div>}
    </div>
  )
}

export default function Filtros({ catalogos, estado, cambiar, paramsExport }) {
  const marcas = new Set(estado.marcas)
  const codigos = (catalogos.clases.find(c => c.id === estado.clase)?.conCodigo && catalogos.codigos?.[estado.clase]) || []
  const nombreMarca = (id) => catalogos.marcas.find(m => m.id === id)?.nombre || id
  const alternar = (id) => {
    const s = new Set(marcas); s.has(id) ? s.delete(id) : s.add(id)
    cambiar({ marcas: [...s] })
  }
  return (
    <div className="tools"><div className="tools-in">
      <div className="clases" role="group" aria-label="Clase">
        <button type="button" className="cl" aria-pressed={!estado.clase} onClick={() => cambiar({ clase: '', cod: '' })}><LayoutGrid />Todas</button>
        {catalogos.clases.map(c => {
          const Ic = ICONOS[c.icono] || CircleDot
          return <button key={c.id} type="button" className="cl" aria-pressed={estado.clase === c.id} onClick={() => cambiar({ clase: c.id, cod: '' })}><Ic />{c.nombre}</button>
        })}
      </div>
      <div className="tgroup">
        <Desplegable boton={<><Tag className="ic-18" />Marca {marcas.size > 0 && <span className="n">{marcas.size}</span>}<ChevronDown className="ic-18" /></>}>
          {catalogos.marcas.map(m => (
            <label key={m.id}><input type="checkbox" checked={marcas.has(m.id)} onChange={() => alternar(m.id)} />{m.nombre}</label>
          ))}
        </Desplegable>
        {marcas.size > 0 && <div className="tokens">
          {[...marcas].map(id => <button key={id} type="button" className="token" onClick={() => alternar(id)} aria-label={`Quitar ${nombreMarca(id)}`}>{nombreMarca(id)}<X /></button>)}
        </div>}
      </div>
      {codigos.length > 0 && <div className="tgroup">
        {/* Combo "Código" del panel: tipo de tracción para Agrícola y Muevetierra */}
        <label className="cod-sel">Código
          <select value={estado.cod} onChange={(e) => cambiar({ cod: e.target.value })}>
            <option value="">Todos</option>
            {codigos.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      </div>}
      <div className="tgroup">
        <label className="sw"><input type="checkbox" checked={estado.conExistencia} onChange={(e) => cambiar({ conExistencia: e.target.checked })} />Solo con existencia</label>
        <label className="sw"><input type="checkbox" checked={estado.renovado} onChange={(e) => cambiar({ renovado: e.target.checked })} />Renovado</label>
      </div>
      <div className="tgroup">
        <Desplegable derecha boton={<><Sheet className="ic-18" />Exportar<ChevronDown className="ic-18" /></>}>
          <a href={api.urlExport({ ...paramsExport, alcance: 'busqueda' })} download><Filter className="ic-18" />Excel de esta búsqueda</a>
          <a href={api.urlExport({ categ: estado.categ, cred: estado.cred, alcance: 'todo' })} download><Database className="ic-18" />Excel de todo el catálogo</a>
        </Desplegable>
      </div>
    </div></div>
  )
}
