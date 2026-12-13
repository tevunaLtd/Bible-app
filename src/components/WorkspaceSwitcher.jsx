import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

function workspaceTitle(item) {
  return item.type === 'personal_voice' ? 'My Shema Voice' : item.name || 'Workspace';
}

function selectedTitle(item) {
  return item?.type === 'branch' ? item.church_name || 'Church' : workspaceTitle(item || { type: 'personal_voice' });
}

function workspaceType(item) {
  if (item.type === 'personal_voice') return 'Personal workspace';
  if (item.type === 'organisation') return 'Organisation';
  if (item.type === 'church') return 'Church';
  if (item.type === 'branch') return 'Branch';
  return 'Workspace';
}

function workspaceIcon(type) {
  if (type === 'personal_voice') return '♩';
  if (type === 'organisation') return '⌘';
  if (type === 'church') return '♧';
  if (type === 'branch') return '⌂';
  return '◈';
}

function workspacePath(item) {
  if (item.type === 'platform') return '/platform';
  if (item.type === 'organisation') return '/organisation';
  if (item.type === 'church') return '/church';
  if (item.type === 'branch') return '/branch';
  return '/voice';
}

function isActiveWorkspace(active, item) {
  if (!active) return false;
  if (active.id === item.id) return true;
  return item.type === 'church' && active.type === 'branch' && active.church_id === item.church_id;
}

export default function WorkspaceSwitcher() {
  const navigate = useNavigate();
  const {
    profile,
    activeWorkspace,
    workspaces = [],
    workspaceLoading,
    switchWorkspace,
  } = useAuth();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [expandedOrganisations, setExpandedOrganisations] = useState({});
  const [expandedChurches, setExpandedChurches] = useState({});

  const personalWorkspaces = useMemo(
    () => workspaces.filter((item) => item.type === 'personal_voice'),
    [workspaces],
  );
  const organisations = useMemo(
    () => workspaces.filter((item) => item.type === 'organisation'),
    [workspaces],
  );
  const churches = useMemo(
    () => workspaces.filter((item) => item.type === 'church'),
    [workspaces],
  );
  const branches = useMemo(
    () => workspaces.filter((item) => item.type === 'branch'),
    [workspaces],
  );

  useEffect(() => {
    if (activeWorkspace?.organisation_id) {
      setExpandedOrganisations((previous) => ({
        ...previous,
        [activeWorkspace.organisation_id]: true,
      }));
    }
    if (activeWorkspace?.church_id) {
      setExpandedChurches((previous) => ({
        ...previous,
        [activeWorkspace.church_id]: true,
      }));
    }
  }, [activeWorkspace?.id, activeWorkspace?.organisation_id, activeWorkspace?.church_id]);

  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, []);

  const searchResults = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return [];
    return workspaces.filter((item) => item.type !== 'branch').filter((item) => {
      const haystack = [
        workspaceTitle(item),
        workspaceType(item),
        item.organisation_name,
        item.church_name,
      ].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(query);
    });
  }, [search, workspaces]);

  async function chooseWorkspace(item) {
    if (!item || workspaceLoading) return;
    setError('');
    const target = item.type === 'church' && profile?.role === 'branch_admin'
      ? branches.find((branch) => branch.church_id === item.church_id)
      : item;
    if (!target) { setError('No authorised branch is available for this church.'); return; }
    const result = await switchWorkspace(target.id);
    if (result.error) {
      setError(result.error.message);
      return;
    }
    setOpen(false);
    setSearch('');
    const next = result.data?.active || target;
    navigate(workspacePath(next));
  }

  async function chooseBranch(event) {
    const workspaceId = event.target.value === 'all' ? `church:${activeWorkspace.church_id}` : event.target.value;
    setError('');
    const result = await switchWorkspace(workspaceId);
    if (result.error) { setError(result.error.message); return; }
    const next = result.data?.active;
    if (next?.type === 'branch') navigate('/branch');
    else if (next?.type === 'church') navigate('/church');
    setOpen(false);
  }

  function renderWorkspace(item, depth = 0, context = '', expandable = false, expanded = false, onToggle = null) {
    return (
      <div key={item.id} className="flex items-stretch gap-1">
        <button
          type="button"
          disabled={workspaceLoading}
          onClick={() => chooseWorkspace(item)}
          className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-left transition hover:bg-[#202E3D] disabled:cursor-wait disabled:opacity-60 ${isActiveWorkspace(activeWorkspace, item) ? 'bg-[#183A4A]' : ''}`}
          style={{ paddingLeft: `${8 + depth * 16}px` }}
        >
          <span className="w-5 shrink-0 text-center text-[#83D6E8]">{workspaceIcon(item.type)}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-medium text-white">{workspaceTitle(item)}</span>
            <span className="block truncate text-[10px] text-[#8194A7]">{context || workspaceType(item)}</span>
          </span>
          {activeWorkspace?.type === 'branch' && item.type === 'church' && activeWorkspace.church_id === item.church_id && <span className="text-[#83D3E7]">✓</span>}
          {activeWorkspace?.id === item.id && <span className="text-[#83D6E8]">✓</span>}
        </button>
        {expandable && <button type="button" aria-label={`${expanded ? 'Collapse' : 'Expand'} ${workspaceTitle(item)}`} onClick={() => onToggle?.()} className="rounded-lg px-2 text-[#9FB1C1] hover:bg-[#202E3D]">{expanded ? '⌃' : '⌄'}</button>}
      </div>
    );
  }

  const hasManagement = organisations.length > 0 || churches.length > 0;
  const visibleOrganisationIds = new Set(organisations.map((item) => item.organisation_id));
  const contextualChurches = churches.filter((item) => !visibleOrganisationIds.has(item.organisation_id));
  const canManage = ['super_admin', 'org_admin', 'church_admin', 'branch_admin'].includes(profile?.role);

  return (
    <div className="relative w-full">
      <button
        type="button"
        aria-expanded={open}
        aria-label="Switch workspace"
        onClick={() => { setOpen((value) => !value); setError(''); }}
        className="flex w-full items-center justify-between rounded-lg border border-[#3D4B5E] bg-[#171D26] px-3 py-2 text-left text-xs text-white outline-none transition hover:border-[#83D6E8] focus:border-[#83D6E8]"
      >
        <span className="flex min-w-0 items-center gap-2">
          <span className="text-[#83D6E8]">{workspaceIcon(activeWorkspace?.type)}</span>
          <span className="min-w-0 truncate">{selectedTitle(activeWorkspace)}</span>
        </span>
        <span className="ml-2 shrink-0 text-[#A5B0BF]">{open ? '⌃' : '⌄'}</span>
      </button>
      <p className="mt-2 truncate text-[11px] text-[#8F9BAB]">{activeWorkspace?.type === 'branch' ? `${workspaceType(activeWorkspace)} · ${activeWorkspace.name}` : activeWorkspace?.type ? workspaceType(activeWorkspace) : 'Choose workspace'}</p>
      {activeWorkspace?.church_id && branches.length > 0 && (activeWorkspace.type === 'branch' || branches.filter((branch) => branch.church_id === activeWorkspace.church_id && branch.status === 'active').length > 1) && <div className="mt-2 rounded-lg border border-[#304050] bg-[#111A24] p-2"><label className="block text-[10px] uppercase tracking-[.14em] text-[#8391A1]">Church context</label><select aria-label="Church branch context" value={activeWorkspace.type === 'branch' ? activeWorkspace.id : 'all'} onChange={chooseBranch} className="mt-1 w-full rounded-md border border-[#354253] bg-[#172332] px-2 py-1.5 text-[11px] text-white outline-none focus:border-[#83D6E8]">{profile?.role !== 'branch_admin' && <option value="all">All branches</option>}{branches.filter((branch) => branch.church_id === activeWorkspace.church_id && branch.status === 'active').map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></div>}

      {open && (
        <div className="shema-sidebar-scroll absolute left-0 right-0 top-[78px] z-50 max-h-[min(70vh,540px)] overflow-y-auto rounded-xl border border-[#405064] bg-[#111A24] p-2 shadow-2xl">
          <div className="sticky top-0 z-10 bg-[#111A24] pb-2">
            <input
              autoFocus
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false); }}
              placeholder="Search organisation or church"
              className="w-full rounded-lg border border-[#354253] bg-[#172332] px-3 py-2 text-xs text-white outline-none placeholder:text-[#718397] focus:border-[#83D6E8]"
            />
            {error && <p className="mt-2 rounded-lg border border-red-800 bg-red-950/40 px-2 py-2 text-[11px] text-red-200">{error}</p>}
          </div>

          {search.trim() ? (
            <div className="space-y-1">
              <p className="px-2 py-2 text-[10px] uppercase tracking-[.18em] text-[#8391A1]">Search results</p>
              {searchResults.length ? searchResults.map((item) => renderWorkspace(item, 0, [item.organisation_name, item.church_name, workspaceType(item)].filter(Boolean).join(' · '))) : <p className="px-2 py-3 text-xs text-[#8194A7]">No authorised workspace matches this search.</p>}
            </div>
          ) : (
            <>
              <section>
                <p className="px-2 py-2 text-[10px] uppercase tracking-[.18em] text-[#8391A1]">Shema Voice</p>
                <div className="space-y-1">
                  {personalWorkspaces.length ? personalWorkspaces.map((item) => renderWorkspace(item, 0, 'Personal workspace')) : <p className="px-2 py-2 text-xs text-[#8194A7]">No Voice workspace available.</p>}
                </div>
              </section>

              <section className="mt-3 border-t border-[#304050] pt-2">
                <p className="px-2 py-2 text-[10px] uppercase tracking-[.18em] text-[#8391A1]">Church Management</p>
                {organisations.map((organisation) => {
                  const organisationChurches = churches.filter((church) => church.organisation_id === organisation.organisation_id);
                  const organisationExpanded = expandedOrganisations[organisation.organisation_id] !== false;
                  return (
                    <div key={organisation.id} className="space-y-1">
                      {renderWorkspace(organisation, 0, 'Organisation', true, organisationExpanded, () => setExpandedOrganisations((previous) => ({ ...previous, [organisation.organisation_id]: !organisationExpanded })))}
                      {organisationExpanded && organisationChurches.map((church) => {
                        return (
                          <div key={church.id} className="space-y-1">
                            {renderWorkspace(church, 1, 'Church')}
                          </div>
                        );
                      })}
                      {!organisationChurches.length && organisationExpanded && <p className="px-10 py-2 text-[11px] italic text-[#8194A7]">No churches registered yet.</p>}
                    </div>
                  );
                })}
                {contextualChurches.map((church) => (
                  <div key={church.id} className="mt-1">
                    <p className="px-2 py-2 text-[10px] uppercase tracking-[.14em] text-[#66798A]">{church.organisation_name || 'Organisation context'}</p>
                    {renderWorkspace(church, 0, 'Church')}
                  </div>
                ))}
                {!hasManagement && <p className="px-2 py-2 text-xs text-[#8194A7]">No Church Management workspace available.</p>}
              </section>
            </>
          )}

          {canManage && <div className="mt-3 border-t border-[#304050] pt-2"><button type="button" onClick={() => { setOpen(false); navigate('/setup'); }} className="w-full rounded-lg px-2 py-2 text-left text-xs text-[#B9C8D6] hover:bg-[#202E3D]">Manage workspaces</button></div>}
        </div>
      )}
    </div>
  );
}
