import React from 'react';
import { Link } from 'react-router-dom';
import { useTenantSlug } from '../hooks/useTenantSlug';
import { ArrowLeft, Activity, AlertCircle } from 'lucide-react';

// R-006 (withdrawn sync claim): no vendor integration exists behind this
// page — the connect/sync endpoints only stamp local flags
// (patient_fitness_integrations) and the "Synced Data" stats were hardcoded
// constants, so the previous UI presented fictional sync state as fact.
// Explicit coming-soon state that names the missing vendor integrations.
// The server-side wearable_readings store + flagging are unaffected.
const FitnessIntegrationPage: React.FC = () => {
  const tenantSlug = useTenantSlug();

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-indigo-50">
      <header className="bg-white/80 backdrop-blur-sm shadow-sm border-b border-gray-200/50 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center gap-4">
            <Link
              to={`/${tenantSlug}/dashboard`}
              className="w-10 h-10 bg-gradient-to-br from-indigo-600 to-purple-600 rounded-xl flex items-center justify-center shadow-lg hover:scale-105 transition-transform"
            >
              <ArrowLeft className="w-5 h-5 text-white" />
            </Link>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Fitness App Integration</h1>
              <p className="text-sm text-gray-600">Coming soon</p>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-lg p-6 border border-white/20 mb-6">
          <div className="flex items-start gap-3 mb-4">
            <AlertCircle className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-gray-700">
              <p className="font-semibold mb-1">Automatic fitness sync is not available yet</p>
              <p>
                Connections to Fitbit, Apple Health, Google Fit, Garmin, and
                Strava have not been built — there is no data integration
                behind this page yet, so there is nothing to connect or sync.
                Readings your care team records for you still appear in your
                health timeline.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-gray-500 text-sm">
            <Activity className="w-4 h-4" />
            <span>No apps connected. This page will light up when vendor integrations ship.</span>
          </div>
        </div>
      </main>
    </div>
  );
};

export default FitnessIntegrationPage;
