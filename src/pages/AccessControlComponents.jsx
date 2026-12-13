import { Link } from 'react-router-dom';

export const CARD = 'rounded-2xl border border-[#1e3050] bg-[#0d1b2a]';
export const INPUT = 'w-full rounded-lg border border-[#243444] bg-[#09131e] px-3 py-2.5 text-sm text-[#f5ead6] outline-none focus:border-[#d4af37]';
export const PRIMARY = 'rounded-lg bg-[#d4af37] px-4 py-2.5 text-sm font-semibold text-[#07111b] hover:bg-[#e2bf45] disabled:opacity-50';
export const SECONDARY = 'rounded-lg border border-[#243444] px-4 py-2.5 text-sm text-[#c8b89a] hover:border-[#d4af37]';

export function label(value) { return String(value || '').replaceAll('_', ' ').replace(/\b\w/g, character => character.toUpperCase()); }
export function permissionLabel(code) { return label(String(code || '').split('.').slice(1).join(' ')); }
export function moduleLabel(code) { return label(String(code || '').split('.')[0]); }
export function scopeLabel(value) { return value === 'organisation' ? 'Organisation' : label(value); }

export function Page({ eyebrow = 'Identity and access', title, description, actions, children }) {
  return <div className="shema-access-page mx-auto max-w-[1700px] space-y-7 p-6 lg:p-8">
    <div className="flex flex-wrap items-end gap-4"><div className="mr-auto"><p className="text-xs uppercase tracking-[0.25em] text-[#d4af37]">{eyebrow}</p><h1 className="mt-2 font-serif text-3xl text-[#f5ead6]">{title}</h1>{description && <p className="mt-2 max-w-3xl text-sm text-[#7f91a3]">{description}</p>}</div>{actions}</div>
    {children}
  </div>;
}

export function Stat({ label: title, value, detail, tone = 'text-[#d4af37]' }) { return <div className={`${CARD} p-5`}><p className="text-xs uppercase tracking-widest text-[#6a7a8a]">{title}</p><p className={`mt-3 font-serif text-3xl ${tone}`}>{Number(value || 0).toLocaleString()}</p><p className="mt-1 text-xs text-[#7f91a3]">{detail}</p></div>; }
export function StatusPill({ value }) { const color = value === 'active' ? 'text-emerald-300 border-emerald-900 bg-emerald-950/30' : value === 'suspended' ? 'text-red-200 border-red-900 bg-red-950/30' : 'text-amber-200 border-amber-900 bg-amber-950/30'; return <span className={`rounded-full border px-2 py-1 text-[10px] uppercase tracking-wider ${color}`}>{label(value || 'unknown')}</span>; }
export function ErrorNotice({ message }) { return message ? <div className="rounded-xl border border-red-900 bg-red-950/50 p-4 text-sm text-red-200">{message}</div> : null; }
export function SuccessNotice({ message }) { return message ? <div className="rounded-xl border border-emerald-900 bg-emerald-950/40 p-4 text-sm text-emerald-200">{message}</div> : null; }
export function Empty({ children }) { return <div className="p-10 text-center text-sm text-[#718397]">{children}</div>; }
export function AccessLinks() { const base = window.location.pathname.startsWith('/admin/access') ? '/admin/access' : '/superadmin/access'; return <div className="flex flex-wrap gap-2"><Link className={SECONDARY} to={base}>Overview</Link><Link className={SECONDARY} to={`${base}/administrators`}>Administrators</Link><Link className={SECONDARY} to={`${base}/roles`}>Roles</Link><Link className={SECONDARY} to={`${base}/permissions`}>Permissions</Link><Link className={SECONDARY} to={`${base}/assignments`}>Assignments</Link><Link className={SECONDARY} to={`${base}/audit`}>Audit logs</Link></div>; }

export function accessBasePath() { return window.location.pathname.startsWith('/admin/access') ? '/admin/access' : '/superadmin/access'; }
