import React, { useState } from 'react';
import { useNavigate, Link, useParams } from 'react-router-dom';
import { usePatientAuth } from '../contexts/PatientAuthContext';
import { LogIn, Mail, Lock, AlertCircle, Eye, EyeOff, Shield } from 'lucide-react';

const LoginPage: React.FC = () => {
  const logoSrc = `${process.env.PUBLIC_URL || ''}/umoya-dark.png`;
  const navigate = useNavigate();
  const { tenantSlug } = useParams<{ tenantSlug: string }>();
  const { login } = usePatientAuth();
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  
  // Use fallback tenant if not in URL
  const effectiveTenantSlug = tenantSlug || 'demo-clinic';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    setLoading(true);

    try {
      await login(formData.email, formData.password, effectiveTenantSlug);
      navigate(`/${effectiveTenantSlug}/dashboard`);
    } catch (err: any) {
      setError(err.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F4F2FF] px-4 py-8">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute left-[-120px] top-[-180px] h-[520px] w-[520px] rounded-full bg-[#C4B5FD] opacity-60 blur-3xl" />
        <div className="absolute bottom-[-200px] right-[-140px] h-[520px] w-[520px] rounded-full bg-[#A7F3D0] opacity-60 blur-3xl" />
      </div>

      <section className="ug-modal-glass relative w-full max-w-md rounded-[28px] p-8" aria-label="Patient sign in">
        <div className="text-center">
          <div className="flex justify-center">
            <img src={logoSrc} alt="Umoya" className="h-10 w-auto" />
          </div>
          <div className="mx-auto mt-5 flex h-16 w-16 items-center justify-center rounded-[22px] bg-[#D1FAE5]">
            <LogIn className="h-8 w-8 text-[#065F46]" />
          </div>
          <p className="mt-4 text-xs font-semibold uppercase tracking-[0.24em] text-[#3730A3]">Patient portal</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#1E1B4B]">Welcome back</h1>
          <p className="mt-2 text-sm text-[#3F3F46]">Sign in to your patient portal account.</p>
        </div>

        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {['Records', 'Reminders', 'Secure messages'].map((tag) => (
            <span key={tag} className="rounded-full border border-white bg-white/70 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#3730A3]">
              {tag}
            </span>
          ))}
        </div>

        {error && (
          <div className="mt-6 rounded-2xl border border-[#F9A8D4] bg-[#FCE7F3] px-4 py-3 text-sm text-[#9D174D]">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
              <p>{error}</p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-7 space-y-5">
          <div>
            <label className="mb-2 block text-sm font-semibold text-[#1E1B4B]" htmlFor="pp-email">Email address</label>
            <div className="relative">
              <Mail className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#6B7280]" />
              <input
                id="pp-email"
                type="email"
                required
                autoComplete="username"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full rounded-2xl border border-slate-300 bg-white/80 py-3.5 pl-12 pr-4 text-sm text-[#1E1B4B] outline-none transition placeholder:text-[#9CA3AF] focus:border-[#4338CA] focus:ring-2 focus:ring-[#4338CA]/20"
                placeholder="your.email@example.com"
              />
            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold text-[#1E1B4B]" htmlFor="pp-password">Password</label>
            <div className="relative">
              <Lock className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#6B7280]" />
              <input
                id="pp-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                className="w-full rounded-2xl border border-slate-300 bg-white/80 py-3.5 pl-12 pr-12 text-sm text-[#1E1B4B] outline-none transition placeholder:text-[#9CA3AF] focus:border-[#4338CA] focus:ring-2 focus:ring-[#4338CA]/20"
                placeholder="Enter your password"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-[#6B7280] transition hover:text-[#1E1B4B]"
              >
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-sm text-[#3F3F46]">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 text-[#4338CA] focus:ring-[#4338CA]"
              />
              <span>Remember me</span>
            </label>
            <Link to={`/${effectiveTenantSlug}/reset-password`} className="text-sm font-medium text-[#3730A3] transition hover:text-[#1E1B4B]">
              Forgot password?
            </Link>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#312E81] to-[#4338CA] px-6 py-3.5 text-sm font-semibold text-white shadow-[0_14px_30px_rgba(67,56,202,0.35)] transition disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? (
              <>
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white"></div>
                <span>Signing in...</span>
              </>
            ) : (
              <>
                <span>Sign in</span>
                <LogIn className="h-5 w-5" />
              </>
            )}
          </button>
        </form>

        <div className="mt-7 text-center">
          <p className="text-sm text-[#3F3F46]">
            Don&apos;t have an account?{' '}
            <Link to={`/${effectiveTenantSlug}/register`} className="font-semibold text-[#3730A3] transition hover:text-[#1E1B4B]">
              Create one
            </Link>
          </p>
        </div>

        <div className="mt-6 border-t border-slate-200/70 pt-6 text-center text-xs text-[#3F3F46]">
          By signing in, you agree to the Umoya patient portal terms and privacy controls.
        </div>

        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-white bg-white/60 p-4">
          <Shield className="mt-0.5 h-4 w-4 shrink-0 text-[#065F46]" />
          <p className="text-xs leading-6 text-[#3F3F46]">
            <span className="font-semibold text-[#1E1B4B]">Private, tenant-aware access</span> to your clinic account.
          </p>
        </div>
      </section>
    </div>
  );
};

export default LoginPage;
