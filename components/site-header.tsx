import Link from 'next/link';
import { Activity, Shield } from './icons';

export default function SiteHeader({admin = false}: {admin?:boolean}) {
  return <header className="monitor-header"><div className="monitor-header-inner">
    <Link href="/" className="monitor-brand" aria-label="Nexo Inicio"><span><Activity size={22}/></span>
      <div>nexo<em>.</em><small>MONITOREO IoT · UPB</small></div>
    </Link>
    <nav aria-label="Navegación principal">
      <Link href="/" aria-current={admin ? undefined : 'page'}>Vista pública</Link>
      {admin && <Link href="/admin" aria-current="page"><Shield size={15}/> Administración</Link>}
    </nav>
  </div></header>;
}
