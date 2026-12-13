import { Module, MiddlewareConsumer, RequestMethod } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ScheduleModule } from '@nestjs/schedule';
import { MulterModule } from '@nestjs/platform-express';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';

// Controllers
import { AuthController } from './controllers/auth.controller';
import { PatientController } from './controllers/patient.controller';
import { MigrationController } from './controllers/migration.controller';
import { PatientHistoryController } from './controllers/patient-history.controller';
import { AppointmentController } from './controllers/appointment.controller';
import { MedicalRecordController } from './controllers/medical-record.controller';
import { PrescriptionController } from './controllers/prescription.controller';
import { LabOrderController } from './controllers/lab-order.controller';
import { BillingController } from './controllers/billing.controller';
import { FhirController } from './controllers/fhir.controller';
import { Hl7Controller } from './controllers/hl7.controller';
import { ClaimsController } from './controllers/claims.controller';
import { CdssController } from './controllers/cdss.controller';
import { CdssDecisionLogController } from './controllers/cdss-decision-log.controller';
import { NurseTaskController } from './controllers/nurse-task.controller';
import { AmbientController } from './controllers/ambient.controller';
import { EncounterPrechartController } from './controllers/encounter-prechart.controller';
import { InboxController } from './controllers/inbox.controller';
import { OrthopaedicsController } from './controllers/orthopaedics.controller';
import { EntController } from './controllers/ent.controller';
import { GastroenterologyController } from './controllers/gastroenterology.controller';
import { RheumatologyController } from './controllers/rheumatology.controller';
import { HaematologyController } from './controllers/haematology.controller';
import { UrologyController } from './controllers/urology.controller';
import { PhysiotherapyController } from './controllers/physiotherapy.controller';
import { EndocrinologyController } from './controllers/endocrinology.controller';
import { NcdComorbidityController } from './controllers/ncd-comorbidity.controller';
import { TbController } from './controllers/tb.controller';
import { PediatricsController } from './controllers/pediatrics.controller';
import { MentalHealthController } from './controllers/mental-health.controller';
import { CervicalCancerController } from './controllers/cervical-cancer.controller';
import { FamilyPlanningController } from './controllers/family-planning.controller';
import { HypertensionController } from './controllers/hypertension.controller';
import { TraditionalMedicineController } from './controllers/traditional-medicine.controller';
import { ScdController } from './controllers/scd.controller';
import { EpilepsyController } from './controllers/epilepsy.controller';
import { NcdComplicationsController } from './controllers/ncd-complications.controller';
import { MalariaController } from './controllers/malaria.controller';
import { GeriatricsController } from './controllers/geriatrics.controller';
import { NeurologyController } from './controllers/neurology.controller';
import { PulmonologyController } from './controllers/pulmonology.controller';
import { NephrologyController } from './controllers/nephrology.controller';
import { DermatologyController } from './controllers/dermatology.controller';
import { PalliativeController } from './controllers/palliative.controller';
import { NutritionController } from './controllers/nutrition.controller';
import { NhifController } from './controllers/nhif.controller';
import { CbhiController } from './controllers/cbhi.controller';
import { NcidController } from './controllers/ncid.controller';
import { NhlsHl7Controller } from './controllers/nhls-hl7.controller';
import { TierNetController } from './controllers/tier-net.controller';
import { EtrNetController } from './controllers/etr-net.controller';
import { DatimMerController } from './controllers/datim-mer.controller';
import { OpenmrsFhirController } from './controllers/openmrs-fhir.controller';
import { MflController } from './controllers/mfl.controller';
import { CrvsController } from './controllers/crvs.controller';
import { MalariaEpisodeController } from './controllers/malaria-episode.controller';
import { IcuController } from './controllers/icu.controller';
import { SdohController } from './controllers/sdoh.controller';
import { NtdController } from './controllers/ntd.controller';
import { PmtctController } from './controllers/pmtct.controller';
import { PepfarMerController } from './controllers/pepfar-mer.controller';
import { Dhis2Controller } from './controllers/dhis2.controller';
import { ReportsController } from './controllers/reports.controller';
import { NotificationsController } from './controllers/notifications.controller';
import { PaymentsController } from './controllers/payments.controller';
import { UsersController } from './controllers/users.controller';
import { StaffController } from './controllers/staff.controller';
import { GovernedController } from './controllers/governed.controller';
import { VitalsController } from './controllers/vitals.controller';
import { TriageController } from './controllers/triage.controller';
import { NursingNotesController } from './controllers/nursing-notes.controller';
import { OrderController } from './controllers/order.controller';
import { ProblemController } from './controllers/problem.controller';
import { AllergyController } from './controllers/allergy.controller';
import { EpiController } from './controllers/epi.controller';
import { OutbreakController } from './controllers/outbreak.controller';
import { OutbreakProtocolModule } from './outbreak/outbreak.module';
import { SurveillanceModule } from './surveillance/surveillance.module';
import { NtdModule } from './ntd/ntd.module';
import { LiteModule } from './lite/lite.module';
import { LanguageModule } from './settings/language.module';
import { CulturalModule } from './cultural/cultural.module';
import { MobileMoneyController } from './controllers/mobile-money.controller';
import { ChwController } from './controllers/chw.controller';
import { LabTestCatalogController } from './controllers/lab-test-catalog.controller';
import { LabOrderSetEnhancedController } from './controllers/lab-order-set-enhanced.controller';
import { LabCriticalAlertController } from './controllers/lab-critical-alert.controller';
import { DrugController } from './controllers/drug.controller';
import { HivController } from './controllers/hiv.controller';
import { PsychosocialController } from './controllers/psychosocial.controller';
import { EmpowermentController } from './controllers/empowerment.controller';
import { TrainingController } from './controllers/training.controller';
import { ResearchController } from './controllers/research.controller';
import { ResearchDayController } from './controllers/research-day.controller';
import { UssdController, SmsCampaignController } from './controllers/ussd.controller';
import { PreferencesController } from './controllers/preferences.controller';
import { ImagingController } from './controllers/imaging.controller';
import { MaternityController } from './controllers/maternity.controller';
import { OncologyController } from './controllers/oncology.controller';
import { OphthalmologyController } from './controllers/ophthalmology.controller';
import { FinanceController } from './controllers/finance.controller';
import { FinancialReportsController } from './controllers/financial-reports.controller';
import { TaxManagementController } from './controllers/tax-management.controller';
import { PaymentReconciliationController } from './controllers/payment-reconciliation.controller';
import { CardiologyController } from './controllers/cardiology.controller';
import { TerminologyController } from './controllers/terminology.controller';
import { FhirTerminologyController } from './controllers/fhir-terminology.controller';
import { Icd10Controller } from './controllers/icd10.controller';
import { MetricsController } from './controllers/metrics.controller';
import { MedicationHistoryController } from './controllers/medication-history.controller';
import { PrescriptionTemplateController } from './controllers/prescription-template.controller';
import { WaitlistController } from './controllers/waitlist.controller';
import { DiabetesController } from './controllers/diabetes.controller';
import { CcdaController } from './controllers/ccda.controller';
import { HipaaAuditController } from './controllers/hipaa-audit.controller';
import { AdminAuditController } from './controllers/admin-audit.controller';
import { QualityMeasuresController } from './controllers/quality-measures.controller';
import { PharmacyController } from './controllers/pharmacy.controller';
import { KnowledgeController } from './controllers/knowledge.controller';
import { ClaimsAiController } from './controllers/claims-ai.controller';
import { DoctorAvailabilityController } from './controllers/doctor-availability.controller';
import { TelemedicineController } from './controllers/telemedicine.controller';
import { AnalyticsController } from './controllers/analytics.controller';
import { UhcAnalyticsController } from './analytics/uhc-analytics.controller';
import { UhcAnalyticsService } from './analytics/uhc-analytics.service';
import { UhcAnalyticsScheduler } from './analytics/uhc-analytics.scheduler';
import { AppointmentResourceController } from './controllers/appointment-resource.controller';
import { ClinicalTemplateController } from './controllers/clinical-template.controller';
import { PatientPortalController } from './controllers/patient-portal.controller';
import { PatientProController } from './controllers/patient-pro.controller';
import { MedicalAidApiController } from './controllers/medical-aid-api.controller';
import { TenantsController } from './controllers/tenants.controller';
import { WorkflowController } from './controllers/workflow.controller';
import { CarePlanController } from './controllers/care-plan.controller';
import { ReferralController } from './controllers/referral.controller';
import { DocumentController } from './controllers/document.controller';
import { ProviderMessagingController } from './controllers/provider-messaging.controller';
import { ConsentController } from './controllers/consent.controller';
import { ImmunizationController } from './controllers/immunization.controller';
import { BedManagementController } from './controllers/bed-management.controller';
import { EDController } from './controllers/ed.controller';
import { ClinicalPathwayController } from './controllers/clinical-pathway.controller';
import { OperatingRoomController } from './controllers/operating-room.controller';
import { AnesthesiaController } from './controllers/anesthesia.controller';
import { BcmaController } from './controllers/bcma.controller';
import { BloodBankController } from './controllers/blood-bank.controller';
import { InfectionControlController } from './controllers/infection-control.controller';
import { VhfController } from './controllers/vhf.controller';
import { RevenueCycleController } from './controllers/revenue-cycle.controller';
import { CdiController } from './controllers/cdi.controller';
import { CaseManagementController } from './controllers/case-management.controller';
import { SepsisController } from './controllers/sepsis.controller';
import { DietaryController } from './controllers/dietary.controller';
import { TranscriptionController } from './controllers/transcription.controller';
import { WhoSmartGuidelinesController } from './controllers/who-smart-guidelines.controller';
import { DiagnosticController } from './controllers/diagnostic.controller';
import { NurseWorklistController } from './controllers/nurse-worklist.controller';
import { PostVisitController } from './controllers/post-visit.controller';
import { PopulationHealthController } from './controllers/population-health.controller';
import { PracticeManagementController } from './controllers/practice-management.controller';
import { PriorAuthorizationController } from './controllers/prior-authorization.controller';
import { NotificationCampaignController } from './controllers/notification-campaign.controller';
import { TravelVaccineController } from './controllers/travel-vaccine.controller';
import { CurrencyExchangeController } from './controllers/currency-exchange.controller';
import { MedicalAidIntegrationController } from './controllers/medical-aid-integration.controller';
import { EarlyWarningController } from './controllers/early-warning.controller';
import { MedicationSafetyController } from './controllers/medication-safety.controller';
import { EncounterCodingController } from './controllers/encounter-coding.controller';
import { SchedulingIntelligenceController } from './controllers/scheduling-intelligence.controller';
import { MlAdminController } from './controllers/ml-admin.controller';
import { AutoCodingController } from './controllers/auto-coding.controller';
import { PgxController } from './controllers/pgx.controller';
import { AntibiogramController } from './controllers/antibiogram.controller';
import { AiExplainabilityController } from './controllers/ai-explainability.controller';
import { StreamingDiagnosisController } from './controllers/streaming-diagnosis.controller';
import { SmartSchedulingController } from './controllers/smart-scheduling.controller';
import { SmartDefaultsController } from './controllers/smart-defaults.controller';
import { EncounterCopilotController } from './controllers/encounter-copilot.controller';
import { FormularyOptimizationController } from './controllers/formulary-optimization.controller';
import { PredictiveRiskController } from './controllers/predictive-risk.controller';
import { FederatedLearningController } from './controllers/federated-learning.controller';
import { HimisReportingController } from './controllers/himis-reporting.controller';
import { FhirInboundController } from './controllers/fhir-inbound.controller';
import { MultilingualEducationController } from './controllers/multilingual-education.controller';
import { HealthEducationController } from './controllers/health-education.controller';
import { ClinicianNetworkController } from './clinician-network/clinician-network.controller';
import { PatientPortalHealthEducationController } from './controllers/patient-portal-health-education.controller';
import { OfflineSyncController } from './controllers/offline-sync.controller';
import { ClinicalSpecialtiesController } from './controllers/clinical-specialties.controller';
import { ConflictResolverService } from './services/conflict-resolver.service';
import { ClinicalConflictResolutionService } from './services/clinical-conflict-resolution.service';
import { ConflictResolutionController } from './controllers/conflict-resolution.controller';
import { CheckinService } from './services/checkin.service';
import { CheckinController } from './controllers/checkin.controller';
import { PreVisitIntakeService } from './services/pre-visit-intake.service';
import { PreVisitIntakeController } from './controllers/pre-visit-intake.controller';
import { DischargeDocumentService } from './services/discharge-document.service';
import { DischargeController, PatientDischargeController } from './controllers/discharge.controller';
import { WearableSyncService } from './services/wearable-sync.service';
import { WearableController } from './controllers/wearable.controller';
import { ProRiskLoopService } from './services/pro-risk-loop.service';
import { ProRiskController } from './controllers/pro-risk.controller';
import { InAppPaymentService } from './services/in-app-payment.service';
import { InAppPaymentController } from './controllers/in-app-payment.controller';
import { QueueService } from './services/queue.service';
import { QueueController } from './controllers/queue.controller';
import { QueueGateway } from './gateways/queue.gateway';
import { TheatreService } from './services/theatre.service';
import { TheatreController } from './controllers/theatre.controller';
import { CsatService } from './services/csat.service';
import { CsatController } from './controllers/csat.controller';
import { WardRoundService } from './services/ward-round.service';
import { WardRoundController } from './controllers/ward-round.controller';
import { HouseholdRiskService } from './services/household-risk.service';
import { PatientAccessService } from './services/patient-access.service';
import { HouseholdRiskController } from './controllers/household-risk.controller';
import { DigitalConsentService } from './services/digital-consent.service';
import { DigitalConsentController } from './controllers/digital-consent.controller';
import { CrossFacilityStockService } from './services/cross-facility-stock.service';
import { CrossFacilityStockController } from './controllers/cross-facility-stock.controller';
import { DentalService } from './services/dental.service';
import { AncService } from './services/anc.service';
import { WebAuthnService } from './services/webauthn.service';
import { ConsentRecordsService } from './services/consent-records.service';
import { ConsentEnforcementService } from './services/consent-enforcement.service';
import { TeleconsultBridgeService } from './services/teleconsult-bridge.service';
import { WebAuthnController } from './controllers/webauthn.controller';
import { ConsentRecordsController } from './controllers/consent-records.controller';
import { GrowthChartService } from './services/growth-chart.service';
import { PaediatricDosingService } from './services/paediatric-dosing.service';
import { IotController } from './controllers/iot.controller';
import { RadiologyAiController } from './controllers/radiology-ai.controller';
import { AlertDeliveryController } from './controllers/alert-delivery.controller';
import { ModelMonitoringController } from './controllers/model-monitoring.controller';
import { PatientAiController } from './controllers/patient-ai.controller';
import { ClinicalTrialMatchingController } from './controllers/clinical-trial-matching.controller';
import { SupplyChainAiController } from './controllers/supply-chain-ai.controller';
import { ModelRegistryController } from './controllers/model-registry.controller';
import { StaffNotificationsController } from './controllers/staff-notifications.controller';
import { RegistrationIntelligenceController } from './controllers/registration-intelligence.controller';
import { OneHealthController } from './controllers/one-health.controller';
import { MaternalMortalityController } from './controllers/maternal-mortality.controller';
import { NcdComplicationController } from './controllers/ncd-complication.controller';
import { AtMessagingController } from './controllers/at-messaging.controller';
import { WhatsappWebhookController } from './whatsapp/whatsapp-webhook.controller';
import { PushTokensController } from './controllers/push-tokens.controller';
import { CdpaController } from './controllers/cdpa.controller';
import { BreachDetectionController } from './controllers/breach-detection.controller';
import { PatientPortalHivController } from './controllers/patient-portal-hiv.controller';
import { PostVisitEscalationController } from './controllers/post-visit-escalation.controller';
import { AiOrderSuggestionsController } from './controllers/ai-order-suggestions.controller';
import { TelemedicineWebhookController } from './controllers/telemedicine-webhook.controller';
import { RadiologyReviewController } from './controllers/radiology-review.controller';
import { CdssHealthController } from './controllers/cdss-health.controller';
import { HealthController } from './controllers/health.controller';
import { EducationPersonalizationController } from './controllers/education-personalization.controller';
import { ProactiveRiskController } from './controllers/proactive-risk.controller';
import { ProactiveAiController } from './controllers/proactive-ai.controller';
import { CathLabController } from './controllers/cathlab.controller';
import { CathLabService } from './services/cathlab.service';
import { CathLabAiController } from './controllers/cathlab-ai.controller';
import { CathLabAiService } from './services/cathlab-ai.service';
import { IcuAiController } from './controllers/icu-ai.controller';
import { IcuAiService } from './services/icu-ai.service';
import { NicuController } from './controllers/nicu.controller';
import { NicuService } from './services/nicu.service';
import { NicuAdvancedController } from './controllers/nicu-advanced.controller';
import { NicuAdvancedService } from './services/nicu-advanced.service';
import { WellBabyController } from './controllers/well-baby.controller';
import { WellBabyService } from './services/well-baby.service';
import { ImmunisationController } from './controllers/immunisation.controller';
import { ImmunisationService } from './services/immunisation.service';
import { NeonatalScreeningController } from './controllers/neonatal-screening.controller';
import { NeonatalScreeningService } from './services/neonatal-screening.service';
import { DialysisController } from './controllers/dialysis.controller';
import { DialysisService } from './services/dialysis.service';
import { AviationMedicineController } from './controllers/aviation-medicine.controller';
import { AviationMedicineService } from './services/aviation-medicine.service';
import { HyperbaricController } from './controllers/hyperbaric.controller';
import { HyperbaricService } from './services/hyperbaric.service';
import { ProstheticsController } from './controllers/prosthetics.controller';
import { ProstheticsService } from './services/prosthetics.service';
import { PerinatalMentalHealthController } from './controllers/perinatal-mental-health.controller';
import { PerinatalMentalHealthService } from './services/perinatal-mental-health.service';
import { NicuFollowupController } from './controllers/nicu-followup.controller';
import { NicuFollowupService } from './services/nicu-followup.service';
import { OccupationalMedicineController } from './controllers/occupational-medicine.controller';
import { OccupationalMedicineService } from './services/occupational-medicine.service';
import { OemSurveillanceController } from './controllers/oem-surveillance.controller';
import { OemSurveillanceService } from './services/oem-surveillance.service';
import { PatientTransportController } from './controllers/patient-transport.controller';
import { PatientTransportService } from './services/patient-transport.service';
import { PatientSafetyIncidentController } from './controllers/patient-safety-incident.controller';
import { PatientSafetyIncidentService } from './services/patient-safety-incident.service';
import { ClinicalStaffCredentialingController } from './controllers/clinical-staff-credentialing.controller';
import { ClinicalStaffCredentialingService } from './services/clinical-staff-credentialing.service';
import { ClinicianNetworkMasterDbService } from './clinician-network/clinician-network-master-db.service';
import { ClinicianIdentityService } from './clinician-network/clinician-identity.service';
import { ClinicianNetworkService } from './clinician-network/clinician-network.service';
import { StaffDutyRosteringController } from './controllers/staff-duty-rostering.controller';
import { StaffDutyRosteringService } from './services/staff-duty-rostering.service';
import { BiomedicalEquipmentController } from './controllers/biomedical-equipment.controller';
import { BiomedicalEquipmentService } from './services/biomedical-equipment.service';
import { AestheticsController } from './controllers/aesthetics.controller';
import { AestheticsService } from './services/aesthetics.service';
import { PaediatricCardiologyController } from './controllers/paediatric-cardiology.controller';
import { PaediatricCardiologyService } from './services/paediatric-cardiology.service';
import { TbaModule } from './tba/tba.module';
import { DisaSmartcareModule } from './interop/disa-smartcare.module';
import { OutcomeLinkageController } from './controllers/outcome-linkage.controller';
import { OutcomeLinkageService } from './services/outcome-linkage.service';
import { CascadeAnalyticsController } from './controllers/cascade-analytics.controller';
import { CascadeAnalyticsService } from './services/cascade-analytics.service';
import { LabQualityController } from './controllers/lab-quality.controller';
import { LabQualityService } from './services/lab-quality.service';
import { MdsrController } from './controllers/mdsr.controller';
import { MdsrService } from './services/mdsr.service';
import { AiPerformanceController } from './controllers/ai-performance.controller';
import { AiPerformanceService } from './services/ai-performance.service';
import { EquityAnalyticsController } from './controllers/equity-analytics.controller';
import { EquityAnalyticsService } from './services/equity-analytics.service';
import { BenchmarkingController } from './controllers/benchmarking.controller';
import { BenchmarkingService } from './services/benchmarking.service';
import { ModuleReportsController } from './controllers/module-reports.controller';
import { ModuleReportsService } from './services/module-reports.service';
import { Dhis2ValidationController } from './controllers/dhis2-validation.controller';
import { Dhis2ValidationService } from './services/dhis2-validation.service';
import { ResearchDeidentificationService } from './services/research-deidentification.service';
import { ResearchPortalService } from './services/research-portal.service';
import { ReportExportController } from './controllers/report-export.controller';
import { MonthlyReportBundleService } from './services/monthly-report-bundle.service';

// Services
import { AuthService } from './services/auth.service';
import { LoginThrottleService } from './security/rate-limit-key';
import { PatientService } from './services/patient.service';
import { PatientHistoryService } from './services/patient-history.service';
import { AppointmentService } from './services/appointment.service';
import { SmsService } from './services/sms.service';
import { ProInterpretationService } from './services/pro-interpretation.service';
import { MedicalRecordService } from './services/medical-record.service';
import { PrescriptionService } from './services/prescription.service';
import { PrescriptionPdfService } from './services/prescription-pdf.service';
import { LabOrderService } from './services/lab-order.service';
import { BillingService } from './services/billing.service';
import { FhirService } from './services/fhir.service';
import { Hl7Service } from './services/hl7.service';
import { TenantService } from './services/tenant.service';
import { ClaimsService } from './services/claims.service';
import { CdssService } from './services/cdss.service';
import { CdssDecisionLogService } from './services/cdss-decision-log.service';
import { CdssOutcomeBatchService } from './services/cdss-outcome-batch.service';
import { NurseTaskService } from './services/nurse-task.service';
import { CareGapSchedulerService } from './services/care-gap-scheduler.service';
import { SessionCleanupService } from './services/session-cleanup.service';
import { AmbientService } from './services/ambient.service';
import { AmbientGateway } from './gateways/ambient.gateway';
import { AppointmentPrecharterService } from './services/appointment-precharter.service';
import { InboxTriageService } from './services/inbox-triage.service';
import { InboxGateway } from './gateways/inbox.gateway';
import { OrthopaedicsService } from './services/orthopaedics.service';
import { EntService } from './services/ent.service';
import { GastroenterologyService } from './services/gastroenterology.service';
import { RheumatologyService } from './services/rheumatology.service';
import { HaematologyService } from './services/haematology.service';
import { UrologyService } from './services/urology.service';
import { PhysiotherapyService } from './services/physiotherapy.service';
import { EndocrinologyService } from './services/endocrinology.service';
import { NcdComorbidityService } from './services/ncd-comorbidity.service';
import { TbService } from './services/tb.service';
import { PediatricsService } from './services/pediatrics.service';
import { MentalHealthService } from './services/mental-health.service';
import { CervicalCancerService } from './services/cervical-cancer.service';
import { FamilyPlanningService } from './services/family-planning.service';
import { HypertensionService } from './services/hypertension.service';
import { TraditionalMedicineService } from './services/traditional-medicine.service';
import { ScdService } from './services/scd.service';
import { NcdComplicationsService } from './services/ncd-complications.service';
import { EpilepsyService } from './services/epilepsy.service';
import { MalariaService } from './services/malaria.service';
import { GeriatricsService } from './services/geriatrics.service';
import { NeurologyService } from './services/neurology.service';
import { PulmonologyService } from './services/pulmonology.service';
import { NephrologyService } from './services/nephrology.service';
import { DermatologyService } from './services/dermatology.service';
import { PalliativeService } from './services/palliative.service';
import { NutritionService } from './services/nutrition.service';
import { NhifService } from './services/nhif.service';
import { CbhiService } from './services/cbhi.service';
import { NcidService } from './services/ncid.service';
import { NhlsHl7Service } from './services/nhls-hl7.service';
import { TierNetService } from './services/tier-net.service';
import { EtrNetService } from './services/etr-net.service';
import { DatimMerService } from './services/datim-mer.service';
import { OpenmrsFhirService } from './services/openmrs-fhir.service';
import { MflService } from './services/mfl.service';
import { CrvsService } from './services/crvs.service';
import { MalariaEpisodeService } from './services/malaria-episode.service';
import { IcuService } from './services/icu.service';
import { SdohService } from './services/sdoh.service';
import { NtdService } from './services/ntd.service';
import { PmtctService } from './services/pmtct.service';
import { Dhis2Service } from './services/dhis2.service';
import { Dhis2SchedulerService } from './services/dhis2-scheduler.service';
import { ReportsService } from './services/reports.service';
import { NotificationsService } from './services/notifications.service';
import { PaymentsService } from './services/payments.service';
import { UsersService } from './services/users.service';
import { VitalsService } from './services/vitals.service';
import { TriageService } from './services/triage.service';
import { NursingNotesService } from './services/nursing-notes.service';
import { OrderService } from './services/order.service';
import { ProblemService } from './services/problem.service';
import { AllergyService } from './services/allergy.service';
import { EpiService } from './services/epi.service';
import { OutbreakService } from './services/outbreak.service';
import { MobileMoneyService } from './services/mobile-money.service';
import { ChwService } from './services/chw.service';
import { LabTestCatalogService } from './services/lab-test-catalog.service';
import { LabOrderSetEnhancedService } from './services/lab-order-set-enhanced.service';
import { LabCriticalAlertService } from './services/lab-critical-alert.service';
import { DrugService } from './services/drug.service';
import { HivService } from './services/hiv.service';
import { LabResultsMatchingService } from './services/lab-results-matching.service';
import { HivMonitoringService } from './services/hiv-monitoring.service';
import { HivQualityMetricsService } from './services/hiv-quality-metrics.service';
import { HivVisitTemplatesService } from './services/hiv-visit-templates.service';
import { HivTptTrackerService } from './services/hiv-tpt-tracker.service';
import { HivPediatricDosingService } from './services/hiv-pediatric-dosing.service';
import { OiEarlyWarningService } from './services/oi-early-warning.service';
import { VacsIndexService } from './services/vacs-index.service';
import { HivFastTrackService } from './services/hiv-fast-track.service';
import { HivResistanceService } from './services/hiv-resistance.service';
import { HivMmdService } from './services/hiv-mmd.service';
import { HivDisclosureService } from './services/hiv-disclosure.service';
import { AlhivTransitionService } from './services/alhiv-transition.service';
import { GbvService } from './services/gbv.service';
import { CounsellorSessionsService } from './services/counsellor-sessions.service';
import { EmpowermentService } from './services/empowerment.service';
import { SupportGroupsService } from './services/support-groups.service';
import { TrainingService } from './services/training.service';
import { HivCascadeService } from './services/hiv-cascade.service';
import { CascadeMetricsService } from './services/cascade-metrics.service';
import { RetentionService } from './services/retention.service';
import { CohortBuilderService } from './services/cohort-builder.service';
import { KaplanMeierService } from './services/kaplan-meier.service';
import { DeidExportService } from './services/deid-export.service';
import { UssdSessionService } from './services/ussd-session.service';
import { SmsCampaignService } from './services/sms-campaign.service';
import { AdherenceNudgeService } from './services/adherence-nudge.service';
import { HivMonthlyReturnService } from './services/hiv-monthly-return.service';
import { ImagingService } from './services/imaging.service';
import { StorageService } from './services/storage.service';
import { MaternityService } from './services/maternity.service';
import { OncologyService } from './services/oncology.service';
import { OphthalmologyService } from './services/ophthalmology.service';
import { FinanceService } from './services/finance.service';
import { FinancialReportsService } from './services/financial-reports.service';
import { TaxManagementService } from './services/tax-management.service';
import { PaymentReconciliationService } from './services/payment-reconciliation.service';
import { InvoicePdfService } from './services/invoice-pdf.service';
import { InvoiceTemplateService } from './services/invoice-template.service';
import { CardiologyService } from './services/cardiology.service';
import { TerminologyService } from './services/terminology.service';
import { TerminologyImportService } from './services/terminology-import.service';
import { EclService } from './services/ecl.service';
import { Icd10Service } from './services/icd10.service';
import { CdssHookService } from './services/cdss-hook.service';
import { SpecialtyAutomationService } from './services/specialty-automation.service';
import { MetricsService } from './services/metrics.service';
import { MedicationHistoryService } from './services/medication-history.service';
import { PrescriptionTemplateService } from './services/prescription-template.service';
import { WaitlistService } from './services/waitlist.service';
import { DiabetesService } from './services/diabetes.service';
import { DiabetesCdsService } from './services/diabetes-cds.service';
import { DiabetesDeviceIntegrationService } from './services/diabetes-device-integration.service';
import { CcdaService } from './services/ccda.service';
import { HipaaAuditService } from './services/hipaa-audit.service';
import { FhirValidatorService } from './fhir/validators/fhir-validator.service';
import { PharmacyService } from './services/pharmacy.service';
import { PharmacyIntelligenceService } from './services/pharmacy-intelligence.service';
import { DoctorAvailabilityService } from './services/doctor-availability.service';
import { TelemedicineService } from './services/telemedicine.service';
import { TelemedicineVideoService } from './services/telemedicine-video.service';
import { RemoteMonitoringService } from './services/remote-monitoring.service';
import { TelemedicineConsentService } from './services/telemedicine-consent.service';
import { DigitalPrescriptionService } from './services/digital-prescription.service';
import { ReportBuilderService } from './services/report-builder.service';
import { ScheduledReportsService } from './services/scheduled-reports.service';
import { ClinicalOutcomesService } from './services/clinical-outcomes.service';
import { AnalyticsService } from './services/analytics.service';
import { ReportExportService } from './services/report-export.service';
import { EmailService } from './services/email.service';
import { FileStorageService } from './services/file-storage.service';
import { AppointmentResourceService } from './services/appointment-resource.service';
import { ClinicalTemplateService } from './services/clinical-template.service';
import { PatientAuthService } from './services/patient-auth.service';
import { PatientPortalService } from './services/patient-portal.service';
import { PatientPortalH3Service } from './services/patient-portal-h3.service';
import { PatientMessagingService } from './services/patient-messaging.service';
import { PatientNotificationsService } from './services/patient-notifications.service';
import { PatientPortalAppointmentService } from './services/patient-portal-appointment.service';
import { PatientVitalsSubmissionService } from './services/patient-vitals-submission.service';
import { MedicationReminderService } from './services/medication-reminder.service';
import { HealthRecordsExportService } from './services/health-records-export.service';
import { PatientProService } from './services/patient-pro.service';
import { ProSchedulingService } from './services/pro-scheduling.service';
import { HealthGoalsService } from './services/health-goals.service';
import { MedicalAidApiService } from './services/medical-aid-api.service';
import { NotificationCenterController } from './controllers/notification-center.controller';
import { NotificationCenterService } from './services/notification-center.service';
import { AppointmentReminderCronService } from './services/appointment-reminder-cron.service';
import { McazComplianceController } from './controllers/mcaz-compliance.controller';
import { McazComplianceService } from './services/mcaz-compliance.service';
import { EdiSerializerService } from './services/edi-serializer.service';
import { IdempotencyInterceptor } from './interceptors/idempotency.interceptor';
import { ClinicalWorkflowService } from './services/clinical-workflow.service';
import { CarePlanService } from './services/care-plan.service';
import { CarePlanTemplateService } from './services/care-plan-template.service';
import { ReferralService } from './services/referral.service';
import { ReferralTemplateService } from './services/referral-template.service';
import { ReferralFacilityService } from './services/referral-facility.service';
import { DocumentService } from './services/document.service';
import { MinioService } from './services/minio.service';
import { ProviderMessagingService } from './services/provider-messaging.service';
import { MessageTemplateService } from './services/message-template.service';
import { ConsentTemplateService } from './services/consent-template.service';
import { PatientConsentService } from './services/patient-consent.service';
import { ImmunizationService } from './services/immunization.service';
import { BedManagementService } from './services/bed-management.service';
import { ADTService } from './services/adt.service';
import { EDService } from './services/ed.service';
import { ClinicalPathwayService } from './services/clinical-pathway.service';
import { OperatingRoomService } from './services/operating-room.service';
import { AnesthesiaService } from './services/anesthesia.service';
import { BcmaService } from './services/bcma.service';
import { BloodBankService } from './services/blood-bank.service';
import { InfectionControlService } from './services/infection-control.service';
import { VhfService } from './services/vhf.service';
import { RevenueCycleService } from './services/revenue-cycle.service';
import { CdiService } from './services/cdi.service';
import { CaseManagementService } from './services/case-management.service';
import { SepsisService } from './services/sepsis.service';
import { DietaryService } from './services/dietary.service';
import { TranscriptionService } from './services/transcription.service';
import { UploadSecurityService } from './services/upload-security.service';
import { WhoSmartGuidelinesService } from './services/who-smart-guidelines.service';
import { HipaaAuditInterceptor } from './interceptors/hipaa-audit.interceptor';
import { MinimumNecessaryInterceptor } from './interceptors/minimum-necessary.interceptor';
import { MinimumNecessaryGuard } from './guards/minimum-necessary.guard';
import { QualityMeasuresService } from './services/quality-measures.service';
import { NurseWorklistService } from './services/nurse-worklist.service';
import { PostVisitService } from './services/post-visit.service';
import { PostVisitGroundedLlmService } from './services/post-visit-grounded-llm.service';
import { PostVisitEscalationService } from './services/post-visit-escalation.service';
import { PostVisitEscalationRoutingService } from './services/post-visit-escalation-routing.service';
import { AiOrderPipelineService } from './services/ai-order-pipeline.service';
import { TelemedicinePostcallService } from './services/telemedicine-postcall.service';
import { AbstentionLogService } from './services/abstention-log.service';
import { EducationPersonalizationService } from './services/education-personalization.service';
import { PatientRiskScoringService } from './services/patient-risk-scoring.service';
import { CronRiskSweepService } from './services/cron-risk-sweep.service';
import { LabAiNarrativeService } from './services/lab-ai-narrative.service';
import { LabNarrativeController } from './controllers/lab-narrative.controller';
import { AppointmentAiService } from './services/appointment-ai.service';
import { AppointmentAiController } from './controllers/appointment-ai.controller';
import { VoiceTranscriptionService } from './services/voice-transcription.service';
import { VoiceController } from './controllers/voice.controller';
import { PatientMessageReplyController } from './controllers/patient-message-reply.controller';
import { AdherenceEngineService } from './services/adherence-engine.service';
import { CronAdherenceService } from './services/cron-adherence.service';
import { AdherenceController } from './controllers/adherence.controller';
import { ClinicalTimelineService } from './services/clinical-timeline.service';
import { ClinicalTimelineController } from './controllers/clinical-timeline.controller';
import { MortalityRiskService } from './services/mortality-risk.service';
import { CronMortalityService } from './services/cron-mortality.service';
import { MortalityRiskController } from './controllers/mortality-risk.controller';
import { ClinicalSummaryService } from './services/clinical-summary.service';
import { ClinicalSummaryController } from './controllers/clinical-summary.controller';
import { CareGapEngineService } from './services/care-gap-engine.service';
import { CareGapController } from './controllers/care-gap.controller';
import { ClinicalDocumentService } from './services/clinical-document.service';
import { ClinicalDocumentController } from './controllers/clinical-document.controller';
import { DrugSubstitutionService } from './services/drug-substitution.service';
import { DrugSubstitutionController } from './controllers/drug-substitution.controller';
import { FollowUpRecommendationService } from './services/followup-recommendation.service';
import { FollowUpController } from './controllers/followup.controller';
import { ClinicalLlmService } from './services/clinical-llm.service';
import { ClinicalLlmController } from './controllers/clinical-llm.controller';
import { ClinicalNlpService } from './services/clinical-nlp.service';
import { CdssNlpController } from './controllers/cdss-nlp.controller';
import { StoreroomService } from './services/storeroom.service';
import { StoreroomController } from './controllers/storeroom.controller';
import { StoreroomIntelligenceService } from './services/storeroom-intelligence.service';
import { CronStoreroomService } from './services/cron-storeroom.service';
import { PostVisitBillingIntelligenceService } from './services/post-visit-billing-intelligence.service';
import { PostVisitCompanionMemoryService } from './services/post-visit-companion-memory.service';
import { PostVisitSessionService } from './services/post-visit-session.service';
import { PostVisitDraftService } from './services/post-visit-draft.service';
import { PostVisitIngestionCronService } from './services/post-visit-ingestion-cron.service';
import { PopulationHealthService } from './services/population-health.service';
import { PracticeManagementService } from './services/practice-management.service';
import { PriorAuthorizationService } from './services/prior-authorization.service';
import { NotificationCampaignService } from './services/notification-campaign.service';
import { TravelVaccineService } from './services/travel-vaccine.service';
import { CurrencyExchangeService } from './services/currency-exchange.service';
import { MedicalAidIntegrationService } from './services/medical-aid-integration.service';
import { EarlyWarningService } from './services/early-warning.service';
import { MedicationSafetyService } from './services/medication-safety.service';
import { EncounterCodingService } from './services/encounter-coding.service';
import { SchedulingIntelligenceService } from './services/scheduling-intelligence.service';
import { MlFeedbackService } from './services/ml-feedback.service';
import { MlModelsService } from './services/ml-models.service';
import { MedicalNlpService } from './services/medical-nlp.service';
import { TemplateFallbackService } from './services/template-fallback.service';
import { AutoCodingService } from './services/auto-coding.service';
import { PgxService } from './services/pgx.service';
import { AntibiogramService } from './services/antibiogram.service';
import { AiExplainabilityService } from './services/ai-explainability.service';
import { StreamingDiagnosisService } from './services/streaming-diagnosis.service';
import { SmartSchedulingService } from './services/smart-scheduling.service';
import { SmartDefaultsService } from './services/smart-defaults.service';
import { EncounterCopilotService } from './services/encounter-copilot.service';
import { AiSurfaceContractService } from './services/ai-surface-contract.service';
import { FormularyOptimizationService } from './services/formulary-optimization.service';
import { PredictiveRiskService } from './services/predictive-risk.service';
import { FederatedLearningService } from './services/federated-learning.service';
import { HimisReportingService } from './services/himis-reporting.service';
import { FhirInboundService } from './services/fhir-inbound.service';
import { MultilingualEducationService } from './services/multilingual-education.service';
import { HealthEducationService } from './services/health-education.service';
import { PatientHealthEducationService } from './services/patient-health-education.service';
import { OfflineSyncService } from './services/offline-sync.service';
import { IotService } from './services/iot.service';
import { PatientIntelligenceService } from './services/patient-intelligence.service';
import { RadiologyAiService } from './services/radiology-ai.service';
import { AlertDeliveryService } from './services/alert-delivery.service';
import { ModelMonitoringService } from './services/model-monitoring.service';
import { PatientAiService } from './services/patient-ai.service';
import { ClinicalTrialMatchingService } from './services/clinical-trial-matching.service';
import { SupplyChainAiService } from './services/supply-chain-ai.service';
import { ModelRegistryService } from './services/model-registry.service';
import { StaffNotificationsService } from './services/staff-notifications.service';
import { RegistrationIntelligenceService } from './services/registration-intelligence.service';
import { OneHealthService } from './services/one-health.service';
import { MaternalMortalityService } from './services/maternal-mortality.service';
import { NcdComplicationService } from './services/ncd-complication.service';
import { KnowledgeIngestService } from './services/knowledge-ingest.service';
import { ClaimsAiService } from './services/claims-ai.service';
import { RiskStratificationService } from './services/risk-stratification.service';
import { OutcomeCollectionService } from './services/outcome-collection.service';
import { RegistrationAiService } from './services/registration-ai.service';
import { ProactiveAiService } from './services/proactive-ai.service';
import { AtMessagingService } from './services/at-messaging.service';
import { WhatsappMessagingService } from './whatsapp/whatsapp-messaging.service';
import { TotpService } from './services/totp.service';
import { BreachDetectionService } from './services/breach-detection.service';
import { BackupService } from './services/backup.service';
import { PotrazNotificationService } from './services/potraz-notification.service';
import { CriticalAlertGateway } from './gateways/critical-alert.gateway';
import { TelemedicineGateway } from './gateways/telemedicine.gateway';
import { VoiceTranscriptionGateway } from './gateways/voice-transcription.gateway';

// Strategies & Guards
import { JwtStrategy } from './strategies/jwt.strategy';
import { TenantMiddleware } from './middleware/tenant.middleware';
import { SecurityHeadersMiddleware } from './middleware/security-headers.middleware';
import { LanguageMiddleware } from './middleware/language.middleware';
import { RolesGuard } from './guards/roles.guard';
import { MfaGuard } from './guards/mfa.guard';
import { HealthEducatorGuard } from './guards/health-educator.guard';

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.trim().length === 0) {
  throw new Error('JWT_SECRET is required for ehr-service startup.');
}

@Module({
  imports: [
    ConfigModule.forRoot(),
    // B-011: cron jobs registered via @nestjs/schedule create real Node
    // timer handles that keep the process (and Jest workers compiling this
    // module) alive. There's no reason for any of the 20+ @Cron services to
    // actually fire during a test run, so scheduling is skipped entirely in
    // test (the installed @nestjs/schedule version has no runtime
    // disable-scheduling option, so this must be an import-time condition).
    ...(process.env.NODE_ENV === 'test' ? [] : [ScheduleModule.forRoot()]),
    // Global default is intentionally generous (this app has no rate
    // limiting anywhere today) so normal API traffic is unaffected — the
    // login/password-reset endpoints override it with a much stricter
    // per-route @Throttle() to stop credential brute-forcing, which is
    // the actual gap this closes.
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 300 }]),
    PassportModule,
    MulterModule.register({
      dest: './uploads',
    }),
    JwtModule.register({
      secret: jwtSecret,
      signOptions: { expiresIn: '8h' },
    }),
    OutbreakProtocolModule,
    SurveillanceModule,
    NtdModule,
    LiteModule,
    LanguageModule,
    CulturalModule,
    TbaModule,
    DisaSmartcareModule,
  ],
  controllers: [
    NotificationCenterController,
    McazComplianceController,
    AuthController,
    PatientController,
    MigrationController,
    PatientHistoryController,
    AppointmentController,
    MedicalRecordController,
    PrescriptionController,
    LabOrderController,
    BillingController,
    FhirController,
    Hl7Controller,
    ClaimsController,
    CdssController,
    CdssDecisionLogController,
    NurseTaskController,
    AmbientController,
    EncounterPrechartController,
    InboxController,
    OrthopaedicsController,
    EntController,
    GastroenterologyController,
    RheumatologyController,
    HaematologyController,
    UrologyController,
    PhysiotherapyController,
    EndocrinologyController,
    NcdComorbidityController,
    TbController,
    PediatricsController,
    MentalHealthController,
    CervicalCancerController,
    FamilyPlanningController,
    HypertensionController,
    TraditionalMedicineController,
    ScdController,
    EpilepsyController,
    NcdComplicationsController,
    MalariaController,
    GeriatricsController,
    NeurologyController,
    PulmonologyController,
    NephrologyController,
    DermatologyController,
    PalliativeController,
    NutritionController,
    NhifController,
    CbhiController,
    NcidController,
    NhlsHl7Controller,
    TierNetController,
    EtrNetController,
    DatimMerController,
    OpenmrsFhirController,
    MflController,
    CrvsController,
    MalariaEpisodeController,
    IcuController,
    SdohController,
    NtdController,
    PmtctController,
    PepfarMerController,
    Dhis2Controller,
    ReportsController,
    NotificationsController,
    PaymentsController,
    UsersController,
    StaffController,
    GovernedController,
    VitalsController,
    TriageController,
    NursingNotesController,
    OrderController,
    ProblemController,
    AllergyController,
    EpiController,
    OutbreakController,
    MobileMoneyController,
    ChwController,
    LabTestCatalogController,
    LabOrderSetEnhancedController,
    LabCriticalAlertController,
    DrugController,
    HivController,
    PsychosocialController,
    EmpowermentController,
    TrainingController,
    ResearchController,
    ResearchDayController,
    UssdController,
    SmsCampaignController,
    PreferencesController,
    ImagingController,
    MaternityController,
    OncologyController,
    OphthalmologyController,
    CardiologyController,
    FinanceController,
    FinancialReportsController,
    TaxManagementController,
    PaymentReconciliationController,
    TerminologyController,
    FhirTerminologyController,
    Icd10Controller,
    MetricsController,
    MedicationHistoryController,
    PrescriptionTemplateController,
    WaitlistController,
    DiabetesController,
    CcdaController,
    HipaaAuditController,
    AdminAuditController,
    QualityMeasuresController,
    PharmacyController,
    DoctorAvailabilityController,
    TelemedicineController,
    AnalyticsController,
    UhcAnalyticsController,
    AppointmentResourceController,
    ClinicalTemplateController,
    PatientPortalController,
    PatientProController,
    MedicalAidApiController,
    TenantsController,
    WorkflowController,
    CarePlanController,
    ReferralController,
    DocumentController,
    ProviderMessagingController,
    ConsentController,
    ImmunizationController,
    BedManagementController,
    EDController,
    ClinicalPathwayController,
    OperatingRoomController,
    AnesthesiaController,
    BcmaController,
    BloodBankController,
    InfectionControlController,
    VhfController,
    RevenueCycleController,
    CdiController,
    CaseManagementController,
    SepsisController,
    DietaryController,
    TranscriptionController,
    WhoSmartGuidelinesController,
    DiagnosticController,
    NurseWorklistController,
    PostVisitController,
    PopulationHealthController,
    PracticeManagementController,
    PriorAuthorizationController,
    NotificationCampaignController,
    TravelVaccineController,
    CurrencyExchangeController,
    MedicalAidIntegrationController,
    EarlyWarningController,
    MedicationSafetyController,
    EncounterCodingController,
    SchedulingIntelligenceController,
    MlAdminController,
    AutoCodingController,
    PgxController,
    AntibiogramController,
    AiExplainabilityController,
    StreamingDiagnosisController,
    SmartSchedulingController,
    SmartDefaultsController,
    EncounterCopilotController,
    FormularyOptimizationController,
    PredictiveRiskController,
    FederatedLearningController,
    HimisReportingController,
    FhirInboundController,
    MultilingualEducationController,
    HealthEducationController,
    ClinicianNetworkController,
    PatientPortalHealthEducationController,
    OfflineSyncController,
    ConflictResolutionController,
    CheckinController,
    PreVisitIntakeController,
    DischargeController,
    PatientDischargeController,
    WearableController,
    ProRiskController,
    InAppPaymentController,
    QueueController,
    TheatreController,
    CsatController,
    WardRoundController,
    HouseholdRiskController,
    DigitalConsentController,
    CrossFacilityStockController,
    ClinicalSpecialtiesController,
    WebAuthnController,
    ConsentRecordsController,
    IotController,
    RadiologyAiController,
    AlertDeliveryController,
    ModelMonitoringController,
    PatientAiController,
    ClinicalTrialMatchingController,
    SupplyChainAiController,
    ModelRegistryController,
    StaffNotificationsController,
    RegistrationIntelligenceController,
    OneHealthController,
    MaternalMortalityController,
    NcdComplicationController,
    KnowledgeController,
    ClaimsAiController,
    AtMessagingController,
    WhatsappWebhookController,
    PushTokensController,
    CdpaController,
    BreachDetectionController,
    PatientPortalHivController,
    PostVisitEscalationController,
    AiOrderSuggestionsController,
    TelemedicineWebhookController,
    RadiologyReviewController,
    CdssHealthController,
    HealthController,
    EducationPersonalizationController,
    ProactiveRiskController,
    ProactiveAiController,
    LabNarrativeController,
    AppointmentAiController,
    VoiceController,
    PatientMessageReplyController,
    AdherenceController,
    ClinicalTimelineController,
    MortalityRiskController,
    ClinicalSummaryController,
    CareGapController,
    ClinicalDocumentController,
    DrugSubstitutionController,
    FollowUpController,
    ClinicalLlmController,
    CdssNlpController,
    StoreroomController,
    CathLabController,
    CathLabAiController,
    IcuAiController,
    NicuController,
    NicuAdvancedController,
    WellBabyController,
    ImmunisationController,
    NeonatalScreeningController,
    DialysisController,
    AviationMedicineController,
    HyperbaricController,
    ProstheticsController,
    PerinatalMentalHealthController,
    NicuFollowupController,
    PatientTransportController,
    AestheticsController,
    PaediatricCardiologyController,
    OccupationalMedicineController,
    OemSurveillanceController,
    PatientSafetyIncidentController,
    ClinicalStaffCredentialingController,
    StaffDutyRosteringController,
    BiomedicalEquipmentController,
    OutcomeLinkageController,
    CascadeAnalyticsController,
    LabQualityController,
    MdsrController,
    AiPerformanceController,
    EquityAnalyticsController,
    BenchmarkingController,
    ModuleReportsController,
    Dhis2ValidationController,
    ReportExportController,
  ],
  providers: [
    NotificationCenterService,
    AppointmentReminderCronService,
    McazComplianceService,
    EdiSerializerService,
    AuthService,
    LoginThrottleService,
    PatientService,
    PatientHistoryService,
    AppointmentService,
    SmsService,
    ProInterpretationService,
    MedicalRecordService,
    PrescriptionService,
    PrescriptionPdfService,
    LabOrderService,
    BillingService,
    FhirService,
    FhirValidatorService,
    Hl7Service,
    TenantService,
    ClaimsService,
    CdssService,
    Dhis2Service,
    Dhis2SchedulerService,
    ReportsService,
    NotificationsService,
    PaymentsService,
    UsersService,
    VitalsService,
    TriageService,
    NursingNotesService,
    OrderService,
    ProblemService,
    AllergyService,
    EpiService,
    OutbreakService,
    MobileMoneyService,
    ChwService,
    LabTestCatalogService,
    LabOrderSetEnhancedService,
    LabCriticalAlertService,
    DrugService,
    HivService,
    LabResultsMatchingService,
    HivMonitoringService,
    HivQualityMetricsService,
    HivVisitTemplatesService,
    HivTptTrackerService,
    HivPediatricDosingService,
    OiEarlyWarningService,
    VacsIndexService,
    HivFastTrackService,
    HivResistanceService,
    HivMmdService,
    HivDisclosureService,
    AlhivTransitionService,
    GbvService,
    CounsellorSessionsService,
    EmpowermentService,
    SupportGroupsService,
    TrainingService,
    HivCascadeService,
    CascadeMetricsService,
    RetentionService,
    CohortBuilderService,
    KaplanMeierService,
    DeidExportService,
    UssdSessionService,
    SmsCampaignService,
    AdherenceNudgeService,
    HivMonthlyReturnService,
    ImagingService,
    StorageService,
    MaternityService,
    OncologyService,
    OphthalmologyService,
    CardiologyService,
    FinanceService,
    FinancialReportsService,
    TaxManagementService,
    PaymentReconciliationService,
    InvoicePdfService,
    InvoiceTemplateService,
    TerminologyService,
    TerminologyImportService,
    EclService,
    Icd10Service,
    CdssHookService,
    SpecialtyAutomationService,
    MetricsService,
    MedicationHistoryService,
    PrescriptionTemplateService,
    WaitlistService,
    DiabetesService,
    DiabetesCdsService,
    DiabetesDeviceIntegrationService,
    CcdaService,
    HipaaAuditService,
    HipaaAuditInterceptor,
    MinimumNecessaryInterceptor,
    MinimumNecessaryGuard,
    QualityMeasuresService,
    PharmacyService,
    PharmacyIntelligenceService,
    DoctorAvailabilityService,
    TelemedicineService,
    TelemedicineVideoService,
    TelemedicineGateway,
    RemoteMonitoringService,
    TelemedicineConsentService,
    DigitalPrescriptionService,
    ReportBuilderService,
    ScheduledReportsService,
    ClinicalOutcomesService,
    AnalyticsService,
    UhcAnalyticsService,
    UhcAnalyticsScheduler,
    ReportExportService,
    EmailService,
    FileStorageService,
    AppointmentResourceService,
    ClinicalTemplateService,
    PatientAuthService,
    PatientPortalService,
    PatientPortalH3Service,
    PatientMessagingService,
    PatientNotificationsService,
    PatientPortalAppointmentService,
    PatientVitalsSubmissionService,
    MedicationReminderService,
    HealthRecordsExportService,
    PatientProService,
    ProSchedulingService,
    HealthGoalsService,
    MedicalAidApiService,
    ClinicalWorkflowService,
    CarePlanService,
    CarePlanTemplateService,
    ReferralService,
    ReferralTemplateService,
    ReferralFacilityService,
    DocumentService,
    MinioService,
    ProviderMessagingService,
    MessageTemplateService,
    ConsentTemplateService,
    PatientConsentService,
    ImmunizationService,
    BedManagementService,
    ADTService,
    EDService,
    ClinicalPathwayService,
    OperatingRoomService,
    AnesthesiaService,
    BcmaService,
    BloodBankService,
    InfectionControlService,
    VhfService,
    RevenueCycleService,
    CdiService,
    CaseManagementService,
    SepsisService,
    DietaryService,
    TranscriptionService,
    UploadSecurityService,
    WhoSmartGuidelinesService,
    NurseWorklistService,
    PostVisitGroundedLlmService,
    PostVisitService,
    PostVisitEscalationService,
    PostVisitEscalationRoutingService,
    AiOrderPipelineService,
    TelemedicinePostcallService,
    AbstentionLogService,
    LabAiNarrativeService,
    AppointmentAiService,
    VoiceTranscriptionService,
    AdherenceEngineService,
    CronAdherenceService,
    ClinicalTimelineService,
    MortalityRiskService,
    CronMortalityService,
    ClinicalLlmService,
    ClinicalNlpService,
    StoreroomService,
    StoreroomIntelligenceService,
    CronStoreroomService,
    ClinicalSummaryService,
    CareGapEngineService,
    ClinicalDocumentService,
    DrugSubstitutionService,
    FollowUpRecommendationService,
    EducationPersonalizationService,
    PatientRiskScoringService,
    CronRiskSweepService,
    PostVisitBillingIntelligenceService,
    PostVisitCompanionMemoryService,
    PostVisitSessionService,
    PostVisitDraftService,
    PostVisitIngestionCronService,
    PopulationHealthService,
    PracticeManagementService,
    PriorAuthorizationService,
    NotificationCampaignService,
    TravelVaccineService,
    CurrencyExchangeService,
    MedicalAidIntegrationService,
    EarlyWarningService,
    MedicationSafetyService,
    EncounterCodingService,
    SchedulingIntelligenceService,
    MlFeedbackService,
    MlModelsService,
    MedicalNlpService,
    TemplateFallbackService,
    AutoCodingService,
    PgxService,
    AntibiogramService,
    AiExplainabilityService,
    StreamingDiagnosisService,
    SmartSchedulingService,
    SmartDefaultsService,
    AiSurfaceContractService,
    EncounterCopilotService,
    FormularyOptimizationService,
    PredictiveRiskService,
    FederatedLearningService,
    HimisReportingService,
    FhirInboundService,
    MultilingualEducationService,
    HealthEducationService,
    PatientHealthEducationService,
    OfflineSyncService,
    ConflictResolverService,
    ClinicalConflictResolutionService,
    CheckinService,
    PreVisitIntakeService,
    DischargeDocumentService,
    WearableSyncService,
    ProRiskLoopService,
    InAppPaymentService,
    QueueService,
    QueueGateway,
    TheatreService,
    CsatService,
    WardRoundService,
    HouseholdRiskService,
    PatientAccessService,
    DigitalConsentService,
    CrossFacilityStockService,
    WebAuthnService,
    ConsentRecordsService,
    ConsentEnforcementService,
    TeleconsultBridgeService,
    DentalService,
    AncService,
    PmtctService,
    GrowthChartService,
    PaediatricDosingService,
    IotService,
    RadiologyAiService,
    AlertDeliveryService,
    ModelMonitoringService,
    PatientAiService,
    ClinicalTrialMatchingService,
    SupplyChainAiService,
    ModelRegistryService,
    StaffNotificationsService,
    RegistrationIntelligenceService,
    OneHealthService,
    MaternalMortalityService,
    NcdComplicationService,
    KnowledgeIngestService,
    ClaimsAiService,
    RiskStratificationService,
    OutcomeCollectionService,
    RegistrationAiService,
    ProactiveAiService,
    AtMessagingService,
    WhatsappMessagingService,
    CrvsService,
    CbhiService,
    NcidService,
    SdohService,
    CdssDecisionLogService,
    CdssOutcomeBatchService,
    NurseTaskService,
    CareGapSchedulerService,
    SessionCleanupService,
    PatientIntelligenceService,
    AmbientService,
    AppointmentPrecharterService,
    InboxTriageService,
    OrthopaedicsService,
    EntService,
    GastroenterologyService,
    RheumatologyService,
    HaematologyService,
    UrologyService,
    PhysiotherapyService,
    EndocrinologyService,
    NcdComorbidityService,
    TbService,
    PediatricsService,
    MentalHealthService,
    CervicalCancerService,
    FamilyPlanningService,
    MalariaService,
    GeriatricsService,
    NeurologyService,
    PulmonologyService,
    NephrologyService,
    DermatologyService,
    PalliativeService,
    NutritionService,
    NhlsHl7Service,
    TierNetService,
    EtrNetService,
    DatimMerService,
    OpenmrsFhirService,
    MflService,
    MalariaEpisodeService,
    IcuService,
    NtdService,
    AmbientGateway,
    InboxGateway,
    CriticalAlertGateway,
    VoiceTranscriptionGateway,
    HypertensionService,
    TraditionalMedicineService,
    ScdService,
    NcdComplicationsService,
    EpilepsyService,
    NhifService,
    JwtStrategy,
    RolesGuard,
    HealthEducatorGuard,
    TotpService,
    BreachDetectionService,
    BackupService,
    PotrazNotificationService,
    CathLabService,
    CathLabAiService,
    IcuAiService,
    NicuService,
    NicuAdvancedService,
    WellBabyService,
    ImmunisationService,
    NeonatalScreeningService,
    DialysisService,
    AviationMedicineService,
    HyperbaricService,
    ProstheticsService,
    PerinatalMentalHealthService,
    NicuFollowupService,
    PatientTransportService,
    AestheticsService,
    PaediatricCardiologyService,
    OccupationalMedicineService,
    OemSurveillanceService,
    PatientSafetyIncidentService,
    ClinicalStaffCredentialingService,
    ClinicianNetworkMasterDbService,
    ClinicianIdentityService,
    ClinicianNetworkService,
    StaffDutyRosteringService,
    BiomedicalEquipmentService,
    OutcomeLinkageService,
    CascadeAnalyticsService,
    LabQualityService,
    MdsrService,
    AiPerformanceService,
    EquityAnalyticsService,
    BenchmarkingService,
    ModuleReportsService,
    Dhis2ValidationService,
    ResearchDeidentificationService,
    ResearchPortalService,
    MonthlyReportBundleService,
    MfaGuard,
    {
      provide: APP_GUARD,
      useClass: MfaGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: IdempotencyInterceptor,
    },
  ],
  exports: [SmsService],
})
export class EhrModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(SecurityHeadersMiddleware).forRoutes('*');
    consumer.apply(LanguageMiddleware).forRoutes('*');
    consumer
      .apply(TenantMiddleware)
      .exclude(
        { path: 'tenants/active', method: RequestMethod.ALL },
        { path: 'terminology/import/(.*)', method: RequestMethod.ALL },
        { path: 'health', method: RequestMethod.ALL },
        { path: 'health/ready', method: RequestMethod.ALL },
      )
      .forRoutes('*');
  }
}
