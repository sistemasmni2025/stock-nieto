import { useEffect, useState } from 'react'
import { ArrowLeft, FileText, FolderOpen, Search } from 'lucide-react'
import { api, dinero } from '../api'
import { useSesion } from '../sesion'

const ESTADO = { guardada: 'Guardada', enviada: 'Enviada', vendida: 'Vendida', cancelada: 'Descartada' }
const fecha = (f) => new Date(String(f).replace(' ', 'T')).toLocaleString('es-MX', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function MisCotizaciones({ onAbrir, onVolver, onVerPdf }) {
  const { yo } = useSesion()
  // Gerente y admin ven las de su sucursal (o todas); el asesor solo ve las suyas, y el servidor lo aplica.
  const verTodas = yo?.usuario.rol === 'gerente' || yo?.usuario.rol === 'admin'
  const [q, setQ] = useState('')
  const [mias, setMias] = useState(false)
  const [especiales, setEspeciales] = useState(false)
  const [lista, setLista] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const t = setTimeout(() => {
      api.cotizaciones({ q: q.trim(), mias: verTodas && mias ? 1 : '', especiales: especiales ? 1 : '' })
        .then(r => { setLista(r.cotizaciones); setError('') }).catch(e => setError(e.message))
    }, 250)
    return () => clearTimeout(t)
  }, [q, mias, verTodas, especiales])

  return (
    <div className="cz">
      <div className="cz-barra">
        <button className="btn" onClick={onVolver}><ArrowLeft />Volver al cotizador</button>
        <div className="cz-titulo"><h2>Mis cotizaciones</h2><span className="d-meta">Guardadas en esta instalación (pruebas)</span></div>
        <div />
      </div>
      <section className="cz-card">
        <div className="cz-cli-opc" style={{ marginTop: 0 }}>
          <div className="qbox chica" style={{ flex: 1 }}><Search className="ic-18" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cliente, RFC, placas o folio" aria-label="Buscar cotización" />
          </div>
          {verTodas && <label className="sw"><input type="checkbox" checked={mias} onChange={(e) => setMias(e.target.checked)} />Solo las mías</label>}
          <label className="sw"><input type="checkbox" checked={especiales} onChange={(e) => setEspeciales(e.target.checked)} />Con condiciones especiales</label>
        </div>
        {error && <div className="callout bad"><span>{error}</span></div>}
        {!lista ? <div className="skel" style={{ height: 120 }} />
          : lista.length === 0 ? <div className="empty" style={{ padding: 30 }}>No hay cotizaciones con ese criterio.</div>
            : (
              <table className="cz-tabla mis">
                <thead><tr><th className="l">Folio</th><th className="l">Fecha</th><th className="l">Cliente</th><th className="l">Placas</th><th className="l">Cotiza</th><th>Piezas</th><th>Total</th><th>Estado</th><th /></tr></thead>
                <tbody>
                  {lista.map(c => (
                    <tr key={c.id} className="clic" onClick={() => onAbrir(c.id)}>
                      <td className="l"><b>{c.folio}</b></td>
                      <td className="l d-meta">{fecha(c.fecha)}</td>
                      <td className="l">{c.cliente}</td>
                      <td className="l d-meta">{c.placas || ''}</td>
                      <td className="l d-meta">{c.registra}</td>
                      <td>{c.piezas}</td>
                      <td><b>{dinero(c.total)}</b></td>
                      <td>
                        <span className={'stpill ' + (c.estado === 'enviada' ? 'st-g' : c.estado === 'cancelada' ? 'st-f' : 'st-x')}>{ESTADO[c.estado] || c.estado}</span>
                        {c.especiales && c.estado !== 'cancelada' && <span className={'stpill ' + (c.autorizada ? 'st-g' : 'st-o')} style={{ marginLeft: 4 }}>{c.autorizada ? 'Autorizada' : 'Por autorizar'}</span>}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                          <button className="pb" title="Ver PDF" onClick={(e) => { e.stopPropagation(); onVerPdf(`Cotización ${c.folio}`, api.urlPdfCotizacion(c.id), `${c.folio}.pdf`) }}><FileText /></button>
                          <button className="pb" title="Abrir" onClick={(e) => { e.stopPropagation(); onAbrir(c.id) }}><FolderOpen /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
      </section>
    </div>
  )
}
