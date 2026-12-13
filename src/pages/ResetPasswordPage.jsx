import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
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

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const resetToken = new URLSearchParams(window.location.search).get('token') || '';
  const [hasSession, setHasSession] = useState(false);
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const gold = '#d4af37';

  useEffect(() => {
    let active = true;

    if (resetToken) {
      setHasSession(true);
      setChecking(false);
      return undefined;
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (active) {
        setHasSession(Boolean(session));
        setChecking(false);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (active && (event === 'PASSWORD_RECOVERY' || session)) {
        setHasSession(Boolean(session));
        setChecking(false);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [resetToken]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSaving(true);
    const result = resetToken
      ? await supabase.auth.completePasswordReset({ token: resetToken, password, confirm_password: confirmPassword })
      : await supabase.auth.updateUser({ password });
    if (result.error) setError(result.error.message);
    else {
      if (!resetToken) await supabase.auth.signOut();
      setDone(true);
    }
    setSaving(false);
  }

  if (checking) {
    return <div className="min-h-screen bg-[#0d1b2a] flex items-center justify-center text-[#d4af37] font-serif text-xl animate-pulse">Checking reset link…</div>;
  }

  return (
    <div className="min-h-screen bg-[#0d1b2a] flex items-center justify-center p-6">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <ShemaBrand size="hero" className="justify-center mb-4" />
          <p className="text-[#6a7a8a] text-sm font-sans">Create a new password</p>
        </div>

        <div className="bg-[#1a2a3a] rounded-2xl p-8 shadow-2xl border border-[#243444]">
          {done ? (
            <div className="text-center">
              <p className="text-green-400 font-sans mb-2 font-semibold">Password updated</p>
              <p className="text-[#c8b89a] font-sans text-sm mb-6">Your password has been changed successfully.</p>
              <Link to="/login" className="font-sans text-sm hover:underline" style={{ color: gold }}>Sign in now</Link>
            </div>
          ) : !hasSession ? (
            <div className="text-center">
              <p className="text-red-300 font-sans font-semibold mb-2">Reset link expired</p>
              <p className="text-[#c8b89a] font-sans text-sm mb-6">Request a new reset link and open it from the same browser.</p>
              <Link to="/forgot-password" className="font-sans text-sm hover:underline" style={{ color: gold }}>Request a new link</Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              <label className="block text-[#c8b89a] font-sans text-sm mb-1.5">New password</label>
              <div className="relative mb-4">
                <input type={showPassword ? 'text' : 'password'} value={password} onChange={event => setPassword(event.target.value)} required autoComplete="new-password"
                  className="w-full bg-[#0d1b2a] border border-[#243444] rounded-lg px-4 py-3 pr-12 text-[#f5ead6] font-sans text-sm focus:outline-none focus:border-[#d4af37]" />
                <button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6a7a8a] hover:text-[#d4af37]"><EyeIcon visible={showPassword} /></button>
              </div>

              <label className="block text-[#c8b89a] font-sans text-sm mb-1.5">Confirm new password</label>
              <div className="relative">
                <input type={showConfirmPassword ? 'text' : 'password'} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} required autoComplete="new-password"
                  className="w-full bg-[#0d1b2a] border border-[#243444] rounded-lg px-4 py-3 pr-12 text-[#f5ead6] font-sans text-sm focus:outline-none focus:border-[#d4af37]" />
                <button type="button" onClick={() => setShowConfirmPassword(value => !value)} aria-label={showConfirmPassword ? 'Hide confirmed password' : 'Show confirmed password'} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6a7a8a] hover:text-[#d4af37]"><EyeIcon visible={showConfirmPassword} /></button>
              </div>

              {error && <div className="mt-4 bg-red-950 border border-red-800 rounded-lg px-4 py-3 text-red-300 font-sans text-sm">{error}</div>}

              <button type="submit" disabled={saving} className="w-full mt-6 font-sans font-semibold py-3 rounded-lg transition-colors text-sm disabled:opacity-50" style={{ background: gold, color: '#0d1b2a' }}>
                {saving ? 'Updating…' : 'Update password'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
