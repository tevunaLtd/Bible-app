import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import ShemaBrand from '../components/ShemaBrand';
import Pagination from '../components/Pagination';

const ROLES = [
  'super_admin', 'org_admin', 'church_admin', 'branch_admin', 'operator', 'pastor',
  'sermon_editor', 'finance_admin', 'event_manager', 'media_manager', 'church_member',
];

const CARD = 'bg-[#0d1b2a] border border-[#1e3050] rounded-2xl';
const INPUT = 'w-full bg-[#09131e] border border-[#243444] rounded-lg px-3 py-2 text-[#f5ead6] font-sans text-sm focus:outline-none focus:border-[#d4af37]';

function label(value) { return String(value || '').replaceAll('_', ' '); }

async function read(table, configure) {
  let query = supabase.from(table).select('*');
  if (configure) query = configure(query);
  return query;
}

export default function AccessControlPage() {
  const { profile, signOut } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const [users, setUsers] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [organizations, setOrganizations] = useState([]);
  const [churches, setChurches] = useState([]);
  const [branches, setBranches] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [rolePermissions, setRolePermissions] = useState([]);
  const [userPermissions, setUserPermissions] = useState([]);
  const [memberships, setMemberships] = useState([]);
  const [selectedRole, setSelectedRole] = useState('org_admin');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [roleDraft, setRoleDraft] = useState(new Set());
  const [userDraft, setUserDraft] = useState(new Set());
  const [form, setForm] = useState({ full_name: '', email: '', password: '', confirm: '', role: 'org_admin', org_id: '', church_id: '', branch_id: '' });
  const [branchRole, setBranchRole] = useState('member');
  const [branchChoice, setBranchChoice] = useState('');
  const [userPage, setUserPage] = useState(1);
  const userPageSize = 25;

  function showNotice(type, message) {
    setNotice({ type, message });
    window.setTimeout(() => setNotice(null), 5000);
  }

  async function load() {
    setLoading(true);
    const results = await Promise.all([
      read('users', q => q.order('created_at', { ascending: false })),
      read('profiles', q => q.order('created_at', { ascending: false })),
      read('organizations', q => q.order('name')), 
      read('churches', q => q.order('name')),
      read('church_branches', q => q.order('name')),
      read('permissions', q => q.order('code')),
      read('role_permissions'),
      read('user_permissions'),
      read('church_memberships'),
    ]);
    setUsers(results[0].data || []);
    setProfiles(results[1].data || []);
    setOrganizations(results[2].data || []);
    setChurches(results[3].data || []);
    setBranches(results[4].data || []);
    setPermissions(results[5].data || []);
    setRolePermissions(results[6].data || []);
    setUserPermissions(results[7].data || []);
    setMemberships(results[8].data || []);
    const firstUser = results[0].data?.[0]?.id || '';
    setSelectedUserId(current => current || firstUser);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  const profileById = useMemo(() => new Map(profiles.map(item => [item.id, item])), [profiles]);
  const userRows = useMemo(() => users.map(user => ({ ...user, ...profileById.get(user.id) })), [users, profileById]);
  const pagedUserRows = useMemo(() => userRows.slice((userPage - 1) * userPageSize, userPage * userPageSize), [userRows, userPage]);
  const selectedUser = userRows.find(item => item.id === selectedUserId) || null;
  const selectedOrgChurches = churches.filter(church => !form.org_id || church.org_id === form.org_id);
  const selectedChurchBranches = branches.filter(branch => branch.church_id === form.church_id);
  const selectedUserBranches = branches.filter(branch => !selectedUser?.church_id || branch.church_id === selectedUser.church_id);
  const selectedRolePermissionIds = useMemo(() => new Set(rolePermissions.filter(item => item.role_name === selectedRole).map(item => item.permission_id)), [rolePermissions, selectedRole]);
  const selectedUserPermissionIds = useMemo(() => new Set(userPermissions.filter(item => item.user_id === selectedUserId && item.effect === 'allow').map(item => item.permission_id)), [userPermissions, selectedUserId]);

  useEffect(() => setRoleDraft(new Set(selectedRolePermissionIds)), [selectedRolePermissionIds]);
  useEffect(() => setUserDraft(new Set(selectedUserPermissionIds)), [selectedUserPermissionIds]);
  useEffect(() => setUserPage(1), [userRows.length]);

  useEffect(() => {
    const current = memberships.find(item => item.user_id === selectedUserId);
    setBranchChoice(current?.branch_id || '');
    setBranchRole(current?.membership_role || 'member');
  }, [memberships, selectedUserId]);

  async function createUser(event) {
    event.preventDefault();
    if (form.password !== form.confirm) return showNotice('error', 'Passwords do not match.');
    setSaving(true);
    const result = await supabase.admin.createUser({
      full_name: form.full_name,
      email: form.email,
      password: form.password,
      role: form.role,
      org_id: form.org_id || null,
      church_id: form.church_id || null,
      branch_id: form.branch_id || null,
    });
    if (result.error) showNotice('error', result.error.message);
    else {
      showNotice('success', `${form.email} was created as ${label(form.role)}.`);
      setForm({ full_name: '', email: '', password: '', confirm: '', role: 'org_admin', org_id: '', church_id: '', branch_id: '' });
      await load();
    }
    setSaving(false);
  }

  async function changeRole(user, role) {
    const { error } = await supabase.from('profiles').update({ role }).eq('id', user.id);
    if (error) showNotice('error', error.message);
    else { showNotice('success', `${user.email} is now ${label(role)}.`); await load(); }
  }

  function toggle(setter, id) {
    setter(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function saveRolePermissions() {
    setSaving(true);
    const removed = await supabase.from('role_permissions').delete().eq('role_name', selectedRole);
    if (removed.error) { showNotice('error', removed.error.message); setSaving(false); return; }
    if (roleDraft.size) {
      const inserted = await supabase.from('role_permissions').insert([...roleDraft].map(permission_id => ({ role_name: selectedRole, permission_id })));
      if (inserted.error) { showNotice('error', inserted.error.message); setSaving(false); return; }
    }
    showNotice('success', `${label(selectedRole)} permissions saved.`);
    await load();
    setSaving(false);
  }

  async function saveUserPermissions() {
    if (!selectedUserId) return;
    setSaving(true);
    const removed = await supabase.from('user_permissions').delete().eq('user_id', selectedUserId);
    if (removed.error) { showNotice('error', removed.error.message); setSaving(false); return; }
    if (userDraft.size) {
      const inserted = await supabase.from('user_permissions').insert([...userDraft].map(permission_id => ({ user_id: selectedUserId, permission_id, effect: 'allow' })));
      if (inserted.error) { showNotice('error', inserted.error.message); setSaving(false); return; }
    }
    showNotice('success', 'User-specific permissions saved.');
    await load();
    setSaving(false);
  }

  async function saveBranchAssignment() {
    if (!selectedUserId) return;
    setSaving(true);
    const removed = await supabase.from('church_memberships').delete().eq('user_id', selectedUserId);
    if (removed.error) { showNotice('error', removed.error.message); setSaving(false); return; }
    if (branchChoice) {
      const branch = branches.find(item => item.id === branchChoice);
      const inserted = await supabase.from('church_memberships').insert({ id: crypto.randomUUID(), church_id: branch.church_id, user_id: selectedUserId, branch_id: branch.id, membership_role: branchRole, status: 'active' });
      if (inserted.error) { showNotice('error', inserted.error.message); setSaving(false); return; }
    }
    showNotice('success', branchChoice ? 'Branch assignment saved.' : 'Branch assignment removed.');
    await load();
    setSaving(false);
  }

  if (loading) return <div className="min-h-screen bg-[#07111b] flex flex-col items-center justify-center gap-3"><ShemaBrand size="md" /><span className="text-[#d4af37] font-serif text-xl animate-pulse">Loading access control…</span></div>;

  return (
    <div className="min-h-screen bg-[#07111b] text-[#f5ead6]">
      <header className="bg-[#0b1825] border-b border-[#1e3050] px-6 py-3 flex items-center gap-4 sticky top-0 z-20">
        <ShemaBrand size="sm" />
        <span className="h-5 w-px bg-[#243444]" />
        <div><p className="font-serif text-[#f5ead6] text-lg">Access control</p><p className="text-[#5a6a7a] font-sans text-[10px] uppercase tracking-[0.2em]">Users · roles · permissions</p></div>
        <div className="ml-auto flex items-center gap-4"><Link to="/superadmin" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">← Command centre</Link><button onClick={signOut} className="text-[#8191a2] hover:text-red-300 font-sans text-sm">Sign out</button></div>
      </header>

      <main className="max-w-[1500px] mx-auto p-5 lg:p-8 space-y-6">
        {notice && <div className={`rounded-xl border px-4 py-3 font-sans text-sm ${notice.type === 'error' ? 'border-red-900 bg-red-950/50 text-red-200' : 'border-green-900 bg-green-950/50 text-green-200'}`}>{notice.message}</div>}

        <div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-[0.3em]">Modular administration</p><h1 className="font-serif text-4xl text-[#f5ead6] mt-2">Control who can do what</h1><p className="text-[#718397] font-sans text-sm mt-2 max-w-3xl">Create administrators, assign a base role, then fine-tune access using reusable role permissions or user-specific overrides.</p></div>

        <section className={`${CARD} p-6`}>
          <div className="flex items-center justify-between gap-4 mb-5"><div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-wider">Provision account</p><h2 className="font-serif text-2xl mt-1">Create an administrator or staff user</h2></div><span className="text-[#5a6a7a] font-sans text-xs">Created users can sign in immediately</span></div>
          <form onSubmit={createUser} className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <input className={INPUT} placeholder="Full name" value={form.full_name} onChange={event => setForm({ ...form, full_name: event.target.value })} required />
            <input className={INPUT} type="email" placeholder="Email address" value={form.email} onChange={event => setForm({ ...form, email: event.target.value })} required />
            <input className={INPUT} type="password" placeholder="Temporary password" value={form.password} onChange={event => setForm({ ...form, password: event.target.value })} minLength={8} required />
            <input className={INPUT} type="password" placeholder="Confirm password" value={form.confirm} onChange={event => setForm({ ...form, confirm: event.target.value })} minLength={8} required />
            <select className={INPUT} value={form.role} onChange={event => setForm({ ...form, role: event.target.value })}>{ROLES.map(role => <option key={role} value={role}>{label(role)}</option>)}</select>
            <select className={INPUT} value={form.org_id} onChange={event => setForm({ ...form, org_id: event.target.value, church_id: '', branch_id: '' })}><option value="">No organization</option>{organizations.map(org => <option key={org.id} value={org.id}>{org.name}</option>)}</select>
            <select className={INPUT} value={form.church_id} onChange={event => setForm({ ...form, church_id: event.target.value, branch_id: '' })}><option value="">No church</option>{selectedOrgChurches.map(church => <option key={church.id} value={church.id}>{church.name}</option>)}</select>
            <select className={INPUT} value={form.branch_id} onChange={event => setForm({ ...form, branch_id: event.target.value })} disabled={!form.church_id}><option value="">No branch assignment</option>{selectedChurchBranches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select>
            <button disabled={saving} className="bg-[#d4af37] text-[#07111b] rounded-lg px-5 py-2 font-sans font-semibold text-sm disabled:opacity-50">{saving ? 'Creating…' : 'Create user'}</button>
          </form>
        </section>

        <section className={`${CARD} overflow-hidden`}>
          <div className="p-6 border-b border-[#1e3050] flex items-center justify-between gap-4"><div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-wider">Identity directory</p><h2 className="font-serif text-2xl mt-1">Users and base roles</h2></div><span className="text-[#5a6a7a] font-sans text-xs">{userRows.length} account{userRows.length === 1 ? '' : 's'}</span></div>
          <div className="overflow-x-auto"><table className="w-full text-left"><thead className="bg-[#0b1825] text-[#718397] font-sans text-[10px] uppercase tracking-wider"><tr><th className="px-5 py-3">User</th><th className="px-5 py-3">Scope</th><th className="px-5 py-3">Role</th><th className="px-5 py-3">Direct permissions</th></tr></thead><tbody>{pagedUserRows.map(user => { const membership = memberships.find(item => item.user_id === user.id); const branch = branches.find(item => item.id === membership?.branch_id); return <tr key={user.id} className={`border-t border-[#15283a] hover:bg-[#102133] ${selectedUserId === user.id ? 'bg-[#11283b]' : ''}`}><td className="px-5 py-4"><p className="text-[#f5ead6] font-sans text-sm">{user.full_name || 'Unnamed user'}</p><p className="text-[#8191a2] font-sans text-xs">{user.email}</p></td><td className="px-5 py-4 text-[#c8b89a] font-sans text-xs">{organizations.find(org => org.id === user.org_id)?.name || 'Platform'}{user.church_id ? ` · ${churches.find(church => church.id === user.church_id)?.name || 'Church'}` : ''}{branch ? ` · ${branch.name}` : ''}</td><td className="px-5 py-4"><select value={user.role || 'operator'} onChange={event => changeRole(user, event.target.value)} className="bg-[#09131e] border border-[#243444] text-[#c8b89a] rounded-lg px-2 py-1.5 text-xs font-sans">{ROLES.map(role => <option key={role} value={role}>{label(role)}</option>)}</select></td><td className="px-5 py-4"><button onClick={() => setSelectedUserId(user.id)} className={`text-xs font-sans ${selectedUserId === user.id ? 'text-[#d4af37]' : 'text-[#8191a2] hover:text-[#f5ead6]'}`}>{selectedUserId === user.id ? 'Editing below' : 'Manage overrides →'}</button></td></tr>; })}</tbody></table></div><Pagination page={userPage} pageSize={userPageSize} total={userRows.length} onPage={setUserPage} label="accounts" />
        </section>

        <section className={`${CARD} p-6`}>
          <div className="flex items-start justify-between gap-4 mb-5"><div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-wider">Branch scope</p><h2 className="font-serif text-2xl mt-1">Assign a user to a branch</h2><p className="text-[#718397] font-sans text-xs mt-2">Church admins can manage all branches. Branch admins and operators can be limited to one assigned branch.</p></div><span className="text-[#5a6a7a] font-sans text-xs">{branches.length} branch{branches.length === 1 ? '' : 'es'}</span></div>
          <div className="grid gap-4 md:grid-cols-4 items-end"><label className="font-sans text-xs text-[#8191a2]">User<select className={`${INPUT} mt-1`} value={selectedUserId} onChange={event => setSelectedUserId(event.target.value)}>{userRows.map(user => <option key={user.id} value={user.id}>{user.email}</option>)}</select></label><label className="font-sans text-xs text-[#8191a2]">Branch<select className={`${INPUT} mt-1`} value={branchChoice} onChange={event => setBranchChoice(event.target.value)}><option value="">No branch</option>{selectedUserBranches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label><label className="font-sans text-xs text-[#8191a2]">Membership role<select className={`${INPUT} mt-1`} value={branchRole} onChange={event => setBranchRole(event.target.value)}><option value="member">Member</option><option value="operator">Operator</option><option value="branch_admin">Branch admin</option></select></label><button onClick={saveBranchAssignment} disabled={saving || !selectedUserId} className="bg-[#d4af37] text-[#07111b] rounded-lg px-5 py-2 font-sans font-semibold text-sm disabled:opacity-50">Save branch assignment</button></div>
        </section>

        <section className="grid gap-6 xl:grid-cols-2">
          <div className={`${CARD} p-6`}><div className="flex items-start justify-between gap-4 mb-5"><div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-wider">Reusable access package</p><h2 className="font-serif text-2xl mt-1">Role permissions</h2></div><select className={INPUT + ' max-w-[180px]'} value={selectedRole} onChange={event => setSelectedRole(event.target.value)}>{ROLES.map(role => <option key={role} value={role}>{label(role)}</option>)}</select></div><div className="space-y-2">{permissions.map(permission => <label key={permission.id} className="flex items-center gap-3 rounded-lg border border-[#1e3050] px-3 py-2.5 hover:bg-[#102133]"><input type="checkbox" checked={roleDraft.has(permission.id)} onChange={() => toggle(setRoleDraft, permission.id)} className="accent-[#d4af37]" /><span className="text-[#f5ead6] font-sans text-sm">{permission.code}</span><span className="ml-auto text-[#5a6a7a] font-sans text-xs">{permission.description}</span></label>)}{!permissions.length && <p className="text-[#8191a2] font-sans text-sm">No permission catalog found.</p>}</div><button onClick={saveRolePermissions} disabled={saving} className="mt-5 bg-[#d4af37] text-[#07111b] rounded-lg px-5 py-2 font-sans font-semibold text-sm disabled:opacity-50">Save role permissions</button></div>

          <div className={`${CARD} p-6`}><div className="flex items-start justify-between gap-4 mb-5"><div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-wider">Fine-grained exception</p><h2 className="font-serif text-2xl mt-1">User-specific overrides</h2></div><select className={INPUT + ' max-w-[220px]'} value={selectedUserId} onChange={event => setSelectedUserId(event.target.value)}>{userRows.map(user => <option key={user.id} value={user.id}>{user.email}</option>)}</select></div>{selectedUser && <p className="text-[#8191a2] font-sans text-xs mb-4">Extra permissions for <span className="text-[#c8b89a]">{selectedUser.full_name || selectedUser.email}</span>. These are added on top of the user’s role package.</p>}<div className="space-y-2">{permissions.map(permission => <label key={permission.id} className="flex items-center gap-3 rounded-lg border border-[#1e3050] px-3 py-2.5 hover:bg-[#102133]"><input type="checkbox" checked={userDraft.has(permission.id)} onChange={() => toggle(setUserDraft, permission.id)} className="accent-[#d4af37]" /><span className="text-[#f5ead6] font-sans text-sm">{permission.code}</span></label>)}</div><button onClick={saveUserPermissions} disabled={saving || !selectedUserId} className="mt-5 bg-[#d4af37] text-[#07111b] rounded-lg px-5 py-2 font-sans font-semibold text-sm disabled:opacity-50">Save user overrides</button></div>
        </section>
      </main>
    </div>
  );
}
