import { useEffect, useRef, useState } from 'react'
import { Save, X } from 'lucide-react'
import { api } from '../api'
import { useSesion } from '../sesion'

// Datos de contacto del usuario; salen en el PDF de sus cotizaciones.
export default function MiPerfil({ onCerrar }) {
  const { yo, setYo } = useSesion()
  const ref = useRef(null)
  const u = yo.usuario
  const [f, setF] = useState({ puesto: u.puesto || '', telefono: u.telefono || '', extension: u.extension || '', celular: u.celular || '', correo: u.correo || '' })
  const [error, setError] = useState('')
  useEffect(() => { ref.current?.showModal() }, [])
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const guardar = async () => {
    try { const r = await api.guardarPerfil(f); setYo({ ...yo, usuario: r.usuario }); onCerrar() } catch (e) { setError(e.message) }
  }
  return (
    <dialog ref={ref} className="modal" onClose={onCerrar}>
      <div className="mh"><h2>Mi perfil</h2><p>Estos datos salen en el PDF de tus cotizaciones.</p></div>
      <div className="mb">
        <label className="fl full">Puesto<input value={f.puesto} onChange={set('puesto')} maxLength={60} /></label>
        <label className="fl">Teléfono<input value={f.telefono} onChange={set('telefono')} maxLength={25} /></label>
        <label className="fl">Extensión<input value={f.extension} onChange={set('extension')} maxLength={10} /></label>
        <label className="fl">Celular<input value={f.celular} onChange={set('celular')} maxLength={25} /></label>
        <label className="fl">Correo<input value={f.correo} onChange={set('correo')} maxLength={120} /></label>
        {error && <div className="err full">{error}</div>}
      </div>
      <div className="mf"><button className="btn" onClick={onCerrar}><X />Cancelar</button><button className="btn blue" onClick={guardar}><Save />Guardar</button></div>
    </dialog>
  )
}
