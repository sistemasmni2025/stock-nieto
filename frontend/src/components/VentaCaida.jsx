import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { titulo } from './comun'
import { useSesion } from '../sesion'

// Réplica de NuevaVC. `articulo` null = medida no existente en gamma Nieto.
export default function VentaCaida({ articulo, sucursalId, onCerrar, onGuardada }) {
  const ref = useRef(null)
  const { yo } = useSesion()
  const [op, setOp] = useState(null)
  const [f, setF] = useState(() => ({ sucursal: '', cantidad: 1, cliente: '', concepto: 'S', efectuada: 'N', origen: 'S', comentario: '', usuario: yo?.usuario.clave || '' }))
  const [errores, setErrores] = useState({})
  const [aviso, setAviso] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const [falla, setFalla] = useState('')

  useEffect(() => { ref.current?.showModal() }, [])
  useEffect(() => {
    api.opcionesVC().then(o => {
      setOp(o)
      const pre = o.sucursales.find(s => s.sucursalId === sucursalId) || o.sucursales[0]
      setF(x => ({ ...x, sucursal: String(pre.valor) }))
    }).catch(() => setFalla('No se pudieron cargar las opciones del formulario.'))
  }, [sucursalId])

  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setAviso(null); setErrores({ ...errores, [k]: undefined }) }
  const desc = articulo ? `${titulo(articulo).medida} ${titulo(articulo).nombre} (${articulo.clave})` : 'Medida no existente en gamma Nieto'

  async function guardar(e) {
    e.preventDefault()
    setGuardando(true); setFalla('')
    try {
      const r = await api.registrarVC({
        clave: articulo ? articulo.clave : 'NOEXIST', sucursal: Number(f.sucursal), cantidad: Number(f.cantidad),
        cliente: f.cliente, concepto: f.concepto, efectuada: f.efectuada, origen: f.origen, comentario: f.comentario, usuario: f.usuario,
        confirmar: !!aviso,
      })
      if (r.estado === 409) { setAviso(`${r.sucursal} sí tiene ${r.existencia} en existencia. Si aun así quieres registrarla, vuelve a guardar.`); return }
      onGuardada()
    } catch (err) {
      if (err.estado === 400 && err.datos?.errores) setErrores(err.datos.errores)
      else setFalla(err.message)
    } finally { setGuardando(false) }
  }

  const Err = ({ k }) => (errores[k] ? <span className="err">{errores[k]}</span> : null)
  return (
    <dialog className="modal" ref={ref} onClose={onCerrar} aria-labelledby="vc-t">
      <form onSubmit={guardar} noValidate>
        <div className="mh"><h2 id="vc-t">Registrar venta caída</h2><p>{desc}</p></div>
        <div className="mb">
          <p className="full d-meta" style={{ margin: 0 }}>Regístrala cuando el cliente pide un producto que no tienes en el almacén.</p>
          <label className="fl">Sucursal
            <select value={f.sucursal} onChange={set('sucursal')}>{op?.sucursales.map(s => <option key={s.valor} value={s.valor}>{s.nombre}</option>)}</select><Err k="sucursal" />
          </label>
          <label className="fl">Cantidad<input type="number" min="1" value={f.cantidad} onChange={set('cantidad')} /><Err k="cantidad" /></label>
          {yo
            ? <label className="fl full">Registra<input value={yo.usuario.nombreCompleto} readOnly /></label>
            : <label className="fl full">Registra (tu usuario)<input value={f.usuario} onChange={set('usuario')} placeholder="Ej. DVELAZQUEZ" maxLength={20} style={{ textTransform: 'uppercase' }} /><Err k="usuario" /></label>}
          <label className="fl full">Cliente<input value={f.cliente} onChange={set('cliente')} placeholder="Nombre del cliente" maxLength={90} /><Err k="cliente" /></label>
          <label className="fl full">Motivo
            <select value={f.concepto} onChange={set('concepto')}>{op?.conceptos.map(c => <option key={c.valor} value={c.valor}>{c.nombre}</option>)}</select><Err k="concepto" />
          </label>
          <div className="fl full">¿Se cerró la venta?
            <div className="seg">
              <label><input type="radio" name="sino" value="S" checked={f.efectuada === 'S'} onChange={set('efectuada')} />Sí</label>
              <label><input type="radio" name="sino" value="N" checked={f.efectuada === 'N'} onChange={set('efectuada')} />No</label>
            </div>
          </div>
          {/* Campo "Origen" de NuevaVC */}
          <label className="fl full">¿Qué deseas realizar?
            <select value={f.origen} onChange={set('origen')}>{op?.origenes.map(o => <option key={o.valor} value={o.valor}>{o.nombre}</option>)}</select><Err k="origen" />
          </label>
          <label className="fl full">Comentario<input value={f.comentario} onChange={set('comentario')} placeholder="Opcional, máximo 50 caracteres" maxLength={50} /></label>
          {f.efectuada === 'S' && <p className="full d-meta" style={{ margin: 0 }}>Si la venta sí se efectuó, termina de capturarla en el Sistema Multillantas versión 2.</p>}
          {aviso && <div className="warnbox">{aviso}</div>}
          {falla && <div className="warnbox" style={{ background: 'var(--bad-bg)', color: '#7B1A1A' }}>{falla}</div>}
        </div>
        <div className="mf">
          <button type="button" className="btn" onClick={() => ref.current?.close()}>Cancelar</button>
          <button type="submit" className="btn red" disabled={guardando || !op}>{guardando ? 'Guardando…' : aviso ? 'Guardar de todos modos' : 'Guardar venta caída'}</button>
        </div>
      </form>
    </dialog>
  )
}
