import { cookies } from 'next/headers';
import SiteHeader from '@/components/site-header';
import AdminPanel from '@/components/admin-panel';
import { adminConfigured, adminCookie, validSession } from '@/lib/admin-session';
import { sourceMode } from '@/lib/postgres-monitoring';
import { Cpu } from '@/components/icons';

export default async function AdminPage() {
  const cookie = (await cookies()).get(adminCookie)?.value;
  return <>
    <SiteHeader admin/>
    <main className="monitor-page">
      <section className="monitor-hero admin-hero"><div>
        <p className="monitor-kicker"><Cpu size={15}/> ADMINISTRACIÓN</p>
        <h1>Panel administrativo<span>.</span></h1>
        <p>Registra los equipos del proyecto, configura sus credenciales y revisa las lecturas recibidas.</p>
      </div></section>
      <AdminPanel authenticated={validSession(cookie)} configured={adminConfigured()} demo={sourceMode() === 'simulator'}/>
    </main>
  </>;
}
