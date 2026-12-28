// Prova dell'apertura quando l'accesso salvato è scaduto (succede dopo un'ora): la schermata deve comparire subito
// dalla copia sul telefono, senza aspettare il rinnovo; se il rinnovo non riesce i dati salvati devono restare.
const assert = require('assert');
const { crea, giorni } = require('./base.cjs');

const CHIAVE = 'sb-kifgpxyikxpsdqhlookw-auth-token';
const VUOTO = { status: 200, contentType: 'application/json', body: '[]' };

/** Apre l'app una volta per riempire la copia locale, poi fa scadere l'accesso. */
async function preparata() {
  const t = await crea();
  t.stato.diario.push({ id: 'd1', data: giorni(0), pasto: 'pranzo', nome: 'Voce salvata', quantita: null, unita: null, ricetta_id: null, ingrediente_id: null, piano_id: null, kcal: 100, proteine_g: 1, carboidrati_g: 1, grassi_g: 1 });
  await t.entra();
  await t.p.waitForSelector('text=Voce salvata');
  await t.p.waitForFunction(() => localStorage.getItem('ricettario.dati'));
  await t.p.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    localStorage.setItem(k, JSON.stringify({ ...s, expires_at: Math.floor(Date.now() / 1000) - 7200 }));
  }, CHIAVE);
  return t;
}

/** Il rinnovo tarda: la schermata c'è già, e i dati nuovi arrivano dopo, con l'accesso rinnovato. */
async function rinnovoLento() {
  const t = await preparata();
  const { p, stato } = t;
  try {
    let rispondi;
    const via = new Promise((ok) => (rispondi = ok));
    const accessi = [];
    p.on('request', (q) => q.url().includes('/rest/v1/') && accessi.push(q.headers().authorization));
    await p.route('**/auth/v1/token**', async (r) => {
      await via;
      const utente = { id: 'u1', email: 'prova@example.com', aud: 'authenticated', role: 'authenticated' };
      await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ access_token: 'nuovo.y.z', refresh_token: 'r2', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: utente }) });
    });
    stato.diario.push({ ...stato.diario[0], id: 'd2', nome: 'Voce nuova' });
    await p.reload();
    await p.waitForSelector('text=Voce salvata'); // il rinnovo non ha ancora risposto
    assert.strictEqual(accessi.length, 0, 'nessuna richiesta ai dati prima del rinnovo');
    assert.strictEqual(await p.locator('text=Voce nuova').count(), 0);
    rispondi();
    await p.waitForSelector('text=Voce nuova');
    assert.ok(accessi.length > 0 && accessi.every((a) => a === 'Bearer nuovo.y.z'), 'i dati si leggono con l’accesso rinnovato');
    assert.deepStrictEqual(t.errori, []);
  } finally {
    await t.chiudi();
  }
}

/** Il rinnovo non riesce per la rete: niente schermata di accesso, niente richieste anonime, dati salvati intatti. */
async function rinnovoImpossibile() {
  const t = await preparata();
  const { p } = t;
  try {
    let tentativi = 0;
    let anonime = 0;
    await p.route('**/auth/v1/token**', (r) => { tentativi++; return r.abort('internetdisconnected'); });
    // è quello che risponderebbe il database a chi non ha fatto l'accesso
    await p.route('**/rest/v1/**', (r) => { anonime++; return r.fulfill(VUOTO); });
    await p.clock.install();
    await p.reload();
    await p.waitForSelector('text=Voce salvata');
    // la libreria riprova per circa 30 secondi prima di arrendersi: si manda avanti l'orologio
    for (let k = 0; k < 60; k++) { await p.clock.runFor(1000); await p.waitForTimeout(20); }
    await p.waitForSelector('text=Senza connessione');
    assert.ok(tentativi > 5, 'il rinnovo è stato riprovato fino in fondo');
    assert.strictEqual(anonime, 0, 'nessuna richiesta come utente anonimo');
    assert.ok(await p.isVisible('text=Voce salvata'), 'i dati salvati restano a schermo');
    assert.strictEqual(await p.locator('.login').count(), 0);
    assert.ok(await p.evaluate(() => JSON.parse(localStorage.getItem('ricettario.dati')).dati.ricette.length > 0), 'la copia locale resta');
  } finally {
    await t.chiudi();
  }
}

/** L'accesso non vale più (per esempio revocato): si torna alla schermata per entrare. */
async function accessoRevocato() {
  const t = await preparata();
  try {
    await t.p.route('**/auth/v1/token**', (r) => r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: 'refresh_token_not_found', message: 'Invalid Refresh Token' }) }));
    await t.p.reload();
    await t.p.waitForSelector('.login');
  } finally {
    await t.chiudi();
  }
}

module.exports = async function apertura() {
  await Promise.all([rinnovoLento(), rinnovoImpossibile(), accessoRevocato()]);
};
