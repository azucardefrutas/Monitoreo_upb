import PublicStatus from '@/components/public-status';
import SiteHeader from '@/components/site-header';
import { Radio } from '@/components/icons';

export default function Page() {
  return <>
    <SiteHeader/>
    <main className="monitor-page">
      <section className="monitor-hero">
        <div><p className="monitor-kicker"><Radio size={15}/> MONITOREO DEL CAMPUS</p>
          <h1>Monitoreo IoT UPB<span>.</span></h1>
          <p>Consulta las lecturas ambientales y los cruces vehiculares registrados por los equipos del proyecto.</p>
        </div>
        <div className="hero-signal" aria-hidden="true"><span/><i/><b/><Radio size={44}/></div>
      </section>
      <PublicStatus/>
    </main>
    <footer className="monitor-footer">Nexo IoT · Universidad Politécnica de Bacalar</footer>
  </>;
}
