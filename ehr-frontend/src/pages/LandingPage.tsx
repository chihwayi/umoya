import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { tenantApi } from '../services/api';
import './LandingPage.css';

const LANGUAGES = ['English', 'Français', 'Português', 'Kiswahili', 'chiShona', 'isiZulu', 'isiNdebele', 'Afrikaans'];

const STATS = [
  { value: '119+', label: 'clinical modules' },
  { value: '25+', label: 'AI capabilities' },
  { value: '8', label: 'languages on mobile' },
  { value: '23', label: 'DHIS2 reporting profiles' },
];

const VISIT_STEPS = [
  {
    label: '1. Arrive',
    title: 'Check in without the queue at the desk',
    text: 'QR self check-in and digital intake, with a live place in the queue.',
    rows: [
      ['Check-in', 'QR code scanned'],
      ['Patients ahead', '3'],
      ['Estimated wait', '12 minutes'],
    ],
  },
  {
    label: '2. Consult',
    title: 'The history is ready before you ask',
    text: 'AI summarises the record, turns voice into notes and checks as you prescribe.',
    rows: [
      ['AI summary', 'Ready on opening the record'],
      ['Voice note', 'Turned into a SOAP note'],
      ['Herb-drug check', 'Major interaction flagged'],
    ],
  },
  {
    label: '3. Treat',
    title: 'Lab, pharmacy and ward move together',
    text: 'Orders, results and stock are connected.',
    rows: [
      ['Lab result', 'Critical value sent to clinician'],
      ['Medicine out of stock', 'Substitutes ranked'],
      ['Nurse task', 'Alert if overdue'],
    ],
  },
  {
    label: '4. Follow up',
    title: 'Care continues after the door',
    text: 'A plain-language summary, the next date and a way to pay from the phone.',
    rows: [
      ['Visit summary', 'Signed by clinician'],
      ['Follow-up', 'Date recommended'],
      ['Payment', 'EcoCash or OneMoney'],
    ],
  },
];

const INTELLIGENCE_CARDS = [
  { title: 'Safer prescribing', text: 'Drug, dose and herb-drug interaction checks, with drug substitution when stock runs out.' },
  { title: 'Early warning', text: 'Sepsis, mortality and daily risk scores that alert nurses to patients who need attention.' },
  { title: 'Less paperwork', text: 'Referral letters, discharge summaries, sick notes and pre-authorisations drafted for you to sign.' },
  { title: 'Nobody lost', text: 'Care gaps, adherence, follow-up scheduling and household exposure alerts for TB and HIV.' },
  { title: 'Smarter stock', text: '30-day demand forecasts, expiry risk and transfer suggestions between sites.' },
  { title: 'Made for Africa', text: 'Sickle cell triage, traditional medicine disclosures, trial matching and outbreak notification.' },
];

const AUDIENCES = [
  {
    label: 'Clinicians',
    title: 'AI that works at the bedside',
    items: [
      'Dose checks and risk flags in every encounter',
      'Specialty workflows from HIV to cardiology',
      'Real-time doctor and nurse alerts',
      'Full ward rounds from your phone, online or off',
      'Signed, patient-safe visit summaries',
      'One-click referrals, discharge summaries and sick notes',
      'Patient surveys that trigger outreach',
      'Family and household risk links',
    ],
  },
  {
    label: 'Clinics and hospitals',
    title: "One platform for care and revenue",
    items: [
      'Itemised AHFoZ claims and remittance import',
      'EcoCash and OneMoney payments in the app',
      'QR check-in and digital intake',
      'Theatre use and cancellation dashboard',
      'Solo, clinic and multi-branch plans',
      'Stock balancing across sites',
      'SMS and email notifications you control',
      'Patient portal and satisfaction surveys',
    ],
  },
  {
    label: 'NGOs and public health',
    title: 'Programme visibility at scale',
    items: [
      '23 DHIS2 aggregate profiles, both directions',
      'DATIM MER submission for PEPFAR sites',
      'HIV and PMTCT cascade analytics',
      'Maternal death surveillance and response',
      'DHIS2 data quality alerts',
      'PDF, Excel and CSV report bundles',
      'Outbreak notification and civil registration',
      'Offline mobile in 8 languages',
    ],
  },
  {
    label: 'Researchers',
    title: 'Structured, research-ready data',
    items: [
      'SNOMED CT charting from day one',
      'FHIR R4 export for cohorts',
      'LOINC lab results and RxNorm medication events',
      'De-identified research data portal',
      'Token-gated collaborator access',
      'AI model registry with fairness and drift checks',
    ],
  },
  {
    label: 'Compliance teams',
    title: 'Records you can defend',
    items: [
      'Audit log on every action',
      'Clinic-scoped login tokens',
      'Biometric lock and session auto-lock',
      'Offline patient data wiped on logout',
      'Zimbabwe CDPA 2021 control register and consent records',
      'MCAZ controlled substance registers',
    ],
  },
  {
    label: 'Health IT teams',
    title: 'Open standards and clean APIs',
    items: [
      'FHIR R4 REST API',
      'HL7 v2/v3 and C-CDA for older systems',
      'Birth and death events to civil registries',
      'Facility-to-facility referral transport',
      'Webhooks for external systems',
      'Separate database for each facility',
    ],
  },
];

const DHIS2_ROW_A = [
  'Service Delivery', 'Maternal & Newborn Health', 'HIV Monthly Return', 'Immunization', 'Pharmacy & Stock',
  'NTD Regional', 'PMTCT', 'Tuberculosis', 'Malaria', 'Non-Communicable Diseases', 'Outpatient Morbidity', 'Laboratory Services',
];
const DHIS2_ROW_B = [
  'Mental Health', 'Nutrition (SAM/MAM)', 'Intensive Care Unit', 'Healthcare-Associated Infections', 'Surgical Services',
  'Cervical Cancer Screening', 'Neonatal Care', 'Outcome Linkage & Follow-Up', 'Care Gap Closure', 'Equity Analytics', 'AI Model Performance',
];

const MODULE_FAMILIES = [
  {
    name: 'Clinical specialties', accent: 1,
    items: ['Maternity and newborn', 'Diabetes and chronic care', 'HIV', 'Cancer and oncology', 'Cardiology and CathLab', 'Sickle cell', 'Epilepsy and NCD', 'Ophthalmology', 'ENT', 'Orthopaedics', 'Rheumatology', 'Gastroenterology', 'Endocrinology', 'Physiotherapy and rehab', 'Occupational medicine', 'ICU and NICU'],
  },
  {
    name: 'Hospital and patient services', accent: 2,
    items: ['Emergency department', 'Theatre', 'Lab and radiology', 'Pharmacy and MAR', 'Blood bank and transfusion', 'Infection control', 'Telemedicine and video', 'Patient app and portal', 'Queue tracking', 'Digital consent', 'Satisfaction surveys'],
  },
  {
    name: 'Stock and supply', accent: 3,
    items: ['Central storeroom', 'First expiry, first out', 'Demand forecasting', 'Anomaly detection', 'Procurement automation', 'Emergency kit tracking', 'ARV stock and patient load'],
  },
  {
    name: 'Billing and administration', accent: 4,
    items: ['AHFoZ tariff claims', 'X12 837P/835', 'Medical aid eligibility', 'NHIF and CBHI', 'Mobile money', 'Subscription plans', 'Notifications', 'MCAZ registers'],
  },
  {
    name: 'Public health and research', accent: 5,
    items: ['Population health', 'Vaccination and prevention', 'DHIS2', 'DATIM MER', 'Maternal death surveillance', 'SORMAS and IHR outbreaks', 'Civil registration', 'Trial matching', 'De-identified research exports'],
  },
];

function Marquee({ items, reverse = false, accentClass = '' }: { items: string[]; reverse?: boolean; accentClass?: string }) {
  const doubled = [...items, ...items];
  return (
    <div className="marquee">
      <div className={`track${reverse ? ' rev' : ''}`}>
        {doubled.map((item, i) => (
          <span key={`${item}-${i}`} className={`pill glass ${accentClass}`}>{item}</span>
        ))}
      </div>
    </div>
  );
}

export default function LandingPage() {
  const navigate = useNavigate();
  const [activeAudience, setActiveAudience] = useState(0);
  const [activeStep, setActiveStep] = useState(0);
  const autoplayRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const prefersReducedMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return undefined;
    autoplayRef.current = setInterval(() => {
      setActiveStep((prev) => (prev + 1) % VISIT_STEPS.length);
    }, 4500);
    return () => {
      if (autoplayRef.current) clearInterval(autoplayRef.current);
    };
  }, []);

  const handleStepClick = (index: number) => {
    if (autoplayRef.current) clearInterval(autoplayRef.current);
    setActiveStep(index);
  };

  const [form, setForm] = useState({ fullName: '', clinicName: '', workEmail: '', phone: '', interestSummary: '' });
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
  const [error, setError] = useState('');

  const handleChange = (field: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.interestSummary.trim().length < 20) {
      setStatus('error');
      setError('Tell us a bit more about what you want to test (20 characters or more).');
      return;
    }
    setStatus('submitting');
    setError('');
    try {
      await tenantApi.submitDemoAccessRequest({
        fullName: form.fullName,
        clinicName: form.clinicName,
        workEmail: form.workEmail,
        phone: form.phone,
        interestSummary: form.interestSummary,
        interestAreas: [form.interestSummary.slice(0, 160)],
      });
      setStatus('success');
    } catch (err) {
      setStatus('error');
      setError('We could not send your request. Please try again in a moment.');
    }
  };

  return (
    <div className="landing" id="top">
      <div className="landing-inner">
        <div aria-hidden="true" className="blob landing-blob-1" />
        <div aria-hidden="true" className="blob landing-blob-2" />
        <div aria-hidden="true" className="blob landing-blob-3" />
        <div aria-hidden="true" className="blob landing-blob-4" />
        <div aria-hidden="true" className="blob landing-blob-5" />
        <div aria-hidden="true" className="blob landing-blob-6" />
        <div aria-hidden="true" className="blob landing-blob-7" />

        <header className="glass landing-header">
          <a href="#top" className="landing-logo">
            <picture>
              <source srcSet="/umoya-logo-light.webp" type="image/webp" />
              <img src="/umoya-logo-light.png" alt="Umoya" />
            </picture>
          </a>
          <nav className="landing-nav">
            <a className="landing-nav-link" href="#visit">How it works</a>
            <a className="landing-nav-link" href="#you">Who it's for</a>
            <a className="landing-nav-link" href="#modules">Modules</a>
            <a className="landing-nav-link" href="#" onClick={(e) => { e.preventDefault(); navigate('/tenants'); }}>Clinic login</a>
            <a className="landing-nav-cta" href="#access">Request access</a>
          </nav>
        </header>

        <section className="landing-hero">
          <div className="fade landing-hero-copy">
            <p className="glass landing-pill">Breath · Intelligence · Continuity of care</p>
            <h1 className="landing-h1">Every breath.<br />Every patient.<br /><span className="grad">Every facility.</span></h1>
            <p className="landing-hero-lede">The AI-first clinical system built for Africa. It flags the herb that clashes with the warfarin, keeps the ward round going when the network drops, and fills your DHIS2 report from the same record.</p>
            <div className="landing-hero-actions">
              <a className="landing-btn-primary" href="#access">Request guided test access</a>
              <a href="#visit" className="glass landing-btn-ghost">Watch a patient visit</a>
            </div>
          </div>
          <div className="landing-hero-art">
            <p className="landing-sample-label">Illustration with sample alerts</p>
            <div className="glass float landing-alert-card landing-alert-card-1">
              <p className="landing-alert-label landing-alert-label-1">Major interaction</p>
              <p className="landing-alert-strong">Umhlonyane + Warfarin</p>
              <p>Flagged during the ward round</p>
            </div>
            <div className="glass float landing-alert-card landing-alert-card-2">
              <p className="landing-alert-label landing-alert-label-2">Sepsis risk raised</p>
              <p>Review SIRS criteria now</p>
            </div>
            <div className="glass float landing-alert-card landing-alert-card-3">
              <p className="landing-alert-label landing-alert-label-3">Discharge summary drafted</p>
              <p>Waiting for clinician sign-off</p>
            </div>
          </div>
        </section>

        <div className="landing-lang-strip">
          <Marquee items={LANGUAGES} />
        </div>

        <section className="landing-stats">
          {STATS.map((stat) => (
            <div key={stat.label} className="glass lift landing-stat-card">
              <h3 className="grad">{stat.value}</h3>
              <p>{stat.label}</p>
            </div>
          ))}
        </section>

        <section className="landing-visit" id="visit">
          <h2 className="landing-h2">Follow one patient through Umoya</h2>
          <div className="landing-visit-body">
            <div className="landing-visit-steps">
              {VISIT_STEPS.map((step, i) => (
                <button
                  key={step.label}
                  type="button"
                  className={`step${activeStep === i ? ' is-active' : ''}`}
                  aria-pressed={activeStep === i}
                  onClick={() => handleStepClick(i)}
                >
                  {step.label}
                </button>
              ))}
            </div>
            <div className="glass landing-visit-panel">
              <p className="landing-sample-label">Illustration with sample data</p>
              <h3>{VISIT_STEPS[activeStep].title}</h3>
              <p>{VISIT_STEPS[activeStep].text}</p>
              <div className="landing-visit-rows">
                {VISIT_STEPS[activeStep].rows.map(([key, value]) => (
                  <div key={key} className="fade landing-visit-row">
                    <span className="landing-visit-row-key">{key}</span>
                    <span className="landing-visit-row-val">{value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section>
          <div className="landing-section-inner">
            <div className="landing-section-head">
              <h2 className="landing-h2-sm">Intelligence at the point of care</h2>
              <p>Alerts reach the right person while there is still time to act.</p>
            </div>
            <div className="landing-intel-grid">
              {INTELLIGENCE_CARDS.map((card) => (
                <div key={card.title} className="glass lift landing-intel-card">
                  <h3>{card.title}</h3>
                  <p>{card.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="landing-audience" id="you">
          <h2 className="landing-h2-sm">Who it's for</h2>
          <div className="landing-audience-tabs">
            {AUDIENCES.map((audience, i) => (
              <button
                key={audience.label}
                type="button"
                className={`tab${activeAudience === i ? ' is-active' : ''}`}
                aria-pressed={activeAudience === i}
                onClick={() => setActiveAudience(i)}
              >
                {audience.label}
              </button>
            ))}
          </div>
          <div className="glass landing-audience-panel">
            <h3>{AUDIENCES[activeAudience].title}</h3>
            <ul className="landing-audience-list">
              {AUDIENCES[activeAudience].items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </section>

        <section className="landing-offline-wrap">
          <div className="landing-offline">
            <div className="landing-offline-copy">
              <h2>Works where the signal doesn't</h2>
              <p>The Android app keeps ward rounds going on 2G, 3G or no connection, then syncs. Allergy and medication conflicts wait for your review. Available in English, French, Portuguese, Swahili, Shona, Zulu, Ndebele and Afrikaans.</p>
            </div>
            <a className="landing-offline-cta" href="https://dl.umoyahealth.co.zw/umoya-clinical.apk">Download the app</a>
          </div>
        </section>

        <section className="landing-dhis2">
          <div className="landing-section-head">
            <h2 className="landing-h2-sm">DHIS2 reporting without retyping</h2>
            <p>National reporting comes straight from the clinical record.</p>
          </div>
          <div className="landing-dhis2-pillars">
            <div>
              <h3>Push</h3>
              <p>23 aggregate profiles filled from live data, with validation, retries and an audit log.</p>
            </div>
            <div>
              <h3>Track</h3>
              <p>Patient-level encounter, lab and vital sign events sent to DHIS2 Tracker.</p>
            </div>
            <div>
              <h3>Compare</h3>
              <p>District and national benchmarks pulled back onto the doctor's dashboard.</p>
            </div>
          </div>
          <div className="landing-dhis2-rows">
            <Marquee items={DHIS2_ROW_A} accentClass="pill-a" />
            <Marquee items={DHIS2_ROW_B} reverse accentClass="pill-b" />
          </div>
        </section>

        <section className="landing-modules" id="modules">
          <div className="landing-modules-inner landing-section-head">
            <h2 className="landing-h2">119+ modules. <span className="grad">Five families.</span></h2>
            <p>Hover over a row to pause it.</p>
          </div>
          {MODULE_FAMILIES.map((family, i) => (
            <div key={family.name} className="landing-modules-inner">
              <div className={`landing-family landing-family-${family.accent}`}>
                <h3>{family.name}</h3>
                <Marquee items={family.items} reverse={i % 2 === 1} />
              </div>
            </div>
          ))}
          <p className="landing-standards-line">
            <strong>Built on open standards:</strong> FHIR R4, SNOMED CT, ICD-10, LOINC, RxNorm, HL7 v2/v3, C-CDA, DICOM, DHIS2. HIPAA-aware audit logging and Zimbabwe CDPA controls.
          </p>
        </section>

        <section id="access" className="glass landing-access">
          <div className="landing-access-copy">
            <h2 className="landing-h2-sm">Try Umoya with your own workflow</h2>
            <p>Tell us your specialty and what you want to test. Someone who understands clinical work reviews your request and sets up a test environment for your facility.</p>
          </div>
          <form className="landing-access-form" onSubmit={handleSubmit}>
            <label className="landing-field">
              Full name
              <input
                type="text"
                placeholder="Dr. Amara Nkosi"
                value={form.fullName}
                onChange={handleChange('fullName')}
                required
              />
            </label>
            <label className="landing-field">
              Clinic or hospital
              <input
                type="text"
                placeholder="Nairobi Regional Health Centre"
                value={form.clinicName}
                onChange={handleChange('clinicName')}
                required
              />
            </label>
            <label className="landing-field">
              Work email
              <input
                type="email"
                placeholder="doctor@clinic.umoya.health"
                value={form.workEmail}
                onChange={handleChange('workEmail')}
                required
              />
            </label>
            <label className="landing-field">
              Phone
              <input
                type="tel"
                placeholder="+27 / +254 / +260 ..."
                value={form.phone}
                onChange={handleChange('phone')}
                required
              />
            </label>
            <label className="landing-field-wide">
              What would you like to test?
              <textarea
                rows={4}
                placeholder="Tell us what you want to test — specialty, workflow, or pain point"
                value={form.interestSummary}
                onChange={handleChange('interestSummary')}
                required
              />
            </label>
            {status === 'error' && <p className="landing-form-note is-error">{error}</p>}
            {status === 'success' && <p className="landing-form-note is-success">Request received. Someone from our team will reach out shortly.</p>}
            <button className="landing-submit" type="submit" disabled={status === 'submitting'}>
              {status === 'submitting' ? 'Sending…' : 'Request test access'}
            </button>
          </form>
        </section>

        <footer className="landing-footer">
          <div className="landing-footer-inner">
            <picture>
              <source srcSet="/umoya-logo-dark.webp" type="image/webp" />
              <img className="landing-logo-foot" src="/umoya-logo-dark.png" alt="Umoya" />
            </picture>
            <span>© 2026 Umoya Health. Breath · Intelligence · Continuity of care.</span>
            <span>Harare · Johannesburg · Nairobi · Lusaka · Maputo and beyond</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
