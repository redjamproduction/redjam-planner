// A tiny Firestore client over REST for the payment service.
// Signs in as the payment service's own Firebase account (BOT_EMAIL +
// BOT_PASSWORD secret). Security rules let that one account write access/ and
// purchases/, and nothing else. (Google service-account keys are blocked by
// the organization's policy, which is a good default to keep.)
let cached = { token: '', exp: 0 };
async function accessToken(env) {
  if (env.EMULATOR === 'true') return 'owner';
  if (cached.token && cached.exp > Date.now() + 120000) return cached.token;
  const base = env.AUTH_URL || 'https://identitytoolkit.googleapis.com';
  const r = await fetch(`${base}/v1/accounts:signInWithPassword?key=${encodeURIComponent(env.FIREBASE_API_KEY)}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: env.BOT_EMAIL, password: env.BOT_PASSWORD, returnSecureToken: true }),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(`Payment service sign-in failed: ${data?.error?.message}`);
  cached = { token: data.idToken, exp: Date.now() + Number(data.expiresIn || 3600) * 1000 };
  return cached.token;
}

// Plain JS values ⇄ Firestore REST values.
function toValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  if (typeof v === 'object') return { mapValue: { fields: toFields(v) } };
  return { stringValue: String(v) };
}
const toFields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, toValue(v)]));
function fromValue(v) {
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('timestampValue' in v) return new Date(v.timestampValue);
  if ('stringValue' in v) return v.stringValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
  if ('mapValue' in v) return fromFields(v.mapValue.fields || {});
  return null;
}
const fromFields = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, fromValue(v)]));

export class Firestore {
  constructor(env) {
    this.env = env;
    this.project = env.FIREBASE_PROJECT_ID;
    this.base = `${env.FIRESTORE_URL || 'https://firestore.googleapis.com'}/v1/projects/${this.project}/databases/(default)/documents`;
  }
  async call(url, init = {}) {
    const r = await fetch(url, { ...init, headers: { authorization: `Bearer ${await accessToken(this.env)}`, 'content-type': 'application/json', ...(init.headers || {}) } });
    if (r.status === 404) return null;
    const data = await r.json();
    if (!r.ok) throw new Error(`Firestore ${r.status}: ${data?.error?.message}`);
    return data;
  }
  async get(path) {
    const d = await this.call(`${this.base}/${path}`);
    return d ? fromFields(d.fields) : null;
  }
  // Replace the whole document.
  set(path, data) {
    return this.call(`${this.base}/${path}`, { method: 'PATCH', body: JSON.stringify({ fields: toFields(data) }) });
  }
  // Change only these fields (creates the document if needed).
  merge(path, data) {
    const mask = Object.keys(data).map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
    return this.call(`${this.base}/${path}?${mask}`, { method: 'PATCH', body: JSON.stringify({ fields: toFields(data) }) });
  }
  async query(collection, field, value, limit) {
    const rows = await this.call(`${this.base}:runQuery`, {
      method: 'POST',
      body: JSON.stringify({ structuredQuery: { from: [{ collectionId: collection }], where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: toValue(value) } }, ...(limit ? { limit } : {}) } }),
    });
    return (rows || []).filter((r) => r.document).map((r) => r.document.name.split('/documents/')[1]);
  }
  async findOne(collection, field, value) { return (await this.query(collection, field, value, 1))[0] || null; }
  async idsWhere(collection, field, value) { return (await this.query(collection, field, value)).map((p) => p.split('/').pop()); }
}
