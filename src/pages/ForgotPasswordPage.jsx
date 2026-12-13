import { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import ShemaBrand from '../components/ShemaBrand';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [developmentToken, setDevelopmentToken] = useState('');
  const [loading, setLoading] = useState(false);
  const gold = '#d4af37';

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setLoading(true);

    const { data: resetData, error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });

    if (resetError) {
      setError(resetError.message);
    }
    else {
      setDevelopmentToken(resetData?.development_token || '');
      setSent(true);
    }
    setLoading(false);
  }

  return (
    <div className="min-h-screen bg-[#0d1b2a] flex items-center justify-center p-6">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <ShemaBrand size="hero" className="justify-center mb-4" />
          <p className="text-[#6a7a8a] text-sm font-sans">Reset your password</p>
        </div>

        <div className="bg-[#1a2a3a] rounded-2xl p-8 shadow-2xl border border-[#243444]">
          {sent ? (
            <div className="text-center">
              <p className="text-green-400 font-sans mb-2 font-semibold">Reset link sent</p>
              <p className="text-[#c8b89a] font-sans text-sm">
                Check <span className="text-[#f5ead6]">{email}</span> and open the link. It will take you to the new password screen.
              </p>
              {developmentToken && (
                <div className="mt-5 rounded-lg border border-[#806b24] bg-[#2a2615] px-4 py-3 text-left text-[#f5ead6] font-sans text-xs">
                  <p className="font-semibold text-[#d4af37]">Local development token</p>
                  <p className="mt-1 break-all select-all">{developmentToken}</p>
                  <Link to={`/reset-password?token=${encodeURIComponent(developmentToken)}`} className="inline-block mt-2 text-[#d4af37] hover:underline">Open reset screen</Link>
                </div>
              )}
              <Link to="/login" className="inline-block mt-6 font-sans text-sm hover:underline" style={{ color: gold }}>
                Back to sign in
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              <p className="text-[#c8b89a] font-sans text-sm mb-5">
                Enter the email address on your Shema account and we’ll send a secure reset link.
              </p>

              <label className="block text-[#c8b89a] font-sans text-sm mb-1.5">Email</label>
              <input type="email" value={email} onChange={event => setEmail(event.target.value)} required autoComplete="email"
                className="w-full bg-[#0d1b2a] border border-[#243444] rounded-lg px-4 py-3 text-[#f5ead6] font-sans text-sm focus:outline-none focus:border-[#d4af37]" />

              {error && (
                <div className="mt-4 bg-red-950 border border-red-800 rounded-lg px-4 py-3 text-red-300 font-sans text-sm">
                  {error}
                </div>
              )}

              <button type="submit" disabled={loading}
                className="w-full mt-6 font-sans font-semibold py-3 rounded-lg transition-colors text-sm disabled:opacity-50"
                style={{ background: gold, color: '#0d1b2a' }}>
                {loading ? 'Sending…' : 'Send reset link'}
              </button>

              <Link to="/login" className="block text-center mt-4 text-[#c8b89a] hover:text-[#d4af37] font-sans text-sm">
                Back to sign in
              </Link>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
