import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import ShemaBrand from '../components/ShemaBrand';

export default function VerifyEmailPage() {
  const [params] = useSearchParams();
  const [state, setState] = useState({ loading: true, success: false, error: '' });

  useEffect(() => {
    const token = params.get('token');
    if (!token) {
      setState({ loading: false, success: false, error: 'This verification link is missing its token.' });
      return;
    }
    let active = true;
    supabase.auth.verifyEmail(token).then(({ error }) => {
      if (!active) return;
      setState(error
        ? { loading: false, success: false, error: error.message }
        : { loading: false, success: true, error: '' });
    });
    return () => { active = false; };
  }, [params]);

  return (
    <div className="min-h-screen bg-[#0d1b2a] flex items-center justify-center p-6">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <ShemaBrand size="hero" className="justify-center" />
        </div>
        <div className="bg-[#1a2a3a] rounded-2xl p-8 border border-[#243444] text-center">
          {state.loading ? (
            <p className="text-[#c8b89a] font-sans">Verifying your email…</p>
          ) : state.success ? (
            <>
              <p className="text-green-400 font-sans mb-2 font-semibold">Email verified</p>
              <p className="text-[#c8b89a] font-sans text-sm">Your Shema account is active. You can now sign in and manage your church.</p>
            </>
          ) : (
            <>
              <p className="text-red-300 font-sans mb-2 font-semibold">Verification unsuccessful</p>
              <p className="text-[#c8b89a] font-sans text-sm">{state.error}</p>
            </>
          )}
          {!state.loading && (
            <Link to="/login" className="inline-block mt-6 text-[#d4af37] font-sans text-sm hover:underline">
              Back to sign in
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
