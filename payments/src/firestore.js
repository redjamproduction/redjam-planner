// A tiny Firestore + Firebase Auth admin client over REST, signed in as the
// project's service account (GOOGLE_SERVICE_ACCOUNT secret). Admin access, so
// security rules don't apply: keep what it writes to access/ and purchases/.
const SCOPES = 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/cloud-platform';
let cached = { token: '', exp: 0 };

const b64url = (data) => btoa(typeof data === 'string' ? data : String.fromCharCode(...new Uint8Array(data))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

async function accessToken(env) {
  if (env.EMULATOR === 'true') return 'owner';
  if (cached.token && cached.exp > Date.now() + 60000) return cached.token;
  const sa = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT);
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({ iss: sa.client_email, scope: SCOPES, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${claims}`)));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claims}.${sig}` }),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(`Google sign-in failed: ${data.error_description || data.error}`);
  cached = { token: data.access_token, exp: Date.now() + data.expires_in * 1000 };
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
    this.authBase = env.AUTH_URL || 'https://identitytoolkit.googleapis.com';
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
  // Which of these documents exist (one request per 100).
  async existing(paths) {
    const found = new Set();
    const root = this.base.replace(/^https?:\/\/[^/]+\/v1\//, '');
    for (let i = 0; i < paths.length; i += 100) {
      const rows = await this.call(`${this.base}:batchGet`, { method: 'POST', body: JSON.stringify({ documents: paths.slice(i, i + 100).map((p) => `${root}/${p}`) }) });
      for (const r of rows || []) if (r.found) found.add(r.found.name.split('/documents/')[1]);
    }
    return found;
  }
  // Create many documents (one request per 400). Fails a write if it exists.
  async createMany(docs) {
    const root = this.base.replace(/^https?:\/\/[^/]+\/v1\//, '');
    for (let i = 0; i < docs.length; i += 400) {
      const writes = docs.slice(i, i + 400).map(([path, data]) => ({ update: { name: `${root}/${path}`, fields: toFields(data) }, currentDocument: { exists: false } }));
      await this.call(`${this.base}:commit`, { method: 'POST', body: JSON.stringify({ writes }) });
    }
  }
  // Every Firebase Auth account, page by page.
  async* listUsers() {
    let next = '';
    do {
      const q = new URLSearchParams({ maxResults: '1000', ...(next ? { nextPageToken: next } : {}) });
      const page = await this.call(`${this.authBase}/v1/projects/${this.project}/accounts:batchGet?${q}`);
      for (const u of page?.users || []) yield u;
      next = page?.nextPageToken || '';
    } while (next);
  }
}
