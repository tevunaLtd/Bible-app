/**
 * LoginPage — email/password login + signup via Supabase Auth.
 * Also offers "Use locally" to skip auth entirely (local mode).
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import ShemaBrand from '../components/ShemaBrand';

function EyeIcon({ visible }) {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
      <circle cx="12" cy="12" r="2.5" />
      {!visible && <path d="m4 4 16 16" />}
    </svg>
  );
}

function destinationForRole(profile, products = [], recovery = null) {
  if (recovery?.next_step === 'choose_products') return '/signup';
  if (recovery?.next_step === 'verify_official_email') return '/signup';
  if (recovery?.next_step === 'ministry_setup') {
    return recovery.last_valid_workspace?.type === 'personal_voice' ? '/voice' : '/setup';
  }
  if (recovery?.next_step === 'voice_workspace') return '/voice';
  const lastWorkspaceType = recovery?.last_valid_workspace?.type;
  if (lastWorkspaceType === 'platform') return '/platform';
  if (lastWorkspaceType === 'personal_voice') return '/voice';
  if (lastWorkspaceType === 'organisation') return '/organisation';
  if (lastWorkspaceType === 'branch') return '/branch';
  if (lastWorkspaceType === 'church') return '/church';
  if (profile?.role === 'super_admin') return '/platform';
  if (profile?.role === 'org_admin') return '/organisation';
  if (profile?.role === 'branch_admin') return '/branch';
  if (['church_admin', 'finance_admin', 'event_manager', 'media_manager'].includes(profile?.role)) return '/church';
  if (['operator', 'pastor', 'sermon_editor'].includes(profile?.role)) return '/operator';
  if (!profile?.church_id && !profile?.org_id && products.some((item) => item.product_code === 'voice' && item.status === 'active')) return '/voice';
  return profile?.church_id ? '/dashboard' : '/setup';
}

export default function LoginPage() {
  const navigate = useNavigate();
  const [mode,     setMode]     = useState('login');
  const [email,    setEmail]    = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name,     setName]     = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error,    setError]    = useState('');
  const [loading,  setLoading]  = useState(false);
  const [done,     setDone]     = useState(false);
  const [churchRegistration, setChurchRegistration] = useState(false);
  const [churchName, setChurchName] = useState('');
  const [organisationName, setOrganisationName] = useState('');
  const [country, setCountry] = useState('');
  const [region, setRegion] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [currency, setCurrency] = useState('NGN');

  // Friendly rewrites for common Supabase error messages
  function friendlyError(msg = '') {
    if (msg.toLowerCase().includes('invalid login credentials'))
      return 'Email or password is incorrect. If you just signed up, check your inbox, Spam or Junk folder for the confirmation email.';
    if (msg.toLowerCase().includes('email not confirmed'))
      return 'Please confirm your email before logging in — check your inbox, Spam or Junk folder for the confirmation link.';
    if (msg.toLowerCase().includes('user already registered'))
      return 'An account with this email already exists. Use "Sign in" instead.';
    return msg;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('role, org_id, church_id')
          .eq('id', data.user.id)
          .maybeSingle();
        if (profileError) throw new Error(`Account profile could not be loaded: ${profileError.message}`);
        if (!profile) throw new Error('Your account is authenticated, but its Shema profile is missing. Ask the administrator to promote this account again.');
        const onboarding = data.recovery || (await supabase.onboarding.current()).data;
        const destination = destinationForRole(profile, onboarding?.products || [], onboarding);
        const registration = onboarding?.registration || {};
        const metadata = registration.metadata || {};
        const resumeStep = onboarding?.next_step === 'verify_official_email'
          ? (metadata.account_type === 'organisation' || !metadata.products?.includes?.('use_church_management') ? 5 : 6)
          : onboarding?.next_step === 'choose_products' ? 2 : 1;
        navigate(destination, {
          replace: true,
          ...(destination === '/signup'
            ? { state: { resume: { email, step: resumeStep, recovery: onboarding } } }
            : {}),
        });
      } else if (churchRegistration) {
        if (password !== confirmPassword) throw new Error('Passwords do not match. Please check both password fields.');
        const { data, error } = await supabase.auth.registerChurch({
          organisation_name: organisationName || churchName,
          church_name: churchName,
          full_name: name,
          email,
          password,
          confirm_password: confirmPassword,
          country,
          region,
          city,
          address,
          phone,
          billing_currency: currency,
        });
        if (error) throw error;
        setDone(true);
      } else {
        if (password !== confirmPassword) {
          throw new Error('Passwords do not match. Please check both password fields.');
        }
        const { data, error } = await supabase.auth.signUp({
          email, password,
          options: { data: { full_name: name, phone } },
        });
        if (error) throw error;
        if (data.session) navigate('/setup', { replace: true });
        else setDone(true);
      }
    } catch (err) {
      if (err.code === 'EMAIL_NOT_CONFIRMED') {
        navigate('/signup', {
          replace: true,
          state: {
            resume: {
              email,
              step: 5,
              recovery: err.data?.recovery || null,
            },
          },
        });
        return;
      }
      setError(friendlyError(err.message));
    } finally {
      setLoading(false);
    }
  }

  function useLocally() {
    localStorage.setItem('bible_app_local_mode', 'true');
    window.location.href = '/operator';
  }

  const gold = '#8BD6E8';

  return (
    <div className="min-h-screen bg-[#151922] text-[#F3F5F8]">
      <div className="flex min-h-screen w-full overflow-hidden bg-[#151922]">
        <aside className="hidden flex-1 flex-col justify-between bg-[#202D3B] px-8 py-7 lg:flex xl:px-10">
          <div>
            <img src="/branding/shema-logo.png" alt="Shema" className="h-12 w-auto object-contain object-left" />
            <div className="mt-16 max-w-md font-sans">
              <p className="text-xs uppercase tracking-wide text-[#8BD6E8]">The connected ministry platform</p>
              <h2 className="mt-5 text-3xl font-semibold leading-tight">Empowering worship.<br /><span className="text-[#8BD6E8]">Connecting churches.</span></h2>
              <p className="mt-5 text-sm leading-6 text-[#B4C0CC]">Everything your ministry needs to present, manage, connect and grow — in one intelligent platform.</p>
              <div className="mt-6 overflow-hidden rounded-xl border border-[#4A5968] bg-[#17212C] p-2 shadow-xl"><img src="/branding/shema-login-preview.png" alt="Shema worship presentation preview" className="w-full object-contain" /></div>
              <div className="mt-7 grid grid-cols-2 gap-x-5 gap-y-3 text-xs leading-5 text-[#D6E1E9]"><p><span className="mr-2 text-[#8BD6E8]">♧</span>Intelligent scripture detection</p><p><span className="mr-2 text-[#8BD6E8]">▣</span>Professional worship presentation</p><p><span className="mr-2 text-[#8BD6E8]">♧</span>Comprehensive church management</p><p><span className="mr-2 text-[#8BD6E8]">♧</span>Connected congregation experience</p></div>
            </div>
          </div>
          <p className="font-sans text-xs text-[#9BA9B8]">One platform. Every service. Every ministry.</p>
        </aside>
        <div className="flex flex-1 items-center justify-center px-6 py-8 sm:px-12 lg:px-10 xl:px-16">
        <div className="w-full max-w-md space-y-4">

        <div className="flex justify-end font-sans text-xs text-[#AEB9C6]">ⓘ&nbsp; Help &amp; Support</div>

        {/* Logo */}
        <div className="mb-8 text-center lg:hidden">
          <img src="/branding/shema-logo.png" alt="Shema" className="mx-auto mb-4 h-16 w-auto object-contain" />
          <p className="text-[#6a7a8a] text-sm font-sans">Voice-powered sermon scripture display</p>
        </div>

        {!done && <div className="mb-6"><h1 className="text-3xl font-semibold tracking-tight">{mode === 'login' ? 'Welcome back.' : 'Create your account.'}</h1><p className="mt-2 font-sans text-sm text-[#AEB9C6]">{mode === 'login' ? 'Sign in to your Shema account.' : 'Get started with your ministry workspace.'}</p></div>}

        {done ? (
          <div className="bg-[#1a2a3a] rounded-2xl p-8 border border-[#243444] text-center">
            <p className="text-green-400 font-sans mb-2 font-semibold">Check your email</p>
            <p className="text-[#8a8a8a] font-sans text-sm">
              We sent a confirmation link to <span className="text-[#c8b89a]">{email}</span>.
              Click it to activate your account, then sign in below.
            </p>
            <button onClick={() => { setMode('login'); setDone(false); }}
              className="mt-6 font-sans text-sm hover:underline" style={{ color: gold }}>
              Back to sign in
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="rounded-2xl border border-[#303946] bg-[#151922] p-8 shadow-2xl">
            {mode === 'signup' && <button type="button" onClick={() => { setMode('login'); setError(''); setConfirmPassword(''); }} className="mb-6 font-sans text-sm text-[#8BD6E8] hover:underline">← Back to sign in</button>}

            {mode === 'signup' && (
              <button type="button" onClick={() => { setChurchRegistration(value => !value); setError(''); }}
                className="mb-5 w-full rounded-lg border border-[#46515E] px-3 py-2.5 text-left font-sans text-sm text-[#8BD6E8] hover:bg-[#202D3B]">
                {churchRegistration ? '← Create a personal account instead' : 'Register your church instead →'}
                <span className="block mt-1 text-xs text-[#8a9aaa]">The person registering becomes the first Church Administrator.</span>
              </button>
            )}

            {mode === 'signup' && (
              <div className="mb-4">
                {churchRegistration && <>
                  <label className="block text-[#c8b89a] font-sans text-sm mb-1.5">Church name</label>
                  <input type="text" value={churchName} onChange={e => setChurchName(e.target.value)} required
                    className="w-full mb-4 bg-[#0d1b2a] border border-[#243444] rounded-lg px-4 py-3 text-[#f5ead6] font-sans text-sm placeholder-[#3a4a5a] focus:outline-none focus:border-[#d4af37]" placeholder="Grace Community Church" />
                  <label className="block text-[#c8b89a] font-sans text-sm mb-1.5">Organisation name <span className="text-[#718397]">(optional)</span></label>
                  <input type="text" value={organisationName} onChange={e => setOrganisationName(e.target.value)}
                    className="w-full mb-4 bg-[#0d1b2a] border border-[#243444] rounded-lg px-4 py-3 text-[#f5ead6] font-sans text-sm placeholder-[#3a4a5a] focus:outline-none focus:border-[#d4af37]" placeholder="Use the church name if left blank" />
                </>}
                <label className="block text-[#c8b89a] font-sans text-sm mb-1.5">Full name</label>
                <input type="text" value={name} onChange={e => setName(e.target.value)} required
                  className="w-full bg-[#0d1b2a] border border-[#243444] rounded-lg px-4 py-3 text-[#f5ead6] font-sans text-sm placeholder-[#3a4a5a] focus:outline-none focus:border-[#d4af37]" />
              </div>
            )}

            {mode === 'signup' && churchRegistration && (
              <div className="mb-4 grid gap-4 sm:grid-cols-2">
                <div><label className="block text-[#c8b89a] font-sans text-sm mb-1.5">Country</label><input type="text" value={country} onChange={e => setCountry(e.target.value)} required placeholder="Nigeria" className="w-full bg-[#0d1b2a] border border-[#243444] rounded-lg px-4 py-3 text-[#f5ead6] font-sans text-sm focus:outline-none focus:border-[#d4af37]" /></div>
                <div><label className="block text-[#c8b89a] font-sans text-sm mb-1.5">Region / state</label><input type="text" value={region} onChange={e => setRegion(e.target.value)} placeholder="Lagos" className="w-full bg-[#0d1b2a] border border-[#243444] rounded-lg px-4 py-3 text-[#f5ead6] font-sans text-sm focus:outline-none focus:border-[#d4af37]" /></div>
                <div><label className="block text-[#c8b89a] font-sans text-sm mb-1.5">City</label><input type="text" value={city} onChange={e => setCity(e.target.value)} placeholder="Ikeja" className="w-full bg-[#0d1b2a] border border-[#243444] rounded-lg px-4 py-3 text-[#f5ead6] font-sans text-sm focus:outline-none focus:border-[#d4af37]" /></div>
                <div><label className="block text-[#c8b89a] font-sans text-sm mb-1.5">Currency</label><select value={currency} onChange={e => setCurrency(e.target.value)} className="w-full bg-[#0d1b2a] border border-[#243444] rounded-lg px-4 py-3 text-[#f5ead6] font-sans text-sm focus:outline-none focus:border-[#d4af37]"><option value="NGN">NGN · Nigerian naira</option><option value="GHS">GHS · Ghanaian cedi</option><option value="KES">KES · Kenyan shilling</option><option value="GBP">GBP · Pound sterling</option><option value="USD">USD · US dollar</option><option value="EUR">EUR · Euro</option></select></div>
                <div className="sm:col-span-2"><label className="block text-[#c8b89a] font-sans text-sm mb-1.5">Address <span className="text-[#718397]">(optional)</span></label><input type="text" value={address} onChange={e => setAddress(e.target.value)} placeholder="Church address" className="w-full bg-[#0d1b2a] border border-[#243444] rounded-lg px-4 py-3 text-[#f5ead6] font-sans text-sm focus:outline-none focus:border-[#d4af37]" /></div>
                <div className="sm:col-span-2"><label className="block text-[#c8b89a] font-sans text-sm mb-1.5">Church phone <span className="text-[#718397]">(optional)</span></label><input type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+234..." className="w-full bg-[#0d1b2a] border border-[#243444] rounded-lg px-4 py-3 text-[#f5ead6] font-sans text-sm focus:outline-none focus:border-[#d4af37]" /></div>
              </div>
            )}

            <div className="mb-4">
                <label className="block text-[#D8E0E8] font-sans text-sm mb-1.5">Email address</label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email"
                className="w-full bg-[#101923] border border-[#46515E] rounded-lg px-4 py-3 text-[#F3F5F8] font-sans text-sm placeholder-[#8995A4] focus:outline-none focus:border-[#8BD6E8]" placeholder="Enter your email address" />
            </div>

            {mode === 'signup' && !churchRegistration && <div className="mb-4"><label className="block text-[#D8E0E8] font-sans text-sm mb-1.5">Phone number</label><input type="tel" value={phone} onChange={e => setPhone(e.target.value)} required autoComplete="tel" className="w-full bg-[#101923] border border-[#46515E] rounded-lg px-4 py-3 text-[#F3F5F8] font-sans text-sm placeholder-[#8995A4] focus:outline-none focus:border-[#8BD6E8]" placeholder="+234 800 000 0000" /></div>}

            <div className="mb-6">
              <label className="block text-[#D8E0E8] font-sans text-sm mb-1.5">Password</label>
              <div className="relative">
                <input type={showPassword ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} required
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  className="w-full bg-[#101923] border border-[#46515E] rounded-lg px-4 py-3 pr-12 text-[#F3F5F8] font-sans text-sm placeholder-[#8995A4] focus:outline-none focus:border-[#8BD6E8]" placeholder="Enter your password" />
                <button type="button" onClick={() => setShowPassword(value => !value)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#AEB9C6] hover:text-[#8BD6E8] transition-colors">
                  <EyeIcon visible={showPassword} />
                </button>
              </div>
            </div>

            {mode === 'signup' && (
              <div className="mb-6">
                <label className="block text-[#c8b89a] font-sans text-sm mb-1.5">Confirm password</label>
                <div className="relative">
                  <input type={showConfirmPassword ? 'text' : 'password'} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required
                    autoComplete="new-password"
                    aria-invalid={Boolean(confirmPassword) && password !== confirmPassword}
                    className={`w-full bg-[#0d1b2a] border rounded-lg px-4 py-3 pr-12 text-[#f5ead6] font-sans text-sm placeholder-[#3a4a5a] focus:outline-none focus:border-[#d4af37] ${confirmPassword && password !== confirmPassword ? 'border-red-700' : 'border-[#243444]'}`} />
                  <button type="button" onClick={() => setShowConfirmPassword(value => !value)}
                    aria-label={showConfirmPassword ? 'Hide confirmed password' : 'Show confirmed password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6a7a8a] hover:text-[#d4af37] transition-colors">
                    <EyeIcon visible={showConfirmPassword} />
                  </button>
                </div>
                {confirmPassword && password !== confirmPassword && (
                  <p className="text-red-400 font-sans text-xs mt-1.5">Passwords do not match.</p>
                )}
              </div>
            )}

            {error && (
              <div className="mb-4 bg-red-950 border border-red-800 rounded-lg px-4 py-3 text-red-300 font-sans text-sm">
                {error}
              </div>
            )}

            <button type="submit" disabled={loading}
              className="w-full font-sans font-semibold py-3 rounded-lg transition-colors text-sm disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ background: gold, color: '#0d1b2a' }}>
              {loading ? 'Please wait…' : mode === 'login' ? 'Sign in  →' : churchRegistration ? 'Register church and continue' : 'Create account'}
            </button>

            {mode === 'login' && <div className="mt-4 flex items-center justify-between font-sans text-xs text-[#AEB9C6]"><span>▫ Remember me</span><button type="button" onClick={() => navigate('/forgot-password')} className="text-[#8BD6E8] hover:underline">Forgot password?</button></div>}
          </form>
        )}

        {/* ── Local mode ─────────────────────────────────────────────── */}
        {mode === 'login' && <div className="border-t border-[#303946] pt-6 text-center"><p className="font-sans text-sm text-[#AEB9C6]">New to Shema?</p><button type="button" onClick={() => navigate('/signup')} className="mt-3 w-full rounded-lg border border-[#46515E] py-3 font-sans text-sm text-[#8BD6E8] hover:border-[#8BD6E8]"><span className="mr-2">♧</span>Create an account</button><p className="mt-3 font-sans text-sm text-[#AEB9C6]">Get started with your ministry workspace.</p></div>}
        <div className="pt-2 text-center"><button onClick={useLocally} className="font-sans text-xs text-[#8D99A8] hover:text-[#8BD6E8]">Use Bible Voice locally — no account</button></div>

      </div>
      </div>
      </div>
      <footer className="mx-auto flex max-w-[1180px] justify-between px-4 py-3 font-sans text-[11px] text-[#8D99A8]"><span>© 2026 Shema. All rights reserved.</span><span>Privacy · Terms · Support</span></footer>
    </div>
  );
}
