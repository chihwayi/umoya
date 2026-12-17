import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, Search, ArrowRight, AlertCircle } from 'lucide-react';
import { runtimeUrls } from '../config/runtime';

const API_BASE_URL = runtimeUrls.ehrApi;

interface Tenant {
  id: string;
  subdomain: string;
  name?: string;
}

const TenantSelectorPage: React.FC = () => {
  const navigate = useNavigate();
  const logoSrc = `${process.env.PUBLIC_URL || ''}/umoya-dark.png`;
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    loadTenants();
  }, []);

  const loadTenants = async () => {
    try {
      setLoading(true);
      // Fetch active tenants from master database
      const response = await fetch(`${API_BASE_URL}/tenants/active`);
      if (response.ok) {
        const data = await response.json();
        setTenants(data.tenants || data || []);
        setError('');
      } else {
        setError('Unable to load the live clinic directory. Showing fallback access.');
        // Fallback: Use known tenants if API fails
        setTenants([
          { id: '1', subdomain: 'demo-clinic', name: 'Demo Clinic' },
        ]);
      }
    } catch (err: any) {
      console.error('Failed to load tenants:', err);
      setError('Unable to load the live clinic directory. Showing fallback access.');
      // Fallback: Use known tenants
      setTenants([
        { id: '1', subdomain: 'demo-clinic', name: 'Demo Clinic' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const filteredTenants = tenants.filter((tenant) =>
    tenant.subdomain.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (tenant.name && tenant.name.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const handleTenantSelect = (tenantSlug: string) => {
    navigate(`/${tenantSlug}/login`);
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F4F2FF] px-4 py-8">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute left-[-120px] top-[-180px] h-[520px] w-[520px] rounded-full bg-[#C4B5FD] opacity-60 blur-3xl" />
        <div className="absolute bottom-[-200px] right-[-140px] h-[520px] w-[520px] rounded-full bg-[#A7F3D0] opacity-60 blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-md">
        <section className="ug-modal-glass rounded-[28px] p-8" aria-label="Select your clinic">
          <div className="flex justify-center">
            <img src={logoSrc} alt="Umoya" className="h-10 w-auto" />
          </div>
          <div className="text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-[22px] bg-[#D1FAE5]">
              <Building2 className="h-8 w-8 text-[#065F46]" />
            </div>
            <p className="mt-4 text-xs font-semibold uppercase tracking-[0.24em] text-[#3730A3]">Patient portal</p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#1E1B4B]">
              Select your clinic
            </h1>
            <p className="mt-2 text-sm text-[#3F3F46]">Choose your healthcare provider to continue.</p>
          </div>

          {error && (
            <div className="mt-6 rounded-2xl border border-[#F9A8D4] bg-[#FCE7F3] px-4 py-3 text-sm text-[#9D174D]">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                <p>{error}</p>
              </div>
            </div>
          )}

          <div className="mt-6">
            <div className="relative">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4">
                <Search className="h-5 w-5 text-[#6B7280]" />
              </div>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full rounded-2xl border border-slate-300 bg-white/80 py-3.5 pl-12 pr-4 text-sm text-[#1E1B4B] outline-none transition placeholder:text-[#9CA3AF] focus:border-[#4338CA] focus:ring-2 focus:ring-[#4338CA]/20"
                placeholder="Search for your clinic..."
              />
            </div>
          </div>

          {loading ? (
            <div className="py-10 text-center">
              <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-4 border-[#4338CA] border-t-transparent" />
              <p className="text-[#3F3F46]">Loading clinics...</p>
            </div>
          ) : filteredTenants.length === 0 ? (
            <div className="py-10 text-center">
              <AlertCircle className="mx-auto mb-4 h-12 w-12 text-[#6B7280]" />
              <p className="font-semibold text-[#1E1B4B]">No clinics found</p>
              <p className="mt-2 text-sm text-[#3F3F46]">
                {searchTerm ? 'Try a different search term.' : 'Please contact your clinic for access.'}
              </p>
            </div>
          ) : (
            <div className="mt-6 space-y-3 max-h-96 overflow-y-auto pr-1">
              {filteredTenants.map((tenant) => (
                <button
                  key={tenant.id}
                  onClick={() => handleTenantSelect(tenant.subdomain)}
                  className="group flex w-full items-center justify-between rounded-[22px] border border-white bg-white/60 p-4 text-left transition hover:border-[#4338CA]/40 hover:bg-white"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#D1FAE5] text-[#065F46]">
                      <Building2 className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="font-semibold text-[#1E1B4B]">
                        {tenant.name || tenant.subdomain.replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())}
                      </p>
                      <p className="text-sm text-[#3F3F46]">{tenant.subdomain}</p>
                    </div>
                  </div>
                  <ArrowRight className="h-5 w-5 text-[#6B7280] transition group-hover:translate-x-1 group-hover:text-[#4338CA]" />
                </button>
              ))}
            </div>
          )}

          <div className="mt-8 border-t border-slate-200/70 pt-6 text-center text-xs text-[#3F3F46]">
            Can&apos;t find your clinic?{' '}
            <a href="mailto:support@umoya.health" className="font-semibold text-[#3730A3] transition hover:text-[#1E1B4B]">
              Contact Support
            </a>
          </div>
        </section>
      </div>
    </div>
  );
};

export default TenantSelectorPage;
