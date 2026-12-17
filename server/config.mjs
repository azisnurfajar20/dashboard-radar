import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: '.env.local', quiet: true });
dotenv.config({ quiet: true });

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function readConfig(env = process.env) {
  const port = Number(env.PORT || 3001);
  const spreadsheetId = env.GOOGLE_SPREADSHEET_ID || '';
  const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const supabaseAnonKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '';
  const ownerId = (env.RADAR_OWNER_USER_ID || '').trim().toLowerCase();

  return Object.freeze({
    appName: env.APP_NAME || 'RADAR',
    timezone: env.APP_TIMEZONE || 'Asia/Jakarta',
    spreadsheetId,
    credentialFile: env.GOOGLE_SERVICE_ACCOUNT_FILE
      ? path.resolve(projectRoot, env.GOOGLE_SERVICE_ACCOUNT_FILE)
      : '',
    serviceAccountEmail: env.GOOGLE_SERVICE_ACCOUNT_EMAIL || '',
    privateKey: (env.GOOGLE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
    supabaseUrl,
    supabaseAnonKey,
    ownerUserId: /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(ownerId) ? ownerId : '',
    appOrigin: env.APP_ORIGIN || '',
    host: env.HOST || '127.0.0.1',
    port: Number.isInteger(port) && port >= 1024 && port <= 65535 ? port : 3001,
    serverless: env.VERCEL === '1',
    projectRoot,
  });
}

export const config = readConfig();
