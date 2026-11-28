"use client";
// Centro del proyecto LUZZO (parte superior): imágenes y planos oficiales, datos verificados con su fuente,
// tipologías con disponibilidad, amenities por planta y estado del inventario (departamentos y cocheras).
// Lo verificado y lo de demostración se etiquetan por separado.
import Link from "next/link";
import { useState } from "react";
import { Building2, KeyRound, PiggyBank, MapPin, BedDouble, Bath, Ruler, Car } from "lucide-react";
import { useApp } from "../enterprise/context";
import { projects, projectProgress, allCustomers, unitTaken } from "@/lib/enterprise";
import { salesReport } from "@/lib/reports";
import { PORTFOLIO, LUZZO_FACTS, LUZZO_AMENITIES, LUZZO_GALLERY } from "@/lib/portfolio";
import { LUZZO_TYPES, units } from "@/lib/units";
import { isDelivered } from "@/lib/aftersales";
import { moneyIn } from "@/lib/data";
import { inCurrency } from "../capitel/use-in-currency";

export default function ProjectFocus({ projectId }: { projectId: string }) {
  const { state } = useApp();
  const [img, setImg] = useState(0);
  const [typo, setTypo] = useState<"1D" | "2D">("2D");
  const [shot, setShot] = useState(0);
  const p = projects.find((x) => x.id === projectId);
  if (!p || !p.builtIn) return null;
  const port = PORTFOLIO.find((x) => x.demoProject === projectId);
  const t = inCurrency(null, () => salesReport(state, { project: projectId }).total);
  const delivered = allCustomers(state).filter((c) => c.project === projectId && isDelivered(state.aftersales, c.id)).length;
  const prog = projectProgress(state, projectId);
  const pu = units.filter((u) => u.project === projectId);
  const typeStats = (["1D", "2D"] as const).map((k) => {
    const list = pu.filter((u) => u.type === LUZZO_TYPES[k].type);
    const free = list.filter((u) => !unitTaken(state, u.id));
    return { k, total: list.length, free: free.length, from: Math.min(...list.map((u) => u.listPrice)) };
  });
  const T = LUZZO_TYPES[typo];
  const shots = [T.plan, ...T.photos];
  const g = LUZZO_GALLERY[img] ?? LUZZO_GALLERY[0];
  return (
    <section className="pf-focus cu-focus">
      <div className="pf-focus-img">
        <img src={g.src} alt={`LUZZO · ${g.label} (imagen oficial)`} />
        <span>{g.label} · imagen oficial · {port?.source}</span>
        <div className="pf-thumbs" role="group" aria-label="Imágenes del proyecto">
          {LUZZO_GALLERY.map((x, i) => (
            <button key={x.src} className={i === img ? "active" : ""} onClick={() => setImg(i)} aria-label={x.label}>
              <img src={x.src} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      </div>
      <div className="pf-focus-body">
        <img className="cu-luzzo-logo dark" src="/images/capitel/luzzo-logo.png" alt="LUZZO" />
        <p className="pf-focus-desc"><MapPin size={14} /> {p.location}. {p.description}</p>
        <div className="pf-verified">
          <b>Datos verificados</b>
          <dl className="cu-facts">
            {LUZZO_FACTS.map(([k, v, src]) => (
              <div key={k}><dt>{k}</dt><dd>{v}<small>{src}</small></dd></div>
            ))}
          </dl>
          <small><b>Datos de demostración:</b> distribución y numeración por piso, cocheras asignadas, precios de lista (referencias de avisos), plan 20/60/20 (ejemplo de un aviso), ventas, cobros y avance de obra.</small>
        </div>
        <div className="pf-focus-grid">
          <div><small>Disponibles</small><b>{t.available}</b><span>de {t.total} departamentos</span></div>
          <div><small>Reservadas / en firma</small><b>{t.reserved + t.inSigning}</b><span>unidades bloqueadas</span></div>
          <div><small>Vendidas</small><b>{t.sold - delivered}</b><span>a entregar</span></div>
          <div><small>Cocheras</small><b>{pu.filter((u) => u.parking).length}</b><span>{pu.filter((u) => u.parking && unitTaken(state, u.id)).length} asignadas a ventas</span></div>
          <div><small>Avance de obra (ejemplo)</small><b>{prog} %</b><div className="progress"><i style={{ width: `${prog}%` }} /></div></div>
        </div>
        <div className="pf-focus-actions">
          <Link className="btn primary" href="/unidades"><Building2 size={15} /> Departamentos y cocheras</Link>
          <Link className="btn" href="/postventa"><KeyRound size={15} /> Entregas y postventa</Link>
          <Link className="btn" href="/presupuestos"><PiggyBank size={15} /> Presupuesto y gastos</Link>
        </div>
      </div>

      <div className="cu-typos">
        <header>
          <h2>Tipologías</h2>
          <div className="fc-switch small" role="tablist" aria-label="Tipología">
            {typeStats.map((s) => (
              <button key={s.k} role="tab" aria-selected={typo === s.k} className={typo === s.k ? "active" : ""} onClick={() => { setTypo(s.k); setShot(0); }}>
                {LUZZO_TYPES[s.k].gross} m² · {LUZZO_TYPES[s.k].type}
              </button>
            ))}
          </div>
        </header>
        <div className="cu-typo">
          <figure>
            <img src={shots[shot]} alt={`${T.type} · ${shot === 0 ? "planta" : "imagen interior"} (oficial)`} />
            <figcaption>{shot === 0 ? "Planta oficial" : "Imagen oficial del interior"}</figcaption>
            <div className="pf-thumbs">
              {shots.map((s, i) => (
                <button key={s} className={i === shot ? "active" : ""} onClick={() => setShot(i)} aria-label={i === 0 ? "Planta" : `Foto ${i}`}>
                  <img src={s} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          </figure>
          <div>
            <ul className="cu-typo-facts">
              <li><Ruler size={15} /> {T.gross} m² (publicado)</li>
              <li><BedDouble size={15} /> {T.type}</li>
              <li><Bath size={15} /> {T.baths} {T.baths > 1 ? "baños" : "baño"}</li>
              <li><Car size={15} /> 1 cochera por unidad en la demo (60 publicadas)</li>
            </ul>
            {typeStats.filter((s) => s.k === typo).map((s) => (
              <dl key={s.k} className="fh-figs">
                <div><dt>Unidades</dt><dd>{s.total}<small>publicado: {s.k === "1D" ? 20 : 40}</small></dd></div>
                <div><dt>Disponibles</dt><dd>{s.free}<small>en la demo</small></dd></div>
                <div><dt>Desde</dt><dd>{moneyIn(s.from, "USD")}<small>precio referencial</small></dd></div>
              </dl>
            ))}
            <Link className="btn primary" href="/unidades">Ver disponibilidad por piso</Link>
          </div>
        </div>
        <div className="cu-amen">
          {LUZZO_AMENITIES.map((a) => (
            <div key={a.area}>
              <b>{a.area}</b>
              <ul>{a.items.map((i) => <li key={i}>{i}</li>)}</ul>
            </div>
          ))}
          <small>Fuente: brochure oficial de LUZZO.</small>
        </div>
      </div>
    </section>
  );
}
