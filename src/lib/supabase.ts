import { createClient, type Session } from '@supabase/supabase-js';

// Valori pubblici per progetto: l'accesso ai dati è protetto dai permessi nel database (RLS).
// Per spostare l'app su un altro Supabase (es. sul NAS) basta cambiare queste due righe.
const SUPABASE_URL = 'https://kifgpxyikxpsdqhlookw.supabase.co';
const SUPABASE_KEY = 'sb_publishable_wGeUpYAY0H8LwT2eEGU4pw_Yu1KLsVK';

const CHIAVE_SESSIONE = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

/**
 * Se l'accesso non si riesce a rinnovare (rete debole), la libreria manderebbe le richieste come utente anonimo:
 * il database risponderebbe con elenchi vuoti, che finirebbero al posto dei dati salvati sul telefono, e le
 * modifiche in coda andrebbero perse. Qui quelle richieste falliscono come senza connessione, e si riprovano.
 */
const soloConAccesso: typeof fetch = (input, init) => {
  const indirizzo = input instanceof Request ? input.url : String(input);
  const anonima = new Headers(init?.headers).get('Authorization') === `Bearer ${SUPABASE_KEY}`;
  if (anonima && /\/(rest|storage)\/v1\//.test(indirizzo)) {
    return Promise.reject(new TypeError('Accesso non ancora rinnovato'));
  }
  return fetch(input, init);
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { storageKey: CHIAVE_SESSIONE },
  global: { fetch: soloConAccesso },
});

/**
 * L'accesso salvato sul telefono, letto subito e anche se è da rinnovare: serve a mostrare la schermata senza
 * aspettare la rete. Le richieste al database aspettano comunque il rinnovo. null se non c'è nessun accesso.
 */
export function sessioneSalvata(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(CHIAVE_SESSIONE) ?? 'null') as Session | null;
    return s?.user?.id && s.refresh_token ? s : null;
  } catch {
    return null;
  }
}

/** Indirizzo dell'app, usato come destinazione del link di accesso via email. */
export const APP_URL = new URL(import.meta.env.BASE_URL, window.location.origin).toString();
