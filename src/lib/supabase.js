// Local MySQL API client.
// The legacy export name is kept temporarily so existing pages can migrate
// without importing a browser-side database driver.

const API_BASE = import.meta.env.VITE_API_URL || '/api';
const TOKEN_KEY = 'shema_mysql_access_token';
const USER_KEY = 'shema_mysql_user';
const listeners = new Set();

function token() { return localStorage.getItem(TOKEN_KEY); }
function sessionFromStorage() {
  const accessToken = token();
  const rawUser = localStorage.getItem(USER_KEY);
  if (!accessToken || !rawUser) return null;
  try { return { access_token: accessToken, user: JSON.parse(rawUser) }; } catch { return null; }
}
function emit(event, session) { for (const listener of listeners) listener(event, session); }

async function request(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (token()) headers.Authorization = `Bearer ${token()}`;
  const response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status})`);
  return payload;
}

class QueryBuilder {
  constructor(table) {
    this.table = table;
    this.body = { operation: 'select', columns: '*', filters: [], orders: [], limit: 500, offset: 0 };
    this.singleMode = null;
  }
  select(columns = '*', options = {}) { this.body.columns = columns; this.body.head = options.head === true; this.body.count = options.count; return this; }
  insert(payload) { this.body.operation = 'insert'; this.body.payload = payload; return this; }
  update(payload) { this.body.operation = 'update'; this.body.payload = payload; return this; }
  delete() { this.body.operation = 'delete'; return this; }
  upsert(payload, options = {}) { this.body.operation = 'upsert'; this.body.payload = payload; this.body.onConflict = options.onConflict; return this; }
  eq(column, value) { this.body.filters.push({ column, operator: 'eq', value }); return this; }
  order(column, options = {}) { this.body.orders.push({ column, ascending: options.ascending !== false }); return this; }
  limit(value) { this.body.limit = Number(value); return this; }
  range(from, to) { this.body.offset = Number(from); this.body.limit = Number(to) - Number(from) + 1; return this; }
  single() { this.singleMode = 'single'; return this; }
  maybeSingle() { this.singleMode = 'maybe'; return this; }
  async execute() {
    try {
      const payload = await request(`/data/${encodeURIComponent(this.table)}`, { method: 'POST', body: JSON.stringify(this.body) });
      let data = payload.data;
      if (this.singleMode && Array.isArray(data)) {
        if (this.singleMode === 'single' && data.length !== 1) return { data: null, error: new Error('Expected one row'), count: payload.count };
        data = data[0] || null;
      }
      return { data, error: payload.error ? new Error(payload.error) : null, count: payload.count };
    } catch (error) { return { data: null, error, count: null }; }
  }
  then(resolve, reject) { return this.execute().then(resolve, reject); }
  catch(reject) { return this.execute().catch(reject); }
}

const auth = {
  async signInWithPassword({ email, password }) {
    try {
      const response = await request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      const session = response.data.session;
      localStorage.setItem(TOKEN_KEY, session.access_token);
      localStorage.setItem(USER_KEY, JSON.stringify(response.data.user));
      emit('SIGNED_IN', session);
      return { data: response.data, error: null };
    } catch (error) { return { data: { session: null }, error }; }
  },
  async signUp({ email, password, options }) {
    try {
      const response = await request('/auth/signup', { method: 'POST', body: JSON.stringify({ email, password, options }) });
      const session = response.data.session;
      if (session) {
        localStorage.setItem(TOKEN_KEY, session.access_token);
        localStorage.setItem(USER_KEY, JSON.stringify(response.data.user));
        emit('SIGNED_IN', session);
      }
      return { data: response.data, error: null };
    } catch (error) { return { data: { session: null }, error }; }
  },
  async getSession() {
    const current = sessionFromStorage();
    if (!current) return { data: { session: null }, error: null };
    try {
      const response = await request('/auth/me');
      const session = { ...current, user: response.data.user };
      localStorage.setItem(USER_KEY, JSON.stringify(session.user));
      return { data: { session }, error: null };
    } catch {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      return { data: { session: null }, error: null };
    }
  },
  onAuthStateChange(callback) {
    listeners.add(callback);
    return { data: { subscription: { unsubscribe: () => listeners.delete(callback) } } };
  },
  async signOut() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    emit('SIGNED_OUT', null);
    return { error: null };
  },
  async updateUser({ password }) {
    try {
      const response = await request('/auth/password', { method: 'POST', body: JSON.stringify({ password }) });
      localStorage.setItem(USER_KEY, JSON.stringify(response.data.user));
      return { data: { user: response.data.user }, error: null };
    } catch (error) { return { data: { user: null }, error }; }
  },
  async resetPasswordForEmail(email) {
    try {
      await request('/auth/reset-password', { method: 'POST', body: JSON.stringify({ email }) });
      return { data: {}, error: null };
    } catch (error) { return { data: {}, error }; }
  },
};

const admin = {
  async createUser(payload) {
    try {
      const response = await request('/admin/users', { method: 'POST', body: JSON.stringify(payload) });
      return { data: response.data, error: null };
    } catch (error) { return { data: null, error }; }
  },
};

export const supabase = {
  auth,
  admin,
  from: table => new QueryBuilder(table),
  channel: () => ({ on() { return this; }, subscribe() { return this; } }),
  removeChannel() {},
};
