import { cookies, headers } from 'next/headers';
import SiteHeader from '@/components/site-header';
import AdminPanel from '@/components/admin-panel';
import { adminConfigured, adminCookie, signedInUser } from '@/lib/admin-session';
import { sourceMode } from '@/lib/postgres-monitoring';
import { Cpu } from '@/components/icons';

export default async function AdminPage() {
  const [cookieJar, requestHeaders] = await Promise.all([cookies(), headers()]);
  const host = requestHeaders.get('host');
  const user = signedInUser(cookieJar.get(adminCookie)?.value, host);
  return <>
    <SiteHeader admin/>
    <main className="monitor-page">
      <section className="monitor-hero admin-hero"><div>
        <p className="monitor-kicker"><Cpu size={15}/> ADMINISTRACIÓN</p>
        <h1>Panel administrativo<span>.</span></h1>
        <p>Registra los equipos del proyecto, configura sus credenciales y revisa las lecturas recibidas.</p>
      </div></section>
      <AdminPanel user={user} configured={adminConfigured(host)} demo={sourceMode() === 'simulator'}/>
    </main>
  </>;
}
