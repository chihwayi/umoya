import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { Mail, Lock, Eye, EyeOff, Shield, ArrowRight } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { ehrApi, tenantApi } from '../services/api';
import { useNotification } from '../components/GlobalNotification';
import { cacheTenantBranding, formatTenantDisplayName, applyTenantTheme, getBrandInitials } from '../utils/tenantBranding';
import { roleToRoute } from '../utils/roleRouting';

const EHRLogin: React.FC = () => {
  const { tenantSlug } = useParams<{ tenantSlug: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { showError, showInfo } = useNotification();
  
  const [formData, setFormData] = useState({
    email: '',
    password: ''
  });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  
  const [tenantInfo, setTenantInfo] = useState<{ name: string; logoUrl?: string } | null>(null);
  const [tenantInfoResolved, setTenantInfoResolved] = useState(false);
  const [tenantLogoReady, setTenantLogoReady] = useState(false);
  const [imgError, setImgError] = useState(false);
  const logoSrc = `${process.env.PUBLIC_URL || ''}/umoya-dark.png`;

  useEffect(() => {
    const fetchTenantDetails = async () => {
      if (!tenantSlug) return;
      
      try {
        const response = await tenantApi.getTenantBySlug(tenantSlug);
        const tenant = response.data;
        
        if (tenant) {
          setTenantInfo({
            name: tenant.clinicName,
            logoUrl: tenant.logoUrl
          });
          cacheTenantBranding(tenantSlug, {
            clinicName: tenant.clinicName,
            logoUrl: tenant.logoUrl,
            primaryColor: tenant.brandPrimaryColor || undefined,
          });
          applyTenantTheme(tenant.brandPrimaryColor || undefined);
        } else {
          const fallbackName = location.state?.tenantName || formatTenantDisplayName(tenantSlug);
          setTenantInfo({
            name: fallbackName
          });
          cacheTenantBranding(tenantSlug, { clinicName: fallbackName });
        }
      } catch (error) {
        console.error('Failed to fetch tenant details', error);
        // Fallback on error
        const fallbackName = location.state?.tenantName || formatTenantDisplayName(tenantSlug);
        setTenantInfo({
          name: fallbackName
        });
        cacheTenantBranding(tenantSlug, { clinicName: fallbackName });
      } finally {
        setTenantInfoResolved(true);
      }
    };

    fetchTenantDetails();
  }, [tenantSlug, location.state]);

  useEffect(() => {
    const token = localStorage.getItem('ehr_token');
    const storedUser = localStorage.getItem('ehr_user');
    if (!token || !storedUser || !tenantSlug) return;
    try {
      const user = JSON.parse(storedUser);
      const target = roleToRoute(tenantSlug, user.role);
      navigate(target, { replace: true });
    } catch {
      // malformed stored user — let the login form render normally
    }
  }, [tenantSlug, navigate]);

  useEffect(() => {
    setImgError(false);

    if (!tenantInfo?.logoUrl) {
      setTenantLogoReady(true);
      return;
    }

    setTenantLogoReady(false);
    const preloadedImage = new Image();
    preloadedImage.onload = () => setTenantLogoReady(true);
    preloadedImage.onerror = () => {
      setImgError(true);
      setTenantLogoReady(true);
    };
    preloadedImage.src = tenantInfo.logoUrl;
  }, [tenantInfo?.logoUrl]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantSlug) return;

    setLoading(true);
    try {
      const response = await ehrApi.login(formData.email, formData.password, tenantSlug);
      
      if (response.data.mustChangePassword) {
        localStorage.setItem('ehr_temp_token', response.data.token);
        localStorage.setItem('ehr_tenant', tenantSlug);
        localStorage.setItem('ehr_tenant_slug', tenantSlug);
        showInfo('Password Change Required', 'Please set a new password to continue');
        navigate(`/ehr/${tenantSlug}/change-password`, { replace: true });
      } else if (response.data.requiresTwoFactor) {
        localStorage.setItem('ehr_temp_token', response.data.tempToken);
        localStorage.setItem('ehr_tenant', tenantSlug);
        localStorage.setItem('ehr_tenant_slug', tenantSlug);
        navigate(`/ehr/${tenantSlug}/mfa`, { replace: true });
      } else if (response.data.mfaRequired && !response.data.mfaVerified) {
        localStorage.setItem('ehr_token', response.data.token);
        localStorage.setItem('ehr_user', JSON.stringify(response.data.user));
        localStorage.setItem('ehr_tenant', tenantSlug);
        localStorage.setItem('ehr_tenant_slug', tenantSlug);
        localStorage.setItem('ehr_session_timeout_minutes', String(response.data.user?.sessionTimeoutMinutes || response.data.sessionTimeoutMinutes || 60));
        navigate(`/ehr/${tenantSlug}/mfa`, { replace: true });
      } else {
        localStorage.setItem('ehr_token', response.data.token);
        localStorage.setItem('ehr_user', JSON.stringify(response.data.user));
        localStorage.setItem('ehr_tenant', tenantSlug);
        localStorage.setItem('ehr_tenant_slug', tenantSlug);
        localStorage.setItem('ehr_session_timeout_minutes', String(response.data.user?.sessionTimeoutMinutes || response.data.sessionTimeoutMinutes || 60));
        
        // Generate and store session ID for audit logging
        const sessionId = uuidv4();
        localStorage.setItem('ehr_session_id', sessionId);
        
        // Reset welcome message flag
        sessionStorage.removeItem('ehr_welcome_shown');

        // Redirect based on user role
        navigate(roleToRoute(tenantSlug, response.data.user.role), { replace: true });
      }
    } catch (error: any) {
      showError('Login Failed', error.response?.data?.message || 'Invalid credentials');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ug-login-page">
      <div className="ug-blob ug-blob-a" aria-hidden="true" />
      <div className="ug-blob ug-blob-b" aria-hidden="true" />

      <section className="ug-card ug-login-card" aria-label="Clinic sign in">
        <div className="text-center">
          <div className="flex justify-center">
            <img src={logoSrc} alt="Umoya" className="h-10 w-auto" />
          </div>
          <div className="mt-5 flex justify-center">
            <div className="h-24 w-24 overflow-hidden rounded-[28px] border border-white bg-white/70 shadow-[0_18px_50px_rgba(49,46,129,0.12)]">
              {!tenantInfoResolved || (tenantInfo?.logoUrl && !tenantLogoReady) ? (
                <div className="ug-skeleton-row h-full w-full" aria-label="Loading clinic branding" />
              ) : tenantInfo?.logoUrl && !imgError ? (
                <img
                  src={tenantInfo.logoUrl}
                  alt={`${tenantInfo.name} logo`}
                  className="h-full w-full object-contain p-2"
                />
              ) : (
                <div
                  className="flex h-full w-full items-center justify-center"
                  style={{ background: 'linear-gradient(135deg, var(--ehr-accent, #312E81), var(--ehr-accent, #4338CA))' }}
                >
                  <span className="text-3xl font-extrabold tracking-wide text-white">
                    {getBrandInitials(tenantInfo?.name || tenantSlug)}
                  </span>
                </div>
              )}
            </div>
          </div>
          <p className="mt-4 text-xs font-semibold uppercase tracking-[0.24em] text-[#3730A3]">
            {tenantInfoResolved ? 'Clinic access' : 'Connecting to your clinic...'}
          </p>
          <h1 className="ug-login-heading mt-2 text-3xl">
            Welcome back to {tenantInfo?.name || location.state?.tenantName || tenantSlug?.replace('-', ' ') || 'your clinic'}
          </h1>
          <p className="mt-2 text-sm leading-6 text-[#3F3F46]">
            Sign in to your clinic workspace.
          </p>
        </div>

        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {['CDSS', 'PostVisit AI', 'FHIR-ready', 'SNOMED CT'].map((tag) => (
            <span
              key={tag}
              className="rounded-full border border-white bg-white/70 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#3730A3]"
            >
              {tag}
            </span>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="mt-7 space-y-5">
          <div>
            <label className="ug-login-label" htmlFor="ehr-login-email">Email address</label>
            <div className="relative">
              <Mail className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#6B7280]" />
              <input
                id="ehr-login-email"
                type="email"
                required
                autoComplete="username"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="ug-login-input"
                placeholder="name@example.com"
              />
            </div>
          </div>

          <div>
            <label className="ug-login-label" htmlFor="ehr-login-password">Password</label>
            <div className="relative">
              <Lock className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#6B7280]" />
              <input
                id="ehr-login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                className="ug-login-input pr-12"
                placeholder="Enter your password"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-[#6B7280] transition hover:text-[#1E1B4B]"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="ug-btn-primary inline-flex w-full items-center justify-center gap-2 px-6 py-3.5 text-sm shadow-[0_14px_30px_rgba(67,56,202,0.35)] transition disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? (
              <>
                <span className="ug-spinner" aria-hidden="true" style={{ borderColor: 'rgba(255,255,255,0.35)', borderTopColor: '#fff' }}></span>
                <span>Signing in...</span>
              </>
            ) : (
              <>
                <span>Sign in</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-white bg-white/60 p-4">
          <Shield className="mt-0.5 h-4 w-4 shrink-0 text-[#065F46]" />
          <p className="text-xs leading-6 text-[#3F3F46]">
            <span className="font-semibold text-[#1E1B4B]">Secure clinic login.</span>{' '}
            Tenant-aware authentication with session tracking and protected access.
          </p>
        </div>
      </section>
    </div>
  );
};

export default EHRLogin;
