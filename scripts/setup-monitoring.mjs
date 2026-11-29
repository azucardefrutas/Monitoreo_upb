import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const password = randomBytes(18).toString('base64url');
const secret = randomBytes(32).toString('hex');
try {
  writeFileSync('.env.local', 'NEXO_ADMIN_PASSWORD=' + password + '\nNEXO_SESSION_SECRET=' + secret + '\n',
    { flag:'wx', mode:0o600 });
  console.log('Configuración local creada. Consulta NEXO_ADMIN_PASSWORD en .env.local.');
} catch (error) {
  if (error?.code !== 'EEXIST') throw error;
  console.log('Se conserva la configuración local existente.');
}
