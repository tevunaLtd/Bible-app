// Local MySQL API client.
// The legacy export name is kept temporarily so existing pages can migrate
// without importing a browser-side database driver.

const API_BASE =
  window.shemaDesktop?.apiBase || import.meta.env.VITE_API_URL || "/api";
const TOKEN_KEY = "shema_mysql_access_token";
const USER_KEY = "shema_mysql_user";
const listeners = new Set();

function token() {
  return localStorage.getItem(TOKEN_KEY);
}
function sessionFromStorage() {
  const accessToken = token();
  const rawUser = localStorage.getItem(USER_KEY);
  if (!accessToken || !rawUser) return null;
  try {
    return { access_token: accessToken, user: JSON.parse(rawUser) };
  } catch {
    return null;
  }
}
function emit(event, session) {
  for (const listener of listeners) listener(event, session);
}

async function request(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  if (token()) headers.Authorization = `Bearer ${token()}`;
  const activeWorkspaceId = localStorage.getItem("shema_active_workspace_id");
  if (activeWorkspaceId && !headers["X-Shema-Workspace-Id"])
    headers["X-Shema-Workspace-Id"] = activeWorkspaceId;
  const response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || `Request failed (${response.status})`);
    error.code = payload.code || "REQUEST_FAILED";
    error.status = response.status;
    error.data = payload.data || null;
    throw error;
  }
  return payload;
}

class QueryBuilder {
  constructor(table) {
    this.table = table;
    this.body = {
      operation: "select",
      columns: "*",
      filters: [],
      orders: [],
      limit: 500,
      offset: 0,
    };
    this.singleMode = null;
  }
  select(columns = "*", options = {}) {
    this.body.columns = columns;
    this.body.head = options.head === true;
    this.body.count = options.count;
    return this;
  }
  insert(payload) {
    this.body.operation = "insert";
    this.body.payload = payload;
    return this;
  }
  update(payload) {
    this.body.operation = "update";
    this.body.payload = payload;
    return this;
  }
  delete() {
    this.body.operation = "delete";
    return this;
  }
  upsert(payload, options = {}) {
    this.body.operation = "upsert";
    this.body.payload = payload;
    this.body.onConflict = options.onConflict;
    return this;
  }
  eq(column, value) {
    this.body.filters.push({ column, operator: "eq", value });
    return this;
  }
  order(column, options = {}) {
    this.body.orders.push({ column, ascending: options.ascending !== false });
    return this;
  }
  limit(value) {
    this.body.limit = Number(value);
    return this;
  }
  range(from, to) {
    this.body.offset = Number(from);
    this.body.limit = Number(to) - Number(from) + 1;
    return this;
  }
  single() {
    this.singleMode = "single";
    return this;
  }
  maybeSingle() {
    this.singleMode = "maybe";
    return this;
  }
  async execute() {
    try {
      const payload = await request(`/data/${encodeURIComponent(this.table)}`, {
        method: "POST",
        body: JSON.stringify(this.body),
      });
      let data = payload.data;
      if (this.singleMode && Array.isArray(data)) {
        if (this.singleMode === "single" && data.length !== 1)
          return {
            data: null,
            error: new Error("Expected one row"),
            count: payload.count,
          };
        data = data[0] || null;
      }
      return {
        data,
        error: payload.error ? new Error(payload.error) : null,
        count: payload.count,
      };
    } catch (error) {
      return { data: null, error, count: null };
    }
  }
  then(resolve, reject) {
    return this.execute().then(resolve, reject);
  }
  catch(reject) {
    return this.execute().catch(reject);
  }
}

const auth = {
  async signInWithPassword({ email, password }) {
    try {
      const response = await request("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      const session = response.data.session;
      localStorage.setItem(TOKEN_KEY, session.access_token);
      localStorage.setItem(USER_KEY, JSON.stringify(response.data.user));
      emit("SIGNED_IN", session);
      return { data: response.data, error: null };
    } catch (error) {
      return { data: { session: null, recovery: error.data?.recovery || null }, error };
    }
  },
  async signUp({ email, password, options }) {
    try {
      const response = await request("/auth/signup", {
        method: "POST",
        body: JSON.stringify({ email, password, options }),
      });
      const session = response.data.session;
      if (session) {
        localStorage.setItem(TOKEN_KEY, session.access_token);
        localStorage.setItem(USER_KEY, JSON.stringify(response.data.user));
        emit("SIGNED_IN", session);
      }
      return { data: response.data, error: null };
    } catch (error) {
      return { data: { session: null }, error };
    }
  },
  async verifyOtp({ email, code, purpose }) {
    try {
      const response = await request("/auth/verify-otp", {
        method: "POST",
        body: JSON.stringify({ email, code, ...(purpose ? { purpose } : {}) }),
      });
      const session = response.data.session;
      localStorage.setItem(TOKEN_KEY, session.access_token);
      localStorage.setItem(USER_KEY, JSON.stringify(response.data.user));
      emit("SIGNED_IN", session);
      return { data: response.data, error: null };
    } catch (error) {
      return { data: { session: null }, error };
    }
  },
  async resendOtp(email, purpose) {
    try {
      const response = await request("/auth/resend-otp", {
        method: "POST",
        body: JSON.stringify({ email, ...(purpose ? { purpose } : {}) }),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async registerChurch(payload) {
    try {
      const response = await request("/auth/church-register", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const session = response.data.session;
      if (session) {
        localStorage.setItem(TOKEN_KEY, session.access_token);
        localStorage.setItem(USER_KEY, JSON.stringify(response.data.user));
        emit("SIGNED_IN", session);
      }
      return { data: response.data, error: null };
    } catch (error) {
      return { data: { session: null }, error };
    }
  },
  async verifyEmail(token) {
    try {
      const response = await request("/auth/verify-email", {
        method: "POST",
        body: JSON.stringify({ token }),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async getSession() {
    const current = sessionFromStorage();
    if (!current) return { data: { session: null }, error: null };
    // Capture the token used for this startup check. A user may sign in while
    // the request is still in flight; in that case never let a stale response
    // clear or overwrite the newly issued session.
    const checkedToken = current.access_token;
    try {
      const response = await request("/auth/me");
      if (token() !== checkedToken) {
        const latest = sessionFromStorage();
        return { data: { session: latest }, error: null };
      }
      const session = { ...current, user: response.data.user };
      localStorage.setItem(USER_KEY, JSON.stringify(session.user));
      return { data: { session }, error: null };
    } catch {
      if (token() === checkedToken) {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
      }
      return { data: { session: null }, error: null };
    }
  },
  onAuthStateChange(callback) {
    listeners.add(callback);
    return {
      data: { subscription: { unsubscribe: () => listeners.delete(callback) } },
    };
  },
  async signOut() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    emit("SIGNED_OUT", null);
    return { error: null };
  },
  async updateUser({ password }) {
    try {
      const response = await request("/auth/password", {
        method: "POST",
        body: JSON.stringify({ password }),
      });
      localStorage.setItem(USER_KEY, JSON.stringify(response.data.user));
      return { data: { user: response.data.user }, error: null };
    } catch (error) {
      return { data: { user: null }, error };
    }
  },
  async resetPasswordForEmail(email) {
    try {
      const response = await request("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      return { data: response.data || {}, error: null };
    } catch (error) {
      return { data: {}, error };
    }
  },
  async completePasswordReset(payload) {
    try {
      const response = await request("/auth/reset-password/complete", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async acceptAdminInvitation(payload) {
    try {
      const response = await request("/auth/accept-admin-invitation", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
};

const admin = {
  async createUser(payload) {
    try {
      const response = await request("/admin/users", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async getStripeSettings() {
    try {
      const response = await request("/admin/stripe/settings");
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async updateStripeSettings(payload) {
    try {
      const response = await request("/admin/stripe/settings", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async generatePlatformEncryptionKey() {
    try {
      const response = await request("/admin/encryption-key/generate", {
        method: "POST",
        body: JSON.stringify({}),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
};

const access = {
  async overview() {
    try {
      const response = await request("/admin/access/overview");
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async administrators(params = {}) {
    try {
      const query = new URLSearchParams(
        Object.entries({ page: 1, page_size: 25, ...params }).filter(
          ([, value]) => value !== undefined && value !== "",
        ),
      );
      const response = await request(`/admin/access/administrators?${query}`);
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async administrator(userId) {
    try {
      const response = await request(
        `/admin/access/administrators/${encodeURIComponent(userId)}`,
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async createAdministrator(payload) {
    try {
      const response = await request("/admin/access/administrators", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async updateAdministrator(userId, payload) {
    try {
      const response = await request(
        `/admin/access/administrators/${encodeURIComponent(userId)}`,
        { method: "PATCH", body: JSON.stringify(payload) },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async saveAdministratorPermissions(userId, permissions) {
    try {
      const response = await request(
        `/admin/access/administrators/${encodeURIComponent(userId)}/permissions`,
        { method: "PUT", body: JSON.stringify({ permissions }) },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async roles() {
    try {
      const response = await request("/admin/access/roles");
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async createRole(payload) {
    try {
      const response = await request("/admin/access/roles", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async updateRole(roleName, payload) {
    try {
      const response = await request(
        `/admin/access/roles/${encodeURIComponent(roleName)}`,
        { method: "PATCH", body: JSON.stringify(payload) },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async duplicateRole(roleName, payload = {}) {
    try {
      const response = await request(
        `/admin/access/roles/${encodeURIComponent(roleName)}/duplicate`,
        { method: "POST", body: JSON.stringify(payload) },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async archiveRole(roleName) {
    try {
      const response = await request(
        `/admin/access/roles/${encodeURIComponent(roleName)}`,
        { method: "DELETE" },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async saveRolePermissions(roleName, permissionIds) {
    try {
      const response = await request(
        `/admin/access/roles/${encodeURIComponent(roleName)}/permissions`,
        {
          method: "PUT",
          body: JSON.stringify({ permission_ids: permissionIds }),
        },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async permissions() {
    try {
      const response = await request("/admin/access/permissions");
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async assignments() {
    try {
      const response = await request("/admin/access/assignments");
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async revokeAssignment(id) {
    try {
      const response = await request(
        `/admin/access/assignments/${encodeURIComponent(id)}`,
        { method: "DELETE" },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async audit(limit = 50) {
    try {
      const response = await request(
        `/admin/access/audit?limit=${encodeURIComponent(limit)}`,
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async revokeSession(id) {
    try {
      const response = await request(
        `/admin/access/sessions/${encodeURIComponent(id)}`,
        { method: "DELETE" },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
};

const workspaceApi = {
  async dashboard(params = {}) {
    try {
      const query = new URLSearchParams(
        Object.entries(params).filter(
          ([, value]) => value !== undefined && value !== "",
        ),
      );
      const response = await request(
        `/workspace/dashboard${query.toString() ? `?${query}` : ""}`,
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async organisationDashboard() {
    try {
      const response = await request("/workspace/organisation-dashboard");
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async organisationDashboardAnalytics(params = {}) {
    try {
      const query = new URLSearchParams(
        Object.entries(params).filter(
          ([, value]) => value !== undefined && value !== "",
        ),
      );
      const response = await request(
        `/workspace/organisation-dashboard-analytics${query.toString() ? `?${query}` : ""}`,
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async list() {
    try {
      const response = await request("/admin/workspaces");
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async current(workspaceId = "") {
    try {
      const query = workspaceId
        ? `?workspace_id=${encodeURIComponent(workspaceId)}`
        : "";
      const response = await request(`/admin/workspaces/current${query}`);
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async switch(workspaceId) {
    try {
      const response = await request("/admin/workspaces/switch", {
        method: "POST",
        body: JSON.stringify({ workspace_id: workspaceId }),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async exit(workspaceId = "") {
    try {
      const response = await request("/admin/workspaces/exit", {
        method: "POST",
        body: JSON.stringify({ workspace_id: workspaceId }),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async startSupport(
    churchId,
    { branchId = "", reason, durationMinutes = 30 } = {},
  ) {
    try {
      const response = await request("/admin/workspaces/support/start", {
        method: "POST",
        body: JSON.stringify({
          church_id: churchId,
          branch_id: branchId || null,
          reason,
          duration_minutes: durationMinutes,
        }),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async endSupport(supportSessionId = "") {
    try {
      const response = await request("/admin/workspaces/support/end", {
        method: "POST",
        body: JSON.stringify({ support_session_id: supportSessionId || null }),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
};

const onboarding = {
  async current() {
    try {
      const response = await request("/onboarding");
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async savePurposes(purposes) {
    try {
      const response = await request("/onboarding/purposes", {
        method: "PUT",
        body: JSON.stringify({ purposes }),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async products() {
    try {
      const response = await request("/onboarding");
      return { data: response.data?.products || [], error: null };
    } catch (error) {
      return { data: [], error };
    }
  },
  async completeVoice(payload = {}) {
    try {
      const response = await request("/onboarding/voice/complete", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async createTenant(payload) {
    try {
      const response = await request("/onboarding/tenant", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async skipPurpose(purpose) {
    try {
      const response = await request(
        `/onboarding/${encodeURIComponent(purpose)}/skip`,
        { method: "POST", body: JSON.stringify({}) },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
};

const locations = {
  async list(params = {}) {
    try {
      const query = new URLSearchParams(
        Object.entries(params).filter(([, value]) => value),
      );
      const response = await request(
        `/mobile/v1/churches/locations${query.toString() ? `?${query}` : ""}`,
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
};

const platform = {
  async dashboard(params = {}) {
    try {
      const query = new URLSearchParams(
        Object.entries({ period: "this_month", ...params }).filter(
          ([, value]) => value !== undefined && value !== "",
        ),
      );
      const response = await request(`/admin/platform/dashboard?${query}`);
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async audit({
    q = "",
    action = "",
    entityType = "",
    actor = "",
    from = "",
    to = "",
    page = 1,
    pageSize = 25,
  } = {}) {
    try {
      const query = new URLSearchParams({
        q,
        action,
        entity_type: entityType,
        actor,
        from,
        to,
        page: String(page),
        page_size: String(pageSize),
      });
      const response = await request(`/admin/platform/audit?${query}`);
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async mobileAnalytics(params = {}) {
    try {
      const query = new URLSearchParams({ range: "this_month", ...params });
      const response = await request(
        `/admin/platform/analytics/mobile?${query}`,
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async subscriptionAnalytics() {
    try {
      const response = await request("/admin/platform/analytics/subscriptions");
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async geographyAnalytics(params = {}) {
    try {
      const query = new URLSearchParams(
        Object.entries({
          period: "this_month",
          mode: "current_footprint",
          metric: "churches",
          page: "1",
          page_size: "25",
          ...params,
        }).filter(([, value]) => value !== undefined && value !== ""),
      );
      const response = await request(
        `/admin/platform/analytics/geography?${query}`,
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async resourceAnalytics(params = {}) {
    try {
      const query = new URLSearchParams({ range: "this_month", ...params });
      const response = await request(
        `/admin/platform/analytics/resources?${query}`,
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async moduleAnalytics(params = {}) {
    try {
      const query = new URLSearchParams({ range: "this_month", ...params });
      const response = await request(
        `/admin/platform/analytics/modules?${query}`,
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async desktopAnalytics() {
    try {
      const response = await request("/admin/platform/analytics/desktop");
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async organisations({
    q = "",
    status = "",
    country = "",
    sort = "created",
    direction = "desc",
    page = 1,
    pageSize = 25,
  } = {}) {
    try {
      const params = new URLSearchParams({
        q,
        status,
        country,
        sort,
        direction,
        page: String(page),
        page_size: String(pageSize),
      });
      const response = await request(`/admin/platform/organisations?${params}`);
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async churches({
    q = "",
    status = "",
    organisationId = "",
    page = 1,
    pageSize = 25,
  } = {}) {
    try {
      const params = new URLSearchParams({
        q,
        status,
        organisation_id: organisationId,
        page: String(page),
        page_size: String(pageSize),
      });
      const response = await request(`/admin/platform/churches?${params}`);
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async church(churchId) {
    try {
      const response = await request(
        `/admin/platform/churches/${encodeURIComponent(churchId)}`,
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async churchTab(churchId, tab, params = {}) {
    try {
      const query = new URLSearchParams(
        Object.entries({ page: 1, page_size: 25, ...params }).filter(
          ([, value]) => value !== undefined && value !== "",
        ),
      );
      const response = await request(
        `/admin/platform/churches/${encodeURIComponent(churchId)}/tabs/${encodeURIComponent(tab)}?${query}`,
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async organisationOptions() {
    try {
      const response = await request("/admin/platform/organisation-options");
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async billingCurrencies() {
    try {
      const response = await request("/admin/platform/billing-currencies");
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async subscriptionPlans() {
    try {
      const response = await request("/admin/platform/subscription-plans");
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async organisation(organisationId) {
    try {
      const response = await request(
        `/admin/platform/organisations/${encodeURIComponent(organisationId)}`,
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async organisationTab(organisationId, tab, params = {}) {
    try {
      const query = new URLSearchParams(
        Object.entries({ page: 1, page_size: 25, ...params }).filter(
          ([, value]) => value !== undefined && value !== "",
        ),
      );
      const response = await request(
        `/admin/platform/organisations/${encodeURIComponent(organisationId)}/tabs/${encodeURIComponent(tab)}?${query}`,
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async createOrganisation(payload) {
    try {
      const response = await request("/admin/platform/organisations", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async updateOrganisation(id, payload) {
    try {
      const response = await request(
        `/admin/platform/organisations/${encodeURIComponent(id)}`,
        { method: "PUT", body: JSON.stringify(payload) },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async setOrganisationStatus(id, status) {
    try {
      const response = await request(
        `/admin/platform/organisations/${encodeURIComponent(id)}/status`,
        { method: "PATCH", body: JSON.stringify({ status }) },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async createChurch(payload) {
    try {
      const response = await request("/admin/platform/churches", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async updateChurch(id, payload) {
    try {
      const response = await request(
        `/admin/platform/churches/${encodeURIComponent(id)}`,
        { method: "PUT", body: JSON.stringify(payload) },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async setChurchTrial(id, payload) {
    try {
      const response = await request(
        `/admin/platform/churches/${encodeURIComponent(id)}/subscription`,
        { method: "PUT", body: JSON.stringify(payload) },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async setChurchStatus(id, status) {
    try {
      const response = await request(
        `/admin/platform/churches/${encodeURIComponent(id)}/status`,
        { method: "PATCH", body: JSON.stringify({ status }) },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async branches(params = {}) {
    try {
      const query = new URLSearchParams(
        Object.entries({ page: 1, page_size: 25, ...params }).filter(
          ([, value]) => value !== undefined && value !== "",
        ),
      );
      const response = await request(`/admin/platform/branches?${query}`);
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async branch(id) {
    try {
      const response = await request(
        `/admin/platform/branches/${encodeURIComponent(id)}`,
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async createBranch(payload) {
    try {
      const response = await request("/admin/platform/branches", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async updateBranch(id, payload) {
    try {
      const response = await request(
        `/admin/platform/branches/${encodeURIComponent(id)}`,
        { method: "PUT", body: JSON.stringify(payload) },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async setBranchStatus(id, status) {
    try {
      const response = await request(
        `/admin/platform/branches/${encodeURIComponent(id)}/status`,
        { method: "PATCH", body: JSON.stringify({ status }) },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
};

const publicApi = {
  async getPublishedSermons(slug, branchId = "") {
    try {
      const query = branchId ? `?branch=${encodeURIComponent(branchId)}` : "";
      const response = await request(
        `/public/churches/${encodeURIComponent(slug)}/sermons${query}`,
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
};

const billing = {
  async createCheckoutSession(payload) {
    try {
      const response = await request("/billing/checkout-session", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
};

const sermons = {
  async process(sermonId, payload) {
    try {
      const response = await request(
        `/sermons/${encodeURIComponent(sermonId)}/process`,
        { method: "POST", body: JSON.stringify(payload) },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async uploadMedia(
    sermonId,
    blob,
    { fileName = "recording.webm", durationSeconds = 0 } = {},
  ) {
    try {
      const response = await request(
        `/sermons/${encodeURIComponent(sermonId)}/media-upload`,
        {
          method: "POST",
          headers: {
            "Content-Type": blob.type || "application/octet-stream",
            "X-File-Name": fileName,
            "X-Duration-Seconds": String(
              Math.round(Number(durationSeconds) || 0),
            ),
          },
          body: blob,
        },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async transcribe(sermonId, payload = {}) {
    try {
      const response = await request(
        `/sermons/${encodeURIComponent(sermonId)}/transcribe`,
        { method: "POST", body: JSON.stringify(payload) },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
};

const eventRegistrations = {
  async list(eventId) {
    try {
      const response = await request(
        `/events/${encodeURIComponent(eventId)}/registrations`,
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async create(eventId, payload) {
    try {
      const response = await request(
        `/events/${encodeURIComponent(eventId)}/registrations`,
        { method: "POST", body: JSON.stringify(payload) },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async update(eventId, registrationId, payload) {
    try {
      const response = await request(
        `/events/${encodeURIComponent(eventId)}/registrations/${encodeURIComponent(registrationId)}`,
        { method: "PATCH", body: JSON.stringify(payload) },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async publicRegister(eventId, payload) {
    try {
      const response = await request(
        `/public/events/${encodeURIComponent(eventId)}/register`,
        { method: "POST", body: JSON.stringify(payload) },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
};

const notifications = {
  async inbox() {
    try {
      const response = await request("/notifications/inbox");
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async recipients() {
    try {
      const response = await request("/notifications/recipients");
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async send(payload) {
    try {
      const response = await request("/notifications/send", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async markRead(notificationId) {
    try {
      const response = await request(
        `/notifications/${encodeURIComponent(notificationId)}/read`,
        { method: "PATCH", body: JSON.stringify({}) },
      );
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async preferences() {
    try {
      const response = await request("/notifications/preferences");
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async savePreference(payload) {
    try {
      const response = await request("/notifications/preferences", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
};

const communications = {
  async context() {
    try { const response = await request("/communications/context"); return { data: response.data, error: null }; }
    catch (error) { return { data: null, error }; }
  },
  async overview() {
    try { const response = await request("/communications/overview"); return { data: response.data, error: null }; }
    catch (error) { return { data: null, error }; }
  },
  async list(status = "") {
    try { const query = status ? `?status=${encodeURIComponent(status)}` : ""; const response = await request(`/communications${query}`); return { data: response.data, error: null }; }
    catch (error) { return { data: null, error }; }
  },
  async create(payload) {
    try { const response = await request("/communications", { method: "POST", body: JSON.stringify(payload) }); return { data: response.data, error: null }; }
    catch (error) { return { data: null, error }; }
  },
  async templates() {
    try { const response = await request("/communications/templates"); return { data: response.data, error: null }; }
    catch (error) { return { data: null, error }; }
  },
  async createTemplate(payload) {
    try { const response = await request("/communications/templates", { method: "POST", body: JSON.stringify(payload) }); return { data: response.data, error: null }; }
    catch (error) { return { data: null, error }; }
  },
  async deliveries(status = "") {
    try { const query = status ? `?status=${encodeURIComponent(status)}` : ""; const response = await request(`/communications/deliveries${query}`); return { data: response.data, error: null }; }
    catch (error) { return { data: null, error }; }
  },
};

const voiceSongs = {
  async list(params = {}) {
    try {
      const query = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== "") query.set(key, value);
      });
      const response = await request(`/voice/songs?${query.toString()}`);
      return { data: response, error: null };
    } catch (error) { return { data: null, error }; }
  },
  async get(songId) {
    try {
      const response = await request(`/voice/songs/${encodeURIComponent(songId)}`);
      return { data: response.data, error: null };
    } catch (error) { return { data: null, error }; }
  },
  async create(payload) {
    try {
      const response = await request("/voice/songs", { method: "POST", body: JSON.stringify(payload) });
      return { data: response.data, error: null };
    } catch (error) { return { data: null, error }; }
  },
  async update(songId, payload) {
    try {
      const response = await request(`/voice/songs/${encodeURIComponent(songId)}`, { method: "PUT", body: JSON.stringify(payload) });
      return { data: response.data, error: null };
    } catch (error) { return { data: null, error }; }
  },
  async archive(songId) {
    try {
      const response = await request(`/voice/songs/${encodeURIComponent(songId)}`, { method: "DELETE" });
      return { data: response.data, error: null };
    } catch (error) { return { data: null, error }; }
  },
  async favourite(songId) {
    try {
      const response = await request(`/voice/songs/${encodeURIComponent(songId)}/favourite`, { method: "POST", body: JSON.stringify({}) });
      return { data: response.data, error: null };
    } catch (error) { return { data: null, error }; }
  },
  async importSongs(payload) {
    try {
      const response = await request("/voice/songs/import", { method: "POST", body: JSON.stringify(payload) });
      return { data: response.data, error: null };
    } catch (error) { return { data: null, error }; }
  },
  async collections() {
    try {
      const response = await request("/voice/collections");
      return { data: response.data, error: null };
    } catch (error) { return { data: null, error }; }
  },
  async createCollection(payload) {
    try {
      const response = await request("/voice/collections", { method: "POST", body: JSON.stringify(payload) });
      return { data: response.data, error: null };
    } catch (error) { return { data: null, error }; }
  },
  async hymnals(params = {}) {
    try { const query = new URLSearchParams(); Object.entries(params).forEach(([key, value]) => { if (value !== undefined && value !== null && value !== '') query.set(key, value); }); const response = await request(`/voice/hymnals?${query.toString()}`); return { data: response.data, error: null }; }
    catch (error) { return { data: null, error }; }
  },
  async getHymnal(id) {
    try { const response = await request(`/voice/hymnals/${encodeURIComponent(id)}`); return { data: response.data, error: null }; }
    catch (error) { return { data: null, error }; }
  },
  async createHymnal(payload) {
    try { const response = await request('/voice/hymnals', { method: 'POST', body: JSON.stringify(payload) }); return { data: response.data, error: null }; }
    catch (error) { return { data: null, error }; }
  },
  async updateHymnal(id, payload) {
    try { const response = await request(`/voice/hymnals/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }); return { data: response.data, error: null }; }
    catch (error) { return { data: null, error }; }
  },
  async archiveHymnal(id) {
    try { const response = await request(`/voice/hymnals/${encodeURIComponent(id)}`, { method: 'DELETE' }); return { data: response.data, error: null }; }
    catch (error) { return { data: null, error }; }
  },
  async addHymnalMember(id, payload) {
    try { const response = await request(`/voice/hymnals/${encodeURIComponent(id)}/members`, { method: 'POST', body: JSON.stringify(payload) }); return { data: response.data, error: null }; }
    catch (error) { return { data: null, error }; }
  },
  async updateHymnalMember(id, songId, payload) {
    try { const response = await request(`/voice/hymnals/${encodeURIComponent(id)}/members/${encodeURIComponent(songId)}`, { method: 'PUT', body: JSON.stringify(payload) }); return { data: response.data, error: null }; }
    catch (error) { return { data: null, error }; }
  },
  async removeHymnalMember(id, songId) {
    try { const response = await request(`/voice/hymnals/${encodeURIComponent(id)}/members/${encodeURIComponent(songId)}`, { method: 'DELETE' }); return { data: response.data, error: null }; }
    catch (error) { return { data: null, error }; }
  },
};

const voiceMedia = {
  async list(params = {}) { try { const query = new URLSearchParams(); Object.entries(params).forEach(([key, value]) => { if (value !== undefined && value !== null && value !== '') query.set(key, value); }); const response = await request(`/voice/media?${query.toString()}`); return { data: response, error: null }; } catch (error) { return { data: null, error }; } },
  async folders() { try { const response = await request('/voice/media/folders'); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async createFolder(payload) { try { const response = await request('/voice/media/folders', { method: 'POST', body: JSON.stringify(payload) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async create(payload) { try { const response = await request('/voice/media', { method: 'POST', body: JSON.stringify(payload) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async upload(file, metadata = {}, onProgress) {
    try {
      const headers = { 'Content-Type': file.type || 'application/octet-stream', 'X-File-Name': file.name, 'X-Media-Title': metadata.title || file.name, 'X-Folder-Id': metadata.folder_id || '', 'X-Tags': Array.isArray(metadata.tags) ? metadata.tags.join(',') : (metadata.tags || ''), 'X-Copyright-Attribution': metadata.copyright_attribution || '', 'X-Width': metadata.width || '', 'X-Height': metadata.height || '', 'X-Duration-Seconds': metadata.duration_seconds || '' };
      if (token()) headers.Authorization = `Bearer ${token()}`; const activeWorkspaceId = localStorage.getItem('shema_active_workspace_id'); if (activeWorkspaceId) headers['X-Shema-Workspace-Id'] = activeWorkspaceId;
      const response = await fetch(`${API_BASE}/voice/media/upload`, { method: 'POST', headers, body: file }); const payload = await response.json().catch(() => ({})); if (!response.ok) throw Object.assign(new Error(payload.error || `Upload failed (${response.status})`), { status: response.status, code: payload.code || 'UPLOAD_FAILED' }); onProgress?.(100); return { data: payload.data, error: null };
    } catch (error) { return { data: null, error }; }
  },
  async update(id, payload) { try { const response = await request(`/voice/media/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async archive(id) { try { const response = await request(`/voice/media/${encodeURIComponent(id)}`, { method: 'DELETE' }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async favourite(id) { try { const response = await request(`/voice/media/${encodeURIComponent(id)}/favourite`, { method: 'POST', body: JSON.stringify({}) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
};

const voiceServices = {
  async list(params = {}) { try { const query = new URLSearchParams(); Object.entries(params).forEach(([key, value]) => { if (value !== undefined && value !== null && value !== '') query.set(key, value); }); const response = await request(`/voice/services?${query.toString()}`); return { data: response, error: null }; } catch (error) { return { data: null, error }; } },
  async calendar(params = {}) { try { const query = new URLSearchParams(); Object.entries(params).forEach(([key, value]) => { if (value !== undefined && value !== null && value !== '') query.set(key, value); }); const response = await request(`/voice/services/calendar?${query.toString()}`); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async generateRecurring() { try { const response = await request('/voice/scheduler/generate', { method: 'POST', body: JSON.stringify({}) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async recurrenceException(serviceId, occurrenceKey, payload = {}) { try { const response = await request(`/voice/services/${encodeURIComponent(serviceId)}/occurrences/${encodeURIComponent(occurrenceKey)}/exception`, { method: 'POST', body: JSON.stringify(payload) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async endSeries(serviceId) { try { const response = await request(`/voice/services/${encodeURIComponent(serviceId)}/series/end`, { method: 'POST', body: JSON.stringify({}) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async upcoming() { try { const response = await request('/voice/services/upcoming'); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async get(id) { try { const response = await request(`/voice/services/${encodeURIComponent(id)}`); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async create(payload) { try { const response = await request('/voice/services', { method: 'POST', body: JSON.stringify(payload) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async update(id, payload) { try { const response = await request(`/voice/services/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async addItem(id, payload) { try { const response = await request(`/voice/services/${encodeURIComponent(id)}/items`, { method: 'POST', body: JSON.stringify(payload) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async updateItem(serviceId, itemId, payload) { try { const response = await request(`/voice/services/${encodeURIComponent(serviceId)}/items/${encodeURIComponent(itemId)}`, { method: 'PUT', body: JSON.stringify(payload) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async removeItem(serviceId, itemId) { try { const response = await request(`/voice/services/${encodeURIComponent(serviceId)}/items/${encodeURIComponent(itemId)}`, { method: 'DELETE' }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async reorder(id, itemIds) { try { const response = await request(`/voice/services/${encodeURIComponent(id)}/reorder`, { method: 'POST', body: JSON.stringify({ item_ids: itemIds }) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async transition(id, status) { try { const response = await request(`/voice/services/${encodeURIComponent(id)}/transition`, { method: 'POST', body: JSON.stringify({ status }) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async startPresentation(id) { try { const response = await request(`/voice/services/${encodeURIComponent(id)}/presentation/start`, { method: 'POST', body: JSON.stringify({}) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async duplicate(id, payload = {}) { try { const response = await request(`/voice/services/${encodeURIComponent(id)}/duplicate`, { method: 'POST', body: JSON.stringify(payload) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async markReady(id) { try { const response = await request(`/voice/services/${encodeURIComponent(id)}/mark-ready`, { method: 'POST', body: JSON.stringify({}) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async duplicateItem(serviceId, itemId) { try { const response = await request(`/voice/services/${encodeURIComponent(serviceId)}/items/${encodeURIComponent(itemId)}/duplicate`, { method: 'POST', body: JSON.stringify({}) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async saveAsTemplate(id, payload = {}) { try { const response = await request(`/voice/services/${encodeURIComponent(id)}/template`, { method: 'POST', body: JSON.stringify(payload) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async setPresentationCurrent(id, currentItemId, liveItemId) { try { const response = await request(`/voice/services/${encodeURIComponent(id)}/presentation/current`, { method: 'POST', body: JSON.stringify({ current_item_id: currentItemId, live_item_id: liveItemId }) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async templates() { try { const response = await request('/voice/service-templates'); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async getTemplate(id) { try { const response = await request(`/voice/service-templates/${encodeURIComponent(id)}`); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async addTemplateItem(templateId, payload = {}) { try { const response = await request(`/voice/service-templates/${encodeURIComponent(templateId)}/items`, { method: 'POST', body: JSON.stringify(payload) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async updateTemplateItem(templateId, itemId, payload = {}) { try { const response = await request(`/voice/service-templates/${encodeURIComponent(templateId)}/items/${encodeURIComponent(itemId)}`, { method: 'PUT', body: JSON.stringify(payload) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async duplicateTemplateItem(templateId, itemId) { try { const response = await request(`/voice/service-templates/${encodeURIComponent(templateId)}/items/${encodeURIComponent(itemId)}/duplicate`, { method: 'POST', body: JSON.stringify({}) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async deleteTemplateItem(templateId, itemId) { try { const response = await request(`/voice/service-templates/${encodeURIComponent(templateId)}/items/${encodeURIComponent(itemId)}`, { method: 'DELETE' }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async reorderTemplate(templateId, itemIds) { try { const response = await request(`/voice/service-templates/${encodeURIComponent(templateId)}/reorder`, { method: 'POST', body: JSON.stringify({ item_ids: itemIds }) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async createTemplate(payload = {}) { try { const response = await request('/voice/service-templates', { method: 'POST', body: JSON.stringify(payload) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async updateTemplate(id, payload = {}) { try { const response = await request(`/voice/service-templates/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async duplicateTemplate(id, payload = {}) { try { const response = await request(`/voice/service-templates/${encodeURIComponent(id)}/duplicate`, { method: 'POST', body: JSON.stringify(payload) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async archiveTemplate(id) { try { const response = await request(`/voice/service-templates/${encodeURIComponent(id)}`, { method: 'DELETE' }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
};

const voicePresentation = {
  async createSession(payload = {}) { try { const response = await request('/voice/presentation/session', { method: 'POST', body: JSON.stringify(payload) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async getSession(id) { try { const response = await request(`/voice/presentation/session/${encodeURIComponent(id)}`); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async updateState(id, state, expectedRevision = 0) { try { const response = await request(`/voice/presentation/session/${encodeURIComponent(id)}/state`, { method: 'PUT', body: JSON.stringify({ state, expected_revision: expectedRevision }) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async endSession(id) { try { const response = await request(`/voice/presentation/session/${encodeURIComponent(id)}/end`, { method: 'POST', body: JSON.stringify({}) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async createProjectionToken(id) { try { const response = await request(`/voice/presentation/session/${encodeURIComponent(id)}/projection-token`, { method: 'POST', body: JSON.stringify({}) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
};

const voiceThemes = {
  async list() { try { const response = await request('/voice/themes'); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async create(payload) { try { const response = await request('/voice/themes', { method: 'POST', body: JSON.stringify(payload) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async update(id, payload) { try { const response = await request(`/voice/themes/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async duplicate(id, payload = {}) { try { const response = await request(`/voice/themes/${encodeURIComponent(id)}/duplicate`, { method: 'POST', body: JSON.stringify(payload) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async archive(id) { try { const response = await request(`/voice/themes/${encodeURIComponent(id)}`, { method: 'DELETE' }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
  async setDefault(id) { try { const response = await request(`/voice/themes/${encodeURIComponent(id)}/default`, { method: 'POST', body: JSON.stringify({}) }); return { data: response.data, error: null }; } catch (error) { return { data: null, error }; } },
};

const mobileAuth = {
  async login(payload) {
    try {
      const response = await request("/mobile/auth/login", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async refresh(refreshToken) {
    try {
      const response = await request("/mobile/auth/refresh", {
        method: "POST",
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async revoke(refreshToken = "") {
    try {
      const response = await request("/mobile/auth/revoke", {
        method: "POST",
        body: JSON.stringify(
          refreshToken ? { refresh_token: refreshToken } : {},
        ),
      });
      return { data: response.data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
};

export const supabase = {
  auth,
  admin,
  access,
  workspace: workspaceApi,
  onboarding,
  locations,
  platform,
  public: publicApi,
  billing,
  sermons,
  eventRegistrations,
  notifications,
  communications,
  voiceSongs,
  voiceMedia,
  voiceServices,
  voicePresentation,
  voiceThemes,
  mobileAuth,
  from: (table) => new QueryBuilder(table),
  channel: () => ({
    on() {
      return this;
    },
    subscribe() {
      return this;
    },
  }),
  removeChannel() {},
};
