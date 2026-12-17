import { config as defaultConfig } from './config.mjs';

const text = value => String(value ?? '').trim();
const err = (status, code) => Object.assign(new Error(code), { status, code });

export function createAccessService({ settings = defaultConfig, fetcher = fetch } = {}) {
  async function principalFromToken(token) {
    if (!settings.supabaseUrl || !settings.supabaseAnonKey) throw err(503, 'SUPABASE_NOT_CONFIGURED');
    if (!settings.ownerUserId) throw err(503, 'OWNER_NOT_CONFIGURED');
    if (!token || token.length > 8192) throw err(401, 'SESSION_EXPIRED');

    let response;
    try {
      response = await fetcher(`${settings.supabaseUrl}/auth/v1/user`, {
        headers: { apikey: settings.supabaseAnonKey, authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10000),
      });
    } catch { throw err(503, 'SUPABASE_UNAVAILABLE'); }
    if (response.status === 401 || response.status === 403) throw err(401, 'SESSION_EXPIRED');
    if (!response.ok) throw err(503, 'SUPABASE_UNAVAILABLE');

    let identity;
    try { identity = await response.json(); } catch { throw err(503, 'SUPABASE_UNAVAILABLE'); }
    const authId = text(identity?.id);
    const email = text(identity?.email);
    if (!authId || !email) throw err(401, 'SESSION_EXPIRED');

    if (authId !== settings.ownerUserId) throw err(403, 'OWNER_ONLY');
    return Object.freeze({
      id: authId,
      authUserId: authId,
      email,
      name: text(identity.user_metadata?.full_name) || email,
    });
  }

  return { principalFromToken };
}

