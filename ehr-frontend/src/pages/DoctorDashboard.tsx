import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useUrlTab } from '../hooks/useUrlTab';
import {
  Calendar, Clock, User, Stethoscope, CheckCircle, AlertCircle, AlertTriangle,
  Play, FileText, Pill, TestTube,
  Search, RefreshCw, Eye,
  Activity, Heart, HeartPulse, Thermometer, Droplets, Weight, XCircle,
  LogOut, Menu, X, BarChart3, Users, ChevronDown, ChevronUp,
  Camera, TrendingUp, Baby, FlaskConical, Target, Send, Mail, Shield, Syringe, Route,
  Bed, Home, Droplet, DollarSign, Brain, BookOpen, LayoutDashboard, Package,
  Mic
} from 'lucide-react';
import { useNotification } from '../components/GlobalNotification';
import { ehrApi, cdssApi, tenantApi, liteApi } from '../services/api';
import LiteModeToggle from '../components/LiteModeToggle';
import { formatDateForAPI, getTodayFormatted } from '../utils/dateUtils';
import DatePicker from '../components/DatePicker';
import PatientQueue from '../components/PatientQueue';
import DoctorScheduleView from '../components/DoctorScheduleView';
import RealtimeStatusIndicator from '../components/RealtimeStatusIndicator';
import useRealtimeUpdates from '../hooks/useRealtimeUpdates';
import ModalPortal from '../components/ModalPortal';
import AppointmentNotes from '../components/AppointmentNotes';
import ProblemListModal from '../components/ProblemListModal';
import AllergiesModal from '../components/AllergiesModal';
import ChartSidebar from '../components/ChartSidebar';
import ClinicalNotesModal from '../components/ClinicalNotesModal';
import PrescriptionsModal from '../components/PrescriptionsModal';
import LabOrdersModal from '../components/LabOrdersModal';
import LabResultsViewer from '../components/LabResultsViewer';
import { chartApi } from '../services/api';
import ClinicalAlerts from '../components/ClinicalAlerts';
import { VitalsData } from '../utils/vitalsAlerts';
import { UniversalSmartFormsPanel } from '../components/WHOSmartForms';
// Tier 1 Components
import ConsentLibrary from '../components/ConsentLibrary';
import ImmunizationHistory from '../components/ImmunizationHistory';
import PathwayManagement from '../components/PathwayManagement';
import CriticalResultAlertPanel from '../components/CriticalResultAlertPanel';
import { ProactiveAlertBell } from '../components/ProactiveAlertBell';
import ProAlerts from '../components/ProAlerts';
import PatientProViewer from '../components/PatientProViewer';
import QuestionnaireLibrary from '../components/QuestionnaireLibrary';
import PatientProSchedules from '../components/PatientProSchedules';
import WorkflowList from '../components/WorkflowList';
import CarePlanTemplates from '../components/CarePlanTemplates';
import CarePlanViewer from '../components/CarePlanViewer';
import CarePlanBuilder from '../components/CarePlanBuilder';
import CarePlanList from '../components/CarePlanList';
import ReferralList from '../components/ReferralList';
import ReferralForm from '../components/ReferralForm';
import ReferralTemplates from '../components/ReferralTemplates';
import DocumentList from '../components/DocumentList';
import { Inbox } from '../components/Inbox';
import { MessageComposer } from '../components/MessageComposer';
import EnhancedLabOrderModal from '../components/EnhancedLabOrderModal';
import ImagingOrderModal from '../components/ImagingOrderModal';
import AdvancedResultComparison from '../components/AdvancedResultComparison';
import DoctorImagingResultsPanel from '../components/DoctorImagingResultsPanel';
import ImagingStudyViewerModal from '../components/ImagingStudyViewerModal';
import DoctorAvailabilityManager from '../components/DoctorAvailabilityManager';
import SnomedConceptPicker, { SnomedConcept } from '../components/SnomedConceptPicker';
import VoiceConsultationPanel from '../components/VoiceConsultation/VoiceConsultationPanel';
import NurseCrossModuleEscalations, { NurseCrossModuleFeedItem } from '../components/NurseCrossModuleEscalations';
import DoctorSyncMetrics from '../components/DoctorSyncMetrics';
import PostVisitEscalationQueue from '../components/PostVisitEscalationQueue';
import PreChartPanel from '../components/PreChartPanel';
import AmbientBar from '../components/ambient/AmbientBar';
import { OrderIntelligencePanel } from '../components/OrderIntelligencePanel';
import { RiskTierBadge } from '../components/RiskTierBadge';
import SmartInbox from '../components/inbox/SmartInbox';
import { GuidelineSearchPanel } from '../components/GuidelineSearchPanel';
import DoctorPatientsList from './DoctorPatientsList';
import DoctorAppointmentManagement from './DoctorAppointmentManagement';
import DoctorTreatmentHistory from './DoctorTreatmentHistory';
import DoctorPatientDetail from './DoctorPatientDetail';
import DoctorTreatmentHistoryDetail from './DoctorTreatmentHistoryDetail';
import BedManagementDashboard from './BedManagementDashboard';
import EDDashboard from './EDDashboard';
import ORDashboard from './ORDashboard';
import PACUDashboard from './PACUDashboard';
import MARDashboard from './MARDashboard';
import BloodBankDashboard from './BloodBankDashboard';
import SepsisDashboard from './SepsisDashboard';
import InfectionControlDashboard from './InfectionControlDashboard';
import RevenueCycleDashboard from './RevenueCycleDashboard';
import CdiDashboard from './CdiDashboard';
import PopulationHealthDashboard from './PopulationHealthDashboard';
import HIVDoctorDashboard from './HIVDoctorDashboard';
import MaternityDoctorDashboard from './MaternityDoctorDashboard';
import OncologyDashboard from './OncologyDashboard';
import CardiologyDashboard from './CardiologyDashboard';
import OphthalmologyDashboard from './OphthalmologyDashboard';
import OrthopaedicsDashboard from '../components/OrthopaedicsDashboard';
import EntDashboard from '../components/EntDashboard';
import GastroenterologyDashboard from '../components/GastroenterologyDashboard';
import RheumatologyDashboard from '../components/RheumatologyDashboard';
import HaematologyDashboard from '../components/HaematologyDashboard';
import UrologyDashboard from '../components/UrologyDashboard';
import PhysiotherapyDashboard from '../components/PhysiotherapyDashboard';
import EndocrinologyDashboard from '../components/EndocrinologyDashboard';
import NcdComorbiditydashboard from '../components/NcdComorbiditydashboard';
import { noNativeButtonBackground } from '../hooks/useNoNativeButtonBackground';
import {
  cacheTenantBranding,
  formatTenantDisplayName,
  getBrandInitials,
  readCachedTenantBranding,
} from '../utils/tenantBranding';
import {
  getBillingToneClasses,
  isTenantRouteAvailable,
  notifyTenantSubscriptionStatus,
} from '../utils/tenantSubscription';

interface Appointment {
  id: string;
  patient: {
    id: string;
    firstName: string;
    lastName: string;
    patientNumber: string;
    dateOfBirth: string;
    phone: string;
    email: string;
  };
  doctor: {
    id: string;
    firstName: string;
    lastName: string;
  };
  appointmentDate: string;
  durationMinutes: number;
  appointmentType: string;
  status: string;
  reason: string;
  notes: string;
  checkInTime?: string;
  actualStartTime?: string;
  actualEndTime?: string;
  paymentStatus?: string;
  financeTransactionId?: string | null;
  feeAmount?: number | null;
}

interface PatientVitals {
  id: string;
  patientId: string;
  bloodPressure: string;
  heartRate: number;
  temperature: number;
  weight: number;
  height: number;
  oxygenSaturation: number;
  respiratoryRate?: number;
  painLevel?: number;
  bloodGlucose?: number;
  recordedAt: string;
  recordedBy: string;
  recordedByUser?: {
    firstName?: string;
    lastName?: string;
  };
  recordedByName?: string;
  recorded_by_name?: string;
}

interface DoctorOutcomeAnalyticsSnapshot {
  generatedAt?: string;
  window?: {
    days?: number;
    since?: string;
    until?: string;
  };
  doctorQueue?: {
    totalItems?: number;
    pendingItems?: number;
    acknowledgedItems?: number;
    completedItems?: number;
    completionRatePercent?: number;
    pendingOlderThan24h?: number;
    byModule?: Record<string, number>;
    moduleDrilldown?: Array<{
      module: string;
      totalItems: number;
      pendingItems: number;
      acknowledgedItems: number;
      completedItems: number;
      completionRatePercent: number;
      executedActionsTotal: number;
    }>;
  };
  accountsSync?: {
    totalItems?: number;
    pendingItems?: number;
    byStatus?: Record<string, number>;
    byModule?: Record<string, number>;
  };
  recommendationExecution?: {
    executedActionsTotal?: number;
    reusedOrIdempotentTotal?: number;
    executedByAction?: Record<string, number>;
    executedByModule?: Record<string, number>;
    topActions?: Array<{ actionId: string; count: number }>;
  };
  cdssAdoption?: {
    queueItemsWithExecutions?: number;
    executionCoveragePercent?: number;
    actionsPerQueueItemPercent?: number;
    overrideActionsTotal?: number;
    averageTimeToExecutionHours?: number;
  };
}

const ACCOUNTS_SYNC_MODULES = new Set(['accounts', 'billing', 'claims', 'revenue_cycle']);
const SPECIALTY_SYNC_MODULES = new Set([
  'cardiology',
  'ophthalmology',
  'ed',
  'sepsis',
  'blood_bank',
  'telemedicine',
  'lab',
  'pharmacy',
]);

type PatientVitalsWithUser = PatientVitals & {
  recordedByUser?: {
    firstName?: string;
    lastName?: string;
  };
};

const DoctorDashboard: React.FC = () => {
  const { tenantSlug } = useParams<{ tenantSlug: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { showError, showSuccess, showWarning } = useNotification();
  
  // State
  const [tenantInfo, setTenantInfo] = useState<any>(() => {
    const cachedBranding = readCachedTenantBranding(tenantSlug);
    return cachedBranding ? { clinicName: cachedBranding.clinicName, logoUrl: cachedBranding.logoUrl } : null;
  });
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [selectedDate, setSelectedDate] = useState(getTodayFormatted());
  const [, setLoading] = useState(true);
  const [currentAppointment, setCurrentAppointment] = useState<Appointment | null>(null);
  const [patientVitals] = useState<PatientVitals | null>(null);
  const [showVitalsModal, setShowVitalsModal] = useState(false);
  const [showComprehensiveNotes, setShowComprehensiveNotes] = useState(false);
  const [showReferralModal, setShowReferralModal] = useState(false);
  const [referralReason, setReferralReason] = useState('');
  const [referralSnomed, setReferralSnomed] = useState<SnomedConcept | null>(null);
  const [referralInstructions, setReferralInstructions] = useState('');
  const [currentReferralAppointment, setCurrentReferralAppointment] = useState<Appointment | null>(null);
  const [vitalsForm, setVitalsForm] = useState({
    bloodPressure: '',
    heartRate: '',
    temperature: '',
    weight: '',
    height: '',
    oxygenSaturation: ''
  });
  const [vitalsData, setVitalsData] = useState<Record<string, PatientVitals[]>>({});
  const [authorizedOrders, setAuthorizedOrders] = useState<any[]>([]);
  const [problems, setProblems] = useState<any[]>([]);
  const [allergies, setAllergies] = useState<any[]>([]);

  const [showCarePlanModal, setShowCarePlanModal] = useState(false);
  const [carePlan, setCarePlan] = useState({ goals: '', tasks: '', dueDate: '' });
  const [showReferralListModal, setShowReferralListModal] = useState(false);
  const [showReferralFormModal, setShowReferralFormModal] = useState(false);
  const [showReferralTemplatesModal, setShowReferralTemplatesModal] = useState(false);
  const [showDocumentListModal, setShowDocumentListModal] = useState(false);
  const [showInboxModal, setShowInboxModal] = useState(false);
  const [showMessageComposerModal, setShowMessageComposerModal] = useState(false);
  const [unreadMessageCount, setUnreadMessageCount] = useState(0);
  const [patientRiskAssessment, setPatientRiskAssessment] = useState<any>(null);
  const [loadingRiskAssessment, setLoadingRiskAssessment] = useState(false);
  const [showGuidelineSearch, setShowGuidelineSearch] = useState(false);
  const [showProblemsModal, setShowProblemsModal] = useState(false);
  const [showAllergiesModal, setShowAllergiesModal] = useState(false);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    riskDetails: false,
    trends: false,
    patterns: false,
    recommendations: false
  });
  const [showClinicalNotesModal, setShowClinicalNotesModal] = useState(false);
  const [showVoiceConsultationModal, setShowVoiceConsultationModal] = useState(false);
  const [showPrescriptionsModal, setShowPrescriptionsModal] = useState(false);
  const [showLabOrdersModal, setShowLabOrdersModal] = useState(false);
  const [showLabResultsModal, setShowLabResultsModal] = useState(false);
  const [showEnhancedLabOrderModal, setShowEnhancedLabOrderModal] = useState(false);
  const [showImagingOrderModal, setShowImagingOrderModal] = useState(false);
  const [showResultComparisonModal, setShowResultComparisonModal] = useState(false);
  const [showAvailabilityManager, setShowAvailabilityManager] = useState(false);
  const [showProViewerModal, setShowProViewerModal] = useState(false);
  const [showQuestionnaireLibrary, setShowQuestionnaireLibrary] = useState(false);
  const [showWorkflowList, setShowWorkflowList] = useState(false);
  const [showCarePlanList, setShowCarePlanList] = useState(false);
  const [showSmartFormsPanel, setShowSmartFormsPanel] = useState(false);
  const [showCarePlanTemplates, setShowCarePlanTemplates] = useState(false);
  const [showCarePlanViewer, setShowCarePlanViewer] = useState(false);
  const [showCarePlanBuilder, setShowCarePlanBuilder] = useState(false);
  const [selectedCarePlanId, setSelectedCarePlanId] = useState<string | null>(null);
  const [carePlanPatientId, setCarePlanPatientId] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<any>(null);
  // Tier 1 Feature States
  const [showConsentLibraryModal, setShowConsentLibraryModal] = useState(false);
  const [showImmunizationsModal, setShowImmunizationsModal] = useState(false);
  const [showPathwaysModal, setShowPathwaysModal] = useState(false);
  // Questionnaires States
  const [showProScheduleModal, setShowProScheduleModal] = useState(false);
  const [selectedPatientIdForPro, setSelectedPatientIdForPro] = useState<string | null>(null);
  // My Patients (Admitted Patients) States
  const [admittedPatients, setAdmittedPatients] = useState<any[]>([]);
  const [loadingAdmitted, setLoadingAdmitted] = useState(false);
  const appointmentAwaitingPayment = currentAppointment?.paymentStatus === 'awaiting_payment';
  const appointmentFinanceReference = currentAppointment?.financeTransactionId || null;
  const appointmentFee =
    currentAppointment?.feeAmount !== undefined && currentAppointment?.feeAmount !== null
      ? Number(currentAppointment.feeAmount)
      : null;

  const notifyAppointmentPaymentBlocked = (context: string) => {
    if (!currentAppointment) return;
    const financeDetails = [
      appointmentFinanceReference ? `Finance reference: ${appointmentFinanceReference}` : null,
      appointmentFee && !Number.isNaN(appointmentFee) ? `Fee amount: $${appointmentFee.toFixed(2)}` : null,
    ]
      .filter(Boolean)
      .join(' • ');
    showError(
      'Awaiting payment',
      `${context}. Accounts must clear payment before continuing.${
        financeDetails ? ` ${financeDetails}` : ''
      }`,
    );
  };


  const openClinicalNotesModal = () => {
    if (!currentAppointment) return;
    if (appointmentAwaitingPayment) {
      notifyAppointmentPaymentBlocked('Clinical notes are locked until payment clears');
      return;
    }
    setShowClinicalNotesModal(true);
  };

  const openPrescriptionsModal = () => {
    if (!currentAppointment) return;
    if (appointmentAwaitingPayment) {
      notifyAppointmentPaymentBlocked('Prescriptions are locked until payment clears');
      return;
    }
    setShowPrescriptionsModal(true);
  };

  const openCarePlansModal = () => {
    if (!currentAppointment?.patient?.id) return;
    if (appointmentAwaitingPayment) {
      notifyAppointmentPaymentBlocked('Care plans are locked until payment clears');
      return;
    }
    setCarePlanPatientId(currentAppointment.patient.id);
    setShowCarePlanList(true);
  };

  const openEnhancedLabOrderModal = () => {
    if (!currentAppointment) return;
    if (appointmentAwaitingPayment) {
      notifyAppointmentPaymentBlocked('Lab orders are locked until payment clears');
      return;
    }
    setShowEnhancedLabOrderModal(true);
  };

  const openImagingOrderModal = () => {
    if (!currentAppointment) return;
    if (appointmentAwaitingPayment) {
      notifyAppointmentPaymentBlocked('Imaging orders are locked until payment clears');
      return;
    }
    setShowImagingOrderModal(true);
  };

  const openResultComparisonModal = () => {
    if (!currentAppointment) return;
    if (appointmentAwaitingPayment) {
      notifyAppointmentPaymentBlocked('Result trends are locked until payment clears');
      return;
    }
    setShowResultComparisonModal(true);
  };

  const openVitalsModal = () => {
    if (!currentAppointment) return;
    if (appointmentAwaitingPayment) {
      notifyAppointmentPaymentBlocked('Vital capture is locked until payment clears');
      return;
    }
    setShowVitalsModal(true);
  };

  const openProblemsModal = () => {
    if (!currentAppointment) return;
    if (appointmentAwaitingPayment) {
      notifyAppointmentPaymentBlocked('Problem list edits are locked until payment clears');
      return;
    }
    setShowProblemsModal(true);
  };

  const openAllergiesModal = () => {
    if (!currentAppointment) return;
    if (appointmentAwaitingPayment) {
      notifyAppointmentPaymentBlocked('Allergy updates are locked until payment clears');
      return;
    }
    setShowAllergiesModal(true);
  };

  const openReferralModal = () => {
    if (!currentAppointment) return;
    if (appointmentAwaitingPayment) {
      notifyAppointmentPaymentBlocked('Return to nurse is locked until payment clears');
      return;
    }
    setCurrentReferralAppointment(currentAppointment);
    setShowReferralModal(true);
  };

  const specialistModules = useMemo(() => {
    const tenantPath = (path: string) => (tenantSlug ? `/ehr/${tenantSlug}${path}` : '#');
    return [
      {
        title: 'Emergency Department',
        description: 'Real-time ED tracking board, ESI triage levels, wait times, and critical patient monitoring.',
        gradient: 'from-red-600 via-orange-600 to-red-700',
        border: 'border-red-500',
        icon: AlertCircle,
        chips: ['ED Tracking Board', 'ESI Triage', 'Wait Times', 'Metrics Dashboard'],
        buttonLabel: 'Open ED Dashboard',
        buttonTextColor: 'text-red-700',
        buttonHover: 'hover:bg-red-50',
        route: tenantPath('/doctor/emergency'),
        requiresPaymentClearance: false,
        paymentLockedMessage: '',
      },
      {
        title: 'Bed Management & ADT',
        description: 'Hospital-wide bed status, real-time occupancy, patient admissions, discharges, and transfers.',
        gradient: 'from-blue-600 via-cyan-600 to-blue-700',
        border: 'border-blue-500',
        icon: Activity,
        chips: ['46 Beds', '5 Wards', 'Real-time Status', 'ADT Workflow'],
        buttonLabel: 'Open Bed Management',
        buttonTextColor: 'text-blue-700',
        buttonHover: 'hover:bg-blue-50',
        route: tenantPath('/doctor/bed-management'),
        requiresPaymentClearance: false,
        paymentLockedMessage: '',
      },
      {
        title: 'Operating Room Management',
        description: 'OR scheduling, surgical case coordination, implant tracking & FDA UDI compliance.',
        gradient: 'from-indigo-600 via-purple-600 to-indigo-700',
        border: 'border-indigo-500',
        icon: Activity,
        chips: ['OR Schedule', 'Surgical Cases', 'Implants', 'Turnover Log'],
        buttonLabel: 'Open OR Dashboard',
        buttonTextColor: 'text-indigo-700',
        buttonHover: 'hover:bg-indigo-50',
        route: tenantPath('/doctor/operating-room'),
        requiresPaymentClearance: false,
        paymentLockedMessage: '',
      },
      {
        title: 'PACU Recovery Unit',
        description: 'Post-anesthesia care unit with Aldrete scoring, vitals monitoring & discharge readiness.',
        gradient: 'from-purple-600 via-violet-600 to-purple-700',
        border: 'border-purple-500',
        icon: Bed,
        chips: ['Aldrete Score', 'Recovery Beds', 'Vitals Track', 'Discharge Ready'],
        buttonLabel: 'Open PACU Dashboard',
        buttonTextColor: 'text-purple-700',
        buttonHover: 'hover:bg-purple-50',
        route: tenantPath('/doctor/pacu'),
        requiresPaymentClearance: false,
        paymentLockedMessage: '',
      },
      {
        title: 'MAR (BCMA)',
        description: 'Barcode medication administration, 5 Rights verification & medication safety tracking.',
        gradient: 'from-cyan-600 via-blue-600 to-cyan-700',
        border: 'border-cyan-500',
        icon: Activity,
        chips: ['5 Rights Check', 'Barcode Scan', 'Med Safety', 'Audit Trail'],
        buttonLabel: 'Open MAR Dashboard',
        buttonTextColor: 'text-cyan-700',
        buttonHover: 'hover:bg-cyan-50',
        route: tenantPath('/doctor/mar'),
        requiresPaymentClearance: false,
        paymentLockedMessage: '',
      },
      {
        title: 'Blood Bank Management',
        description: 'Blood inventory, type & screen, crossmatch orders & transfusion administration.',
        gradient: 'from-red-600 via-rose-600 to-red-700',
        border: 'border-red-500',
        icon: Droplet,
        chips: ['Inventory', 'Crossmatch', 'Transfusions', 'Reactions'],
        buttonLabel: 'Open Blood Bank',
        buttonTextColor: 'text-red-700',
        buttonHover: 'hover:bg-red-50',
        route: tenantPath('/doctor/blood-bank'),
        requiresPaymentClearance: false,
        paymentLockedMessage: '',
      },
      {
        title: 'Sepsis Management',
        description: 'SEP-1 bundle tracking, qSOFA & SIRS screening for early sepsis detection & compliance.',
        gradient: 'from-orange-600 via-red-600 to-orange-700',
        border: 'border-orange-500',
        icon: AlertTriangle,
        chips: ['SEP-1 Bundle', 'qSOFA Score', 'SIRS Criteria', '3hr/6hr Compliance'],
        buttonLabel: 'Open Sepsis Dashboard',
        buttonTextColor: 'text-orange-700',
        buttonHover: 'hover:bg-orange-50',
        route: tenantPath('/doctor/sepsis'),
        requiresPaymentClearance: false,
        paymentLockedMessage: '',
      },
      {
        title: 'Infection Control',
        description: 'HAI surveillance, isolation precautions, antimicrobial stewardship & outbreak detection.',
        gradient: 'from-green-600 via-emerald-600 to-green-700',
        border: 'border-green-500',
        icon: Shield,
        chips: ['HAI Tracking', 'Isolation', 'Stewardship', 'Outbreaks'],
        buttonLabel: 'Open Infection Control',
        buttonTextColor: 'text-green-700',
        buttonHover: 'hover:bg-green-50',
        route: tenantPath('/doctor/infection-control'),
        requiresPaymentClearance: false,
        paymentLockedMessage: '',
      },
      {
        title: 'Revenue Cycle & Billing',
        description: 'Charge capture, DRG assignment, missed charges detection & revenue optimization.',
        gradient: 'from-emerald-600 via-teal-600 to-emerald-700',
        border: 'border-emerald-500',
        icon: DollarSign,
        chips: ['Charge Capture', 'DRG Codes', 'Billing', 'Revenue Optimization'],
        buttonLabel: 'Open Revenue Dashboard',
        buttonTextColor: 'text-emerald-700',
        buttonHover: 'hover:bg-emerald-50',
        route: tenantPath('/doctor/revenue-cycle'),
        requiresPaymentClearance: false,
        paymentLockedMessage: '',
      },
      {
        title: 'CDI Program',
        description: 'Clinical documentation improvement, physician queries, DRG impact & documentation quality.',
        gradient: 'from-blue-600 via-indigo-600 to-blue-700',
        border: 'border-blue-500',
        icon: FileText,
        chips: ['Physician Queries', 'DRG Impact', 'Documentation', 'Quality Score'],
        buttonLabel: 'Open CDI Dashboard',
        buttonTextColor: 'text-blue-700',
        buttonHover: 'hover:bg-blue-50',
        route: tenantPath('/doctor/cdi'),
        requiresPaymentClearance: false,
        paymentLockedMessage: '',
      },
      {
        title: 'Population Health',
        description: 'Chronic disease registry, preventive care reminders, and recall lists.',
        gradient: 'from-teal-600 via-cyan-600 to-teal-700',
        border: 'border-teal-500',
        icon: Users,
        chips: ['Registry', 'Preventive Care', 'Recall Lists', 'Screenings'],
        buttonLabel: 'Open Population Health',
        buttonTextColor: 'text-teal-700',
        buttonHover: 'hover:bg-teal-50',
        route: tenantPath('/doctor/population-health'),
        requiresPaymentClearance: false,
        paymentLockedMessage: '',
      },
      {
        title: 'HIV/AIDS Patient Management',
        description: 'Comprehensive HIV care oversight, ARV regimen management, and treatment failure alerts.',
        gradient: 'from-red-500 via-orange-500 to-red-600',
        border: 'border-red-400',
        icon: Activity,
        chips: ['ARV Regimen Changes', 'EAC Monitoring', 'Treatment Alerts', 'Viral Load Trends'],
        buttonLabel: 'Open HIV Dashboard',
        buttonTextColor: 'text-red-600',
        buttonHover: 'hover:bg-red-50',
        route: tenantPath('/doctor/hiv'),
        requiresPaymentClearance: true,
        paymentLockedMessage: 'HIV specialist workflows are locked until payment clears.',
      },
      {
        title: 'Maternity & Obstetrics',
        description: 'High-risk pregnancy management, delivery oversight, maternal complications, and referral cases.',
        gradient: 'from-pink-500 via-rose-500 to-pink-600',
        border: 'border-pink-400',
        icon: Baby,
        chips: ['High-Risk Cases', 'Upcoming Deliveries', 'Complication Watch', 'Referral Review'],
        buttonLabel: 'Open Maternity Center',
        buttonTextColor: 'text-pink-600',
        buttonHover: 'hover:bg-pink-50',
        route: tenantPath('/doctor/maternity'),
        requiresPaymentClearance: true,
        paymentLockedMessage: 'Maternity workflows are locked until payment clears.',
      },
      {
        title: 'Oncology Care Navigator',
        description: 'Coordinate tumor board plans, therapy regimens, infusion sessions, and toxicity tracking.',
        gradient: 'from-purple-600 via-fuchsia-600 to-rose-600',
        border: 'border-fuchsia-400',
        icon: FlaskConical,
        chips: ['Tumor Board Workflow', 'Regimen Tracking', 'Infusion Sessions', 'Adverse Events'],
        buttonLabel: 'Open Oncology Hub',
        buttonTextColor: 'text-fuchsia-600',
        buttonHover: 'hover:bg-fuchsia-50',
        route: tenantPath('/doctor/oncology'),
        requiresPaymentClearance: true,
        paymentLockedMessage: 'Oncology workflows are locked until payment clears.',
      },
      {
        title: 'Cardiology Command Center',
        description: 'Risk stratification, diagnostic orchestration, and payment-gated cath lab workflows.',
        gradient: 'from-red-600 via-rose-600 to-amber-500',
        border: 'border-rose-500',
        icon: HeartPulse,
        chips: ['Risk Scores', 'Diagnostic Workups', 'Finance Locks', 'Follow-Up Planning'],
        buttonLabel: 'Open Cardiology Hub',
        buttonTextColor: 'text-rose-600',
        buttonHover: 'hover:bg-rose-50',
        route: tenantPath('/doctor/cardiology'),
        requiresPaymentClearance: true,
        paymentLockedMessage: 'Cardiology workflows are locked until payment clears.',
      },
      {
        title: 'Ophthalmology Clinic',
        description: 'Manage eye encounters, visual acuity, refraction, OCT imaging, and follow-up cadences.',
        gradient: 'from-sky-500 via-indigo-500 to-blue-600',
        border: 'border-sky-400',
        icon: Eye,
        chips: ['Visual Acuity Logs', 'Refraction Records', 'OCT Imaging', 'Follow-Up Scheduling'],
        buttonLabel: 'Open Ophthalmology Suite',
        buttonTextColor: 'text-sky-600',
        buttonHover: 'hover:bg-sky-50',
        route: tenantPath('/doctor/ophthalmology'),
        requiresPaymentClearance: true,
        paymentLockedMessage: 'Ophthalmology workflows are locked until payment clears.',
      },
      {
        title: 'Orthopaedics',
        description: 'Fracture register, joint replacement tracking, Wells DVT score, and post-op rehab planning.',
        gradient: 'from-slate-600 via-slate-700 to-slate-900',
        border: 'border-slate-500',
        icon: Activity,
        chips: ['Fracture Register', 'Joint Replacement', 'DVT Risk', 'Rehab Plans'],
        buttonLabel: 'Open Orthopaedics',
        buttonTextColor: 'text-slate-700',
        buttonHover: 'hover:bg-slate-50',
        route: tenantPath('/doctor/orthopaedics'),
        requiresPaymentClearance: false,
        paymentLockedMessage: '',
      },
      {
        title: 'ENT (Ear, Nose & Throat)',
        description: 'ENT visits, pure-tone audiometry with auto PTA, Centor tonsillitis triage, and rhinosinusitis assessment.',
        gradient: 'from-teal-500 via-cyan-600 to-teal-700',
        border: 'border-teal-400',
        icon: Activity,
        chips: ['ENT Visits', 'Audiograms', 'Centor Score', 'Rhinosinusitis'],
        buttonLabel: 'Open ENT Suite',
        buttonTextColor: 'text-teal-700',
        buttonHover: 'hover:bg-teal-50',
        route: tenantPath('/doctor/ent'),
        requiresPaymentClearance: false,
        paymentLockedMessage: '',
      },
      {
        title: 'Gastroenterology',
        description: 'GI register, endoscopy records, Rockall upper GI bleed risk, and Child-Pugh cirrhosis classification.',
        gradient: 'from-amber-500 via-orange-500 to-amber-600',
        border: 'border-amber-400',
        icon: Activity,
        chips: ['GI Register', 'Endoscopy', 'Rockall Score', 'Child-Pugh'],
        buttonLabel: 'Open Gastroenterology',
        buttonTextColor: 'text-amber-700',
        buttonHover: 'hover:bg-amber-50',
        route: tenantPath('/doctor/gastroenterology'),
        requiresPaymentClearance: false,
        paymentLockedMessage: '',
      },
      {
        title: 'Rheumatology',
        description: 'DAS28-guided treat-to-target, DMARD prescribing, gout protocol, and biologic TB pre-screen.',
        gradient: 'from-purple-500 via-violet-600 to-purple-700',
        border: 'border-purple-400',
        icon: Activity,
        chips: ['DAS28 Assessments', 'DMARD Prescribing', 'Gout Protocol', 'Biologic Safety'],
        buttonLabel: 'Open Rheumatology',
        buttonTextColor: 'text-purple-700',
        buttonHover: 'hover:bg-purple-50',
        route: tenantPath('/doctor/rheumatology'),
        requiresPaymentClearance: false,
        paymentLockedMessage: '',
      },
      {
        title: 'Haematology',
        description: 'MCV-based anaemia workup, restrictive transfusion trigger, and Ann Arbor lymphoma staging.',
        gradient: 'from-red-500 via-rose-600 to-red-700',
        border: 'border-red-400',
        icon: Activity,
        chips: ['Anaemia Classification', 'Transfusion Trigger', 'Lymphoma Staging', 'Register'],
        buttonLabel: 'Open Haematology',
        buttonTextColor: 'text-red-700',
        buttonHover: 'hover:bg-red-50',
        route: tenantPath('/doctor/haematology'),
        requiresPaymentClearance: false,
        paymentLockedMessage: '',
      },
      {
        title: 'Urology',
        description: 'BPH IPSS management, renal stone algorithm (ESWL/URS/PCNL), and age-adjusted PSA interpretation.',
        gradient: 'from-blue-500 via-indigo-600 to-blue-700',
        border: 'border-blue-400',
        icon: Activity,
        chips: ['BPH / IPSS', 'Renal Stone', 'PSA Interpretation', 'Register'],
        buttonLabel: 'Open Urology',
        buttonTextColor: 'text-blue-700',
        buttonHover: 'hover:bg-blue-50',
        route: tenantPath('/doctor/urology'),
        requiresPaymentClearance: false,
        paymentLockedMessage: '',
      },
      {
        title: 'Physiotherapy & Rehabilitation',
        description: 'Cross-specialty rehab referrals, session tracking, Barthel stroke rehab, and cardiac rehab phase planning.',
        gradient: 'from-emerald-500 via-green-600 to-emerald-700',
        border: 'border-emerald-400',
        icon: Activity,
        chips: ['Referrals', 'Session Tracking', 'Stroke Rehab', 'Cardiac Rehab'],
        buttonLabel: 'Open Physiotherapy',
        buttonTextColor: 'text-emerald-700',
        buttonHover: 'hover:bg-emerald-50',
        route: tenantPath('/doctor/physiotherapy'),
        requiresPaymentClearance: false,
        paymentLockedMessage: '',
      },
      {
        title: 'Endocrinology',
        description: 'Thyroid algorithm (TSH/FT4), adrenal crisis 6-step protocol, and levothyroxine dose calculator.',
        gradient: 'from-yellow-500 via-amber-500 to-yellow-600',
        border: 'border-yellow-400',
        icon: Activity,
        chips: ['Thyroid Management', 'Adrenal Crisis', 'Levothyroxine Dose', 'Register'],
        buttonLabel: 'Open Endocrinology',
        buttonTextColor: 'text-yellow-700',
        buttonHover: 'hover:bg-yellow-50',
        route: tenantPath('/doctor/endocrinology'),
        requiresPaymentClearance: false,
        paymentLockedMessage: '',
      },
      {
        title: 'NCD Comorbidity Profile',
        description: 'Unified DM↔CKD↔CVD↔Retinopathy comorbidity profile with Framingham 10-year CVD risk.',
        gradient: 'from-indigo-500 via-violet-600 to-indigo-700',
        border: 'border-indigo-400',
        icon: Activity,
        chips: ['DM Profile', 'CKD Stage', 'CVD Risk', 'Retinopathy'],
        buttonLabel: 'Open NCD Comorbidity',
        buttonTextColor: 'text-indigo-700',
        buttonHover: 'hover:bg-indigo-50',
        route: tenantPath('/doctor/ncd-comorbidity'),
        requiresPaymentClearance: false,
        paymentLockedMessage: '',
      },
    ];
  }, [tenantSlug]);
  
  // Real-time updates
  const [lastUpdate, setLastUpdate] = useState<Date>(new Date());
  const [isUpdating, setIsUpdating] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const DOCTOR_TABS = ['queue', 'schedule', 'current-appointment', 'critical-alerts', 'imaging', 'my-patients'] as const;
  const [activeTab, setActiveTab] = useUrlTab('tab', DOCTOR_TABS, 'queue');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [criticalAlertCount, setCriticalAlertCount] = useState(0);
  const [criticalImagingCount, setCriticalImagingCount] = useState(0);
  const [imagingViewerOpen, setImagingViewerOpen] = useState(false);
  const [selectedImagingStudyId, setSelectedImagingStudyId] = useState<string | null>(null);
  const [imagingStudyDetails, setImagingStudyDetails] = useState<any | null>(null);
  const [loadingImagingStudy, setLoadingImagingStudy] = useState(false);
  const [imagingStudyLoadError, setImagingStudyLoadError] = useState(false);
  const [doctorSyncItems, setDoctorSyncItems] = useState<NurseCrossModuleFeedItem[]>([]);
  const [doctorSyncSummary, setDoctorSyncSummary] = useState({
    total: 0,
    critical: 0,
    high: 0,
    pending: 0,
    acknowledged: 0,
    doctorReviewRecommended: 0,
    maternity: 0,
    hiv: 0,
    oncology: 0,
    nursing: 0,
    cardiology: 0,
    ophthalmology: 0,
    ed: 0,
    sepsis: 0,
    blood_bank: 0,
    telemedicine: 0,
    lab: 0,
    pharmacy: 0,
    accounts: 0,
    specialty: 0,
    handoff: 0,
    medication: 0,
    critical_results: 0,
    triage: 0,
    orders: 0,
    coordination: 0,
  });
  const [doctorSyncLoading, setDoctorSyncLoading] = useState(false);
  const [doctorSyncMaternityAcknowledgeId, setDoctorSyncMaternityAcknowledgeId] = useState<string | null>(null);
  const [doctorSyncWorkflowItemId, setDoctorSyncWorkflowItemId] = useState<string | null>(null);
  const [doctorSyncRecommendationKey, setDoctorSyncRecommendationKey] = useState<string | null>(null);
  const [doctorOutcomeAnalytics, setDoctorOutcomeAnalytics] = useState<DoctorOutcomeAnalyticsSnapshot | null>(null);
  const [doctorSyncFocus, setDoctorSyncFocus] = useState<'all' | 'handoff' | 'critical_results' | 'triage' | 'orders' | 'coordination'>('all');
  const [doctorSyncIncludeAcknowledged, setDoctorSyncIncludeAcknowledged] = useState(false);
  const [showDoctorMetrics, setShowDoctorMetrics] = useState(false);
  const routeNormalizedPath = useMemo(() => location.pathname.replace(/\/+$/, ''), [location.pathname]);
  const routeDoctorBasePath = useMemo(() => `/ehr/${tenantSlug}/doctor`, [tenantSlug]);
  const isDoctorDashboardShellRoute = routeNormalizedPath === routeDoctorBasePath;
  const isDoctorCoordinationShellRoute = routeNormalizedPath === `${routeDoctorBasePath}/coordination`;
  const isDoctorDataPollingRoute = isDoctorDashboardShellRoute || isDoctorCoordinationShellRoute;

  useEffect(() => {
    const userData = localStorage.getItem('ehr_user');
    if (userData) {
      setCurrentUser(JSON.parse(userData));
    }
  }, []);

  // Function to fetch admitted patients
  const fetchAdmittedPatients = useCallback(async () => {
    if (!currentUser?.id || !tenantSlug) return;
    
    setLoadingAdmitted(true);
    try {
      const token = localStorage.getItem('ehr_token');
      if (!token) return;

      const response = await ehrApi.get('/beds/admissions', token, tenantSlug, { attendingProvider: currentUser.id, status: 'active' });
      setAdmittedPatients(response.data || []);
    } catch (error) {
      console.error('Failed to load admitted patients:', error);
      showError('Error', 'Failed to load admitted patients');
      setAdmittedPatients([]);
    } finally {
      setLoadingAdmitted(false);
    }
  }, [currentUser?.id, showError, tenantSlug]);

  // Load admitted patients when My Patients tab is active
  useEffect(() => {
    if (isDoctorDashboardShellRoute && activeTab === 'my-patients') {
      fetchAdmittedPatients();
    }
  }, [activeTab, fetchAdmittedPatients, isDoctorDashboardShellRoute]);

  // Load critical alert count on mount and refresh every 2 minutes
  useEffect(() => {
    if (!isDoctorDataPollingRoute || !tenantSlug) {
      return undefined;
    }

    const loadAlertCount = async () => {
      try {
        const token = localStorage.getItem('ehr_token');
        if (token && tenantSlug) {
          const [labResponse, imagingResponse] = await Promise.all([
            ehrApi.getCriticalAlertStats(tenantSlug, token),
            ehrApi.getDoctorImagingResults(tenantSlug, token, { status: 'critical' }),
          ]);

          const labPending = labResponse.data?.pending_count || 0;
          const imagingCritical =
            imagingResponse.data?.counts?.critical ??
            (Array.isArray(imagingResponse.data?.results)
              ? imagingResponse.data.results.length
              : 0);

          setCriticalImagingCount(imagingCritical);
          setCriticalAlertCount(labPending + imagingCritical);
        }
      } catch (error) {
        console.error('Failed to load alert count:', error);
      }
    };

    loadAlertCount();
    const interval = setInterval(loadAlertCount, 120000); // Every 2 minutes
    return () => clearInterval(interval);
  }, [isDoctorDataPollingRoute, tenantSlug]);

  // Load unread message count
  useEffect(() => {
    if (!isDoctorDataPollingRoute || !tenantSlug) {
      return undefined;
    }

    const loadUnreadCount = async () => {
      try {
        const token = localStorage.getItem('ehr_token') || '';
        if (token && tenantSlug) {
          const response = await ehrApi.getUnreadCount(token, tenantSlug);
          setUnreadMessageCount(response.data.count || 0);
        }
      } catch (error) {
        console.error('Failed to load unread count:', error);
      }
    };

    loadUnreadCount();
    // Refresh every 30 seconds
    const interval = setInterval(loadUnreadCount, 30000);
    return () => clearInterval(interval);
  }, [isDoctorDataPollingRoute, tenantSlug]);

  // Fetch tenant info
  useEffect(() => {
    if (!tenantSlug) return;
    const cachedBranding = readCachedTenantBranding(tenantSlug);
    if (cachedBranding) {
      setTenantInfo((prev: any) => ({
        ...(prev || {}),
        clinicName: prev?.clinicName || cachedBranding.clinicName,
        logoUrl: prev?.logoUrl || cachedBranding.logoUrl,
      }));
    }
  }, [tenantSlug]);

  useEffect(() => {
    const fetchTenantInfo = async () => {
      try {
        const response = await tenantApi.getTenantBySlug(tenantSlug!);
        if (response.data) {
          setTenantInfo(response.data);
          cacheTenantBranding(tenantSlug!, {
            clinicName: response.data.clinicName,
            logoUrl: response.data.logoUrl,
          });
        }
      } catch (error) {
        console.error('Error fetching tenant info:', error);
      }
    };

    if (tenantSlug) {
      fetchTenantInfo();
    }
  }, [tenantSlug]);

  useEffect(() => {
    const loadChartData = async () => {
      try {
        const token = localStorage.getItem('ehr_token') || '';
        if (currentAppointment && token) {
          const pid = currentAppointment.patient.id;
          const [p, a] = await Promise.all([
            chartApi.getProblems(pid, token, tenantSlug!),
            chartApi.getAllergies(pid, token, tenantSlug!)
          ]);
          setProblems(p.data || []);
          setAllergies(a.data || []);
        } else {
          setProblems([]); setAllergies([]);
          setPatientRiskAssessment(null);
        }
      } catch {
        setProblems([]); setAllergies([]);
      }
    };
    loadChartData();
  }, [currentAppointment, tenantSlug]);

  const openImagingStudy = async (studyId: string) => {
    if (!tenantSlug) return;
    const token = localStorage.getItem('ehr_token') || '';
    try {
      setSelectedImagingStudyId(studyId);
      setImagingViewerOpen(true);
      setLoadingImagingStudy(true);
      setImagingStudyLoadError(false);
      const { data } = await ehrApi.getImagingStudy(tenantSlug, token, studyId);
      setImagingStudyDetails(data);
    } catch (error) {
      console.error('Failed to load imaging study', error);
      showError('Failed to load imaging study', 'Unable to load imaging study.');
      setImagingStudyLoadError(true);
    } finally {
      setLoadingImagingStudy(false);
    }
  };

  const refreshImagingStudy = async () => {
    if (!selectedImagingStudyId || !tenantSlug) return;
    const token = localStorage.getItem('ehr_token') || '';
    try {
      setLoadingImagingStudy(true);
      setImagingStudyLoadError(false);
      const { data } = await ehrApi.getImagingStudy(tenantSlug, token, selectedImagingStudyId);
      setImagingStudyDetails(data);
    } catch (error) {
      console.error('Failed to refresh imaging study', error);
      showError('Failed to refresh imaging study', 'Unable to refresh imaging study.');
      setImagingStudyLoadError(true);
    } finally {
      setLoadingImagingStudy(false);
    }
  };

  const closeImagingViewer = () => {
    setImagingViewerOpen(false);
    setSelectedImagingStudyId(null);
    setImagingStudyDetails(null);
    setImagingStudyLoadError(false);
  };

  // Calculate patient risk assessment
  const calculatePatientRisk = useCallback(async () => {
    if (!currentAppointment) return;
    
    try {
      setLoadingRiskAssessment(true);
      const token = localStorage.getItem('ehr_token');
      if (!token) return;

      const latestVitals = vitalsData[currentAppointment.patient.id]?.[0];
      const patientAge = currentAppointment.patient.dateOfBirth 
        ? Math.floor((new Date().getTime() - new Date(currentAppointment.patient.dateOfBirth).getTime()) / (1000 * 60 * 60 * 24 * 365.25))
        : undefined;

      const patientMedications = authorizedOrders
        .filter((o: any) => o.patientId === currentAppointment.patient.id && o.orderType === 'medication')
        .map((o: any) => o.orderName);

      const patientData = {
        patientId: currentAppointment.patient.id,
        age: patientAge,
        vitals: latestVitals ? {
          bloodPressure: latestVitals.bloodPressure,
          heartRate: latestVitals.heartRate,
          temperature: latestVitals.temperature,
          oxygenSaturation: latestVitals.oxygenSaturation,
          weight: latestVitals.weight,
        } : {},
        medications: patientMedications,
        diagnoses: problems.map((p: any) => p.problemName || p.name || '').filter(Boolean),
      };

      const riskResult = await ehrApi.getRiskAssessment(patientData, token, tenantSlug!);
      setPatientRiskAssessment(riskResult.data);
    } catch (error) {
      console.error('Failed to calculate risk assessment:', error);
      setPatientRiskAssessment(null);
    } finally {
      setLoadingRiskAssessment(false);
    }
  }, [authorizedOrders, currentAppointment, problems, tenantSlug, vitalsData]);

  // Auto-calculate risk assessment when patient and data are ready
  useEffect(() => {
    if (currentAppointment && Object.keys(vitalsData).length > 0 && authorizedOrders.length >= 0) {
      calculatePatientRisk();
    }
  }, [authorizedOrders, calculatePatientRisk, currentAppointment, vitalsData]);

  // Real-time updates
  const handleRealtimeUpdate = async () => {
    try {
      setIsUpdating(true);
      setConnectionError(null);
      await fetchTodayAppointments();
      setLastUpdate(new Date());
    } catch (error) {
      console.error('Real-time update failed:', error);
      setConnectionError('Update failed');
    } finally {
      setIsUpdating(false);
    }
  };

  useRealtimeUpdates({
    onUpdate: handleRealtimeUpdate,
    interval: 60000, // 60 seconds - reduced frequency
    enabled: false // Disabled to prevent modal closing
  });

  const fetchVitalsForAppointments = useCallback(async (appointments: Appointment[]) => {
    try {
      const token = localStorage.getItem('ehr_token');
      if (!token) return;

      const vitalsPromises = appointments.map(async (appointment) => {
        try {
          const vitals = await ehrApi.getVitals(appointment.patient.id, token, tenantSlug!);
          return { patientId: appointment.patient.id, vitals: vitals.data.vitals || [] };
        } catch {
          return { patientId: appointment.patient.id, vitals: [] };
        }
      });

      const vitalsResults = await Promise.all(vitalsPromises);
      const vitalsMap: Record<string, PatientVitals[]> = {};
      
      vitalsResults.forEach(({ patientId, vitals }) => {
        vitalsMap[patientId] = vitals.sort((a: PatientVitals, b: PatientVitals) => 
          new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime()
        );
      });

      setVitalsData(vitalsMap);
    } catch (error) {
      console.error('Error fetching vitals data:', error);
    }
  }, [tenantSlug]);

  const fetchTodayAppointments = useCallback(async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('ehr_token');
      if (!token || !currentUser) {
        return;
      }

      const response = await ehrApi.getAppointments(token, tenantSlug!, {
        date: formatDateForAPI(selectedDate)
      });

      // Filter appointments for current doctor
      const doctorAppointments = response.data.appointments.filter(
        (apt: Appointment) => apt.doctor.id === currentUser?.id
      );
      setAppointments(doctorAppointments);
      // Select current in-progress appointment for this doctor
      const inProgress = doctorAppointments.filter((a: any) => {
        const s = (a.status || '').replace('_','-');
        return s === 'in-progress';
      });
      if (inProgress.length > 0) {
        // pick the one with latest actualStartTime or nearest appointmentDate
        const picked = [...inProgress].sort((a: any, b: any) => {
          const atA = new Date(a.actualStartTime || a.appointmentDate).getTime();
          const atB = new Date(b.actualStartTime || b.appointmentDate).getTime();
          return atB - atA;
        })[0];
        setCurrentAppointment(picked);
      } else {
        setCurrentAppointment(null);
      }
      
      // Fetch vitals data for all patients with appointments today
      await fetchVitalsForAppointments(doctorAppointments);
      
      // Check for critical vitals after fetching appointments
    } catch (error) {
      console.error('Error fetching appointments:', error);
      showError('Error', 'Failed to fetch appointments');
    } finally {
      setLoading(false);
    }
  }, [currentUser, fetchVitalsForAppointments, selectedDate, showError, tenantSlug]);

  const fetchAuthorizedOrders = useCallback(async () => {
    try {
      const token = localStorage.getItem('ehr_token');
      if (!token) return;
      const response = await ehrApi.getAuthorizedOrders(token, tenantSlug!);
      setAuthorizedOrders(response.data.orders || []);
    } catch (error) {
      console.error('Error fetching authorized orders:', error);
      setAuthorizedOrders([]);
    }
  }, [tenantSlug]);

  const buildDoctorSyncSummary = useCallback((items: NurseCrossModuleFeedItem[]) => ({
    total: items.length,
    critical: items.filter((item) => item.severity === 'critical').length,
    high: items.filter((item) => item.severity === 'high').length,
    pending: items.filter((item) => String(item.workflow_status || '').toLowerCase() === 'pending').length,
    acknowledged: items.filter((item) => String(item.workflow_status || '').toLowerCase() === 'acknowledged').length,
    doctorReviewRecommended: items.filter((item) =>
      String(item.doctor_sync_status || '').toLowerCase().includes('doctor_review'),
    ).length,
    maternity: items.filter((item) => item.module === 'maternity').length,
    hiv: items.filter((item) => item.module === 'hiv').length,
    oncology: items.filter((item) => item.module === 'oncology').length,
    nursing: items.filter((item) => item.module === 'nursing').length,
    cardiology: items.filter((item) => item.module === 'cardiology').length,
    ophthalmology: items.filter((item) => item.module === 'ophthalmology').length,
    ed: items.filter((item) => item.module === 'ed').length,
    sepsis: items.filter((item) => item.module === 'sepsis').length,
    blood_bank: items.filter((item) => item.module === 'blood_bank').length,
    telemedicine: items.filter((item) => item.module === 'telemedicine').length,
    lab: items.filter((item) => item.module === 'lab').length,
    pharmacy: items.filter((item) => item.module === 'pharmacy').length,
    accounts: items.filter((item) => ACCOUNTS_SYNC_MODULES.has(String(item.module || '').toLowerCase())).length,
    specialty: items.filter((item) => SPECIALTY_SYNC_MODULES.has(String(item.module || '').toLowerCase())).length,
    handoff: items.filter((item) => item.item_type === 'nurse_handoff_risk').length,
    medication: items.filter((item) => item.item_type === 'medication_administration_followup').length,
    critical_results: items.filter((item) => item.metadata?.coordination_focus === 'critical_results').length,
    triage: items.filter((item) => item.metadata?.coordination_focus === 'triage').length,
    orders: items.filter((item) => item.metadata?.coordination_focus === 'orders').length,
    coordination: items.filter((item) => item.metadata?.coordination_focus === 'coordination').length,
  }), []);

  const loadDoctorSyncPanel = useCallback(async () => {
    try {
      setDoctorSyncLoading(true);
      const token = localStorage.getItem('ehr_token');
      if (!token || !tenantSlug) {
        setDoctorSyncItems([]);
        setDoctorSyncSummary(buildDoctorSyncSummary([]));
        setDoctorOutcomeAnalytics(null);
        return;
      }

      const [feedResponse, analyticsResponse] = await Promise.all([
        ehrApi.getDoctorSyncFeed(token, tenantSlug, {
          focus: doctorSyncFocus === 'all' ? undefined : doctorSyncFocus,
          includeAcknowledged: doctorSyncIncludeAcknowledged,
        }),
        ehrApi.getDoctorOutcomeAnalytics(30, token, tenantSlug),
      ]);
      const feedItems: NurseCrossModuleFeedItem[] = Array.isArray(feedResponse.data?.items)
        ? feedResponse.data.items
        : [];
      const normalizedItems = feedItems.map((item) => ({
        ...item,
        metadata: {
          ...(item.metadata || {}),
          coordination_focus: (item as any).coordination_focus || item.metadata?.coordination_focus || 'coordination',
        },
      }));
      const fallbackSummary = buildDoctorSyncSummary(normalizedItems);

      setDoctorSyncItems(normalizedItems);
      setDoctorSyncSummary({
        ...fallbackSummary,
        ...(feedResponse.data?.summary || {}),
      });
      setDoctorOutcomeAnalytics(analyticsResponse.data || null);
    } catch (error) {
      console.error('Failed to load doctor sync panel:', error);
      setDoctorSyncItems([]);
      setDoctorSyncSummary(buildDoctorSyncSummary([]));
      setDoctorOutcomeAnalytics(null);
    } finally {
      setDoctorSyncLoading(false);
    }
  }, [buildDoctorSyncSummary, doctorSyncFocus, doctorSyncIncludeAcknowledged, tenantSlug]);

  useEffect(() => {
    if (!currentUser || !isDoctorDashboardShellRoute) {
      return;
    }
    fetchTodayAppointments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, isDoctorDashboardShellRoute, selectedDate, tenantSlug]);

  useEffect(() => {
    if (!currentUser || !isDoctorDataPollingRoute) {
      return;
    }
    fetchAuthorizedOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, isDoctorDataPollingRoute, tenantSlug]);

  useEffect(() => {
    if (!currentUser || !isDoctorDataPollingRoute) {
      return;
    }
    loadDoctorSyncPanel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, isDoctorDataPollingRoute, tenantSlug, doctorSyncFocus, doctorSyncIncludeAcknowledged]);

  const handleDoctorOpenCrossModuleWorkflow = (item: NurseCrossModuleFeedItem) => {
    if (!tenantSlug) {
      return;
    }

    const moduleRouteMap: Record<string, { path: string; title: string; message: string }> = {
      maternity: {
        path: `/ehr/${tenantSlug}/doctor/maternity`,
        title: 'Opened maternity doctor workspace',
        message: 'Review the escalation and complete doctor follow-through.',
      },
      hiv: {
        path: `/ehr/${tenantSlug}/doctor/hiv`,
        title: 'Opened HIV doctor workspace',
        message: 'Review HIV recommendation synchronization for this patient.',
      },
      oncology: {
        path: `/ehr/${tenantSlug}/doctor/oncology`,
        title: 'Opened oncology doctor workspace',
        message: 'Review oncology recommendations and update treatment actions.',
      },
      cardiology: {
        path: `/ehr/${tenantSlug}/doctor/cardiology`,
        title: 'Opened cardiology workspace',
        message: 'Review cardiology follow-through and close protocol checkpoints.',
      },
      ophthalmology: {
        path: `/ehr/${tenantSlug}/doctor/ophthalmology`,
        title: 'Opened ophthalmology workspace',
        message: 'Review ophthalmology tasks and complete remaining doctor follow-through.',
      },
      ed: {
        path: `/ehr/${tenantSlug}/doctor/emergency`,
        title: 'Opened emergency workspace',
        message: 'Review ED escalation details and update emergency care actions.',
      },
      pacu: {
        path: `/ehr/${tenantSlug}/doctor/pacu`,
        title: 'Opened PACU workspace',
        message: 'Review post-anesthesia recovery status and discharge readiness.',
      },
      sepsis: {
        path: `/ehr/${tenantSlug}/doctor/sepsis`,
        title: 'Opened sepsis workspace',
        message: 'Review sepsis bundle follow-through and unresolved checklist items.',
      },
      blood_bank: {
        path: `/ehr/${tenantSlug}/doctor/blood-bank`,
        title: 'Opened blood-bank workspace',
        message: 'Review transfusion safety bundle actions and close pending blood-bank checkpoints.',
      },
      operating_room: {
        path: `/ehr/${tenantSlug}/doctor/operating-room`,
        title: 'Opened operating-room workspace',
        message: 'Review OR scheduling, room utilization, and pending surgical coordination tasks.',
      },
      telemedicine: {
        path: `/ehr/${tenantSlug}/telemedicine`,
        title: 'Opened telemedicine workspace',
        message: 'Review telemedicine follow-through and complete pending workflow actions.',
      },
      pharmacy: {
        path: `/ehr/${tenantSlug}/pharmacy`,
        title: 'Opened pharmacy workspace',
        message: 'Review medication synchronization and close doctor-pending items.',
      },
      billing: {
        path: `/ehr/${tenantSlug}/billing`,
        title: 'Opened billing workspace',
        message: 'Review billing handoff and close doctor-dependent claims tasks.',
      },
      claims: {
        path: `/ehr/${tenantSlug}/claims`,
        title: 'Opened claims workspace',
        message: 'Review claims synchronization and complete pending doctor items.',
      },
      revenue_cycle: {
        path: `/ehr/${tenantSlug}/doctor/revenue-cycle`,
        title: 'Opened revenue-cycle workspace',
        message: 'Review outstanding financial workflow checkpoints tied to doctor actions.',
      },
    };

    const routeEntry = moduleRouteMap[String(item.module || '').toLowerCase()];
    if (routeEntry) {
      navigate(routeEntry.path);
      showSuccess(routeEntry.title, routeEntry.message);
      return;
    }

    setActiveTab('current-appointment');
    showSuccess('Opened doctor workflow', 'Review the selected cross-module escalation in the active doctor workspace.');
  };

  const handleDoctorUpdateWorkflowStatus = async (
    item: NurseCrossModuleFeedItem,
    status: 'acknowledged' | 'completed',
  ) => {
    const token = localStorage.getItem('ehr_token');
    if (!token || !tenantSlug) {
      showError('Unable to update doctor sync', 'Missing session or tenant context.');
      return;
    }

    try {
      setDoctorSyncWorkflowItemId(item.id);
      await ehrApi.updateNurseCrossModuleWorkflow(
        {
          itemId: item.id,
          module: item.module,
          itemType: item.item_type,
          sourceRecordId: item.source_record_id || null,
          patientId: item.patient_id || null,
          enrollmentId: item.enrollment_id || null,
          status,
          note:
            status === 'completed'
              ? 'Completed from doctor synchronization panel.'
              : 'Acknowledged from doctor synchronization panel.',
          context: {
            source: 'doctor_sync_panel',
            moduleStatus: item.module_status || null,
            doctorSyncStatus: item.doctor_sync_status || null,
          },
          destinationRole: item.destination_role || null,
          destinationService: item.destination_service || null,
          destinationSpecialty: item.destination_specialty || null,
          destinationUserId: item.destination_user_id || null,
          destinationFacilityId: item.destination_facility_id || null,
          destinationFacilityName: item.destination_facility_name || null,
        },
        token,
        tenantSlug,
      );
      await loadDoctorSyncPanel();
    } catch (error) {
      console.error('Failed to update doctor sync workflow:', error);
      showError('Unable to update doctor sync', 'Please retry the workflow status update.');
    } finally {
      setDoctorSyncWorkflowItemId(null);
    }
  };

  const handleDoctorAcknowledgeMaternityTask = async (item: NurseCrossModuleFeedItem) => {
    try {
      setDoctorSyncMaternityAcknowledgeId(item.id);
      await handleDoctorUpdateWorkflowStatus(item, 'acknowledged');
    } finally {
      setDoctorSyncMaternityAcknowledgeId(null);
    }
  };

  const handleDoctorExecuteRecommendationAction = async (
    item: NurseCrossModuleFeedItem,
    recommendationItem: Record<string, any>,
  ) => {
    const token = localStorage.getItem('ehr_token');
    if (!token || !tenantSlug) {
      showError('Unable to execute recommendation', 'Missing session or tenant context.');
      return;
    }

    if (item.module === 'hiv' && !item.enrollment_id) {
      showError('Unable to execute HIV recommendation', 'Missing HIV enrollment context.');
      return;
    }

    const actionKey = `${item.id}:${String(recommendationItem?.id || recommendationItem?.title || 'action')}`;
    try {
      setDoctorSyncRecommendationKey(actionKey);

      if (item.module === 'hiv') {
        await ehrApi.executeHivNurseRecommendationAction(
          {
            itemId: item.id,
            itemType: item.item_type,
            sourceRecordId: item.source_record_id || null,
            patientId: item.patient_id || null,
            enrollmentId: item.enrollment_id || null,
            actionId: String(recommendationItem?.id || ''),
            actionType: recommendationItem?.type || null,
            actionTitle: recommendationItem?.title || null,
            actionPayload: recommendationItem?.action_payload || null,
            destinationRole: item.destination_role || null,
            destinationService: item.destination_service || null,
            destinationSpecialty: item.destination_specialty || null,
            destinationUserId: item.destination_user_id || null,
            destinationUserName: item.destination_user_name || null,
            destinationFacilityId: item.destination_facility_id || null,
            destinationFacilityName: item.destination_facility_name || null,
          },
          token,
          tenantSlug,
        );
      } else if (item.module === 'oncology') {
        await ehrApi.executeOncologyNurseRecommendationAction(
          {
            itemId: item.id,
            itemType: item.item_type,
            sourceRecordId: item.source_record_id || null,
            patientId: item.patient_id || null,
            caseId: item.metadata?.oncology_case_id || recommendationItem?.action_payload?.case_id || null,
            actionId: String(recommendationItem?.id || ''),
            actionType: recommendationItem?.type || null,
            actionTitle: recommendationItem?.title || null,
            actionPayload: recommendationItem?.action_payload || null,
            destinationRole: item.destination_role || null,
            destinationService: item.destination_service || null,
            destinationSpecialty: item.destination_specialty || null,
            destinationUserId: item.destination_user_id || null,
            destinationUserName: item.destination_user_name || null,
            destinationFacilityId: item.destination_facility_id || null,
            destinationFacilityName: item.destination_facility_name || null,
          },
          token,
          tenantSlug,
        );
      } else if (item.module === 'cardiology') {
        await ehrApi.executeCardiologyNurseRecommendationAction(
          {
            itemId: item.id,
            itemType: item.item_type,
            sourceRecordId: item.source_record_id || null,
            patientId: item.patient_id || null,
            encounterId:
              item.metadata?.encounter_id ||
              recommendationItem?.action_payload?.encounter_id ||
              item.source_record_id ||
              null,
            actionId: String(recommendationItem?.id || ''),
            actionType: recommendationItem?.type || null,
            actionTitle: recommendationItem?.title || null,
            actionPayload: recommendationItem?.action_payload || null,
            destinationRole: item.destination_role || null,
            destinationService: item.destination_service || null,
            destinationSpecialty: item.destination_specialty || null,
            destinationUserId: item.destination_user_id || null,
            destinationUserName: item.destination_user_name || null,
            destinationFacilityId: item.destination_facility_id || null,
            destinationFacilityName: item.destination_facility_name || null,
          },
          token,
          tenantSlug,
        );
      } else if (item.module === 'ed') {
        await ehrApi.executeEdNurseRecommendationAction(
          {
            itemId: item.id,
            itemType: item.item_type,
            sourceRecordId: item.source_record_id || null,
            patientId: item.patient_id || null,
            visitId:
              item.metadata?.ed_visit_id ||
              recommendationItem?.action_payload?.visit_id ||
              item.source_record_id ||
              null,
            actionId: String(recommendationItem?.id || ''),
            actionType: recommendationItem?.type || null,
            actionTitle: recommendationItem?.title || null,
            actionPayload: recommendationItem?.action_payload || null,
            destinationRole: item.destination_role || null,
            destinationService: item.destination_service || null,
            destinationSpecialty: item.destination_specialty || null,
            destinationUserId: item.destination_user_id || null,
            destinationUserName: item.destination_user_name || null,
            destinationFacilityId: item.destination_facility_id || null,
            destinationFacilityName: item.destination_facility_name || null,
          },
          token,
          tenantSlug,
        );
      } else if (item.module === 'sepsis') {
        await ehrApi.executeSepsisNurseRecommendationAction(
          {
            itemId: item.id,
            itemType: item.item_type,
            sourceRecordId: item.source_record_id || null,
            patientId: item.patient_id || null,
            bundleId:
              item.metadata?.sepsis_bundle_id ||
              recommendationItem?.action_payload?.bundle_id ||
              item.source_record_id ||
              null,
            actionId: String(recommendationItem?.id || ''),
            actionType: recommendationItem?.type || null,
            actionTitle: recommendationItem?.title || null,
            actionPayload: recommendationItem?.action_payload || null,
            destinationRole: item.destination_role || null,
            destinationService: item.destination_service || null,
            destinationSpecialty: item.destination_specialty || null,
            destinationUserId: item.destination_user_id || null,
            destinationUserName: item.destination_user_name || null,
            destinationFacilityId: item.destination_facility_id || null,
            destinationFacilityName: item.destination_facility_name || null,
          },
          token,
          tenantSlug,
        );
      } else if (item.module === 'blood_bank') {
        await ehrApi.executeBloodBankNurseRecommendationAction(
          {
            itemId: item.id,
            itemType: item.item_type,
            sourceRecordId: item.source_record_id || null,
            patientId: item.patient_id || null,
            transfusionId:
              item.metadata?.transfusion_id ||
              recommendationItem?.action_payload?.transfusion_id ||
              item.source_record_id ||
              null,
            actionId: String(recommendationItem?.id || ''),
            actionType: recommendationItem?.type || null,
            actionTitle: recommendationItem?.title || null,
            actionPayload: recommendationItem?.action_payload || null,
            destinationRole: item.destination_role || null,
            destinationService: item.destination_service || null,
            destinationSpecialty: item.destination_specialty || null,
            destinationUserId: item.destination_user_id || null,
            destinationUserName: item.destination_user_name || null,
            destinationFacilityId: item.destination_facility_id || null,
            destinationFacilityName: item.destination_facility_name || null,
          },
          token,
          tenantSlug,
        );
      } else if (item.module === 'ophthalmology') {
        await ehrApi.executeOphthalmologyNurseRecommendationAction(
          {
            itemId: item.id,
            itemType: item.item_type,
            sourceRecordId: item.source_record_id || null,
            patientId: item.patient_id || null,
            encounterId:
              item.metadata?.encounter_id ||
              recommendationItem?.action_payload?.encounter_id ||
              item.source_record_id ||
              null,
            actionId: String(recommendationItem?.id || ''),
            actionType: recommendationItem?.type || null,
            actionTitle: recommendationItem?.title || null,
            actionPayload: recommendationItem?.action_payload || null,
            destinationRole: item.destination_role || null,
            destinationService: item.destination_service || null,
            destinationSpecialty: item.destination_specialty || null,
            destinationUserId: item.destination_user_id || null,
            destinationUserName: item.destination_user_name || null,
            destinationFacilityId: item.destination_facility_id || null,
            destinationFacilityName: item.destination_facility_name || null,
          },
          token,
          tenantSlug,
        );
      } else if (item.module === 'telemedicine') {
        await ehrApi.executeTelemedicineNurseRecommendationAction(
          {
            itemId: item.id,
            itemType: item.item_type,
            sourceRecordId: item.source_record_id || null,
            patientId: item.patient_id || null,
            consultationId:
              item.metadata?.consultation_id ||
              recommendationItem?.action_payload?.consultation_id ||
              item.source_record_id ||
              null,
            actionId: String(recommendationItem?.id || ''),
            actionType: recommendationItem?.type || null,
            actionTitle: recommendationItem?.title || null,
            actionPayload: recommendationItem?.action_payload || null,
            destinationRole: item.destination_role || null,
            destinationService: item.destination_service || null,
            destinationSpecialty: item.destination_specialty || null,
            destinationUserId: item.destination_user_id || null,
            destinationUserName: item.destination_user_name || null,
            destinationFacilityId: item.destination_facility_id || null,
            destinationFacilityName: item.destination_facility_name || null,
          },
          token,
          tenantSlug,
        );
      } else if (item.module === 'lab') {
        await ehrApi.executeLabNurseRecommendationAction(
          {
            itemId: item.id,
            itemType: item.item_type,
            sourceRecordId: item.source_record_id || null,
            patientId: item.patient_id || null,
            alertId:
              item.metadata?.alert_id ||
              recommendationItem?.action_payload?.alert_id ||
              item.source_record_id ||
              null,
            actionId: String(recommendationItem?.id || ''),
            actionType: recommendationItem?.type || null,
            actionTitle: recommendationItem?.title || null,
            actionPayload: recommendationItem?.action_payload || null,
            destinationRole: item.destination_role || null,
            destinationService: item.destination_service || null,
            destinationSpecialty: item.destination_specialty || null,
            destinationUserId: item.destination_user_id || null,
            destinationUserName: item.destination_user_name || null,
            destinationFacilityId: item.destination_facility_id || null,
            destinationFacilityName: item.destination_facility_name || null,
          },
          token,
          tenantSlug,
        );
      } else if (item.module === 'pharmacy') {
        await ehrApi.executePharmacyNurseRecommendationAction(
          {
            itemId: item.id,
            itemType: item.item_type,
            sourceRecordId: item.source_record_id || null,
            patientId: item.patient_id || null,
            prescriptionId:
              item.metadata?.prescription_id ||
              recommendationItem?.action_payload?.prescription_id ||
              item.source_record_id ||
              null,
            actionId: String(recommendationItem?.id || ''),
            actionType: recommendationItem?.type || null,
            actionTitle: recommendationItem?.title || null,
            actionPayload: recommendationItem?.action_payload || null,
            destinationRole: item.destination_role || null,
            destinationService: item.destination_service || null,
            destinationSpecialty: item.destination_specialty || null,
            destinationUserId: item.destination_user_id || null,
            destinationUserName: item.destination_user_name || null,
            destinationFacilityId: item.destination_facility_id || null,
            destinationFacilityName: item.destination_facility_name || null,
          },
          token,
          tenantSlug,
        );
      } else {
        showError('Unable to execute recommendation', 'This module does not support executable recommendation actions.');
        return;
      }

      showSuccess(
        'Recommendation executed',
        recommendationItem?.title
          ? `${recommendationItem.title} executed from the doctor synchronization panel.`
          : 'Recommendation executed from the doctor synchronization panel.',
      );
      await loadDoctorSyncPanel();
    } catch (error: any) {
      console.error('Failed to execute doctor sync recommendation:', error);
      showError(
        'Unable to execute recommendation',
        error?.response?.data?.message || 'Please retry the recommendation action.',
      );
    } finally {
      setDoctorSyncRecommendationKey(null);
    }
  };

  const normalizeStatus = (status: string) => {
    if (!status) return '';
    const s = status.toLowerCase().replace('_', '-');
    if (s === 'in-progress' || s === 'inprogress') return 'in-progress';
    return s;
  };

  const handleAppointmentAction = async (appointmentId: string, action: string) => {
    if (appointmentAwaitingPayment && currentAppointment?.id === appointmentId && action !== 'cancel') {
      notifyAppointmentPaymentBlocked('Appointment workflow actions are locked until payment clears');
      return;
    }
    try {
      const token = localStorage.getItem('ehr_token');
      if (!token) return;

      switch (action) {
        case 'check-in':
          await ehrApi.updateAppointmentStatus(appointmentId, 'confirmed', token, tenantSlug!);
          showSuccess('Success', 'Patient checked in successfully');
          break;
        case 'start':
          await ehrApi.startAppointment(appointmentId, token, tenantSlug!);
          setCurrentAppointment(appointments.find(apt => apt.id === appointmentId) || null);
          showSuccess('Success', 'Appointment started');
          break;
        case 'complete':
          await ehrApi.completeAppointment(appointmentId, token, tenantSlug!);
          setCurrentAppointment(null);
          showSuccess('Success', 'Appointment completed');
          break;
        case 'cancel':
          await ehrApi.updateAppointmentStatus(appointmentId, 'cancelled', token, tenantSlug!);
          showSuccess('Success', 'Appointment cancelled');
          break;
      }
      
      fetchTodayAppointments();
    } catch (error) {
      console.error(`Error ${action} appointment:`, error);
      showError('Error', `Failed to ${action} appointment`);
    }
  };

  const handleVitalsSubmit = async () => {
    try {
      const token = localStorage.getItem('ehr_token');
      if (!token || !currentAppointment) return;

      // Here you would typically save vitals to the database
      // For now, we'll just show success
      showSuccess('Success', 'Patient vitals recorded');
      setShowVitalsModal(false);
      setVitalsForm({
        bloodPressure: '',
        heartRate: '',
        temperature: '',
        weight: '',
        height: '',
        oxygenSaturation: ''
      });
    } catch (error) {
      console.error('Error saving vitals:', error);
      showError('Error', 'Failed to save vitals');
    }
  };


  const handleReferralSubmit = async () => {
    try {
      const token = localStorage.getItem('ehr_token');
      if (!token || !currentReferralAppointment) return;

      // Add referral notes
      await ehrApi.updateAppointment(currentReferralAppointment.id, {
        notes: `REFERRED TO NURSE\nReason: ${referralReason}\nInstructions: ${referralInstructions}`
      }, token, tenantSlug!);

      // Create specific order based on referral reason
      const orderData = {
        patientId: currentReferralAppointment.patient.id,
        appointmentId: currentReferralAppointment.id,
        doctorId: currentUser?.id,
        orderType: 'procedure', // Default to procedure for nurse referrals via SNOMED
        orderName: referralReason,
        description: `Doctor referral: ${referralReason}`,
        instructions: referralInstructions || `Please perform ${referralReason.toLowerCase()} as requested by doctor`,
        priority: 'normal',
        snomedConceptId: referralSnomed?.conceptId,
        snomedTerm: referralSnomed?.preferredTerm || referralSnomed?.term,
        snomedModuleId: referralSnomed?.moduleId,
        snomedDefinitionStatus: referralSnomed?.definitionStatus,
      };

      const created = await ehrApi.createOrder(orderData, token, tenantSlug!);
      const orderId = created?.data?.order?.id;
      if (orderId) {
        await ehrApi.authorizeOrder(orderId, token, tenantSlug!);
      }
      
      showSuccess('Success', 'Referral created and orders sent to nurse');
      setShowReferralModal(false);
      setReferralReason('');
      setReferralSnomed(null);
      setReferralInstructions('');
      fetchTodayAppointments();
    } catch (error) {
      console.error('Error referring patient:', error);
      const anyErr: any = error as any;
      const msg = anyErr?.response?.data?.message || anyErr?.response?.data || 'Failed to refer patient to nurse';
      showError('Error', Array.isArray(msg) ? msg.join(', ') : msg);
    }
  };


  const formatTime = (dateString: string) => {
    return new Date(dateString).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  };

  const getCurrentAppointments = () => {
    return appointments.filter(apt => normalizeStatus(apt.status) === 'in-progress');
  };

  const getCompletedToday = () => {
    return appointments.filter(apt => normalizeStatus(apt.status) === 'completed');
  };

  const getDoctorActions = () => {
    return [
      { icon: LayoutDashboard, label: 'Dashboard', desc: 'Doctor overview', color: 'from-blue-500 to-indigo-500', route: 'doctor' },
      { icon: Route, label: 'Coordination', desc: 'Doctor sync and follow-through', color: 'from-indigo-500 to-blue-500', route: 'doctor/coordination' },
      { icon: Package, label: 'Modules', desc: 'Open specialty modules', color: 'from-cyan-500 to-blue-500', route: 'doctor/modules' },
      { icon: Users, label: 'Patients', desc: 'Patient management', color: 'from-emerald-500 to-teal-500', route: 'doctor/patients' },
      { icon: Activity, label: 'Workflows', desc: 'Automate care processes', color: 'from-violet-500 to-purple-500', action: 'workflows' },
      { icon: Mail, label: 'Messages', desc: 'Provider messaging & inbox', color: 'from-indigo-500 to-purple-500', action: 'messages' },
      { icon: Calendar, label: 'Appointments', desc: 'Schedule & manage', color: 'from-purple-500 to-indigo-500', route: 'doctor/appointments' },
      { icon: FileText, label: 'Treatment History', desc: 'Past treatments by you', color: 'from-blue-500 to-cyan-500', route: 'doctor/treatments' },
    ].filter((action) => isTenantRouteAvailable(tenantInfo, action.route));
  };

  const inProgressCount = getCurrentAppointments().length;
  const waitingCount = appointments.filter(a => normalizeStatus(a.status) === 'confirmed').length;

  const quickStats = [
    { label: 'Today\'s Appointments', value: appointments.length.toString(), icon: Calendar, color: 'text-blue-600' },
    { label: 'In Progress', value: inProgressCount.toString(), icon: Play, color: 'text-yellow-600' },
    { label: 'Completed', value: getCompletedToday().length.toString(), icon: CheckCircle, color: 'text-green-600' },
    { label: 'Waiting', value: waitingCount.toString(), icon: Clock, color: 'text-purple-600' },
  ];

  useEffect(() => {
    notifyTenantSubscriptionStatus(tenantInfo, { showWarning, showError });
  }, [tenantInfo, showWarning, showError]);

  if (!currentUser) return null;

  const modalOpen = showVitalsModal || showComprehensiveNotes || showReferralModal || showCarePlanModal;
  const billingSummary = tenantInfo?.billingSummary;
  const billingTone = getBillingToneClasses(billingSummary);
  const tenantDisplayName = formatTenantDisplayName(tenantSlug, tenantInfo?.clinicName);
  const tenantInitials = getBrandInitials(tenantDisplayName);
  const subscriptionMiniLabel = (() => {
    if (!billingSummary) return null;
    const days = billingSummary.daysUntilSuspension ?? billingSummary.daysRemaining;
    const ends = billingSummary.accessEndsAt
      ? new Date(billingSummary.accessEndsAt).toLocaleDateString('en-GB')
      : null;
    if (days !== null && days !== undefined && ends) return `${days}d · ends ${ends}`;
    if (days !== null && days !== undefined) return `${days}d remaining`;
    if (ends) return `ends ${ends}`;
    return null;
  })();
  const normalizedPath = location.pathname.replace(/\/+$/, '');
  const doctorBasePath = `/ehr/${tenantSlug}/doctor`;
  const isDoctorDashboardRoute = normalizedPath === doctorBasePath;
  const isDoctorCoordinationRoute = normalizedPath === `${doctorBasePath}/coordination`;
  const isDoctorModulesRoute = normalizedPath === `${doctorBasePath}/modules`;
  const isDoctorPatientsRoute = normalizedPath === `${doctorBasePath}/patients`;
  const isDoctorAppointmentsRoute = normalizedPath === `${doctorBasePath}/appointments`;
  const isDoctorTreatmentsRoute = normalizedPath === `${doctorBasePath}/treatments`;
  const isDoctorEmergencyRoute = normalizedPath === `${doctorBasePath}/emergency`;
  const isDoctorOperatingRoomRoute = normalizedPath === `${doctorBasePath}/operating-room`;
  const isDoctorPACURoute = normalizedPath === `${doctorBasePath}/pacu`;
  const isDoctorBedManagementRoute = normalizedPath === `${doctorBasePath}/bed-management`;
  const isDoctorMARRoute = normalizedPath === `${doctorBasePath}/mar`;
  const isDoctorBloodBankRoute = normalizedPath === `${doctorBasePath}/blood-bank`;
  const isDoctorSepsisRoute = normalizedPath === `${doctorBasePath}/sepsis`;
  const isDoctorInfectionControlRoute = normalizedPath === `${doctorBasePath}/infection-control`;
  const isDoctorRevenueCycleRoute = normalizedPath === `${doctorBasePath}/revenue-cycle`;
  const isDoctorCDIRoute = normalizedPath === `${doctorBasePath}/cdi`;
  const isDoctorPopulationHealthRoute = normalizedPath === `${doctorBasePath}/population-health`;
  const isDoctorHivRoute = normalizedPath === `${doctorBasePath}/hiv`;
  const isDoctorMaternityRoute = normalizedPath === `${doctorBasePath}/maternity`;
  const isDoctorOncologyRoute = normalizedPath === `${doctorBasePath}/oncology`;
  const isDoctorCardiologyRoute = normalizedPath === `${doctorBasePath}/cardiology`;
  const isDoctorOphthalmologyRoute = normalizedPath === `${doctorBasePath}/ophthalmology`;
  const isDoctorOrthopaedicsRoute = normalizedPath === `${doctorBasePath}/orthopaedics`;
  const isDoctorEntRoute = normalizedPath === `${doctorBasePath}/ent`;
  const isDoctorGastroenterologyRoute = normalizedPath === `${doctorBasePath}/gastroenterology`;
  const isDoctorRheumatologyRoute = normalizedPath === `${doctorBasePath}/rheumatology`;
  const isDoctorHaematologyRoute = normalizedPath === `${doctorBasePath}/haematology`;
  const isDoctorUrologyRoute = normalizedPath === `${doctorBasePath}/urology`;
  const isDoctorPhysiotherapyRoute = normalizedPath === `${doctorBasePath}/physiotherapy`;
  const isDoctorEndocrinologyRoute = normalizedPath === `${doctorBasePath}/endocrinology`;
  const isDoctorNcdComorbidityRoute = normalizedPath === `${doctorBasePath}/ncd-comorbidity`;
  const isDoctorPatientDetailRoute = normalizedPath.startsWith(`${doctorBasePath}/patients/`);
  const isDoctorTreatmentDetailRoute = normalizedPath.startsWith(`${doctorBasePath}/treatments/`);
  const isDoctorSpecialtyModuleRoute =
    isDoctorEmergencyRoute ||
    isDoctorOperatingRoomRoute ||
    isDoctorPACURoute ||
    isDoctorBedManagementRoute ||
    isDoctorMARRoute ||
    isDoctorBloodBankRoute ||
    isDoctorSepsisRoute ||
    isDoctorInfectionControlRoute ||
    isDoctorRevenueCycleRoute ||
    isDoctorCDIRoute ||
    isDoctorPopulationHealthRoute ||
    isDoctorHivRoute ||
    isDoctorMaternityRoute ||
    isDoctorOncologyRoute ||
    isDoctorCardiologyRoute ||
    isDoctorOphthalmologyRoute ||
    isDoctorOrthopaedicsRoute ||
    isDoctorEntRoute ||
    isDoctorGastroenterologyRoute ||
    isDoctorRheumatologyRoute ||
    isDoctorHaematologyRoute ||
    isDoctorUrologyRoute ||
    isDoctorPhysiotherapyRoute ||
    isDoctorEndocrinologyRoute ||
    isDoctorNcdComorbidityRoute;
  const isDoctorSubpageRoute =
    isDoctorPatientsRoute ||
    isDoctorAppointmentsRoute ||
    isDoctorTreatmentsRoute ||
    isDoctorSpecialtyModuleRoute ||
    isDoctorPatientDetailRoute ||
    isDoctorTreatmentDetailRoute;

  const headerTitle = isDoctorModulesRoute
    ? 'Doctor Modules'
    : isDoctorCoordinationRoute
    ? 'Doctor Coordination'
    : isDoctorPatientsRoute
    ? 'Patient Directory'
    : isDoctorPatientDetailRoute
    ? 'Patient Profile'
    : isDoctorAppointmentsRoute
    ? 'Appointment Management'
    : isDoctorTreatmentsRoute
    ? 'Treatment History'
    : isDoctorTreatmentDetailRoute
    ? 'Treatment Timeline'
    : isDoctorEmergencyRoute
    ? 'Emergency Department'
    : isDoctorOperatingRoomRoute
    ? 'Operating Room'
    : isDoctorPACURoute
    ? 'PACU'
    : isDoctorBedManagementRoute
    ? 'Bed Management & ADT'
    : isDoctorMARRoute
    ? 'Medication Administration Record (MAR)'
    : isDoctorBloodBankRoute
    ? 'Blood Bank Dashboard'
    : isDoctorSepsisRoute
    ? 'Sepsis Management & SEP-1 Bundle'
    : isDoctorInfectionControlRoute
    ? 'Infection Control & Epidemiology'
    : isDoctorRevenueCycleRoute
    ? 'Revenue Cycle Management'
    : isDoctorCDIRoute
    ? 'Clinical Documentation Improvement'
    : isDoctorPopulationHealthRoute
    ? 'Population Health'
    : isDoctorHivRoute
    ? 'HIV/AIDS Care'
    : isDoctorMaternityRoute
    ? 'Maternity & Obstetrics'
    : isDoctorOncologyRoute
    ? 'Oncology'
    : isDoctorCardiologyRoute
    ? 'Cardiology'
    : isDoctorOphthalmologyRoute
    ? 'Ophthalmology'
    : isDoctorOrthopaedicsRoute
    ? 'Orthopaedics'
    : isDoctorEntRoute
    ? 'ENT (Ear, Nose & Throat)'
    : isDoctorGastroenterologyRoute
    ? 'Gastroenterology'
    : isDoctorRheumatologyRoute
    ? 'Rheumatology'
    : isDoctorHaematologyRoute
    ? 'Haematology'
    : isDoctorUrologyRoute
    ? 'Urology'
    : isDoctorPhysiotherapyRoute
    ? 'Physiotherapy & Rehabilitation'
    : isDoctorEndocrinologyRoute
    ? 'Endocrinology'
    : isDoctorNcdComorbidityRoute
    ? 'NCD Comorbidity Profile'
    : 'Doctor Dashboard';

  const headerSubtitle = isDoctorModulesRoute
    ? 'Choose a specialty module and continue with live clinical operations.'
    : isDoctorCoordinationRoute
    ? 'Closed-loop handoffs, critical results, triage escalations, and doctor-routed execution.'
    : isDoctorPatientsRoute
    ? 'Manage patient records, demographics, and visit activity.'
    : isDoctorPatientDetailRoute
    ? 'Full clinical profile for the selected patient.'
    : isDoctorAppointmentsRoute
    ? 'Track and action doctor appointments with real-time status.'
    : isDoctorTreatmentsRoute
    ? 'Review completed treatments and past care activity.'
    : isDoctorTreatmentDetailRoute
    ? 'Chronological timeline of treatment events and orders.'
    : isDoctorEmergencyRoute
    ? 'Real-time ED tracking board, triage prioritization, and emergency care flow.'
    : isDoctorOperatingRoomRoute
    ? 'Surgical scheduling, operating room utilization, and case coordination.'
    : isDoctorPACURoute
    ? 'Post-anesthesia recovery monitoring, scoring, and discharge workflow.'
    : isDoctorBedManagementRoute
    ? 'Monitor occupancy, admissions, discharges, and transfers.'
    : isDoctorMARRoute
    ? 'Medication safety workflow with barcode checks, administration events, and compliance visibility.'
    : isDoctorBloodBankRoute
    ? 'Transfusion workflow, blood product coordination, and reaction safety monitoring.'
    : isDoctorSepsisRoute
    ? 'SEP-1 bundle execution, sepsis screening, and time-critical intervention tracking.'
    : isDoctorInfectionControlRoute
    ? 'Healthcare-associated infection surveillance, isolation controls, and epidemiology follow-through.'
    : isDoctorRevenueCycleRoute
    ? 'Charge capture, coding quality, and end-to-end revenue integrity visibility.'
    : isDoctorCDIRoute
    ? 'Documentation quality, physician query management, and DRG impact optimization.'
    : isDoctorPopulationHealthRoute
    ? 'Cohort risk stratification, preventive care outreach, and longitudinal outcomes tracking.'
    : isDoctorHivRoute
    ? 'Comprehensive HIV care, ARV regimen workflow, and longitudinal adherence monitoring.'
    : isDoctorMaternityRoute
    ? 'Maternal care pathways, high-risk pregnancies, and delivery-readiness coordination.'
    : isDoctorOncologyRoute
    ? 'Cancer care orchestration, regimens, infusion sessions, and adverse-event follow-through.'
    : isDoctorCardiologyRoute
    ? 'Cardiac risk stratification, diagnostics, and finance-gated care workflow.'
    : isDoctorOphthalmologyRoute
    ? 'Ocular encounters, visual acuity, imaging, procedures, and follow-up management.'
    : isDoctorOrthopaedicsRoute
    ? 'Fracture management, joint replacement tracking, DVT risk scoring, and rehab planning.'
    : isDoctorEntRoute
    ? 'ENT visits, audiometry, Centor tonsillitis score, and rhinosinusitis triage.'
    : isDoctorGastroenterologyRoute
    ? 'GI register, endoscopy records, Rockall upper GI bleed risk, and Child-Pugh cirrhosis classification.'
    : isDoctorRheumatologyRoute
    ? 'DAS28-guided treat-to-target, DMARD prescribing, gout protocol, and biologic TB pre-screen.'
    : isDoctorHaematologyRoute
    ? 'MCV-based anaemia workup, restrictive transfusion trigger, and Ann Arbor lymphoma staging.'
    : isDoctorUrologyRoute
    ? 'BPH IPSS management, renal stone algorithm, and age-adjusted PSA interpretation.'
    : isDoctorPhysiotherapyRoute
    ? 'Rehab referrals, session tracking, Barthel stroke rehab, and cardiac rehab phase planning.'
    : isDoctorEndocrinologyRoute
    ? 'Thyroid algorithm, adrenal crisis 6-step protocol, and levothyroxine dose calculator.'
    : isDoctorNcdComorbidityRoute
    ? 'Unified DM↔CKD↔CVD↔Retinopathy comorbidity profile with Framingham 10-year CVD risk.'
    : `Welcome back, Dr. ${currentUser?.lastName}`;
  const subpageHeroTone = isDoctorEmergencyRoute
    ? 'border-red-200/70 bg-gradient-to-r from-red-50 via-orange-50 to-red-100/70'
    : isDoctorOperatingRoomRoute
    ? 'border-indigo-200/70 bg-gradient-to-r from-indigo-50 via-purple-50 to-indigo-100/70'
    : isDoctorPACURoute
    ? 'border-purple-200/70 bg-gradient-to-r from-purple-50 via-violet-50 to-purple-100/70'
    : isDoctorBedManagementRoute
    ? 'border-blue-200/70 bg-gradient-to-r from-blue-50 via-cyan-50 to-blue-100/70'
    : isDoctorMARRoute
    ? 'border-cyan-200/70 bg-gradient-to-r from-cyan-50 via-blue-50 to-cyan-100/70'
    : isDoctorBloodBankRoute
    ? 'border-rose-200/70 bg-gradient-to-r from-red-50 via-rose-50 to-red-100/70'
    : isDoctorSepsisRoute
    ? 'border-orange-200/70 bg-gradient-to-r from-orange-50 via-red-50 to-orange-100/70'
    : isDoctorInfectionControlRoute
    ? 'border-emerald-200/70 bg-gradient-to-r from-green-50 via-emerald-50 to-green-100/70'
    : isDoctorRevenueCycleRoute
    ? 'border-emerald-200/70 bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-100/70'
    : isDoctorCDIRoute
    ? 'border-blue-200/70 bg-gradient-to-r from-blue-50 via-indigo-50 to-blue-100/70'
    : isDoctorPopulationHealthRoute
    ? 'border-teal-200/70 bg-gradient-to-r from-teal-50 via-cyan-50 to-teal-100/70'
    : isDoctorHivRoute
    ? 'border-red-200/70 bg-gradient-to-r from-red-50 via-orange-50 to-red-100/70'
    : isDoctorMaternityRoute
    ? 'border-pink-200/70 bg-gradient-to-r from-pink-50 via-rose-50 to-pink-100/70'
    : isDoctorOncologyRoute
    ? 'border-fuchsia-200/70 bg-gradient-to-r from-purple-50 via-fuchsia-50 to-rose-100/70'
    : isDoctorCardiologyRoute
    ? 'border-rose-200/70 bg-gradient-to-r from-red-50 via-rose-50 to-amber-100/70'
    : isDoctorOphthalmologyRoute
    ? 'border-sky-200/70 bg-gradient-to-r from-sky-50 via-indigo-50 to-blue-100/70'
    : isDoctorOrthopaedicsRoute
    ? 'border-slate-200/70 bg-gradient-to-r from-slate-50 via-gray-50 to-slate-100/70'
    : isDoctorEntRoute
    ? 'border-teal-200/70 bg-gradient-to-r from-teal-50 via-cyan-50 to-teal-100/70'
    : isDoctorGastroenterologyRoute
    ? 'border-amber-200/70 bg-gradient-to-r from-amber-50 via-orange-50 to-amber-100/70'
    : isDoctorRheumatologyRoute
    ? 'border-purple-200/70 bg-gradient-to-r from-purple-50 via-violet-50 to-purple-100/70'
    : isDoctorHaematologyRoute
    ? 'border-red-200/70 bg-gradient-to-r from-red-50 via-rose-50 to-red-100/70'
    : isDoctorUrologyRoute
    ? 'border-blue-200/70 bg-gradient-to-r from-blue-50 via-indigo-50 to-blue-100/70'
    : isDoctorPhysiotherapyRoute
    ? 'border-emerald-200/70 bg-gradient-to-r from-emerald-50 via-green-50 to-emerald-100/70'
    : isDoctorEndocrinologyRoute
    ? 'border-yellow-200/70 bg-gradient-to-r from-yellow-50 via-amber-50 to-yellow-100/70'
    : isDoctorNcdComorbidityRoute
    ? 'border-indigo-200/70 bg-gradient-to-r from-indigo-50 via-violet-50 to-indigo-100/70'
    : 'border-slate-200/70 bg-gradient-to-r from-white via-slate-50 to-blue-50';

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Sidebar */}
      <div className={`fixed left-0 top-0 h-full w-64 bg-gradient-to-b from-slate-800 via-slate-900 to-gray-900 border-r border-slate-700/50 z-50 transform transition-transform lg:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} flex flex-col`}>
        <div className="p-4 flex-1 overflow-y-auto">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3 min-w-0">
              {tenantInfo?.logoUrl ? (
                <div
                  className="h-14 w-14 shrink-0 rounded-2xl flex items-center justify-center overflow-hidden shadow-lg bg-white"
                  style={{
                    border: '1px solid color-mix(in srgb, var(--ehr-accent, #0AA98A) 45%, transparent)',
                    boxShadow: '0 0 0 3px color-mix(in srgb, var(--ehr-accent, #0AA98A) 18%, transparent)',
                  }}
                >
                  <img
                    src={tenantInfo.logoUrl}
                    alt={`${tenantDisplayName} logo`}
                    className="w-full h-full object-contain p-1.5"
                  />
                </div>
              ) : (
                <div
                  className="h-14 w-14 shrink-0 rounded-2xl flex items-center justify-center overflow-hidden shadow-lg"
                  style={{
                    border: '1px solid color-mix(in srgb, var(--ehr-accent, #0AA98A) 45%, transparent)',
                    boxShadow: '0 0 0 3px color-mix(in srgb, var(--ehr-accent, #0AA98A) 18%, transparent)',
                    background: 'linear-gradient(135deg, var(--ehr-accent, #0AA98A), color-mix(in srgb, var(--ehr-accent, #0AA98A) 50%, #0f172a))',
                  }}
                >
                  <span className="text-base font-bold tracking-wide text-white">{tenantInitials}</span>
                </div>
              )}
              <div className="min-w-0">
                <h2 className="font-bold text-white truncate">{tenantDisplayName}</h2>
                <p className="text-xs text-slate-300">Doctor Portal</p>
                {billingSummary && (
                  <span className={`mt-2 inline-flex rounded-full px-2 py-1 text-[10px] font-semibold ${billingTone.pill}`}>
                    {billingSummary.daysUntilSuspension ?? billingSummary.daysRemaining ?? 'N/A'}d
                  </span>
                )}
              </div>
            </div>
            <button onClick={() => setSidebarOpen(false)} className="lg:hidden">
              <X className="w-5 h-5 text-slate-400" />
            </button>
          </div>

          {/* Navigation */}
          <nav className="space-y-1">
            {getDoctorActions().map((action, index) => {
              const Icon = action.icon;
              const actionRoutePath = action.route ? `/ehr/${tenantSlug}/${action.route}`.replace(/\/+$/, '') : '';
              const isActive = Boolean(
                action.route &&
                  (action.route === 'doctor'
                    ? normalizedPath === actionRoutePath
                    : action.route === 'doctor/modules'
                    ? normalizedPath === actionRoutePath || isDoctorSpecialtyModuleRoute
                    : normalizedPath === actionRoutePath || normalizedPath.startsWith(`${actionRoutePath}/`))
              );
              
              return (
                <button
                  key={index}
                  onClick={() => {
                    if (action.route === 'doctor') {
                      setActiveTab('queue');
                      navigate(`/ehr/${tenantSlug}/doctor`);
                    } else if (action.route === 'doctor/coordination') {
                      navigate(`/ehr/${tenantSlug}/doctor/coordination`);
                    } else if (action.route === 'doctor/modules') {
                      navigate(`/ehr/${tenantSlug}/doctor/modules`);
                    } else if (action.route === 'doctor/patients') {
                      navigate(`/ehr/${tenantSlug}/doctor/patients`);
                    } else if (action.route === 'doctor/appointments') {
                      navigate(`/ehr/${tenantSlug}/doctor/appointments`);
                    } else if (action.route === 'doctor/treatments') {
                      navigate(`/ehr/${tenantSlug}/doctor/treatments`);
                    } else if (action.action === 'questionnaires') {
                      // Open questionnaire library - if no patient selected, show error
                      if (!currentAppointment?.patient?.id) {
                        showError('No Patient Selected', 'Please select a patient from your appointments first, then open the questionnaire library.');
                        setSidebarOpen(false);
                        return;
                      }
                      setShowQuestionnaireLibrary(true);
                      setSidebarOpen(false);
                    } else if (action.action === 'workflows') {
                      setShowWorkflowList(true);
                      setSidebarOpen(false);
                    } else if (action.action === 'care-plans') {
                      // Open care plan list - auto-select first patient if none selected
                      let patientId = currentAppointment?.patient?.id;
                      
                      if (!patientId && appointments.length > 0) {
                        // Auto-select first appointment's patient
                        patientId = appointments[0].patient?.id;
                        if (patientId) {
                          setCurrentAppointment(appointments[0]);
                          showSuccess('Patient Selected', `Showing care plans for ${appointments[0].patient.firstName} ${appointments[0].patient.lastName}`);
                        }
                      }
                      
                      if (!patientId) {
                        showError('No Patients Available', 'You have no appointments today. Care plans require a patient context.');
                      } else {
                        setCarePlanPatientId(patientId);
                        setShowCarePlanList(true);
                        setSidebarOpen(false);
                      }
                    } else if (action.action === 'referrals') {
                      // Open referral list - auto-select first patient if none selected
                      let patientId = currentAppointment?.patient?.id;
                      
                      if (!patientId && appointments.length > 0) {
                        // Auto-select first appointment's patient
                        patientId = appointments[0].patient?.id;
                        if (patientId) {
                          setCurrentAppointment(appointments[0]);
                          showSuccess('Patient Selected', `Showing referrals for ${appointments[0].patient.firstName} ${appointments[0].patient.lastName}`);
                        }
                      }
                      
                      if (!patientId) {
                        showError('No Patients Available', 'You have no appointments today. Referrals require a patient context.');
                      } else {
                        setShowReferralListModal(true);
                        setSidebarOpen(false);
                      }
                    } else if (action.action === 'documents') {
                      // Open document list - auto-select first patient if none selected
                      let patientId = currentAppointment?.patient?.id;
                      
                      if (!patientId && appointments.length > 0) {
                        // Auto-select first appointment's patient
                        patientId = appointments[0].patient?.id;
                        if (patientId) {
                          setCurrentAppointment(appointments[0]);
                          showSuccess('Patient Selected', `Showing documents for ${appointments[0].patient.firstName} ${appointments[0].patient.lastName}`);
                        }
                      }
                      
                      if (!patientId) {
                        showError('No Patients Available', 'You have no appointments today. Documents require a patient context.');
                      } else {
                        setShowDocumentListModal(true);
                        setSidebarOpen(false);
                      }
                    } else if (action.action === 'messages') {
                      // Open inbox
                      setShowInboxModal(true);
                      setSidebarOpen(false);
                    } else if (action.route) {
                      navigate(`/ehr/${tenantSlug}/${action.route}`);
                    }
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-200 ${
                    isActive
                      ? 'bg-gradient-to-r from-blue-500/20 to-indigo-500/20 border border-blue-500/30 text-white'
                      : 'text-slate-300 hover:bg-slate-800/50 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 flex-shrink-0" />
                  <div className="text-left min-w-0 flex-1">
                    <p className="font-medium truncate">{action.label}</p>
                  </div>
                  {action.action === 'messages' && unreadMessageCount > 0 && (
                    <span className="px-2 py-1 bg-blue-600 text-white text-xs font-semibold rounded-full">
                      {unreadMessageCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Logout Button - Fixed at bottom */}
        <div className="p-6 border-t border-slate-700/50">
          <button
            onClick={() => {
              window.dispatchEvent(new Event('ehr-logout'));
              localStorage.removeItem('ehr_token');
              localStorage.removeItem('ehr_user');
              localStorage.removeItem('ehr_tenant');
              navigate(`/ehr/${tenantSlug}`);
            }}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-slate-300 hover:bg-[#FCE7F3] hover:text-[#9D174D] transition-all duration-200"
          >
            <LogOut className="w-5 h-5 flex-shrink-0" />
            <span className="font-medium">Logout</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="lg:pl-64">
        {/* Top Header */}
        <header className="bg-gradient-to-r from-white/85 via-blue-50/80 to-indigo-50/80 backdrop-blur-sm border-b border-slate-200/50 sticky top-0 z-30">
          <div className="w-full max-w-full mx-auto px-2 sm:px-4 lg:px-6">
            <div className="flex items-center justify-between min-h-14 py-2 sm:min-h-16">
              <div className="flex min-w-0 items-center gap-3 sm:gap-4">
                <button
                  onClick={() => setSidebarOpen(true)}
                  className="lg:hidden p-2 rounded-lg text-slate-500 hover:bg-slate-100 transition-colors"
                >
                  <Menu className="w-5 h-5 text-slate-600" />
                </button>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-lg font-bold text-slate-900">{headerTitle}</h1>
                    {subscriptionMiniLabel && (
                      <span className={`inline-flex rounded-full px-2 py-1 text-[10px] font-semibold ${billingTone.pill}`}>
                        {subscriptionMiniLabel}
                      </span>
                    )}
                  </div>
                  <p className="text-xs leading-4 text-slate-600 whitespace-normal break-words">{headerSubtitle}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 sm:gap-4">
                {isDoctorDashboardRoute ? (
                  <>
                    <button
                      ref={noNativeButtonBackground}
                      onClick={() => setShowGuidelineSearch(!showGuidelineSearch)}
                      className={`appearance-none flex items-center space-x-2 px-3 py-2 rounded-lg transition-all duration-200 ${
                        showGuidelineSearch
                          ? 'bg-blue-100 text-blue-700'
                          : 'bg-white/50 hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      <Brain className="w-4 h-4" />
                      <span className="font-medium hidden sm:inline">AI Assistant</span>
                    </button>
                    <button
                      onClick={() => setShowAvailabilityManager(true)}
                      className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
                      title="Manage Availability"
                    >
                      <Calendar className="h-4 w-4" />
                      Availability
                      </button>
                      <LiteModeToggle />
                      <RealtimeStatusIndicator
                      isConnected={!connectionError}

                      lastUpdate={lastUpdate}
                      isUpdating={isUpdating}
                      error={connectionError}
                    />
                    <DatePicker
                      value={selectedDate}
                      onChange={setSelectedDate}
                    />
                    <button
                      onClick={() => {
                        fetchTodayAppointments();
                        fetchAuthorizedOrders();
                        loadDoctorSyncPanel();
                      }}
                      className="p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                    >
                      <RefreshCw className="w-5 h-5 text-slate-600" />
                    </button>
                    {/* Proactive AI Alert Bell */}
                    <ProactiveAlertBell
                      userId={currentUser?.id || ''}
                      token={localStorage.getItem('ehr_token') || ''}
                    />
                  </>
                ) : (
                  <>
                    <button
                      onClick={() => setShowInboxModal(true)}
                      className="hidden sm:inline-flex items-center gap-2 rounded-lg border border-indigo-500 bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700 shadow-sm"
                    >
                      <Mail className="h-4 w-4 text-white" />
                      Messages
                    </button>
                    <button
                      onClick={() => window.location.reload()}
                      className="p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                      title="Refresh page"
                    >
                      <RefreshCw className="w-5 h-5 text-slate-600" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Main Content Area */}
        <div className={`p-6 ${modalOpen ? 'pointer-events-none' : ''}`} aria-hidden={modalOpen}
        >
          {isDoctorDashboardRoute && (
            <>
            {/* Welcome hero */}
            {(() => {
              const h = new Date().getHours();
              const greeting = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
              const firstName = currentUser?.firstName || 'Doctor';
              const todayLabel = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
              const attentionCount = (criticalAlertCount || 0) + (doctorSyncSummary?.pending || 0) + (doctorOutcomeAnalytics?.doctorQueue?.pendingOlderThan24h || 0);
              return (
                <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-900 p-6 sm:p-8 text-white shadow-xl mb-6">
                  <div className="absolute -top-12 -right-12 h-48 w-48 rounded-full bg-indigo-500/20 blur-3xl" />
                  <div className="absolute -bottom-16 -left-10 h-48 w-48 rounded-full bg-cyan-500/10 blur-3xl" />
                  <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.24em] text-indigo-200/80">{todayLabel}</p>
                      <h2 className="mt-1 text-2xl font-bold sm:text-3xl">{greeting}, Dr {firstName}</h2>
                      <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-sm backdrop-blur-sm ring-1 ring-white/15">
                        {attentionCount > 0 ? (
                          <>
                            <AlertTriangle className="h-4 w-4 text-[#92400E]" />
                            <span><span className="font-bold">{attentionCount}</span> item{attentionCount === 1 ? '' : 's'} need your attention</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle className="h-4 w-4 text-emerald-300" />
                            <span>All clear — nothing flagged right now</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {criticalAlertCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('critical-alerts')}
                          className="inline-flex items-center gap-2 rounded-xl bg-red-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg transition hover:bg-red-600"
                        >
                          <AlertTriangle className="h-4 w-4" /> {criticalAlertCount} critical
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setActiveTab('queue')}
                        className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 shadow-lg transition hover:bg-slate-100"
                      >
                        <Users className="h-4 w-4" /> Patient queue
                      </button>
                      <button
                        type="button"
                        ref={noNativeButtonBackground}
                        onClick={() => setActiveTab('schedule')}
                        className="appearance-none inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-semibold text-white ring-1 ring-white/20 backdrop-blur-sm transition hover:bg-white/20"
                      >
                        <Calendar className="h-4 w-4" /> Schedule
                      </button>
                      <button
                        type="button"
                        ref={noNativeButtonBackground}
                        onClick={() => setShowInboxModal(true)}
                        className="appearance-none inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-semibold text-white ring-1 ring-white/20 backdrop-blur-sm transition hover:bg-white/20"
                      >
                        <Mail className="h-4 w-4" /> Messages
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
              {quickStats.map((stat, index) => {
                const Icon = stat.icon;
                const quickStatCardTone = stat.color.includes('blue')
                  ? 'bg-gradient-to-br from-blue-50 via-white to-cyan-100/70 border-blue-200/70'
                  : stat.color.includes('yellow')
                  ? 'bg-gradient-to-br from-amber-50 via-white to-orange-100/70 border-amber-200/70'
                  : stat.color.includes('green')
                  ? 'bg-gradient-to-br from-emerald-50 via-white to-teal-100/70 border-emerald-200/70'
                  : 'bg-gradient-to-br from-violet-50 via-white to-indigo-100/70 border-violet-200/70';
                return (
                  <button
                    key={index}
                    type="button"
                    onClick={() => setActiveTab('queue')}
                    className={`text-left backdrop-blur-sm rounded-2xl border p-6 hover:shadow-lg transition-all duration-300 ${quickStatCardTone}`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-slate-600">{stat.label}</p>
                        <p className="text-3xl font-bold text-slate-900">{stat.value}</p>
                      </div>
                      <div className={`p-3 rounded-xl bg-gradient-to-r ${stat.color.includes('blue') ? 'from-blue-500 to-cyan-500' : stat.color.includes('yellow') ? 'from-yellow-500 to-orange-500' : stat.color.includes('green') ? 'from-green-500 to-emerald-500' : 'from-purple-500 to-indigo-500'}`}>
                        <Icon className="w-6 h-6 text-white" />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            </>
          )}

          {isDoctorModulesRoute && (
            <div className="space-y-6 mb-10">
              <div className="rounded-2xl border border-sky-200/70 bg-gradient-to-r from-sky-50 via-white to-indigo-100/70 px-5 py-4">
                <h2 className="text-xl font-bold text-slate-900">Specialty Modules</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Open role-enabled modules from one place while keeping your doctor workspace context.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                {specialistModules.map((module) => {
                  const Icon = module.icon;
                  return (
                    <div
                      key={module.title}
                      className={`group relative overflow-hidden rounded-2xl border-4 ${module.border} bg-gradient-to-r ${module.gradient} shadow-lg transition-all duration-300 hover:shadow-2xl`}
                    >
                      <div className="absolute inset-0 opacity-0 group-hover:opacity-10 bg-white transition-opacity duration-300" />
                      <div className="relative flex h-full flex-col gap-4 p-5 text-white">
                        <div className="flex items-start gap-3">
                          <div className="p-3 bg-white/15 rounded-xl backdrop-blur-sm">
                            <Icon className="w-8 h-8 text-white" />
                          </div>
                          <div className="flex-1">
                            <h3 className="text-lg font-semibold leading-tight">{module.title}</h3>
                            <p className="text-sm text-white/80 mt-2">{module.description}</p>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {module.chips.map((chip) => (
                            <span
                              key={chip}
                              className="px-2.5 py-1 bg-white/20 rounded-full text-xs font-medium tracking-wide backdrop-blur-sm"
                            >
                              {chip}
                            </span>
                          ))}
                        </div>
                        <div className="mt-auto">
                          <button
                            onClick={() => {
                              if (module.requiresPaymentClearance && appointmentAwaitingPayment) {
                                notifyAppointmentPaymentBlocked(
                                  module.paymentLockedMessage || 'This specialist workflow is locked until payment clears.',
                                );
                                return;
                              }
                              if (module.route !== '#') {
                                navigate(module.route);
                              }
                            }}
                            className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2 bg-white rounded-xl font-semibold shadow hover:shadow-lg transition ${module.buttonTextColor} ${module.buttonHover}`}
                          >
                            <Icon className={`w-4 h-4 ${module.buttonTextColor}`} />
                            <span>{module.buttonLabel}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {isDoctorSubpageRoute && (
            <div className="space-y-6 mb-8">
              <div className={`rounded-2xl border px-5 py-4 shadow-sm ${subpageHeroTone}`}>
                <h2 className="text-xl font-bold text-slate-900">{headerTitle}</h2>
                <p className="mt-1 text-sm text-slate-600">{headerSubtitle}</p>
              </div>
              {isDoctorPatientsRoute && <DoctorPatientsList embedded />}
              {isDoctorPatientDetailRoute && <DoctorPatientDetail embedded />}
              {isDoctorAppointmentsRoute && <DoctorAppointmentManagement embedded />}
              {isDoctorTreatmentsRoute && <DoctorTreatmentHistory embedded />}
              {isDoctorTreatmentDetailRoute && <DoctorTreatmentHistoryDetail embedded />}
              {isDoctorEmergencyRoute && <EDDashboard />}
              {isDoctorOperatingRoomRoute && <ORDashboard />}
              {isDoctorPACURoute && <PACUDashboard />}
              {isDoctorBedManagementRoute && <BedManagementDashboard embedded />}
              {isDoctorMARRoute && <MARDashboard embedded />}
              {isDoctorBloodBankRoute && <BloodBankDashboard embedded />}
              {isDoctorSepsisRoute && <SepsisDashboard embedded />}
              {isDoctorInfectionControlRoute && <InfectionControlDashboard embedded />}
              {isDoctorRevenueCycleRoute && <RevenueCycleDashboard embedded />}
              {isDoctorCDIRoute && <CdiDashboard embedded />}
              {isDoctorPopulationHealthRoute && <PopulationHealthDashboard embedded />}
              {isDoctorHivRoute && <HIVDoctorDashboard embedded />}
              {isDoctorMaternityRoute && <MaternityDoctorDashboard embedded />}
              {isDoctorOncologyRoute && <OncologyDashboard embedded />}
              {isDoctorCardiologyRoute && <CardiologyDashboard embedded />}
              {isDoctorOphthalmologyRoute && <OphthalmologyDashboard embedded />}
              {isDoctorOrthopaedicsRoute && <OrthopaedicsDashboard />}
              {isDoctorEntRoute && <EntDashboard />}
              {isDoctorGastroenterologyRoute && <GastroenterologyDashboard />}
              {isDoctorRheumatologyRoute && <RheumatologyDashboard />}
              {isDoctorHaematologyRoute && <HaematologyDashboard />}
              {isDoctorUrologyRoute && <UrologyDashboard />}
              {isDoctorPhysiotherapyRoute && <PhysiotherapyDashboard />}
              {isDoctorEndocrinologyRoute && <EndocrinologyDashboard />}
              {isDoctorNcdComorbidityRoute && <NcdComorbiditydashboard />}
            </div>
          )}

          {(isDoctorDashboardRoute || isDoctorCoordinationRoute) && (
          <>
          {/* Tab Navigation */}
          {isDoctorDashboardRoute && (
          <div className="mb-8">
            <div className="bg-gradient-to-r from-slate-50 via-indigo-50 to-purple-50 rounded-2xl border-2 border-indigo-200 p-3 shadow-lg sticky top-16 z-20">
              <nav className="flex items-center justify-between gap-2 overflow-x-auto">
                <button
                  onClick={() => setActiveTab('queue')}
                  className={`group flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl text-sm font-bold transition-all whitespace-nowrap shadow-md hover:shadow-lg ${
                    activeTab === 'queue'
                      ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-emerald-200 scale-105'
                      : 'bg-white text-slate-700 border-2 border-emerald-200 hover:border-emerald-400 hover:text-emerald-700 hover:scale-105'
                  }`}
                >
                  <Users className={`w-5 h-5 ${activeTab === 'queue' ? 'text-white' : 'text-emerald-500 group-hover:text-emerald-700'}`} />
                  <span>Queue</span>
                </button>
                <button
                  onClick={() => setActiveTab('schedule')}
                  className={`group flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl text-sm font-bold transition-all whitespace-nowrap shadow-md hover:shadow-lg ${
                    activeTab === 'schedule'
                      ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-purple-200 scale-105'
                      : 'bg-white text-slate-700 border-2 border-purple-200 hover:border-purple-400 hover:text-purple-700 hover:scale-105'
                  }`}
                >
                  <Calendar className={`w-5 h-5 ${activeTab === 'schedule' ? 'text-white' : 'text-purple-500 group-hover:text-purple-700'}`} />
                  <span>Schedule</span>
                </button>
                <button
                  onClick={() => setActiveTab('my-patients')}
                  className={`group flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl text-sm font-bold transition-all whitespace-nowrap shadow-md hover:shadow-lg ${
                    activeTab === 'my-patients'
                      ? 'bg-gradient-to-r from-rose-600 to-pink-600 text-white shadow-rose-200 scale-105'
                      : 'bg-white text-slate-700 border-2 border-rose-200 hover:border-rose-400 hover:text-rose-700 hover:scale-105'
                  }`}
                >
                  <Bed className={`w-5 h-5 ${activeTab === 'my-patients' ? 'text-white' : 'text-rose-500 group-hover:text-rose-700'}`} />
                  <span>My Patients</span>
                  {admittedPatients.length > 0 && (
                    <span className="ml-1 px-2 py-0.5 bg-white/20 rounded-full text-xs">
                      {admittedPatients.length}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setActiveTab('current-appointment')}
                  className={`group flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl text-sm font-bold transition-all whitespace-nowrap shadow-md hover:shadow-lg ${
                    activeTab === 'current-appointment'
                      ? 'bg-gradient-to-r from-sky-600 to-cyan-600 text-white shadow-sky-200 scale-105'
                      : 'bg-white text-slate-700 border-2 border-sky-200 hover:border-sky-400 hover:text-sky-700 hover:scale-105'
                  }`}
              >
                <FileText className={`w-5 h-5 ${activeTab === 'current-appointment' ? 'text-white' : 'text-sky-500 group-hover:text-sky-700'}`} />
                <span>Appointment</span>
              </button>
              <button
                  onClick={() => setActiveTab('critical-alerts')}
                  className={`group relative flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl text-sm font-bold transition-all whitespace-nowrap shadow-md hover:shadow-lg ${
                    activeTab === 'critical-alerts'
                      ? 'bg-gradient-to-r from-red-600 to-rose-600 text-white shadow-red-200 scale-105'
                      : 'bg-white text-slate-700 border-2 border-red-200 hover:border-red-400 hover:text-red-700 hover:scale-105'
                  }`}
                >
                  <AlertTriangle className={`w-5 h-5 ${activeTab === 'critical-alerts' ? 'text-white' : 'text-red-500 group-hover:text-red-700'}`} />
                  <span>Alerts</span>
                  {criticalAlertCount > 0 && (
                    <span className="absolute -top-1 -right-1 bg-red-600 text-white text-xs font-bold rounded-full w-6 h-6 flex items-center justify-center animate-pulse shadow-lg">
                      {criticalAlertCount}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setActiveTab('imaging')}
                  className={`group flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl text-sm font-bold transition-all whitespace-nowrap shadow-md hover:shadow-lg ${
                    activeTab === 'imaging'
                      ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-violet-200 scale-105'
                      : 'bg-white text-slate-700 border-2 border-violet-200 hover:border-violet-400 hover:text-violet-700 hover:scale-105'
                  }`}
                >
                  <Activity className={`w-5 h-5 ${activeTab === 'imaging' ? 'text-white' : 'text-violet-500 group-hover:text-violet-700'}`} />
                  <span>Imaging</span>
                </button>
              </nav>
            </div>
          </div>
          )}

          {/* Tab Content */}
          {isDoctorCoordinationRoute && (
            <div className="space-y-6">
              {/* Critical Alert Banner */}
              {criticalAlertCount > 0 && (
                <div 
                  onClick={() => setActiveTab('critical-alerts')}
                  className="p-4 border-2 border-red-500 bg-red-50 rounded-xl flex items-center justify-between cursor-pointer hover:bg-red-100 transition-colors animate-pulse shadow-lg"
                >
                  <div className="flex items-center gap-3">
                    <AlertTriangle className="w-6 h-6 text-red-600" />
                    <div>
                      <div className="text-base font-bold text-red-900">🚨 CRITICAL LAB RESULTS PENDING</div>
                      <div className="text-sm text-red-700">Immediate attention required</div>
                    </div>
                  </div>
                  <span className="text-lg px-4 py-2 rounded-full bg-red-600 text-white font-bold">{criticalAlertCount}</span>
                </div>
              )}

              {/* Key Metrics Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* Today's Appointments */}
                <div className="bg-gradient-to-br from-blue-500 to-indigo-600 rounded-xl p-6 text-white shadow-lg hover:shadow-xl transition-shadow">
                  <div className="flex items-center justify-between mb-4">
                    <Calendar className="w-8 h-8 opacity-80" />
                    <span className="text-4xl font-bold">{appointments.length}</span>
                  </div>
                  <div className="text-sm opacity-90">Today's Appointments</div>
                  <div className="mt-2 flex items-center gap-4 text-xs">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {getCurrentAppointments().length} in progress
                    </span>
                    <span className="flex items-center gap-1">
                      <CheckCircle className="w-3 h-3" />
                      {appointments.filter(a => a.status === 'completed').length} completed
                    </span>
                  </div>
                </div>

                {/* Messages */}
                <div 
                  onClick={() => setShowInboxModal(true)}
                  className="bg-gradient-to-br from-purple-500 to-pink-600 rounded-xl p-6 text-white shadow-lg hover:shadow-xl transition-all cursor-pointer hover:scale-105"
                >
                  <div className="flex items-center justify-between mb-4">
                    <Mail className="w-8 h-8 opacity-80" />
                    <span className="text-4xl font-bold">{unreadMessageCount}</span>
                  </div>
                  <div className="text-sm opacity-90">Unread Messages</div>
                  <div className="mt-2 text-xs opacity-80">Click to open inbox</div>
                </div>

                {/* Pending Actions */}
                <div className="bg-gradient-to-br from-emerald-500 to-teal-600 rounded-xl p-6 text-white shadow-lg hover:shadow-xl transition-shadow">
                  <div className="flex items-center justify-between mb-4">
                    <FileText className="w-8 h-8 opacity-80" />
                    <span className="text-4xl font-bold">{authorizedOrders.length}</span>
                  </div>
                  <div className="text-sm opacity-90">Pending Orders</div>
                  <div className="mt-2 text-xs opacity-80">Awaiting nursing execution</div>
                </div>
              </div>

              <div className="bg-white/70 backdrop-blur-sm rounded-2xl border border-slate-200/50 p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">Doctor Synchronization Panel</h3>
                    <p className="text-sm text-slate-600">
                      Closed-loop doctor follow-through for handoffs, critical results, triage escalations, and doctor-routed order work.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={doctorSyncIncludeAcknowledged}
                        onChange={(event) => setDoctorSyncIncludeAcknowledged(event.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      Include acknowledged
                    </label>
                    <button
                      type="button"
                      onClick={loadDoctorSyncPanel}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <RefreshCw className={`w-4 h-4 ${doctorSyncLoading ? 'animate-spin' : ''}`} />
                      Refresh
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 mb-5">
                  {[
                    { key: 'all', label: 'All doctor sync', count: doctorSyncSummary.total },
                    { key: 'handoff', label: 'Handoffs', count: doctorSyncSummary.handoff },
                    { key: 'critical_results', label: 'Critical results', count: doctorSyncSummary.critical_results },
                    { key: 'triage', label: 'Triage', count: doctorSyncSummary.triage },
                    { key: 'orders', label: 'Orders', count: doctorSyncSummary.orders },
                    { key: 'coordination', label: 'Coordination', count: doctorSyncSummary.coordination },
                  ].map((focusOption) => (
                    <button
                      key={focusOption.key}
                      type="button"
                      onClick={() => setDoctorSyncFocus(focusOption.key as typeof doctorSyncFocus)}
                      className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                        doctorSyncFocus === focusOption.key
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      <span>{focusOption.label}</span>
                      <span className={`rounded-full px-2 py-0.5 text-xs ${doctorSyncFocus === focusOption.key ? 'bg-white/20' : 'bg-white text-slate-600'}`}>
                        {focusOption.count || 0}
                      </span>
                    </button>
                  ))}
                </div>

                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="rounded-lg bg-slate-100 px-3 py-1.5 font-semibold text-slate-700">Queue {doctorOutcomeAnalytics?.doctorQueue?.totalItems ?? doctorSyncSummary.total}</span>
                    <span className="rounded-lg bg-amber-50 px-3 py-1.5 font-semibold text-amber-700">Pending {doctorSyncSummary.pending}</span>
                    <span className="rounded-lg bg-rose-50 px-3 py-1.5 font-semibold text-rose-700">&gt;24h {doctorOutcomeAnalytics?.doctorQueue?.pendingOlderThan24h ?? 0}</span>
                    <span className="rounded-lg bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-700">CDSS {doctorOutcomeAnalytics?.cdssAdoption?.executionCoveragePercent ?? 0}%</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowDoctorMetrics((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    {showDoctorMetrics ? 'Hide metrics' : 'Show all metrics'}
                  </button>
                </div>

                {showDoctorMetrics && (
                  <div className="mb-5">
                    <DoctorSyncMetrics analytics={doctorOutcomeAnalytics} summary={doctorSyncSummary} />
                  </div>
                )}

                <NurseCrossModuleEscalations
                  items={doctorSyncItems}
                  summary={doctorSyncSummary}
                  loading={doctorSyncLoading}
                  acknowledgingTaskId={doctorSyncMaternityAcknowledgeId}
                  workflowActionItemId={doctorSyncWorkflowItemId}
                  recommendationActionKey={doctorSyncRecommendationKey}
                  onRefresh={loadDoctorSyncPanel}
                  onOpenWorkflow={handleDoctorOpenCrossModuleWorkflow}
                  onAcknowledgeMaternityTask={handleDoctorAcknowledgeMaternityTask}
                  onUpdateWorkflowStatus={handleDoctorUpdateWorkflowStatus}
                  onExecuteRecommendationAction={handleDoctorExecuteRecommendationAction}
                />

                {tenantSlug && localStorage.getItem('ehr_token') && (
                  <div className="mt-5">
                    <PostVisitEscalationQueue
                      tenantSlug={tenantSlug}
                      token={localStorage.getItem('ehr_token') || ''}
                      defaultRouteTarget="doctor"
                      compact
                    />
                  </div>
                )}
              </div>

            </div>
          )}

          {isDoctorDashboardRoute && (
          <>
          {activeTab === 'queue' && (
            <PatientQueue
              tenantSlug={tenantSlug!}
              token={localStorage.getItem('ehr_token') || ''}
              onAppointmentUpdate={fetchTodayAppointments}
              appointments={appointments}
              onAppointmentSelect={(appointment) => {
                setCurrentAppointment(appointment);
                // Switch to the main view tab to show appointment details
                setActiveTab('current-appointment');
              }}
            />
          )}

          {activeTab === 'schedule' && (
            <DoctorScheduleView
              tenantSlug={tenantSlug!}
              token={localStorage.getItem('ehr_token') || ''}
              onAppointmentUpdate={fetchTodayAppointments}
            />
          )}

          {activeTab === 'critical-alerts' && (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl shadow-lg p-6">
                <h2 className="text-2xl font-bold text-gray-900 mb-6 flex items-center">
                  <AlertTriangle className="w-6 h-6 text-red-600 mr-2" />
                  Critical Lab Results & Alerts
                </h2>
                <CriticalResultAlertPanel
                  tenantSlug={tenantSlug!}
                  token={localStorage.getItem('ehr_token') || ''}
                  showAllAlerts={false}
                />
              </div>

              <DoctorImagingResultsPanel
                tenantSlug={tenantSlug!}
                token={localStorage.getItem('ehr_token') || ''}
                statusFilter="critical"
                hideTabs
                compact
                title={`Critical Imaging Findings (${criticalImagingCount})`}
                onOpenStudy={openImagingStudy}
              />
            </div>
          )}

          {activeTab === 'current-appointment' && (
            <div className="space-y-4 max-h-[calc(100vh-200px)] overflow-y-auto">
              {currentAppointment ? (
                <>
                  {/* Compact Header with Quick Actions */}
                  <div className="bg-gradient-to-r from-indigo-600 to-purple-600 rounded-2xl p-5 text-white shadow-lg">
                    <div className="flex items-center justify-between flex-wrap gap-4">
                      <div className="flex-1 min-w-[200px]">
                        <h2 className="text-2xl font-bold mb-1">{currentAppointment.patient.firstName} {currentAppointment.patient.lastName}</h2>
                        <div className="flex items-center gap-4 text-sm opacity-90">
                          <span>ID: {currentAppointment.patient.patientNumber}</span>
                          <span>•</span>
                          <span>{formatTime(currentAppointment.appointmentDate)}</span>
                          <span>•</span>
                          <span className="capitalize">{currentAppointment.appointmentType}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          onClick={() => setShowVoiceConsultationModal(true)}
                          disabled={appointmentAwaitingPayment}
                          className="px-3 py-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2 text-sm text-white shadow-md animate-pulse-subtle"
                        >
                          <Mic className="w-4 h-4" />
                          AI Scribe
                        </button>
                        <button
                          ref={noNativeButtonBackground}
                          onClick={openClinicalNotesModal}
                          disabled={appointmentAwaitingPayment}
                          className="appearance-none px-3 py-2 bg-white/20 hover:bg-white/30 disabled:hover:bg-white/20 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2 text-sm backdrop-blur-sm"
                        >
                          <FileText className="w-4 h-4" />
                          Notes
                        </button>
                        <button
                          ref={noNativeButtonBackground}
                          onClick={openPrescriptionsModal}
                          disabled={appointmentAwaitingPayment}
                          className="appearance-none px-3 py-2 bg-white/20 hover:bg-white/30 disabled:hover:bg-white/20 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2 text-sm backdrop-blur-sm"
                        >
                          <Pill className="w-4 h-4" />
                          Rx
                        </button>
                        <button
                          onClick={openEnhancedLabOrderModal}
                          disabled={appointmentAwaitingPayment}
                          className="px-3 py-2 bg-gradient-to-r from-blue-500 to-indigo-500 hover:from-blue-600 hover:to-indigo-600 disabled:opacity-60 disabled:hover:from-blue-500 disabled:hover:to-indigo-500 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2 text-sm text-white shadow-md"
                        >
                          <TestTube className="w-4 h-4" />
                          Order Labs
                        </button>
                        <button
                          onClick={openImagingOrderModal}
                          disabled={appointmentAwaitingPayment}
                          className="px-3 py-2 bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 disabled:opacity-60 disabled:hover:from-purple-500 disabled:hover:to-pink-500 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2 text-sm text-white shadow-md"
                        >
                          <Camera className="w-4 h-4" />
                          🆕 Order Imaging
                        </button>
                        <button
                          onClick={openCarePlansModal}
                          disabled={appointmentAwaitingPayment}
                          className="px-3 py-2 bg-gradient-to-r from-teal-500 to-cyan-500 hover:from-teal-600 hover:to-cyan-600 disabled:opacity-60 disabled:hover:from-teal-500 disabled:hover:to-cyan-500 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2 text-sm text-white shadow-md"
                        >
                          <Target className="w-4 h-4" />
                          Care Plans
                        </button>
                        <button
                          onClick={() => setShowSmartFormsPanel(true)}
                          disabled={appointmentAwaitingPayment}
                          className="px-3 py-2 bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-600 hover:to-purple-600 disabled:opacity-60 disabled:hover:from-indigo-500 disabled:hover:to-purple-500 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2 text-sm text-white shadow-md"
                        >
                          <Activity className="w-4 h-4" />
                          WHO Forms
                        </button>
                        <button
                          onClick={() => setShowReferralListModal(true)}
                          disabled={appointmentAwaitingPayment}
                          className="px-3 py-2 bg-gradient-to-r from-blue-500 to-indigo-500 hover:from-blue-600 hover:to-indigo-600 disabled:opacity-60 disabled:hover:from-blue-500 disabled:hover:to-indigo-500 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2 text-sm text-white shadow-md"
                        >
                          <Send className="w-4 h-4" />
                          Referrals
                        </button>
                        <button
                          onClick={() => setShowDocumentListModal(true)}
                          disabled={appointmentAwaitingPayment}
                          className="px-3 py-2 bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 disabled:opacity-60 disabled:hover:from-purple-500 disabled:hover:to-pink-500 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2 text-sm text-white shadow-md"
                        >
                          <FileText className="w-4 h-4" />
                          Documents
                        </button>
                        <button
                          onClick={() => {
                            if (currentAppointment?.patient?.id) {
                              setSelectedPatientIdForPro(currentAppointment.patient.id);
                              setShowProScheduleModal(true);
                            }
                          }}
                          disabled={appointmentAwaitingPayment}
                          className="px-3 py-2 bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-600 hover:to-purple-600 disabled:opacity-60 disabled:hover:from-indigo-500 disabled:hover:to-purple-500 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2 text-sm text-white shadow-md"
                        >
                          <FileText className="w-4 h-4" />
                          Questionnaires
                        </button>
                        {/* Tier 1 Feature Buttons */}
                        <button
                          onClick={() => setShowConsentLibraryModal(true)}
                          disabled={appointmentAwaitingPayment}
                          className="px-3 py-2 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2 text-sm text-white shadow-md"
                          title="Manage patient consents"
                        >
                          <Shield className="w-4 h-4" />
                          Consents
                        </button>
                        <button
                          onClick={() => setShowImmunizationsModal(true)}
                          disabled={appointmentAwaitingPayment}
                          className="px-3 py-2 bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2 text-sm text-white shadow-md"
                          title="View immunization history"
                        >
                          <Syringe className="w-4 h-4" />
                          Immunizations
                        </button>
                        <button
                          onClick={() => setShowPathwaysModal(true)}
                          disabled={appointmentAwaitingPayment}
                          className="px-3 py-2 bg-gradient-to-r from-violet-500 to-purple-500 hover:from-violet-600 hover:to-purple-600 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2 text-sm text-white shadow-md"
                          title="Manage clinical pathways"
                        >
                          <Route className="w-4 h-4" />
                          Pathways
                        </button>
                        <button ref={noNativeButtonBackground} onClick={() => setShowLabResultsModal(true)} className="appearance-none px-3 py-2 bg-white/20 hover:bg-white/30 rounded-lg transition-colors flex items-center gap-2 text-sm backdrop-blur-sm">
                          <TestTube className="w-4 h-4" />
                          Lab Results
                        </button>
                        <button
                          onClick={openResultComparisonModal}
                          disabled={appointmentAwaitingPayment}
                          className="px-3 py-2 bg-gradient-to-r from-teal-500 to-cyan-500 hover:from-teal-600 hover:to-cyan-600 disabled:opacity-60 disabled:hover:from-teal-500 disabled:hover:to-cyan-500 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2 text-sm text-white shadow-md"
                        >
                          <TrendingUp className="w-4 h-4" />
                          🆕 Result Trends
                        </button>
                        <button
                          ref={noNativeButtonBackground}
                          onClick={openVitalsModal}
                          disabled={appointmentAwaitingPayment}
                          className="appearance-none px-3 py-2 bg-white/20 hover:bg-white/30 disabled:hover:bg-white/20 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2 text-sm backdrop-blur-sm"
                        >
                          <Activity className="w-4 h-4" />
                          Vitals
                        </button>
                        <button
                          ref={noNativeButtonBackground}
                          onClick={openProblemsModal}
                          disabled={appointmentAwaitingPayment}
                          className="appearance-none px-3 py-2 bg-white/20 hover:bg-white/30 disabled:hover:bg-white/20 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2 text-sm backdrop-blur-sm"
                        >
                          <Stethoscope className="w-4 h-4" />
                          Problems
                        </button>
                        <button
                          ref={noNativeButtonBackground}
                          onClick={openAllergiesModal}
                          disabled={appointmentAwaitingPayment}
                          className="appearance-none px-3 py-2 bg-white/20 hover:bg-white/30 disabled:hover:bg-white/20 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2 text-sm backdrop-blur-sm"
                        >
                          <AlertTriangle className="w-4 h-4" />
                          Allergies
                        </button>
                        <button
                          ref={noNativeButtonBackground}
                          onClick={openReferralModal}
                          disabled={appointmentAwaitingPayment}
                          className="appearance-none px-3 py-2 bg-white/20 hover:bg-white/30 disabled:hover:bg-white/20 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2 text-sm backdrop-blur-sm"
                        >
                          <Stethoscope className="w-4 h-4" />
                          Return to Nurse
                        </button>
                        <button
                          onClick={() => handleAppointmentAction(currentAppointment.id, 'complete')}
                          disabled={appointmentAwaitingPayment}
                          className="px-4 py-2 bg-green-500 hover:bg-green-600 disabled:opacity-60 disabled:hover:bg-green-500 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2 text-sm font-medium"
                        >
                          <CheckCircle className="w-4 h-4" />
                          Complete
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Compact Grid Layout - 3 Columns */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    {/* Risk Assessment Panel - Compact with Collapsible Sections */}
                    {patientRiskAssessment ? (
                      <div className="bg-gradient-to-br from-orange-50 to-amber-50 rounded-2xl border border-orange-200/50 p-5">
                        <div className="flex items-center justify-between mb-4">
                          <div className="flex items-center gap-2">
                            <div className="p-1.5 bg-gradient-to-r from-orange-500 to-amber-600 rounded-lg">
                              <AlertTriangle className="w-4 h-4 text-white" />
                            </div>
                            <div>
                              <h3 className="text-base font-bold text-slate-900">Risk Assessment</h3>
                            </div>
                          </div>
                          <button
                            ref={noNativeButtonBackground}
                            onClick={calculatePatientRisk}
                            disabled={loadingRiskAssessment}
                            className="appearance-none px-2 py-1 bg-white/70 hover:bg-white rounded text-xs font-medium text-orange-700 border border-orange-200 disabled:opacity-50"
                            title="Refresh Risk Assessment"
                          >
                            <RefreshCw className={`w-3 h-3 ${loadingRiskAssessment ? 'animate-spin' : ''}`} />
                          </button>
                        </div>

                        {patientRiskAssessment.governor_banner && (
                          <div className="mb-3 p-3 rounded-xl bg-red-50 border-2 border-red-300 flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                            <p className="text-xs font-semibold text-red-800">{patientRiskAssessment.governor_banner}</p>
                          </div>
                        )}


                        {/* Risk Score - Prominent Display */}
                        <div className="bg-white/90 rounded-xl p-4 border-2 border-orange-300/50 mb-3">
                          <p className="text-xs text-slate-600 mb-1">Overall Risk Score</p>
                          {(() => {
                            const riskFactors = patientRiskAssessment.factors || [];
                            // risk_level is 'unknown' when the CDSS engine had no
                            // scoreable inputs at all (no age/vitals/meds/diagnoses) —
                            // that's a real "not assessed" state, not a 0% low-risk
                            // score, so it must render distinctly rather than as a
                            // fabricated number.
                            const isUnassessed = patientRiskAssessment.risk_level === 'unknown' || riskFactors.length === 0;
                            const displayScore = riskFactors.length > 0
                              ? riskFactors.reduce((sum: number, f: any) => sum + (f.score || 0), 0) / riskFactors.length
                              : patientRiskAssessment.overall_score;

                            return (
                              <>
                                <div className="flex items-baseline gap-2">
                                  <p className={`text-3xl font-bold ${
                                    isUnassessed ? 'text-slate-400' :
                                    patientRiskAssessment.risk_level === 'critical' ? 'text-red-600' :
                                    patientRiskAssessment.risk_level === 'high' ? 'text-orange-600' :
                                    patientRiskAssessment.risk_level === 'moderate' ? 'text-yellow-600' :
                                    'text-green-600'
                                  }`}>
                                    {isUnassessed ? '—' : `${displayScore.toFixed(1)}%`}
                                  </p>
                                </div>
                                <span className={`text-xs px-2 py-1 rounded-full mt-2 inline-block ${
                                  isUnassessed ? 'bg-slate-100 text-slate-600' :
                                  patientRiskAssessment.risk_level === 'critical' ? 'bg-red-100 text-red-700' :
                                  patientRiskAssessment.risk_level === 'high' ? 'bg-orange-100 text-orange-700' :
                                  patientRiskAssessment.risk_level === 'moderate' ? 'bg-yellow-100 text-yellow-700' :
                                  'bg-green-100 text-green-700'
                                }`}>
                                  {isUnassessed ? 'INSUFFICIENT DATA' : `${patientRiskAssessment.risk_level.toUpperCase()} RISK`}
                                </span>
                                {isUnassessed ? (
                                  <p className="text-xs text-slate-500 mt-2">
                                    Not enough data to score this patient — record age, vitals, medications, or diagnoses to enable risk calculation.
                                  </p>
                                ) : (
                                  <div className="mt-2">
                                    <RiskTierBadge
                                      tier={
                                        patientRiskAssessment.risk_level === 'critical' ? 'critical'
                                        : patientRiskAssessment.risk_level === 'high' ? 'high'
                                        : patientRiskAssessment.risk_level === 'moderate' ? 'medium'
                                        : 'low'
                                      }
                                      compositeScore={displayScore / 100}
                                      compact
                                    />
                                  </div>
                                )}
                                {patientRiskAssessment.readmission_assessment?.suppressed && (
                                  <p className="text-xs text-red-700 mt-2">
                                    The {displayScore.toFixed(1)}% figure above is the pre-deterioration readmission
                                    score — deferred, not a current low-risk reading. {patientRiskAssessment.readmission_assessment.reason}
                                  </p>
                                )}
                                {riskFactors.length > 0 && (
                                  <div className="mt-2 pt-2 border-t border-orange-200">
                                    <div className="grid grid-cols-2 gap-1 text-xs">
                                      {riskFactors.slice(0, 4).map((factor: any, idx: number) => (
                                        <div key={idx} className="flex items-center justify-between">
                                          <span className="text-slate-600 capitalize">{factor.category || factor.model?.split(' ')[0] || 'Risk'}:</span>
                                          <span className={`font-semibold ${
                                            factor.level === 'high' || factor.level === 'critical' ? 'text-orange-600' :
                                            factor.level === 'moderate' ? 'text-yellow-600' :
                                            'text-green-600'
                                          }`}>
                                            {factor.score?.toFixed(1)}%
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </div>

                        {/* Collapsible Sections */}
                        <div className="space-y-2">
                          {/* Historical Context - Collapsible */}
                          {patientRiskAssessment.historical_context && (
                            <div className="bg-white/70 rounded-lg border border-orange-200/50 overflow-hidden">
                              <button
                                ref={noNativeButtonBackground}
                                onClick={() => setExpandedSections({...expandedSections, riskDetails: !expandedSections.riskDetails})}
                                className="appearance-none w-full flex items-center justify-between p-2 text-xs font-semibold text-slate-700 hover:bg-white/50 transition-colors"
                              >
                                <span>History & Context</span>
                                {expandedSections.riskDetails ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                              </button>
                              {expandedSections.riskDetails && (
                                <div className="p-2 pt-0 border-t border-orange-200/50">
                                  <div className="grid grid-cols-2 gap-1 text-xs">
                                    <div><span className="text-slate-500">Visits:</span> <span className="font-semibold">{patientRiskAssessment.historical_context.total_visits}</span></div>
                                    {patientRiskAssessment.historical_context.days_since_last_visit !== null && (
                                      <div><span className="text-slate-500">Days Since:</span> <span className="font-semibold">{patientRiskAssessment.historical_context.days_since_last_visit}</span></div>
                                    )}
                                    {patientRiskAssessment.historical_context.previous_admissions > 0 && (
                                      <div><span className="text-slate-500">Admissions:</span> <span className="font-semibold">{patientRiskAssessment.historical_context.previous_admissions}</span></div>
                                    )}
                                    {patientRiskAssessment.historical_context.ed_visits > 0 && (
                                      <div><span className="text-slate-500">ED Visits:</span> <span className="font-semibold">{patientRiskAssessment.historical_context.ed_visits}</span></div>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Vital Trends - Collapsible */}
                          {patientRiskAssessment.trends && patientRiskAssessment.trends.trends && Object.keys(patientRiskAssessment.trends.trends).length > 0 && (
                            <div className="bg-white/70 rounded-lg border border-orange-200/50 overflow-hidden">
                              <button
                                ref={noNativeButtonBackground}
                                onClick={() => setExpandedSections({...expandedSections, trends: !expandedSections.trends})}
                                className="appearance-none w-full flex items-center justify-between p-2 text-xs font-semibold text-slate-700 hover:bg-white/50 transition-colors"
                              >
                                <span>Vital Trends</span>
                                {expandedSections.trends ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                              </button>
                              {expandedSections.trends && (
                                <div className="p-2 pt-0 border-t border-orange-200/50 space-y-1">
                                  {Object.entries(patientRiskAssessment.trends.trends).slice(0, 5).map(([key, trend]: [string, any]) => (
                                    <div key={key} className="flex items-center justify-between text-xs">
                                      <span className="text-slate-700 capitalize">{key.replace(/([A-Z])/g, ' $1').trim()}:</span>
                                      <span className={`font-semibold ${
                                        trend.trend === 'worsening' || trend.trend === 'increasing' ? 'text-red-600' :
                                        trend.trend === 'improving' || trend.trend === 'decreasing' ? 'text-green-600' :
                                        'text-yellow-600'
                                      }`}>
                                        {trend.trend}
                                      </span>
                                    </div>
                                  ))}
                                  {patientRiskAssessment.trends.alerts && patientRiskAssessment.trends.alerts.length > 0 && (
                                    <div className="mt-2 pt-2 border-t border-orange-200">
                                      {patientRiskAssessment.trends.alerts.slice(0, 1).map((alert: string, idx: number) => (
                                        <p key={idx} className="text-xs text-red-700 flex items-start gap-1">
                                          <AlertCircle className="w-3 h-3 mt-0.5 flex-shrink-0" />
                                          <span>{alert}</span>
                                        </p>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Visit Patterns - Collapsible */}
                          {patientRiskAssessment.visit_patterns && patientRiskAssessment.visit_patterns.patterns && (
                            <div className="bg-white/70 rounded-lg border border-orange-200/50 overflow-hidden">
                              <button
                                ref={noNativeButtonBackground}
                                onClick={() => setExpandedSections({...expandedSections, patterns: !expandedSections.patterns})}
                                className="appearance-none w-full flex items-center justify-between p-2 text-xs font-semibold text-slate-700 hover:bg-white/50 transition-colors"
                              >
                                <span>Visit Patterns</span>
                                {expandedSections.patterns ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                              </button>
                              {expandedSections.patterns && (
                                <div className="p-2 pt-0 border-t border-orange-200/50 text-xs space-y-1">
                                  {patientRiskAssessment.visit_patterns.patterns.visit_frequency && (
                                    <>
                                      <div className="flex justify-between">
                                        <span className="text-slate-600">Frequency:</span>
                                        <span className="font-semibold capitalize">{patientRiskAssessment.visit_patterns.patterns.visit_frequency.frequency_category}</span>
                                      </div>
                                      <div className="flex justify-between">
                                        <span className="text-slate-600">Interval:</span>
                                        <span className="font-semibold">{patientRiskAssessment.visit_patterns.patterns.visit_frequency.average_interval_days} days</span>
                                      </div>
                                    </>
                                  )}
                                  {patientRiskAssessment.visit_patterns.patterns.recurring_diagnoses && patientRiskAssessment.visit_patterns.patterns.recurring_diagnoses.length > 0 && (
                                    <div className="pt-2 border-t border-orange-200">
                                      <p className="text-slate-600 mb-1 font-semibold">Recurring:</p>
                                      {patientRiskAssessment.visit_patterns.patterns.recurring_diagnoses.slice(0, 3).map((diag: any, idx: number) => (
                                        <div key={idx} className="flex justify-between">
                                          <span className="text-slate-700">{diag.diagnosis}</span>
                                          <span className="text-slate-500">({diag.count}x)</span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Recommendations - Collapsible */}
                          {patientRiskAssessment.recommendations && patientRiskAssessment.recommendations.length > 0 && (
                            <div className="bg-white/70 rounded-lg border border-orange-200/50 overflow-hidden">
                              <button
                                ref={noNativeButtonBackground}
                                onClick={() => setExpandedSections({...expandedSections, recommendations: !expandedSections.recommendations})}
                                className="appearance-none w-full flex items-center justify-between p-2 text-xs font-semibold text-slate-700 hover:bg-white/50 transition-colors"
                              >
                                <span>Recommendations ({patientRiskAssessment.recommendations.length})</span>
                                {expandedSections.recommendations ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                              </button>
                              {expandedSections.recommendations && (
                                <div className="p-2 pt-0 border-t border-orange-200/50">
                                  <ul className="space-y-1 text-xs text-slate-700">
                                    {patientRiskAssessment.recommendations.slice(0, 5).map((rec: string, idx: number) => (
                                      <li key={idx} className="flex items-start gap-2">
                                        <span className="text-orange-600 mt-0.5">•</span>
                                        <span>{rec}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="bg-white/70 backdrop-blur-sm rounded-2xl border border-slate-200/50 p-5 flex items-center justify-center min-h-[150px]">
                        <p className="text-slate-500 text-xs text-center">Click "Refresh" to calculate risk assessment</p>
                      </div>
                    )}

                    {/* Pre-Chart AI Panel (Sprint 64) */}
                    <PreChartPanel
                      appointmentId={currentAppointment.id}
                      token={localStorage.getItem('ehr_token') || ''}
                      tenantSlug={tenantSlug!}
                    />

                    {/* Ambient AI Bar (Sprint 63) */}
                    <AmbientBar
                      patientId={currentAppointment.patient.id}
                      providerId={currentUser?.id || ''}
                      appointmentId={currentAppointment.id}
                      tenantSlug={tenantSlug!}
                      token={localStorage.getItem('ehr_token') || ''}
                    />

                    {/* Clinical Alerts - Compact */}
                    {(() => {
                      const latestVitals = vitalsData[currentAppointment.patient.id]?.[0];
                      const vitalsForAlert: VitalsData | undefined = latestVitals ? {
                        bloodPressure: latestVitals.bloodPressure || undefined,
                        heartRate: latestVitals.heartRate || undefined,
                        temperature: latestVitals.temperature || undefined,
                        oxygenSaturation: latestVitals.oxygenSaturation || undefined,
                        respiratoryRate: latestVitals.respiratoryRate || undefined,
                        bloodGlucose: latestVitals.bloodGlucose || undefined
                      } : undefined;

                      return (
                        <div className="bg-white/70 backdrop-blur-sm rounded-2xl border border-slate-200/50 p-5">
                          <h3 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 text-red-600" />
                            Clinical Alerts
                          </h3>
                          <ClinicalAlerts
                            vitals={vitalsForAlert}
                            allergies={allergies}
                          />
                        </div>
                      );
                    })()}

                    {/* PRO Alerts - Patient-Reported Outcomes */}
                    {currentAppointment && (
                      <div className="bg-white/70 backdrop-blur-sm rounded-2xl border border-slate-200/50 p-5">
                        <div className="flex items-center justify-between mb-3">
                          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                            <FileText className="w-4 h-4 text-purple-600" />
                            Patient-Reported Outcomes
                          </h3>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => {
                                if (!currentAppointment?.patient?.id) {
                                  showError('No Patient Selected', 'Please select a patient first');
                                  return;
                                }
                                setShowQuestionnaireLibrary(true);
                              }}
                              className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-1"
                              title="Assign Questionnaire"
                            >
                              <FileText className="w-3 h-3" />
                              Assign
                            </button>
                            <button
                              onClick={() => setShowProViewerModal(true)}
                              className="px-3 py-1.5 text-xs font-semibold bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors flex items-center gap-1"
                            >
                              <Eye className="w-3 h-3" />
                              View All
                            </button>
                          </div>
                        </div>
                        <ProAlerts
                          patientId={currentAppointment.patient.id}
                          tenantSlug={tenantSlug!}
                          token={localStorage.getItem('ehr_token') || ''}
                          onAlertClick={() => setShowProViewerModal(true)}
                        />
                      </div>
                    )}

                    {/* AI Order Intelligence */}
                    {problems.length > 0 && (
                      <OrderIntelligencePanel
                        diagnoses={problems.map((p: any) => p.problemName || p.name || '').filter(Boolean)}
                        patientAge={currentAppointment.patient.dateOfBirth
                          ? Math.floor((Date.now() - new Date(currentAppointment.patient.dateOfBirth).getTime()) / (1000 * 60 * 60 * 24 * 365.25))
                          : undefined}
                        encounterType={currentAppointment.appointmentType || 'outpatient'}
                        token={localStorage.getItem('ehr_token') || ''}
                        tenantSlug={tenantSlug!}
                      />
                    )}

                    {/* Chart Sidebar - Compact */}
                    <div className="lg:col-span-1">
                      <ChartSidebar
                        appointment={{ ...currentAppointment, notes: JSON.stringify({ problems, allergies }) }}
                        vitals={vitalsData[currentAppointment.patient.id] || []}
                        labOrders={authorizedOrders.filter(o => o.patientId === currentAppointment.patient.id)}
                      />
                    </div>
                  </div>

                  {/* Allergies & Orders - Compact Row */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Allergies Section - Compact */}
                    <div className="bg-white/70 backdrop-blur-sm rounded-2xl border border-slate-200/50 p-5">
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-rose-600" />
                          <h3 className="text-base font-bold text-slate-900">Allergies</h3>
                        </div>
                        <button
                          onClick={openAllergiesModal}
                          disabled={appointmentAwaitingPayment}
                          className="text-xs text-rose-600 hover:text-rose-800 disabled:hover:text-rose-600 disabled:opacity-60 disabled:cursor-not-allowed font-medium"
                        >
                          Manage
                        </button>
                      </div>
                      {allergies.length === 0 ? (
                        <p className="text-xs text-slate-500">No known allergies</p>
                      ) : (
                        <div className="space-y-2 max-h-48 overflow-y-auto">
                          {allergies.slice(0, 5).map((a: any) => (
                            <div key={a.id} className="p-2 border border-slate-200 rounded-lg text-xs">
                              <div className="flex items-center justify-between">
                                <div className="font-semibold text-slate-900">{a.allergenTerm || a.allergen || 'Unknown Allergen'}</div>
                                {a.severity && (
                                  <span className={`px-2 py-0.5 rounded-full border text-xs ${
                                    a.severity === 'severe' ? 'bg-red-50 text-red-700 border-red-200' : 
                                    a.severity === 'moderate' ? 'bg-orange-50 text-orange-700 border-orange-200' : 
                                    'bg-yellow-50 text-yellow-700 border-yellow-200'
                                  }`}>
                                    {a.severity}
                                  </span>
                                )}
                              </div>
                              {(a.reactionTerm || a.reaction) && (
                                <div className="text-xs text-slate-600 mt-1">{a.reactionTerm || a.reaction}</div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Recent Orders Section - Compact */}
                    <div className="bg-white/70 backdrop-blur-sm rounded-2xl border border-slate-200/50 p-5">
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <TestTube className="w-4 h-4 text-violet-600" />
                          <h3 className="text-base font-bold text-slate-900">Recent Orders</h3>
                        </div>
                        <button onClick={() => fetchAuthorizedOrders()} className="p-1 hover:bg-slate-100 rounded transition-colors" title="Refresh">
                          <RefreshCw className="w-3 h-3 text-slate-600" />
                        </button>
                      </div>
                      {(() => {
                        const patientOrders = authorizedOrders.filter(o => o.patientId === currentAppointment.patient.id);
                        return patientOrders.length === 0 ? (
                          <p className="text-xs text-slate-500">No recent orders</p>
                        ) : (
                          <div className="space-y-2 max-h-48 overflow-y-auto">
                            {patientOrders.slice(0, 6).map((o: any) => (
                              <div key={o.id} className="p-2 border border-slate-200 rounded-lg text-xs">
                                <div className="flex items-center justify-between">
                                  <div className="flex-1 min-w-0">
                                    <div className="font-semibold text-slate-900 truncate">{o.orderName}</div>
                                    <div className="text-xs text-slate-600 mt-0.5">
                                      {o.orderType === 'lab_test' ? 'Lab' : o.orderType === 'medication' ? 'Rx' : o.orderType} • {o.priority}
                                    </div>
                                  </div>
                                  <span className={`px-2 py-0.5 rounded-full border text-xs ml-2 flex-shrink-0 ${
                                    o.status === 'authorized' ? 'bg-blue-50 text-blue-700 border-blue-200' :
                                    o.status === 'completed' ? 'bg-green-50 text-green-700 border-green-200' :
                                    o.status === 'in_progress' ? 'bg-yellow-50 text-yellow-700 border-yellow-200' :
                                    'bg-gray-50 text-gray-700 border-gray-200'
                                  }`}>
                                    {o.status}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </>
              ) : (
                <div className="bg-white/70 backdrop-blur-sm rounded-2xl border border-slate-200/50 p-8 text-center text-slate-600">
                  No in-progress appointment found for you today.
                </div>
              )}
            </div>
          )}

          {/* Imaging Tab */}
          {activeTab === 'my-patients' && (
            <div className="space-y-6">
              {/* Header */}
              <div className="bg-gradient-to-br from-rose-600 via-pink-600 to-fuchsia-600 rounded-3xl p-8 text-white shadow-2xl">
                <div className="flex items-center gap-4">
                  <div className="p-4 bg-white/20 backdrop-blur-sm rounded-2xl">
                    <Bed className="w-10 h-10" />
                  </div>
                  <div>
                    <h2 className="text-3xl font-bold mb-2">My Admitted Patients</h2>
                    <p className="text-rose-100">
                      Patients currently under your care • No appointments needed for inpatient rounds
                    </p>
                  </div>
                </div>
                
                <div className="grid grid-cols-3 gap-4 mt-6">
                  <div className="bg-white/10 backdrop-blur-sm rounded-xl p-4">
                    <div className="text-3xl font-bold mb-1">{admittedPatients.length}</div>
                    <div className="text-rose-100 text-sm">Total Patients</div>
                  </div>
                  <div className="bg-white/10 backdrop-blur-sm rounded-xl p-4">
                    <div className="text-3xl font-bold mb-1">
                      {admittedPatients.filter((p: any) => p.admission_status === 'active').length}
                    </div>
                    <div className="text-rose-100 text-sm">Active Admissions</div>
                  </div>
                  <div className="bg-white/10 backdrop-blur-sm rounded-xl p-4">
                    <div className="text-3xl font-bold mb-1">
                      {admittedPatients.reduce((sum: number, p: any) => {
                        if (!p.admission_date) return sum;
                        const admitDate = new Date(p.admission_date);
                        if (isNaN(admitDate.getTime())) return sum;
                        const days = Math.floor((new Date().getTime() - admitDate.getTime()) / (1000 * 60 * 60 * 24));
                        return sum + (isNaN(days) ? 0 : Math.max(0, days));
                      }, 0)}
                    </div>
                    <div className="text-rose-100 text-sm">Total Patient Days</div>
                  </div>
                </div>
              </div>

              {/* Admitted Patients List */}
              {loadingAdmitted ? (
                <div className="text-center py-12">
                  <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-rose-600 mx-auto mb-4"></div>
                  <p className="text-slate-600">Loading your patients...</p>
                </div>
              ) : admittedPatients.length === 0 ? (
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-12 text-center">
                  <Bed className="w-20 h-20 text-slate-300 mx-auto mb-4" />
                  <h3 className="text-xl font-bold text-slate-700 mb-2">No Admitted Patients</h3>
                  <p className="text-slate-500 mb-6">
                    You don't have any patients currently admitted under your care.
                  </p>
                  <button
                    onClick={() => navigate(`/ehr/${tenantSlug}/doctor/bed-management`)}
                    className="px-6 py-3 bg-gradient-to-r from-rose-600 to-pink-600 text-white rounded-xl hover:shadow-lg transition font-medium"
                  >
                    Go to Bed Management
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {admittedPatients.map((patient: any) => {
                    // Calculate days admitted with proper validation
                    const admitDate = patient.admission_date ? new Date(patient.admission_date) : null;
                    const daysAdmitted = admitDate && !isNaN(admitDate.getTime()) 
                      ? Math.max(0, Math.floor((new Date().getTime() - admitDate.getTime()) / (1000 * 60 * 60 * 24)))
                      : 0;
                    
                    const formattedDate = admitDate && !isNaN(admitDate.getTime())
                      ? admitDate.toLocaleDateString()
                      : 'N/A';
                    
                    return (
                      <button
                        key={patient.id}
                        onClick={() => {
                          navigate(`/ehr/${tenantSlug}/admitted-patient`, { 
                            state: { 
                              admission: {
                                ...patient,
                                patient_first_name: patient.patient_first_name,
                                patient_last_name: patient.patient_last_name,
                                patient_id: patient.patient_id,
                              }
                            } 
                          });
                        }}
                        className="bg-white rounded-2xl shadow-md hover:shadow-xl border border-slate-200 p-6 text-left transition-all hover:scale-105 hover:border-rose-300"
                      >
                        {/* Patient Header */}
                        <div className="flex items-start justify-between mb-4">
                          <div>
                            <h3 className="text-lg font-bold text-slate-900 mb-1">
                              {patient.patient_first_name} {patient.patient_last_name}
                            </h3>
                            <p className="text-sm text-slate-500">{patient.admission_number}</p>
                          </div>
                          <div className="px-3 py-1 bg-rose-100 text-rose-700 rounded-full text-xs font-medium">
                            Day {daysAdmitted}
                          </div>
                        </div>

                        {/* Bed & Ward */}
                        <div className="flex items-center gap-4 mb-4">
                          <div className="flex items-center gap-2 text-sm">
                            <Bed className="w-4 h-4 text-indigo-600" />
                            <span className="font-medium text-slate-700">{patient.bed_number || 'Unassigned'}</span>
                          </div>
                          <div className="flex items-center gap-2 text-sm">
                            <Home className="w-4 h-4 text-purple-600" />
                            <span className="font-medium text-slate-700">{patient.ward_name || patient.current_ward || 'N/A'}</span>
                          </div>
                        </div>

                        {/* Diagnosis */}
                        <div className="bg-slate-50 rounded-lg p-3 mb-4">
                          <div className="text-xs text-slate-500 mb-1">Primary Diagnosis</div>
                          <div className="text-sm font-medium text-slate-900">
                            {patient.admitting_diagnosis || 'Not specified'}
                          </div>
                        </div>

                        {/* Quick Stats */}
                        <div className="grid grid-cols-2 gap-3">
                          <div className="text-center bg-blue-50 rounded-lg p-2">
                            <div className="text-xs text-blue-600 mb-1">Admitted</div>
                            <div className="text-sm font-bold text-blue-900">
                              {formattedDate}
                            </div>
                          </div>
                          <div className="text-center bg-green-50 rounded-lg p-2">
                            <div className="text-xs text-green-600 mb-1">Status</div>
                            <div className="text-sm font-bold text-green-900 capitalize">
                              {patient.admission_status || 'Active'}
                            </div>
                          </div>
                        </div>

                        {/* Action Hint */}
                        <div className="mt-4 pt-4 border-t border-slate-200">
                          <p className="text-xs text-slate-500 text-center">
                            Click to view vitals, notes & discharge →
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Info Card */}
              <div className="bg-gradient-to-br from-indigo-50 to-purple-50 border border-indigo-200 rounded-2xl p-6">
                <h3 className="text-lg font-bold text-indigo-900 mb-3">💡 About Inpatient Care</h3>
                <div className="space-y-2 text-sm text-indigo-800">
                  <p>
                    <strong>Inpatient vs Outpatient:</strong> Admitted patients don't need appointments. 
                    They appear in this "My Patients" list automatically when you're assigned as their attending physician.
                  </p>
                  <p>
                    <strong>Daily Rounds:</strong> Click any patient card to review their status, write progress notes, 
                    order tests, prescribe medications, and manage their care.
                  </p>
                  <p>
                    <strong>Billing:</strong> Inpatient billing is per admission (DRG-based), not per visit. 
                    One bill is generated at discharge covering the entire hospital stay.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'imaging' && (
            <div className="space-y-6">
              {currentAppointment ? (
                <>
                  {/* Beautiful Header with Gradient */}
                  <div className="bg-gradient-to-br from-violet-600 via-purple-600 to-fuchsia-600 rounded-3xl p-8 text-white shadow-2xl border border-violet-400/50">
                    <div className="flex items-center justify-between flex-wrap gap-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-3">
                          <div className="p-3 bg-white/20 backdrop-blur-sm rounded-2xl shadow-lg">
                            <Activity className="w-8 h-8 text-white" />
                          </div>
                          <div>
                            <h2 className="text-3xl font-bold">Imaging Results & Timeline</h2>
                            <p className="text-violet-100 text-sm mt-1">Radiology orders, reports & acknowledgements</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-4 text-sm bg-white/10 backdrop-blur-sm rounded-xl px-4 py-2 w-fit">
                          <div className="flex items-center gap-2">
                            <User className="w-4 h-4" />
                            <span className="font-semibold">{currentAppointment.patient.firstName} {currentAppointment.patient.lastName}</span>
                          </div>
                          <span className="text-violet-200">•</span>
                          <span>Patient ID: {currentAppointment.patient.patientNumber}</span>
                          <span className="text-violet-200">•</span>
                          <span>{(currentAppointment.patient as any).gender}, {new Date().getFullYear() - new Date(currentAppointment.patient.dateOfBirth).getFullYear()}y</span>
                        </div>
                      </div>
                      <button
                        onClick={openImagingOrderModal}
                        disabled={appointmentAwaitingPayment}
                        className="px-6 py-3 bg-white text-violet-600 hover:bg-violet-50 disabled:opacity-60 disabled:cursor-not-allowed rounded-xl transition-all flex items-center gap-2 font-semibold shadow-lg hover:shadow-xl disabled:hover:bg-white"
                      >
                        <Camera className="w-5 h-5" />
                        Order New Imaging
                      </button>
                    </div>
                  </div>

                  {/* Imaging Results Panel with Gradient Border */}
                  <div className="bg-gradient-to-br from-white via-violet-50/30 to-purple-50/30 rounded-3xl shadow-xl border-2 border-violet-200/50 p-6">
                    <DoctorImagingResultsPanel
                      tenantSlug={tenantSlug!}
                      token={localStorage.getItem('ehr_token') || ''}
                      patientId={currentAppointment.patient.id}
                      hideTabs={false}
                      compact={false}
                      title="Complete Imaging Timeline"
                      onOpenStudy={openImagingStudy}
                    />
                  </div>
                </>
              ) : (
                <div className="bg-gradient-to-br from-violet-50 to-purple-50 backdrop-blur-sm rounded-3xl border-2 border-violet-200/50 p-12 text-center">
                  <div className="max-w-md mx-auto">
                    <div className="w-20 h-20 bg-gradient-to-br from-violet-500 to-purple-600 rounded-full flex items-center justify-center mx-auto mb-6 shadow-xl">
                      <Activity className="w-10 h-10 text-white" />
                    </div>
                    <h3 className="text-2xl font-bold text-slate-900 mb-3">No Patient Selected</h3>
                    <p className="text-slate-600">Please select a patient from your current appointment to view their imaging results and timeline.</p>
                  </div>
                </div>
              )}
            </div>
          )}
          </>
          )}
          </>
          )}
        </div>
      </div>

      {/* Vitals Modal */}
      {showVitalsModal && currentAppointment && (
        <ModalPortal>
        <div className="fixed inset-0 bg-black/70 backdrop-blur-md flex items-center justify-center z-[100000] p-4 animate-in fade-in duration-300">
          <div className="bg-gradient-to-br from-white to-slate-50 rounded-3xl shadow-2xl border border-slate-200/50 w-full max-w-2xl max-h-[90vh] overflow-y-auto animate-in zoom-in-95 duration-300">
            {/* Header */}
            <div className="sticky top-0 bg-gradient-to-r from-blue-50 to-indigo-50 border-b border-blue-200/50 px-6 py-5 rounded-t-3xl">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-gradient-to-r from-blue-500 to-indigo-600 rounded-xl">
                    <Activity className="w-6 h-6 text-white" />
                  </div>
                  <div>
                    <h3 className="text-xl font-bold text-slate-900">View Patient Vitals</h3>
                    <p className="text-sm text-slate-600">
                      {currentAppointment.patient.firstName} {currentAppointment.patient.lastName} • {currentAppointment.patient.patientNumber}
                    </p>
                  </div>
                </div>
                <button
                  ref={noNativeButtonBackground}
                  onClick={() => setShowVitalsModal(false)}
                  className="appearance-none p-2 hover:bg-white/50 rounded-xl transition-colors"
                >
                  <X className="w-5 h-5 text-slate-500" />
                </button>
              </div>
            </div>

            {/* Content */}
            <div className="p-6">
              {/* Display existing vitals */}
              {(vitalsData[currentAppointment.patient.id] || []).length > 0 && (
                <div className="mb-6 space-y-4">
                  <h4 className="text-lg font-semibold text-slate-900">Recent Vitals</h4>
                  {(vitalsData[currentAppointment.patient.id] || []).slice(0, 3).map((v: PatientVitalsWithUser) => (
                    <div key={v.id} className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-xl border border-blue-200/50 p-4">
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-sm font-medium text-slate-700">
                          {new Date(v.recordedAt).toLocaleString()}
                        </span>
        <span className="text-xs bg-white/70 text-slate-600 px-2 py-1 rounded">
          Recorded by:{' '}
          {v.recordedByUser && (v.recordedByUser.firstName || v.recordedByUser.lastName)
            ? `${v.recordedByUser.firstName || ''} ${v.recordedByUser.lastName || ''}`.trim()
            : v.recordedByName || v.recorded_by_name || v.recordedBy}
        </span>
                      </div>
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
                        <div className="flex items-center gap-2">
                          <Droplets className="w-4 h-4 text-blue-600" />
                          <span className="text-slate-700">BP:</span>
                          <span className="font-medium text-slate-900">{v.bloodPressure || '—'}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Heart className="w-4 h-4 text-red-600" />
                          <span className="text-slate-700">HR:</span>
                          <span className="font-medium text-slate-900">{v.heartRate ?? '—'} bpm</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Thermometer className="w-4 h-4 text-orange-600" />
                          <span className="text-slate-700">Temp:</span>
                          <span className="font-medium text-slate-900">{v.temperature ?? '—'} °C</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Activity className="w-4 h-4 text-green-600" />
                          <span className="text-slate-700">SpO2:</span>
                          <span className="font-medium text-slate-900">{v.oxygenSaturation ?? '—'} %</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Weight className="w-4 h-4 text-purple-600" />
                          <span className="text-slate-700">Weight:</span>
                          <span className="font-medium text-slate-900">{v.weight ?? '—'} kg</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <User className="w-4 h-4 text-indigo-600" />
                          <span className="text-slate-700">Height:</span>
                          <span className="font-medium text-slate-900">{v.height ?? '—'} cm</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              
              <div className="border-t border-slate-200 pt-6">
                <h4 className="text-lg font-semibold text-slate-900 mb-4">Record New Vitals</h4>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Blood Pressure */}
                <div className="space-y-2">
                  <label className="block text-sm font-semibold text-slate-700">Blood Pressure</label>
                  <div className="relative">
                    <input
                      type="text"
                      value={vitalsForm.bloodPressure}
                      onChange={(e) => setVitalsForm(prev => ({ ...prev, bloodPressure: e.target.value }))}
                      placeholder="120/80"
                      className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                    />
                    <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
                      <Droplets className="w-4 h-4 text-slate-400" />
                    </div>
                  </div>
                </div>

                {/* Heart Rate */}
                <div className="space-y-2">
                  <label className="block text-sm font-semibold text-slate-700">Heart Rate</label>
                  <div className="relative">
                    <input
                      type="number"
                      value={vitalsForm.heartRate}
                      onChange={(e) => setVitalsForm(prev => ({ ...prev, heartRate: e.target.value }))}
                      placeholder="72"
                      className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                    />
                    <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
                      <Heart className="w-4 h-4 text-slate-400" />
                    </div>
                  </div>
                </div>

                {/* Temperature */}
                <div className="space-y-2">
                  <label className="block text-sm font-semibold text-slate-700">Temperature</label>
                  <div className="relative">
                    <input
                      type="number"
                      value={vitalsForm.temperature}
                      onChange={(e) => setVitalsForm(prev => ({ ...prev, temperature: e.target.value }))}
                      placeholder="98.6"
                      step="0.1"
                      className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                    />
                    <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
                      <Thermometer className="w-4 h-4 text-slate-400" />
                    </div>
                  </div>
                </div>

                {/* Weight */}
                <div className="space-y-2">
                  <label className="block text-sm font-semibold text-slate-700">Weight (lbs)</label>
                  <div className="relative">
                    <input
                      type="number"
                      value={vitalsForm.weight}
                      onChange={(e) => setVitalsForm(prev => ({ ...prev, weight: e.target.value }))}
                      placeholder="150"
                      step="0.1"
                      className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                    />
                    <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
                      <Weight className="w-4 h-4 text-slate-400" />
                    </div>
                  </div>
                </div>

                {/* Height */}
                <div className="space-y-2">
                  <label className="block text-sm font-semibold text-slate-700">Height (in)</label>
                  <div className="relative">
                    <input
                      type="number"
                      value={vitalsForm.height}
                      onChange={(e) => setVitalsForm(prev => ({ ...prev, height: e.target.value }))}
                      placeholder="70"
                      className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                    />
                    <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
                      <User className="w-4 h-4 text-slate-400" />
                    </div>
                  </div>
                </div>

                {/* O2 Saturation */}
                <div className="space-y-2">
                  <label className="block text-sm font-semibold text-slate-700">O2 Saturation</label>
                  <div className="relative">
                    <input
                      type="number"
                      value={vitalsForm.oxygenSaturation}
                      onChange={(e) => setVitalsForm(prev => ({ ...prev, oxygenSaturation: e.target.value }))}
                      placeholder="98"
                      className="w-full border border-slate-300 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                    />
                    <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
                      <Activity className="w-4 h-4 text-slate-400" />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="sticky bottom-0 bg-slate-50 border-t border-slate-200 px-6 py-4 rounded-b-2xl">
              <div className="flex gap-3">
                <button
                  onClick={() => setShowVitalsModal(false)}
                  className="flex-1 px-6 py-3 border border-slate-300 text-slate-700 rounded-xl hover:bg-slate-50 transition-colors font-medium"
                >
                  Cancel
                </button>
                <button
                  onClick={handleVitalsSubmit}
                  className="flex-1 px-6 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl hover:from-blue-700 hover:to-indigo-700 transition-all font-medium shadow-lg"
                >
                  Save Vitals
                </button>
              </div>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Comprehensive Notes Modal */}
      {showComprehensiveNotes && currentAppointment && (
        <AppointmentNotes
          appointment={currentAppointment}
          onClose={() => setShowComprehensiveNotes(false)}
          onSave={() => { setShowComprehensiveNotes(false); fetchTodayAppointments(); }}
          tenantSlug={tenantSlug!}
          token={localStorage.getItem('ehr_token') || ''}
        />
      )}

      {/* Problems Modal */}
      {showProblemsModal && currentAppointment && (
        <ProblemListModal
          open={showProblemsModal}
          onClose={() => setShowProblemsModal(false)}
          onSaved={() => { setShowProblemsModal(false); fetchTodayAppointments(); }}
          appointment={currentAppointment}
          tenantSlug={tenantSlug!}
          token={localStorage.getItem('ehr_token') || ''}
        />
      )}

      {/* Allergies Modal */}
      {showAllergiesModal && currentAppointment && (
        <AllergiesModal
          open={showAllergiesModal}
          onClose={() => setShowAllergiesModal(false)}
          onSaved={() => { setShowAllergiesModal(false); fetchTodayAppointments(); }}
          appointment={currentAppointment}
          patientId={currentAppointment.patient.id}
          tenantSlug={tenantSlug!}
          token={localStorage.getItem('ehr_token') || ''}
        />
      )}

      {/* Clinical Notes Modal */}
      {showClinicalNotesModal && currentAppointment && (
        <ClinicalNotesModal
          open={showClinicalNotesModal}
          onClose={() => setShowClinicalNotesModal(false)}
          onSaved={() => { setShowClinicalNotesModal(false); fetchTodayAppointments(); }}
          appointment={currentAppointment}
          tenantSlug={tenantSlug!}
          token={localStorage.getItem('ehr_token') || ''}
          searchContext="General Practice, Internal Medicine, Primary Care"
        />
      )}

      {/* Voice Consultation Modal */}
      {showVoiceConsultationModal && currentAppointment && (
        <ModalPortal>
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[100000] p-4">
            <div className="w-full max-w-4xl h-[80vh]">
              <VoiceConsultationPanel
                patientName={`${currentAppointment.patient.firstName} ${currentAppointment.patient.lastName}`}
                patientId={currentAppointment.patient.id}
                token={localStorage.getItem('ehr_token') || ''}
                tenantSlug={tenantSlug!}
                onSave={(note) => {
                  // Optionally save to backend as a clinical note
                  setShowVoiceConsultationModal(false);
                  showSuccess('Success', 'Voice consultation saved successfully');
                }}
                onClose={() => setShowVoiceConsultationModal(false)}
              />
            </div>
          </div>
        </ModalPortal>
      )}

      {/* WHO Smart Forms Panel */}
      {showSmartFormsPanel && (
        <ModalPortal>
          <div className="fixed inset-0 bg-black/70 backdrop-blur-md flex items-center justify-center z-[100000] p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/50 w-full max-w-6xl max-h-[90vh] overflow-hidden flex flex-col">
              <div className="p-6 overflow-y-auto flex-1">
                <UniversalSmartFormsPanel
                  patientId={currentAppointment?.patient?.id}
                  patientName={currentAppointment ? `${currentAppointment.patient.firstName} ${currentAppointment.patient.lastName}` : undefined}
                  token={localStorage.getItem('ehr_token') || ''}
                  tenantSlug={tenantSlug!}
                  onFormSubmit={(formId, formData) => {
                    showSuccess('Success', `WHO Smart Form "${formId}" submitted successfully`);
                    setShowSmartFormsPanel(false);
                    fetchTodayAppointments();
                  }}
                  onClose={() => setShowSmartFormsPanel(false)}
                  moduleFilter="all"
                  showAsModal={false}
                />
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Prescriptions Modal */}
      {showPrescriptionsModal && currentAppointment && (
        <PrescriptionsModal
          open={showPrescriptionsModal}
          onClose={() => setShowPrescriptionsModal(false)}
          onSaved={() => { setShowPrescriptionsModal(false); fetchTodayAppointments(); fetchAuthorizedOrders(); }}
          appointment={currentAppointment}
          tenantSlug={tenantSlug!}
          token={localStorage.getItem('ehr_token') || ''}
        />
      )}

      {/* Lab Orders Modal */}
      {showLabOrdersModal && currentAppointment && (
        <LabOrdersModal
          open={showLabOrdersModal}
          onClose={() => setShowLabOrdersModal(false)}
          onSaved={() => { setShowLabOrdersModal(false); fetchTodayAppointments(); fetchAuthorizedOrders(); }}
          appointment={currentAppointment}
          tenantSlug={tenantSlug!}
          token={localStorage.getItem('ehr_token') || ''}
        />
      )}

      {/* Lab Results Modal */}
      {showLabResultsModal && currentAppointment && (
        <ModalPortal>
          <div className="fixed inset-0 bg-black/70 backdrop-blur-md flex items-center justify-center z-[100000] p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/50 w-full max-w-6xl max-h-[90vh] overflow-hidden flex flex-col">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-gradient-to-r from-blue-500 to-cyan-600 rounded-xl">
                    <TestTube className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">Lab Results</h3>
                    <p className="text-sm text-slate-600">
                      {currentAppointment.patient.firstName} {currentAppointment.patient.lastName}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowLabResultsModal(false)}
                  className="p-2 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  <X className="w-5 h-5 text-slate-600" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-6">
                <LabResultsViewer
                  patientId={currentAppointment.patient.id}
                  tenantSlug={tenantSlug!}
                  token={localStorage.getItem('ehr_token') || ''}
                />
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Referral Modal */}
      {showReferralModal && currentReferralAppointment && (
        <ModalPortal>
        <div className="fixed inset-0 bg-black/70 backdrop-blur-md flex items-center justify-center z-[100000] p-4 animate-in fade-in duration-300">
          <div className="bg-gradient-to-br from-white to-slate-50 rounded-3xl shadow-2xl border border-slate-200/50 w-full max-w-2xl max-h-[90vh] overflow-y-auto animate-in zoom-in-95 duration-300">
            {/* Header */}
            <div className="sticky top-0 bg-gradient-to-r from-orange-50 to-red-50 border-b border-orange-200/50 px-6 py-5 rounded-t-3xl">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-3">
                    <Stethoscope className="w-7 h-7 text-orange-600" />
                    Return Patient to Nurse
                  </h2>
                  <p className="text-slate-600 mt-1">
                    {currentReferralAppointment.patient.firstName} {currentReferralAppointment.patient.lastName} • {currentReferralAppointment.patient.patientNumber}
                  </p>
                </div>
                <button
                  ref={noNativeButtonBackground}
                  onClick={() => setShowReferralModal(false)}
                  className="appearance-none p-2 hover:bg-white/50 rounded-xl transition-colors"
                >
                  <X className="w-5 h-5 text-slate-500" />
                </button>
              </div>
            </div>

            {/* Content */}
            <div className="p-6 space-y-6">
              <div>
                <SnomedConceptPicker
                  value={referralSnomed}
                  onChange={(concept) => {
                    setReferralSnomed(concept);
                    if (concept) {
                      setReferralReason(concept.preferredTerm || concept.term);
                    } else {
                      setReferralReason('');
                    }
                  }}
                  token={localStorage.getItem('ehr_token') || ''}
                  tenantSlug={tenantSlug!}
                  label="Reason for Referral (SNOMED Procedure) *"
                  placeholder="Search for procedure (e.g., Injection, Wound care)..."
                  context="procedure"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">
                  Specific Instructions
                </label>
                <textarea
                  value={referralInstructions}
                  onChange={(e) => setReferralInstructions(e.target.value)}
                  placeholder="Enter specific instructions for the nurse..."
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-colors h-32 resize-none"
                />
              </div>

              <div className="bg-orange-50 border border-orange-200 rounded-xl p-4">
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-orange-600 mt-0.5" />
                  <div>
                    <h4 className="font-semibold text-orange-900 mb-1">Important</h4>
                    <p className="text-orange-800 text-sm">
                      A referral note and an authorized order will be created. The patient will appear in the nurse's queue with actionable orders.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="sticky bottom-0 bg-slate-50 border-t border-slate-200 px-6 py-4 rounded-b-2xl">
              <div className="flex gap-3">
                <button
                  onClick={() => setShowReferralModal(false)}
                  className="flex-1 px-6 py-3 border border-slate-300 text-slate-700 rounded-xl hover:bg-slate-50 transition-colors font-medium"
                >
                  Cancel
                </button>
                <button
                  onClick={handleReferralSubmit}
                  disabled={!referralReason}
                  className="flex-1 px-6 py-3 bg-gradient-to-r from-orange-600 to-red-600 text-white rounded-xl hover:from-orange-700 hover:to-red-700 transition-all font-medium shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Refer to Nurse
                </button>
              </div>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}





      {/* Care Plan Modal */}
      {showCarePlanModal && currentAppointment && (
        <ModalPortal>
        <div className="fixed inset-0 bg-black/70 backdrop-blur-md flex items-center justify-center z-[100000] p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/50 w-full max-w-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Care Plan</h3>
              <button onClick={() => setShowCarePlanModal(false)} className="p-2 rounded-lg hover:bg-slate-100"><X className="w-5 h-5 text-slate-600" /></button>
            </div>
            <div className="p-6 space-y-3">
              <textarea className="w-full border border-slate-300 rounded-xl p-3 h-20" placeholder="Goals" value={carePlan.goals} onChange={(e) => setCarePlan({ ...carePlan, goals: e.target.value })} />
              <textarea className="w-full border border-slate-300 rounded-xl p-3 h-20" placeholder="Tasks" value={carePlan.tasks} onChange={(e) => setCarePlan({ ...carePlan, tasks: e.target.value })} />
              <input className="w-full border border-slate-300 rounded-xl p-3" placeholder="Due date (optional)" value={carePlan.dueDate} onChange={(e) => setCarePlan({ ...carePlan, dueDate: e.target.value })} />
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-3">
              <button onClick={() => setShowCarePlanModal(false)} className="px-4 py-2 rounded-lg border border-slate-300">Cancel</button>
              <button onClick={async () => {
                try {
                  const token = localStorage.getItem('ehr_token');
                  if (!token) return;
                  await ehrApi.updateAppointment(currentAppointment.id, {
                    notes: `CARE PLAN\nGoals: ${carePlan.goals}\nTasks: ${carePlan.tasks}\nDue: ${carePlan.dueDate || '—'}`
                  }, token, tenantSlug!);
                  setShowCarePlanModal(false);
                  showSuccess('Saved', 'Care plan saved to notes');
                  fetchTodayAppointments();
                } catch (e) { showError('Error', 'Failed to save care plan'); }
              }} className="px-4 py-2 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 text-white">Save Care Plan</button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Enhanced Lab Order Modal (NEW!) */}
      {showEnhancedLabOrderModal && currentAppointment && (
        <EnhancedLabOrderModal
          patientId={currentAppointment.patient.id}
          patientName={`${currentAppointment.patient.firstName} ${currentAppointment.patient.lastName}`}
          tenantSlug={tenantSlug!}
          token={localStorage.getItem('ehr_token') || ''}
          onClose={() => setShowEnhancedLabOrderModal(false)}
          onSuccess={() => {
            setShowEnhancedLabOrderModal(false);
            fetchTodayAppointments();
          }}
          orderingProviderId={currentUser?.id || ''}
        />
      )}

      {/* Imaging Order Modal (NEW!) */}
      {showImagingOrderModal && currentAppointment && (
        <ImagingOrderModal
          patientId={currentAppointment.patient.id}
          patientName={`${currentAppointment.patient.firstName} ${currentAppointment.patient.lastName}`}
          tenantSlug={tenantSlug!}
          token={localStorage.getItem('ehr_token') || ''}
          onClose={() => setShowImagingOrderModal(false)}
          onSuccess={() => {
            setShowImagingOrderModal(false);
            fetchTodayAppointments();
          }}
          orderingProviderId={currentUser?.id}
        />
      )}

      {imagingViewerOpen && tenantSlug && (
        <ImagingStudyViewerModal
          isOpen={imagingViewerOpen}
          onClose={closeImagingViewer}
          study={loadingImagingStudy ? null : imagingStudyDetails}
          tenantSlug={tenantSlug!}
          token={localStorage.getItem('ehr_token') || ''}
          onRefresh={refreshImagingStudy}
          isLoading={loadingImagingStudy}
          loadError={imagingStudyLoadError}
          currentUser={currentUser}
        />
      )}

      {/* Advanced Result Comparison Modal (NEW!) */}
      {showResultComparisonModal && currentAppointment && (
        <ModalPortal>
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <AdvancedResultComparison
              patientId={currentAppointment.patient.id}
              tenantSlug={tenantSlug!}
              token={localStorage.getItem('ehr_token') || ''}
              onClose={() => setShowResultComparisonModal(false)}
            />
          </div>
        </ModalPortal>
      )}

      {/* Doctor Availability Manager */}
      {showAvailabilityManager && currentUser && tenantSlug && (
        <DoctorAvailabilityManager
          doctorId={currentUser.id}
          tenantSlug={tenantSlug}
          onClose={() => setShowAvailabilityManager(false)}
        />
      )}

      {/* Patient PRO Viewer Modal */}
      {showProViewerModal && currentAppointment && (
        <ModalPortal>
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto">
              <PatientProViewer
                patientId={currentAppointment.patient.id}
                tenantSlug={tenantSlug!}
                token={localStorage.getItem('ehr_token') || ''}
                onClose={() => setShowProViewerModal(false)}
              />
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Questionnaire Library Modal */}
      {showQuestionnaireLibrary && currentAppointment && (
        <ModalPortal>
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl shadow-2xl max-w-5xl w-full max-h-[90vh] overflow-hidden">
              <QuestionnaireLibrary
                patientId={currentAppointment.patient.id}
                tenantSlug={tenantSlug!}
                token={localStorage.getItem('ehr_token') || ''}
                onClose={() => setShowQuestionnaireLibrary(false)}
                onAssigned={() => {
                  setShowQuestionnaireLibrary(false);
                  showSuccess('Success', 'Questionnaire assigned successfully!');
                  // Optionally refresh PRO alerts
                }}
              />
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Workflow List Modal */}
      {showWorkflowList && tenantSlug && (
        <ModalPortal>
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl shadow-2xl max-w-6xl w-full max-h-[90vh] overflow-hidden">
              <WorkflowList
                tenantSlug={tenantSlug}
                token={localStorage.getItem('ehr_token') || ''}
                onClose={() => setShowWorkflowList(false)}
              />
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Care Plan List Modal */}
      {showCarePlanList && tenantSlug && carePlanPatientId && (
        <ModalPortal>
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <CarePlanList
              patientId={carePlanPatientId}
              tenantSlug={tenantSlug}
              token={localStorage.getItem('ehr_token') || ''}
              onClose={() => {
                setShowCarePlanList(false);
                setCarePlanPatientId(null);
              }}
            />
          </div>
        </ModalPortal>
      )}

      {/* Care Plan Templates Modal */}
      {showCarePlanTemplates && tenantSlug && carePlanPatientId && (
        <CarePlanTemplates
          patientId={carePlanPatientId}
          tenantSlug={tenantSlug}
          token={localStorage.getItem('ehr_token') || ''}
          onClose={() => {
            setShowCarePlanTemplates(false);
            setCarePlanPatientId(null);
          }}
          onTemplateApplied={() => {
            setShowCarePlanTemplates(false);
            // Optionally refresh patient care plans
          }}
        />
      )}

      {/* Care Plan Viewer Modal */}
      {showCarePlanViewer && tenantSlug && selectedCarePlanId && (
        <CarePlanViewer
          carePlanId={selectedCarePlanId}
          tenantSlug={tenantSlug}
          token={localStorage.getItem('ehr_token') || ''}
          onClose={() => {
            setShowCarePlanViewer(false);
            setSelectedCarePlanId(null);
          }}
          onEdit={() => {
            setShowCarePlanViewer(false);
            setShowCarePlanBuilder(true);
            // Note: Editing requires fetching the care plan object first, currently opening builder in new mode
          }}
        />
      )}

      {/* Referral List Modal */}
      {showReferralListModal && tenantSlug && currentAppointment?.patient?.id && (
        <ModalPortal>
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <ReferralList
              patientId={currentAppointment.patient.id}
              tenantSlug={tenantSlug}
              token={localStorage.getItem('ehr_token') || ''}
            />
            <button
              onClick={() => setShowReferralListModal(false)}
              className="absolute top-4 right-4 p-2 bg-white rounded-lg hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </ModalPortal>
      )}

      {/* Referral Form Modal */}
      {showReferralFormModal && tenantSlug && currentAppointment?.patient && (
        <ReferralForm
          patientId={currentAppointment.patient.id}
          patientName={`${currentAppointment.patient.firstName} ${currentAppointment.patient.lastName}`}
          tenantSlug={tenantSlug}
          token={localStorage.getItem('ehr_token') || ''}
          onClose={() => setShowReferralFormModal(false)}
          onSuccess={() => {
            setShowReferralFormModal(false);
            setShowReferralListModal(true);
          }}
        />
      )}

      {/* Referral Templates Modal */}
      {showReferralTemplatesModal && tenantSlug && currentAppointment?.patient && (
        <ReferralTemplates
          patientId={currentAppointment.patient.id}
          patientName={`${currentAppointment.patient.firstName} ${currentAppointment.patient.lastName}`}
          tenantSlug={tenantSlug}
          token={localStorage.getItem('ehr_token') || ''}
          onClose={() => setShowReferralTemplatesModal(false)}
          onTemplateApplied={(referralId) => {
            setShowReferralTemplatesModal(false);
            setShowReferralListModal(true);
          }}
        />
      )}

      {/* Document List Modal */}
      {showDocumentListModal && tenantSlug && currentAppointment?.patient && (
        <ModalPortal>
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <DocumentList
              patientId={currentAppointment.patient.id}
              patientName={`${currentAppointment.patient.firstName} ${currentAppointment.patient.lastName}`}
              tenantSlug={tenantSlug}
              token={localStorage.getItem('ehr_token') || ''}
              onClose={() => setShowDocumentListModal(false)}
            />
          </div>
        </ModalPortal>
      )}

      {/* Inbox Modal */}
      {showInboxModal && tenantSlug && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50 shrink-0">
              <h2 className="text-lg font-bold text-slate-900">Inbox</h2>
              <button onClick={() => setShowInboxModal(false)} className="p-2 text-slate-400 hover:text-slate-700 rounded">✕</button>
            </div>
            {/* Two-panel layout: Smart Inbox left, Messages right */}
            <div className="flex flex-1 overflow-hidden divide-x divide-slate-100">
              <div className="w-2/5 overflow-hidden flex flex-col">
                <SmartInbox
                  token={localStorage.getItem('ehr_token') || ''}
                  tenantSlug={tenantSlug}
                  userId={currentUser?.id || ''}
                />
              </div>
              <div className="flex-1 overflow-auto">
                <Inbox
                  onClose={() => setShowInboxModal(false)}
                  onCompose={() => {
                    setShowInboxModal(false);
                    setShowMessageComposerModal(true);
                  }}
                  token={localStorage.getItem('ehr_token') || ''}
                  tenantSlug={tenantSlug}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Message Composer Modal */}
      {showMessageComposerModal && tenantSlug && (
        <MessageComposer
          onClose={() => setShowMessageComposerModal(false)}
          onSent={() => {
            setShowMessageComposerModal(false);
            setShowInboxModal(true);
          }}
          token={localStorage.getItem('ehr_token') || ''}
          tenantSlug={tenantSlug}
          patientId={currentAppointment?.patient?.id}
          appointmentId={currentAppointment?.id}
        />
      )}

      {/* Care Plan Builder Modal */}
      {showCarePlanBuilder && tenantSlug && carePlanPatientId && (
        <CarePlanBuilder
          patientId={carePlanPatientId}
          // carePlanId prop removed as it is not supported
          tenantSlug={tenantSlug}
          token={localStorage.getItem('ehr_token') || ''}
          onClose={() => {
            setShowCarePlanBuilder(false);
            setSelectedCarePlanId(null);
          }}
          onSave={() => {
            setShowCarePlanBuilder(false);
            // Optionally refresh patient care plans
          }}
        />
      )}
      {/* Tier 1 Feature Modals */}
      {showConsentLibraryModal && currentAppointment && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-6xl w-full max-h-[90vh] overflow-hidden flex flex-col">
            <div className="sticky top-0 bg-gradient-to-r from-indigo-600 to-purple-600 text-white p-6 flex items-center justify-between z-10">
              <div>
                <h2 className="text-2xl font-bold">Consent Library</h2>
                <p className="text-indigo-100 mt-1">Select a consent template for {currentAppointment.patient.firstName} {currentAppointment.patient.lastName}</p>
              </div>
              <button
                ref={noNativeButtonBackground}
                onClick={() => setShowConsentLibraryModal(false)}
                className="appearance-none p-2 hover:bg-white/20 rounded-lg transition-colors"
              >
                <XCircle className="w-6 h-6" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6">
              <ConsentLibrary
                patientId={currentAppointment.patient.id}
                appointmentId={currentAppointment.id}
                tenantSlug={tenantSlug!}
                token={localStorage.getItem('ehr_token') || ''}
                onSelectTemplate={(templateId) => {
                  setShowConsentLibraryModal(false);
                }}
                onClose={() => setShowConsentLibraryModal(false)}
              />
            </div>
          </div>
        </div>
      )}

      {showImmunizationsModal && currentAppointment && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-6xl w-full max-h-[90vh] overflow-hidden flex flex-col">
            <div className="sticky top-0 bg-gradient-to-r from-emerald-600 to-teal-600 text-white p-6 flex items-center justify-between z-10">
              <div>
                <h2 className="text-2xl font-bold">Immunization History</h2>
                <p className="text-emerald-100 mt-1">Vaccine records for {currentAppointment.patient.firstName} {currentAppointment.patient.lastName}</p>
              </div>
              <button
                ref={noNativeButtonBackground}
                onClick={() => setShowImmunizationsModal(false)}
                className="appearance-none p-2 hover:bg-white/20 rounded-lg transition-colors"
              >
                <XCircle className="w-6 h-6" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6">
              <ImmunizationHistory
                patientId={currentAppointment.patient.id}
                tenantSlug={tenantSlug!}
                token={localStorage.getItem('ehr_token') || ''}
                onAddImmunization={() => {}}
              />
            </div>
          </div>
        </div>
      )}

      {showPathwaysModal && currentAppointment && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-6xl w-full max-h-[90vh] overflow-hidden flex flex-col">
            <div className="sticky top-0 bg-gradient-to-r from-blue-600 to-cyan-600 text-white p-6 flex items-center justify-between z-10">
              <div>
                <h2 className="text-2xl font-bold">Clinical Pathways</h2>
                <p className="text-blue-100 mt-1">Evidence-based care pathways for {currentAppointment.patient.firstName} {currentAppointment.patient.lastName}</p>
              </div>
              <button
                ref={noNativeButtonBackground}
                onClick={() => setShowPathwaysModal(false)}
                className="appearance-none p-2 hover:bg-white/20 rounded-lg transition-colors"
              >
                <XCircle className="w-6 h-6" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6">
              <PathwayManagement
                patientId={currentAppointment.patient.id}
                tenantSlug={tenantSlug!}
                token={localStorage.getItem('ehr_token') || ''}
              />
            </div>
          </div>
        </div>
      )}

      {/* Questionnaires (PRO) Modal */}
      {showProScheduleModal && selectedPatientIdForPro && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-6xl w-full max-h-[90vh] overflow-hidden flex flex-col">
            <div className="sticky top-0 bg-gradient-to-r from-indigo-600 to-purple-600 text-white p-6 flex items-center justify-between z-10">
              <div>
                <h2 className="text-2xl font-bold">Questionnaires & PRO Schedules</h2>
                <p className="text-indigo-100 mt-1">Patient-Reported Outcomes scheduling and management</p>
              </div>
              <button
                ref={noNativeButtonBackground}
                onClick={() => {
                  setShowProScheduleModal(false);
                  setSelectedPatientIdForPro(null);
                }}
                className="appearance-none p-2 hover:bg-white/20 rounded-lg transition-colors"
              >
                <XCircle className="w-6 h-6" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6">
              <PatientProSchedules
                patientId={selectedPatientIdForPro}
                tenantSlug={tenantSlug!}
                token={localStorage.getItem('ehr_token') || ''}
                onScheduleCreated={() => {}}
              />
            </div>
          </div>
        </div>
      )}

      {/* AI Guideline Search Modal */}
      {showGuidelineSearch && (
        <ModalPortal>
          <div className="fixed inset-0 bg-black/70 backdrop-blur-md flex items-center justify-center z-[100000] p-4 animate-in fade-in duration-300">
            <div className="bg-white rounded-3xl shadow-2xl w-full max-w-4xl max-h-[85vh] overflow-hidden flex flex-col animate-in zoom-in-95 duration-300 border border-slate-200">
              {/* Header */}
              <div className="bg-gradient-to-r from-purple-600 to-indigo-600 p-6 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-white/20 backdrop-blur-sm rounded-xl">
                    <Brain className="w-8 h-8 text-white" />
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold text-white">Clinical Intelligence Assistant</h2>
                    <p className="text-purple-100">AI-powered guideline retrieval & clinical decision support</p>
                  </div>
                </div>
                <button
                  ref={noNativeButtonBackground}
                  onClick={() => setShowGuidelineSearch(false)}
                  className="appearance-none p-2 hover:bg-white/20 rounded-full transition-colors text-white"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              {/* GuidelineSearchPanel */}
              <div className="flex-1 overflow-hidden flex flex-col">
                <GuidelineSearchPanel
                  searchFn={(q) => {
                    // Build context with patient data
                    let searchContext = "";
                    if (currentAppointment?.patient) {
                      const patientContext = [];
                      if (currentAppointment.patient.dateOfBirth) {
                        const age = Math.floor((new Date().getTime() - new Date(currentAppointment.patient.dateOfBirth).getTime()) / (1000 * 60 * 60 * 24 * 365.25));
                        patientContext.push(`${age}yo`);
                      }
                      if (patientContext.length > 0) {
                        searchContext += `Patient: ${patientContext.join(', ')}. `;
                      }
                    }
                    if (patientVitals) {
                      const vitalsContext = [];
                      if (patientVitals.bloodPressure) vitalsContext.push(`BP ${patientVitals.bloodPressure}`);
                      if (patientVitals.heartRate) vitalsContext.push(`HR ${patientVitals.heartRate}`);
                      if (patientVitals.temperature) vitalsContext.push(`Temp ${patientVitals.temperature}`);
                      if (patientVitals.oxygenSaturation) vitalsContext.push(`SpO2 ${patientVitals.oxygenSaturation}%`);
                      if (vitalsContext.length > 0) {
                        searchContext += `Vitals: ${vitalsContext.join(', ')}. `;
                      }
                    }
                    if (problems && problems.length > 0) {
                      const problemContext = problems
                        .filter(p => p.status === 'active')
                        .map(p => p.snomedTerm || p.description || p.code)
                        .join(', ');
                      if (problemContext) {
                        searchContext += `Conditions: ${problemContext}. `;
                      }
                    }
                    const finalQuery = searchContext ? `${searchContext} Query: ${q}` : q;
                    return cdssApi.searchGuidelines(finalQuery, localStorage.getItem('ehr_token')!, tenantSlug!);
                  }}
                  contextLabel="Doctor"
                  className="flex-1"
                  onMinimize={() => setShowGuidelineSearch(false)}
                />
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
};

export default DoctorDashboard;
