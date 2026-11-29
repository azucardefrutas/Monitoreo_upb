import type { Metadata } from 'next';
import './monitoring.css';
export const metadata: Metadata = { title: 'Nexo · Monitoreo IoT UPB', description: 'Monitoreo ambiental y vehicular de la Universidad Politécnica de Bacalar.' };
export default function RootLayout({children}: Readonly<{children: React.ReactNode}>) { return <html lang="es"><body>{children}</body></html>; }
