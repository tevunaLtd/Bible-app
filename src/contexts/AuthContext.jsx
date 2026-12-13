/**
 * AuthContext — provides session, profile, and church to all components.
 *
 * Two modes:
 *   • Local mode  (localStorage key "bible_app_local_mode" = "true")
 *     — no Supabase auth needed; church settings live in localStorage
 *   • Cloud mode  — full Supabase auth + profiles/churches tables
 *
 * Consumers: const { session, profile, church, loading, signOut, isLocalMode } = useAuth();
 */

import { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const AuthContext = createContext(null);

// ── Helpers for local mode ────────────────────────────────────────────────────
function localChurch() {
  return {
    id:            'local',
    name:          localStorage.getItem('bible_app_church_name')  || 'My Church',
    slug:          'local',
    primary_color: localStorage.getItem('bible_app_primary_color') || '#d4af37',
    bg_color:      localStorage.getItem('bible_app_bg_color')      || '#0d1b2a',
    text_color:    localStorage.getItem('bible_app_text_color')    || '#f5ead6',
    anthropic_key: localStorage.getItem('bible_app_anthropic_key') || '',
    apibible_key:  localStorage.getItem('bible_app_apibible_key')  || '',
    logo_url:      null,
  };
}

const LOCAL_SESSION = { user: { id: 'local', email: 'local@local.app' } };
const LOCAL_PROFILE = { id: 'local', full_name: 'Operator', role: 'operator', church_id: 'local' };
const LOCAL_WORKSPACE = { id: 'local', type: 'church', name: 'My Church', church_id: 'local', read_only: false, support_access: false, permission_codes: ['*'] };

// ─────────────────────────────────────────────────────────────────────────────

export function AuthProvider({ children }) {
  const isLocalMode = localStorage.getItem('bible_app_local_mode') === 'true';

  const [session, setSession] = useState(isLocalMode ? LOCAL_SESSION : null);
  const [baseProfile, setBaseProfile] = useState(isLocalMode ? LOCAL_PROFILE : null);
  const [profile, setProfile] = useState(isLocalMode ? LOCAL_PROFILE : null);
  const [church,  setChurch]  = useState(isLocalMode ? localChurch() : null);
  const [branch,  setBranch]  = useState(null);
  const [workspaces, setWorkspaces] = useState(isLocalMode ? [LOCAL_WORKSPACE] : []);
  const [activeWorkspace, setActiveWorkspace] = useState(isLocalMode ? { ...LOCAL_WORKSPACE, name: localChurch().name } : null);
  const [workspaceLoading, setWorkspaceLoading] = useState(!isLocalMode);
  const [loading, setLoading] = useState(!isLocalMode);

  async function loadWorkspaceContext(workspaceId = '') {
    if (isLocalMode) return { data: { active: activeWorkspace, workspaces }, error: null };
    setWorkspaceLoading(true);
    const storedWorkspaceId = workspaceId || localStorage.getItem('shema_active_workspace_id') || '';
    const result = await supabase.workspace.current(storedWorkspaceId);
    if (!result.error && result.data) {
      const nextWorkspaces = result.data.workspaces || [];
      const nextActive = result.data.active || null;
      setWorkspaces(nextWorkspaces);
      setActiveWorkspace(nextActive);
      if (nextActive?.id) localStorage.setItem('shema_active_workspace_id', nextActive.id);
      else localStorage.removeItem('shema_active_workspace_id');
    }
    setWorkspaceLoading(false);
    return result;
  }

  async function loadProfile(userId, sessionOverride = session) {
    const { data } = await supabase
      .from('profiles').select('*').eq('id', userId).maybeSingle();
    setBaseProfile(data ?? null);
  }

  useEffect(() => {
    if (!baseProfile) { setProfile(null); return; }
    if (isLocalMode) { setProfile(baseProfile); return; }
    const workspace = activeWorkspace;
    const effective = { ...baseProfile, workspace_type: workspace?.type || null };
    if (workspace?.type === 'organisation') {
      effective.org_id = workspace.organisation_id || effective.org_id;
      effective.church_id = null;
    } else if (workspace?.church_id) {
      effective.org_id = workspace.organisation_id || effective.org_id;
      effective.church_id = workspace.church_id;
    } else if (workspace?.type === 'platform') {
      effective.org_id = null;
      effective.church_id = null;
    }
    setProfile(effective);
  }, [baseProfile, activeWorkspace?.id, isLocalMode]);

  useEffect(() => {
    if (isLocalMode) { setChurch(localChurch()); return; }
    const churchId = activeWorkspace?.church_id || baseProfile?.church_id;
    if (!churchId) { setChurch(null); return; }
    supabase.from('churches').select('*').eq('id', churchId).maybeSingle()
      .then(({ data }) => setChurch(data ?? null));
  }, [activeWorkspace?.church_id, baseProfile?.church_id, isLocalMode]);

  useEffect(() => {
    if (isLocalMode) return;
    if (!activeWorkspace?.branch_id) { setBranch(null); return; }
    supabase.from('church_branches').select('*').eq('id', activeWorkspace.branch_id).maybeSingle()
      .then(({ data }) => setBranch(data ?? null));
  }, [activeWorkspace?.branch_id, isLocalMode]);

  useEffect(() => {
    if (isLocalMode) return; // skip Supabase in local mode

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) Promise.all([loadProfile(session.user.id, session), loadWorkspaceContext()]).finally(() => setLoading(false));
      else { setWorkspaces([]); setActiveWorkspace(null); setWorkspaceLoading(false); setLoading(false); }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session) { loadProfile(session.user.id, session); loadWorkspaceContext(); }
      else {
        setProfile(null); setBaseProfile(null); setChurch(null); setBranch(null); setWorkspaces([]); setActiveWorkspace(null);
        localStorage.removeItem('shema_active_workspace_id');
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  async function signOut() {
    if (isLocalMode) {
      localStorage.removeItem('bible_app_local_mode');
      window.location.href = '/login';
      return;
    }
    await supabase.auth.signOut();
  }

  async function switchWorkspace(workspaceId) {
    if (isLocalMode) return { data: { active: activeWorkspace, workspaces }, error: null };
    setWorkspaceLoading(true);
    const result = await supabase.workspace.switch(workspaceId);
    if (!result.error && result.data) {
      setWorkspaces(result.data.workspaces || []);
      setActiveWorkspace(result.data.active || null);
      if (result.data.active?.id) localStorage.setItem('shema_active_workspace_id', result.data.active.id);
    }
    setWorkspaceLoading(false);
    return result;
  }

  async function exitWorkspace() {
    if (isLocalMode) return { data: { active: activeWorkspace, workspaces }, error: null };
    setWorkspaceLoading(true);
    const result = await supabase.workspace.exit(activeWorkspace?.id || '');
    if (!result.error && result.data) {
      setWorkspaces(result.data.workspaces || []);
      setActiveWorkspace(result.data.active || null);
      if (result.data.active?.id) localStorage.setItem('shema_active_workspace_id', result.data.active.id);
      else localStorage.removeItem('shema_active_workspace_id');
    }
    setWorkspaceLoading(false);
    return result;
  }

  async function startSupportWorkspace(churchId, options = {}) {
    if (isLocalMode) return { data: null, error: new Error('Elevated support is unavailable in offline mode') };
    setWorkspaceLoading(true);
    const result = await supabase.workspace.startSupport(churchId, options);
    if (!result.error && result.data) {
      setWorkspaces(result.data.workspaces || []);
      setActiveWorkspace(result.data.active || null);
      if (result.data.active?.id) localStorage.setItem('shema_active_workspace_id', result.data.active.id);
    }
    setWorkspaceLoading(false);
    return result;
  }

  async function refreshProfile() {
    if (isLocalMode) { setChurch(localChurch()); setActiveWorkspace({ ...LOCAL_WORKSPACE, name: localChurch().name }); return; }
    if (session?.user?.id) await loadProfile(session.user.id);
  }

  return (
    <AuthContext.Provider value={{ session, profile, church, branch, workspaces, activeWorkspace, workspaceLoading, loading, signOut, refreshProfile, loadWorkspaceContext, switchWorkspace, exitWorkspace, startSupportWorkspace, isLocalMode }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
