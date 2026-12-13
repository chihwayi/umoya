import { Injectable, NotFoundException, BadRequestException, ForbiddenException, Optional } from '@nestjs/common';
import { TenantService } from './tenant.service';
import { PatientAccessService, Accessor } from './patient-access.service';
import { ConsentEnforcementService } from './consent-enforcement.service';
import { ClinicalConcurrencyService } from './clinical-concurrency.service';
import { DataSource } from 'typeorm';
import { firstReturningRow } from '../utils/returning-row';
import { Patient } from '../entities/patient.entity';
import { MedicalRecord, RecordType } from '../entities/medical-record.entity';
import { Prescription, PrescriptionStatus } from '../entities/prescription.entity';
import { LabOrder, LabOrderStatus, Priority } from '../entities/lab-order.entity';
import { Vitals } from '../entities/vitals.entity';
import { Appointment } from '../entities/appointment.entity';
import { Admission } from '../entities/admission.entity';
import { Allergy } from '../entities/allergy.entity';
import { Problem } from '../entities/problem.entity';
import { User } from '../entities/user.entity';
import { PatientMapper } from '../fhir/mappers/patient.mapper';
import { EncounterMapper } from '../fhir/mappers/encounter.mapper';
import { ObservationMapper } from '../fhir/mappers/observation.mapper';
import { MedicationRequestMapper } from '../fhir/mappers/medication-request.mapper';
import { DiagnosticReportMapper } from '../fhir/mappers/diagnostic-report.mapper';
import { ConditionMapper } from '../fhir/mappers/condition.mapper';
import { MedicationMapper } from '../fhir/mappers/medication.mapper';
import { MedicationDispenseMapper } from '../fhir/mappers/medication-dispense.mapper';
import { ImmunizationMapper } from '../fhir/mappers/immunization.mapper';
import { ProcedureMapper } from '../fhir/mappers/procedure.mapper';
import { AllergyIntoleranceMapper } from '../fhir/mappers/allergy-intolerance.mapper';
import { ServiceRequestMapper } from '../fhir/mappers/service-request.mapper';
import { DocumentReferenceMapper } from '../fhir/mappers/document-reference.mapper';
import { ImagingStudyMapper } from '../fhir/mappers/imaging-study.mapper';
import { OperationOutcomeUtil, IssueType } from '../fhir/utils/operation-outcome.util';
import { DicomStudy } from '../entities/dicom-study.entity';
import { Drug } from '../entities/drug.entity';
import { PharmacyDispensing } from '../entities/pharmacy-dispensing.entity';
import { PharmacyDispensingItem } from '../entities/pharmacy-dispensing-item.entity';
import { Immunization } from '../entities/immunization.entity';
import { SurgicalCase } from '../entities/surgical-case.entity';
import { FhirValidatorService } from '../fhir/validators/fhir-validator.service';

type BundleEntry = {
  resource: any;
  search?: {
    mode: 'match' | 'include' | 'outcome';
  };
};

@Injectable()
export class FhirService {
  constructor(
    private readonly fhirValidator?: FhirValidatorService,
    @Optional() private readonly tenantService?: TenantService,
    @Optional() private readonly patientAccess?: PatientAccessService,
    @Optional() private readonly consentEnforcement?: ConsentEnforcementService,
    // R8 / O-001: versioned medication writes (same mechanism as lists).
    @Optional() private readonly concurrency?: ClinicalConcurrencyService,
  ) {}

  private versions(): ClinicalConcurrencyService {
    return this.concurrency ?? new ClinicalConcurrencyService();
  }

  private requireAccess(): PatientAccessService {
    if (!this.patientAccess) {
      throw new ForbiddenException('Authorization layer unavailable — denying access');
    }
    return this.patientAccess;
  }

  // R7 / S-010: export-scope consent gate — same fail-closed pattern as
  // requireAccess (missing enforcement service denies, never passes).
  private requireConsent(): ConsentEnforcementService {
    if (!this.consentEnforcement) {
      throw new ForbiddenException('Consent enforcement unavailable — denying export');
    }
    return this.consentEnforcement;
  }

  // R2 gap-close: resource → owning-patient resolution. ONE static map, ONE
  // check (assertResourceAccess), ONE list filter (filterResourcesByAccess).
  // Every patient-linked FHIR resource funnels through these; directory /
  // catalog types (Medication, CarePlan-as-drug-catalog, Location,
  // Organization, Practitioner, PractitionerRole) carry no patient data and
  // are deliberately absent. Fully static SQL so the raw-SQL drift gate can
  // parse each statement.
  private static readonly RESOURCE_PATIENT_LOOKUP: Record<string, { single: string; batch: string }> = {
    Encounter: {
      single: `SELECT patient_id FROM appointments WHERE id = $1`,
      batch: `SELECT id, patient_id FROM appointments WHERE id = ANY($1)`,
    },
    MedicationRequest: {
      single: `SELECT patient_id FROM prescriptions WHERE id = $1`,
      batch: `SELECT id, patient_id FROM prescriptions WHERE id = ANY($1)`,
    },
    MedicationDispense: {
      single: `SELECT patient_id FROM pharmacy_dispensings WHERE id = $1`,
      batch: `SELECT id, patient_id FROM pharmacy_dispensings WHERE id = ANY($1)`,
    },
    DiagnosticReport: {
      single: `SELECT patient_id FROM lab_orders WHERE id = $1`,
      batch: `SELECT id, patient_id FROM lab_orders WHERE id = ANY($1)`,
    },
    Condition: {
      single: `SELECT patient_id FROM problems WHERE id = $1`,
      batch: `SELECT id, patient_id FROM problems WHERE id = ANY($1)`,
    },
    Immunization: {
      single: `SELECT patient_id FROM immunizations WHERE id = $1`,
      batch: `SELECT id, patient_id FROM immunizations WHERE id = ANY($1)`,
    },
    Procedure: {
      single: `SELECT patient_id FROM surgical_cases WHERE id = $1`,
      batch: `SELECT id, patient_id FROM surgical_cases WHERE id = ANY($1)`,
    },
    ImagingStudy: {
      single: `SELECT patient_id FROM dicom_studies WHERE id = $1`,
      batch: `SELECT id, patient_id FROM dicom_studies WHERE id = ANY($1)`,
    },
    AllergyIntolerance: {
      single: `SELECT patient_id FROM allergies WHERE id = $1`,
      batch: `SELECT id, patient_id FROM allergies WHERE id = ANY($1)`,
    },
    ServiceRequest: {
      single: `SELECT patient_id FROM lab_orders WHERE id = $1`,
      batch: `SELECT id, patient_id FROM lab_orders WHERE id = ANY($1)`,
    },
    DocumentReference: {
      single: `SELECT patient_id FROM medical_records WHERE id = $1`,
      batch: `SELECT id, patient_id FROM medical_records WHERE id = ANY($1)`,
    },
    // Observation is NOT in the map: its FHIR ids are composite
    // ({vitalsId}-{type} / {labOrderId}-{index}) spanning two tables —
    // resolved by resolveObservationOwner below. The single exception.
  };

  private static observationBaseId(compositeId: string): string | null {
    const parts = String(compositeId).split('-');
    if (parts.length < 5) return null;
    return parts.slice(0, 5).join('-');
  }

  private async resolveObservationOwner(db: any, compositeId: string): Promise<string | null> {
    const base = FhirService.observationBaseId(compositeId);
    if (!base) return null;
    const [v] = await db.query(`SELECT patient_id FROM vitals WHERE id = $1`, [base]);
    if (v?.patient_id) return String(v.patient_id);
    const [l] = await db.query(`SELECT patient_id FROM lab_orders WHERE id = $1`, [base]);
    return l?.patient_id ? String(l.patient_id) : null;
  }

  async resolveOwningPatientId(db: any, resourceType: string, resourceId: string): Promise<string | null> {
    try {
      if (resourceType === 'Observation') return this.resolveObservationOwner(db, resourceId);
      const entry = FhirService.RESOURCE_PATIENT_LOOKUP[resourceType];
      if (!entry) return null; // directory/catalog: no patient linkage
      const [row] = await db.query(entry.single, [resourceId]);
      return row?.patient_id ? String(row.patient_id) : null;
    } catch {
      return null; // fail closed at the caller (null owner denies)
    }
  }

  async assertResourceAccess(
    db: any,
    accessor: Accessor | undefined,
    resourceType: string,
    resourceId: string,
    purpose: string,
  ): Promise<void> {
    if (!accessor || !accessor.userId) {
      throw new ForbiddenException('Authorization layer unavailable — denying access');
    }
    if (resourceType === 'Patient') {
      await this.requireAccess().assertCanAccess(db, accessor, resourceId, purpose);
      return;
    }
    if (!FhirService.RESOURCE_PATIENT_LOOKUP[resourceType] && resourceType !== 'Observation') {
      return; // directory/catalog resource: no patient data to scope
    }
    const owner = await this.resolveOwningPatientId(db, resourceType, resourceId);
    if (!owner) {
      // Unknown owner denies indistinguishably from forbidden (anti-enum).
      throw new ForbiddenException('Access denied: no established relationship to this patient');
    }
    await this.requireAccess().assertCanAccess(db, accessor, owner, purpose);
  }

  async filterResourcesByAccess(
    db: any,
    accessor: Accessor | undefined,
    resourceType: string,
    resourceIds: string[],
  ): Promise<string[]> {
    if (!accessor || !accessor.userId) {
      throw new ForbiddenException('Authorization layer unavailable — denying access');
    }
    if (resourceIds.length === 0) return [];
    if (resourceType !== 'Observation' && !FhirService.RESOURCE_PATIENT_LOOKUP[resourceType]) {
      return resourceIds; // directory/catalog: nothing to filter
    }
    const ownerById = new Map<string, string>();
    if (resourceType === 'Observation') {
      for (const id of resourceIds) {
        const owner = await this.resolveOwningPatientId(db, resourceType, id);
        if (owner) ownerById.set(id, owner);
      }
    } else {
      const entry = FhirService.RESOURCE_PATIENT_LOOKUP[resourceType];
      const rows = await db.query(entry.batch, [resourceIds]);
      for (const r of rows) {
        if (r?.id && r?.patient_id) ownerById.set(String(r.id), String(r.patient_id));
      }
    }
    const owners = [...new Set(ownerById.values())];
    const allowedOwners = await this.requireAccess().filterAccessiblePatientIds(db, accessor, owners);
    return resourceIds.filter((id) => {
      const o = ownerById.get(id);
      return o !== undefined && allowedOwners.includes(o);
    });
  }
  
  async getResourceHistory(resourceType: string, id: string, tenantDb: DataSource, accessor?: Accessor) {
    // R2 / FX-011: Patient history is patient data — gate it. Other resource
    // types are out of R2 scope (noted as residual); their patient linkage
    // is gated at the Patient endpoints that R2 covers.
    if (resourceType === 'Patient') {
      if (!accessor) throw new ForbiddenException('Authorization layer unavailable — denying access');
      await this.requireAccess().assertCanAccess(tenantDb, accessor, id, 'chart-read');
    }
    // Basic implementation: return current version only as history is not fully tracked yet
    // In a real implementation, this would query an audit/history table
    const repo = this.getRepositoryForResourceType(resourceType, tenantDb);
    if (!repo) {
      throw new NotFoundException(`Resource type ${resourceType} not supported`);
    }
    
    const resource = await repo.findOne({ where: { id } } as any);
    if (!resource) {
      throw new NotFoundException(`${resourceType} with ID ${id} not found`);
    }

    // Wrap in Bundle
    return {
      resourceType: 'Bundle',
      type: 'history',
      entry: [
        {
          resource: await this.mapEntityToFhir(resource, resourceType, tenantDb)
        }
      ]
    };
  }

  async validateResource(resource: any, profile?: string) {
    if (this.fhirValidator) {
      if (!resource.resourceType) {
        throw new BadRequestException('Resource must have resourceType');
      }
      await this.fhirValidator.validateResource(resource, resource.resourceType);
      return {
        resourceType: 'OperationOutcome',
        issue: [
          {
            severity: 'information',
            code: 'informational',
            details: { text: 'Validation successful' }
          }
        ]
      };
    }
    // Fallback if validator not available
    return {
      resourceType: 'OperationOutcome',
      issue: [
        {
          severity: 'warning',
          code: 'incomplete',
          details: { text: 'Validator service not available' }
        }
      ]
    };
  }

  private getRepositoryForResourceType(resourceType: string, tenantDb: DataSource) {
    switch (resourceType) {
      case 'Patient': return tenantDb.getRepository(Patient);
      case 'Encounter': return tenantDb.getRepository(Admission); // Or Appointment
      case 'Observation': return tenantDb.getRepository(Vitals);
      case 'MedicationRequest': return tenantDb.getRepository(Prescription);
      case 'DiagnosticReport': return tenantDb.getRepository(LabOrder);
      // Add others as needed
      default: return null;
    }
  }

  private async mapEntityToFhir(entity: any, resourceType: string, tenantDb: DataSource) {
     // Reuse existing mappers
     // This is a simplified version; real one would need proper dispatch
     return entity;
  }
  getCapabilityStatement() {
    return {
      resourceType: 'CapabilityStatement',
      id: 'umoya-fhir-server',
      url: 'http://umoya.health/fhir/CapabilityStatement/umoya-fhir-server',
      version: '1.0.0',
      name: 'Umoya FHIR Server',
      title: 'Umoya FHIR R4 Server',
      status: 'active',
      experimental: false,
      date: new Date().toISOString(),
      publisher: 'Umoya Solutions',
      description: 'FHIR R4 compliant server for Umoya EHR system',
      kind: 'instance',
      software: {
        name: 'Umoya EHR',
        version: '1.0.0'
      },
      implementation: {
        description: 'Umoya FHIR Server',
        url: 'http://umoya.health/fhir'
      },
      fhirVersion: '4.0.1',
      // FX-004: only 'json' is advertised — no XML serializer exists for any resource type.
      format: ['json'],
      rest: [{
        mode: 'server',
        resource: [
          {
            type: 'Patient',
            interaction: [
              { code: 'read' },
              { code: 'create' },
              { code: 'update' },
              { code: 'search-type' },
              { code: 'delete' }
            ],
            searchParam: [
              { name: 'identifier', type: 'token', documentation: 'Search by patient number or national ID' },
              { name: 'name', type: 'string', documentation: 'Search by patient name (first or last)' },
              { name: 'birthdate', type: 'date', documentation: 'Search by date of birth (supports ranges: ge, le, eq)' },
              { name: 'gender', type: 'token', documentation: 'Search by gender (male, female, other)' },
              { name: 'phone', type: 'string', documentation: 'Search by phone number' },
              { name: 'email', type: 'string', documentation: 'Search by email address' },
              { name: '_sort', type: 'string', documentation: 'Sort results (name, -name, birthdate, -birthdate, _id, -_id, _lastUpdated, -_lastUpdated)' },
              { name: '_count', type: 'number', documentation: 'Number of results per page (max 100)' },
              { name: '_page', type: 'number', documentation: 'Page number for pagination' }
            ]
          },
          this.buildResourceCapability('Observation'),
          this.buildResourceCapability('Encounter'),
          this.buildResourceCapability('MedicationRequest'),
          this.buildResourceCapability('Medication'),
          this.buildResourceCapability('MedicationDispense'),
          this.buildResourceCapability('DiagnosticReport'),
          this.buildResourceCapability('Condition'),
          this.buildResourceCapability('AllergyIntolerance'),
          this.buildResourceCapability('ServiceRequest'),
          this.buildResourceCapability('DocumentReference'),
          this.buildResourceCapability('ImagingStudy'),
          this.buildResourceCapability('Immunization'),
          this.buildResourceCapability('Procedure'),
          this.buildResourceCapability('CarePlan'),
          this.buildResourceCapability('Location'),
          this.buildResourceCapability('Organization'),
          this.buildResourceCapability('Practitioner'),
          this.buildResourceCapability('PractitionerRole')
        ]
      }]
    };
  }

  async searchPatients(query: any, tenantDb: DataSource, tenantId: string, accessor: Accessor) {
    // R2 / FX-011: FHIR patient search returns only accessible patients.
    // The layer is required (no optional path) — callers cannot forget it.
    try {
      console.log('🔍 searchPatients called with query:', JSON.stringify(query));
      const patientRepository = tenantDb.getRepository(Patient);
      
      let queryBuilder = patientRepository.createQueryBuilder('patient')
        .where('patient.isActive = :isActive', { isActive: true });

      // Apply FHIR search parameters
      if (query.name) {
        queryBuilder.andWhere(
          '(patient.firstName ILIKE :name OR patient.lastName ILIKE :name)',
          { name: `%${query.name}%` }
        );
      }

      if (query.identifier) {
        // Support format: system|value or just value
        const identifierParts = query.identifier.split('|');
        const identifierValue = identifierParts.length > 1 ? identifierParts[1] : identifierParts[0];
        queryBuilder.andWhere(
          '(patient.patientNumber = :identifier OR patient.nationalId = :identifier)',
          { identifier: identifierValue }
        );
      }

      if (query.birthdate) {
        // Support date ranges: birthdate=le2020-01-01, birthdate=ge2020-01-01, birthdate=2020-01-01
        if (query.birthdate.startsWith('le')) {
          const date = query.birthdate.substring(2);
          queryBuilder.andWhere('patient.dateOfBirth <= :birthdate', { birthdate: date });
        } else if (query.birthdate.startsWith('ge')) {
          const date = query.birthdate.substring(2);
          queryBuilder.andWhere('patient.dateOfBirth >= :birthdate', { birthdate: date });
        } else {
          queryBuilder.andWhere('patient.dateOfBirth = :birthdate', { birthdate: query.birthdate });
        }
      }

      if (query.gender) {
        queryBuilder.andWhere('patient.gender = :gender', { gender: query.gender });
      }

      if (query.phone) {
        queryBuilder.andWhere('patient.phone = :phone', { phone: query.phone });
      }

      if (query.email) {
        queryBuilder.andWhere('patient.email = :email', { email: query.email });
      }

      // Sorting (FHIR _sort parameter)
      if (query._sort) {
        const sortParams = query._sort.split(',');
        for (const sortParam of sortParams) {
          const direction = sortParam.startsWith('-') ? 'DESC' : 'ASC';
          const field = sortParam.replace(/^-/, '');
          
          // Map FHIR sort parameters to entity fields
          const sortMap: Record<string, string> = {
            'name': 'patient.lastName',
            '-name': 'patient.lastName',
            'birthdate': 'patient.dateOfBirth',
            '-birthdate': 'patient.dateOfBirth',
            '_id': 'patient.id',
            '-_id': 'patient.id',
            '_lastUpdated': 'patient.updatedAt',
            '-_lastUpdated': 'patient.updatedAt',
          };
          
          const dbField = sortMap[sortParam] || sortMap[field] || `patient.${field}`;
          if (sortParam === sortParams[0]) {
            queryBuilder.orderBy(dbField, direction as 'ASC' | 'DESC');
          } else {
            queryBuilder.addOrderBy(dbField, direction as 'ASC' | 'DESC');
          }
        }
      } else {
        // Default sorting by last name
        queryBuilder.orderBy('patient.lastName', 'ASC');
      }

      // Pagination
      const page = parseInt(query._page) || 1;
      const count = Math.min(parseInt(query._count) || 10, 100); // Max 100 per page
      const offset = (page - 1) * count;

      queryBuilder.skip(offset).take(count);

      // Get total count for pagination
      console.log('🔍 [FHIR] Executing count query...');
      const rawTotal = await queryBuilder.getCount();
      console.log(`📊 [FHIR] Found ${rawTotal} patients`);
      console.log('🔍 [FHIR] Executing getMany query...');
      const allPatients = await queryBuilder.getMany();
      // R2 / FX-011: filter to accessible patients; the reported total is
      // the accessible count (no count oracle for strangers).
      const allowedIds = await this.requireAccess().filterAccessiblePatientIds(
        tenantDb,
        accessor,
        allPatients.map((p) => p.id),
      );
      const patients = allPatients.filter((p) => allowedIds.includes(p.id));
      const total = patients.length;
      console.log(`📋 [FHIR] Retrieved ${patients.length} patients for mapping`);
      console.log('🔍 [FHIR] First patient sample:', patients[0] ? {
        id: patients[0].id,
        patientNumber: patients[0].patientNumber,
        firstName: patients[0].firstName,
        lastName: patients[0].lastName,
        dateOfBirth: patients[0].dateOfBirth,
        gender: patients[0].gender,
        hasKeys: Object.keys(patients[0]).length
      } : 'No patients');

      // Build pagination links with all query parameters
      const buildLink = (pageNum: number) => {
        const linkQuery = { ...query, _page: pageNum.toString(), _count: count.toString() };
        return `?${new URLSearchParams(linkQuery).toString()}`;
      };

      return {
        resourceType: 'Bundle',
        id: `search-patients-${Date.now()}`,
        type: 'searchset',
        total,
        link: [
          {
            relation: 'self',
            url: buildLink(page),
          },
          ...(page > 1 ? [{
            relation: 'previous',
            url: buildLink(page - 1),
          }] : []),
          ...(offset + count < total ? [{
            relation: 'next',
            url: buildLink(page + 1),
          }] : []),
          {
            relation: 'first',
            url: buildLink(1),
          },
          ...(total > 0 ? [{
            relation: 'last',
            url: buildLink(Math.ceil(total / count)),
          }] : []),
        ],
        entry: patients.map((patient, index) => {
          try {
            console.log(`🔄 [FHIR] Mapping patient ${index + 1}/${patients.length}: ${patient.id}`);
            console.log(`🔄 [FHIR] Patient data:`, {
              id: patient.id,
              patientNumber: patient.patientNumber,
              firstName: patient.firstName,
              lastName: patient.lastName,
              dateOfBirth: patient.dateOfBirth,
              gender: patient.gender,
              phone: patient.phone,
              email: patient.email,
              isActive: patient.isActive,
              createdAt: patient.createdAt,
              updatedAt: patient.updatedAt
            });
            const fhirPatient = PatientMapper.toFhir(patient, tenantId);
            console.log(`✅ [FHIR] Successfully mapped patient ${patient.id}`);
            return {
              resource: fhirPatient,
              search: { mode: 'match' as const }
            };
          } catch (error: any) {
            console.error(`❌ [FHIR] Error mapping patient ${patient?.id || 'unknown'}:`, error?.message || error);
            console.error(`❌ [FHIR] Error type: ${error?.constructor?.name}`);
            console.error(`❌ [FHIR] Error stack:`, error?.stack?.substring(0, 500));
            console.error(`❌ [FHIR] Patient keys:`, patient ? Object.keys(patient) : 'null');
            // Return a minimal FHIR patient instead of throwing
            return {
              resource: {
                resourceType: 'Patient',
                id: patient?.id || 'unknown',
                active: false,
                name: [{ family: 'Error', given: ['Mapping'] }]
              },
              search: { mode: 'match' as const }
            };
          }
        })
      };
    } catch (error: any) {
      console.error('❌ [FHIR] Error in searchPatients:', error?.message || error);
      console.error('❌ [FHIR] Error type:', error?.constructor?.name);
      console.error('❌ [FHIR] Error stack:', error?.stack);
      console.error('❌ [FHIR] Full error:', JSON.stringify(error, Object.getOwnPropertyNames(error)));
      throw error;
    }
  }

  async getPatient(id: string, tenantDb: DataSource, tenantId: string, accessor: Accessor) {
    // R2 / FX-011: check BEFORE any patient query (zero-query-before-check).
    await this.requireAccess().assertCanAccess(tenantDb, accessor, id, 'chart-read');
    const patientRepository = tenantDb.getRepository(Patient);
    const patient = await patientRepository.findOne({ where: { id, isActive: true } });
    
    if (!patient) {
      throw new NotFoundException(OperationOutcomeUtil.notFound('Patient', id));
    }

    return PatientMapper.toFhir(patient, tenantId);
  }

  /**
   * Patient $everything operation
   * Returns all resources related to a patient
   */
  async getPatientEverything(patientId: string, tenantDb: DataSource, tenantId: string, accessor: Accessor) {
    // R2 / FX-011: $everything aggregates the whole chart — check first.
    await this.requireAccess().assertCanAccess(tenantDb, accessor, patientId, 'chart-read');
    // R7 / S-010: whole-chart export leaves normal storage — export-scope
    // consent is required IN ADDITION to the relationship check above.
    await this.requireConsent().requireConsent(tenantDb, accessor, patientId, 'export', 'fhir-everything');
    const patientRepository = tenantDb.getRepository(Patient);
    const patient = await patientRepository.findOne({ where: { id: patientId, isActive: true } });
    
    if (!patient) {
      throw new NotFoundException(OperationOutcomeUtil.notFound('Patient', patientId));
    }

    const entries: BundleEntry[] = [];

    // Add Patient resource
    entries.push({
      resource: PatientMapper.toFhir(patient, tenantId),
      search: { mode: 'match' },
    });

    // Get all Observations (Vitals + Lab Orders)
    const vitalsRepository = tenantDb.getRepository(Vitals);
    const vitals = await vitalsRepository.find({ where: { patientId } });
    vitals.forEach(vital => {
      const observations = ObservationMapper.vitalsToFhir(vital, tenantId);
      observations.forEach(obs => {
        entries.push({
          resource: obs,
          search: { mode: 'include' },
        });
      });
    });

    const labOrderRepository = tenantDb.getRepository(LabOrder);
    const labOrders = await labOrderRepository.find({ where: { patientId } });
    labOrders.forEach(labOrder => {
      const observations = ObservationMapper.labOrderToFhir(labOrder, tenantId);
      observations.forEach(obs => {
        entries.push({
          resource: obs,
          search: { mode: 'include' },
        });
      });
    });

    // Get all Encounters (Appointments + Admissions)
    const appointmentRepository = tenantDb.getRepository(Appointment);
    const appointments = await appointmentRepository.find({ where: { patientId } });
    appointments.forEach(appointment => {
      entries.push({
        resource: EncounterMapper.appointmentToFhir(appointment, tenantId),
        search: { mode: 'include' },
      });
    });

    const admissionRepository = tenantDb.getRepository(Admission);
    const admissions = await admissionRepository.find({ where: { patientId } });
    admissions.forEach(admission => {
      entries.push({
        resource: EncounterMapper.admissionToFhir(admission, tenantId),
        search: { mode: 'include' },
      });
    });

    // Get all Conditions
    const problemRepository = tenantDb.getRepository(Problem);
    const problems = await problemRepository.find({ where: { patientId } });
    problems.forEach(problem => {
      entries.push({
        resource: ConditionMapper.toFhir(problem, tenantId),
        search: { mode: 'include' },
      });
    });

    // Get all AllergyIntolerances
    const allergyRepository = tenantDb.getRepository(Allergy);
    const allergies = await allergyRepository.find({ where: { patientId } });
    allergies.forEach(allergy => {
      entries.push({
        resource: AllergyIntoleranceMapper.toFhir(allergy, tenantId),
        search: { mode: 'include' },
      });
    });

    // Get all MedicationRequests
    const prescriptionRepository = tenantDb.getRepository(Prescription);
    const prescriptions = await prescriptionRepository.find({ where: { patientId } });
    prescriptions.forEach(prescription => {
      entries.push({
        resource: MedicationRequestMapper.toFhir(prescription, tenantId),
        search: { mode: 'include' },
      });
    });

    // Get all Procedures
    const surgicalCaseRepository = tenantDb.getRepository(SurgicalCase);
    const surgicalCases = await surgicalCaseRepository.find({ where: { patientId } });
    surgicalCases.forEach(surgicalCase => {
      entries.push({
        resource: ProcedureMapper.toFhir(surgicalCase, tenantId),
        search: { mode: 'include' },
      });
    });

    // Get all Immunizations
    const immunizationRepository = tenantDb.getRepository(Immunization);
    const immunizations = await immunizationRepository.find({ where: { patientId } });
    immunizations.forEach(immunization => {
      entries.push({
        resource: ImmunizationMapper.toFhir(immunization, tenantId),
        search: { mode: 'include' },
      });
    });

    // Get all DiagnosticReports - use raw query to avoid recordNumber issue
    const medicalRecordRepository = tenantDb.getRepository(MedicalRecord);
    const rawDiagnosticReports = await medicalRecordRepository.query(
      // R1/FX-001 (F-004): physical snake_case columns with aliases — the same
      // pattern as getDocumentReference below. CamelCase identifiers 500
      // (`column "patientId" does not exist`).
      'SELECT id, patient_id as "patientId", appointment_id as "appointmentId", doctor_id as "providerId", record_type as type, visit_date as "recordDate", chief_complaint as "chiefComplaint", history_present_illness as "historyOfPresentIllness", physical_examination as "physicalExamination", assessment, plan, vital_signs as "vitalSigns", diagnoses, procedures, follow_up_instructions as "followUpInstructions", attachments, is_confidential as "isConfidential", created_at as "createdAt", updated_at as "updatedAt" FROM medical_records WHERE patient_id = $1 AND record_type = $2',
      [patientId, RecordType.LAB_RESULT]
    );
    const diagnosticReports = rawDiagnosticReports.map((raw: any) => {
      const record = new MedicalRecord();
      Object.assign(record, raw);
      return record;
    });
    diagnosticReports.forEach(record => {
      entries.push({
        resource: DiagnosticReportMapper.toFhir(record, tenantId),
        search: { mode: 'include' },
      });
    });

    return {
      resourceType: 'Bundle',
      id: `patient-everything-${patientId}-${Date.now()}`,
      type: 'searchset',
      total: entries.length,
      entry: entries,
    };
  }

  async createPatient(fhirPatient: any, tenantDb: DataSource, tenantId: string) {
    // Validate FHIR resource
    if (this.fhirValidator) {
      await this.fhirValidator.validateResource(fhirPatient, 'Patient');
    }
    
    // Map to entity
    const patientRepository = tenantDb.getRepository(Patient);
    const patientData = PatientMapper.fromFhir(fhirPatient);
    
    // Generate patient number if not provided
    if (!patientData.patientNumber) {
      // Generate patient number (you may want to use your existing logic)
      const count = await patientRepository.count();
      patientData.patientNumber = `PAT-${String(count + 1).padStart(6, '0')}`;
    }
    
    // Create and save
    const patient = patientRepository.create(patientData);
    const savedPatient = await patientRepository.save(patient);
    
    return PatientMapper.toFhir(savedPatient, tenantId);
  }

  async updatePatient(id: string, fhirPatient: any, tenantDb: DataSource, tenantId: string) {
    // Validate FHIR resource
    if (this.fhirValidator) {
      await this.fhirValidator.validateResource(fhirPatient, 'Patient');
    }
    
    // Get existing patient
    const patientRepository = tenantDb.getRepository(Patient);
    const existingPatient = await patientRepository.findOne({ where: { id } });
    
    if (!existingPatient) {
      throw new NotFoundException(`Patient with ID ${id} not found`);
    }

    // Update with mapped data (preserve patientNumber and ID)
    const updatedData = PatientMapper.fromFhir(fhirPatient);
    // Don't overwrite patientNumber or ID
    delete updatedData.patientNumber;
    
    Object.assign(existingPatient, updatedData);
    const savedPatient = await patientRepository.save(existingPatient);
    
    return PatientMapper.toFhir(savedPatient, tenantId);
  }

  async searchObservations(query: any, tenantDb: DataSource, tenantId: string) {
    const vitalsRepository = tenantDb.getRepository(Vitals);
    const labOrderRepository = tenantDb.getRepository(LabOrder);
    const entries: BundleEntry[] = [];

    // Search Vitals
    let vitalsQueryBuilder = vitalsRepository.createQueryBuilder('vitals');
    
    if (query.patient) {
      const patientId = this.fhirValidator?.extractIdFromReference(query.patient) || this.extractId(query.patient);
      if (patientId) {
        vitalsQueryBuilder.andWhere('vitals.patientId = :patientId', { patientId });
      }
    }
    
    if (query.date) {
      // Support date ranges: date=le2020-01-01, date=ge2020-01-01, date=2020-01-01
      if (query.date.startsWith('le')) {
        const date = query.date.substring(2);
        vitalsQueryBuilder.andWhere('vitals.recordedAt <= :date', { date });
      } else if (query.date.startsWith('ge')) {
        const date = query.date.substring(2);
        vitalsQueryBuilder.andWhere('vitals.recordedAt >= :date', { date });
      } else {
        vitalsQueryBuilder.andWhere('DATE(vitals.recordedAt) = :date', { date: query.date });
      }
    }

    if (query.code) {
      // Search by LOINC code (e.g., code=http://loinc.org|8480-6)
      const codeParts = query.code.split('|');
      const loincCode = codeParts.length > 1 ? codeParts[1] : codeParts[0];
      // Map LOINC codes to vital types (simplified - can be enhanced)
      const vitalTypeMap: Record<string, string> = {
        '8480-6': 'bloodPressure',
        '8462-4': 'bloodPressure',
        '8867-4': 'heartRate',
        '8310-5': 'temperature',
        '59408-5': 'oxygenSaturation',
        '9279-1': 'respiratoryRate',
        '29463-7': 'weight',
        '8302-2': 'height',
        '39156-5': 'bmi',
        '2339-0': 'bloodGlucose',
      };
      // This is a simplified approach - in production, you'd want more sophisticated mapping
    }

    vitalsQueryBuilder.orderBy('vitals.recordedAt', 'DESC').take(100);
    const vitals = await vitalsQueryBuilder.getMany();

    // Convert vitals to observations
    vitals.forEach(vital => {
      const observations = ObservationMapper.vitalsToFhir(vital, tenantId);
      observations.forEach(obs => {
        entries.push({
          resource: obs,
          search: { mode: 'match' as const },
        });
      });
    });

    // Search Lab Orders
    let labQueryBuilder = labOrderRepository.createQueryBuilder('labOrder');
    
    if (query.patient) {
      const patientId = this.fhirValidator?.extractIdFromReference(query.patient) || this.extractId(query.patient);
      if (patientId) {
        labQueryBuilder.andWhere('labOrder.patientId = :patientId', { patientId });
      }
    }
    
    if (query.date) {
      if (query.date.startsWith('le')) {
        const date = query.date.substring(2);
        labQueryBuilder.andWhere('(labOrder.scheduledDateTime <= :date OR labOrder.collectedAt <= :date OR labOrder.createdAt <= :date)', { date });
      } else if (query.date.startsWith('ge')) {
        const date = query.date.substring(2);
        labQueryBuilder.andWhere('(labOrder.scheduledDateTime >= :date OR labOrder.collectedAt >= :date OR labOrder.createdAt >= :date)', { date });
      } else {
        labQueryBuilder.andWhere('(DATE(labOrder.scheduledDateTime) = :date OR DATE(labOrder.collectedAt) = :date OR DATE(labOrder.createdAt) = :date)', { date: query.date });
      }
    }

    labQueryBuilder.orderBy('labOrder.createdAt', 'DESC').take(100);
    const labOrders = await labQueryBuilder.getMany();

    // Convert lab orders to observations
    labOrders.forEach(labOrder => {
      const observations = ObservationMapper.labOrderToFhir(labOrder, tenantId);
      observations.forEach(obs => {
        entries.push({
          resource: obs,
          search: { mode: 'match' as const },
        });
      });
    });

    // Pagination
    const page = parseInt(query._page) || 1;
    const count = Math.min(parseInt(query._count) || 10, 100);
    const offset = (page - 1) * count;
    const paginatedEntries = entries.slice(offset, offset + count);

    return {
      resourceType: 'Bundle',
      id: `search-observations-${Date.now()}`,
      type: 'searchset',
      total: entries.length,
      link: [
        {
          relation: 'self',
          url: `?${new URLSearchParams(query).toString()}`,
        },
        ...(page > 1 ? [{
          relation: 'previous',
          url: `?_page=${page - 1}&_count=${count}`,
        }] : []),
        ...(offset + count < entries.length ? [{
          relation: 'next',
          url: `?_page=${page + 1}&_count=${count}`,
        }] : []),
      ],
      entry: paginatedEntries,
    };
  }

  async getObservation(id: string, tenantDb: DataSource, tenantId: string) {
    // Observation IDs can be in format: {vitalsId}-{type} or {labOrderId}-{index}
    // Extract the base ID (UUID part before the last hyphen)
    const parts = id.split('-');
    
    // Try to find as vitals observation
    // UUID format: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx (36 chars)
    // So we need to take first 5 parts (36 chars) for UUID
    if (parts.length >= 5) {
      // Reconstruct UUID (first 5 parts)
      const uuidParts = parts.slice(0, 5);
      const vitalsId = uuidParts.join('-');
      const observationType = parts.slice(5).join('-');
      
      try {
        const vitalsRepository = tenantDb.getRepository(Vitals);
        const vital = await vitalsRepository.findOne({ where: { id: vitalsId } });
        
        if (vital) {
          const observations = ObservationMapper.vitalsToFhir(vital, tenantId);
          const observation = observations.find(obs => obs.id === id);
          if (observation) {
            return observation;
          }
        }
      } catch (e) {
        // UUID parsing failed, continue to try lab order
      }
    }

    // Try to find as lab order observation
    // Lab order ID format: {labOrderId}-{index}, where labOrderId is itself
    // a UUID containing hyphens — A-B003/MOAS-13: this previously took only
    // `parts[0]` (the UUID's first ~8-char segment) instead of reconstructing
    // the full UUID from the first 5 hyphen-separated parts (the same fix
    // already applied to the vitals branch above), so GET on any lab-result
    // Observation id always 404'd.
    if (parts.length >= 5) {
      const labOrderId = parts.slice(0, 5).join('-');
      try {
        const labOrderRepository = tenantDb.getRepository(LabOrder);
        const labOrder = await labOrderRepository.findOne({ where: { id: labOrderId } });
        
        if (labOrder) {
          const observations = ObservationMapper.labOrderToFhir(labOrder, tenantId);
          const observation = observations.find(obs => obs.id === id);
          if (observation) {
            return observation;
          }
        }
      } catch (e) {
        // UUID parsing failed
      }
    }

    throw new NotFoundException(`Observation with ID ${id} not found`);
  }

  async createObservation(fhirObservation: any, tenantDb: DataSource, tenantId: string) {
    if (fhirObservation.resourceType !== 'Observation') {
      throw new BadRequestException('Resource must be of type Observation');
    }

    const category = fhirObservation.category?.[0]?.coding?.[0]?.code;
    const patientId = this.fhirValidator?.extractIdFromReference(fhirObservation.subject?.reference) ||
                      this.extractId(fhirObservation.subject?.reference) ||
                      fhirObservation.subject?.reference?.split('/')[1];
    
    if (!patientId) {
      throw new BadRequestException('Patient reference is required');
    }

    // Determine if it's a vital sign or lab result
    if (category === 'vital-signs') {
      const vitalData = ObservationMapper.fromFhirToVitals(fhirObservation, tenantId);
      const vitalsRepository = tenantDb.getRepository(Vitals);
      
      // Check if there's an existing vital record for the same time
      const existing = await vitalsRepository.findOne({
        where: {
          patientId,
          recordedAt: vitalData.recordedAt,
        },
      });

      if (existing) {
        // Update existing vital
        await vitalsRepository.update(existing.id, vitalData);
        const updated = await vitalsRepository.findOne({ where: { id: existing.id } });
        if (!updated) {
          throw new NotFoundException('Vital not found after update');
        }
        const observations = ObservationMapper.vitalsToFhir(updated, tenantId);
        // Find observation matching the code from the input
        const code = fhirObservation.code?.coding?.[0]?.code;
        return observations.find(obs => obs.code?.coding?.[0]?.code === code) || observations[0];
      } else {
        // Create new vital
        const vital = vitalsRepository.create({
          ...vitalData,
          patientId,
        } as any);
        const saved = await vitalsRepository.save(vital);
        // TypeORM save() can return array, but we passed single entity, so ensure single
        const savedVital = Array.isArray(saved) ? saved[0] : saved;
        const observations = ObservationMapper.vitalsToFhir(savedVital, tenantId);
        // Return observation matching the code from input
        const code = fhirObservation.code?.coding?.[0]?.code;
        return observations.find(obs => obs.code?.coding?.[0]?.code === code) || observations[0];
      }
    } else {
      // Lab result
      const labData = ObservationMapper.fromFhirToLabOrder(fhirObservation, tenantId);

      // A-B003/MOAS-13: `ordering_provider_id` is a required (NOT NULL) FK on
      // lab_orders, but fromFhirToLabOrder() defaults it to '' when the FHIR
      // `performer` element is absent (it's optional per the FHIR spec) —
      // that used to reach Postgres as an empty-string UUID and fail with an
      // opaque "invalid input syntax for type uuid" 500. Surface a clean,
      // actionable OperationOutcome-style 400 instead.
      if (!labData.orderingProviderId) {
        throw new BadRequestException(
          'Observation.performer is required when creating a laboratory-category Observation (maps to the ordering provider).',
        );
      }

      const labOrderRepository = tenantDb.getRepository(LabOrder);

      const labOrder = labOrderRepository.create({
        ...labData,
        patientId,
      } as any);

      const saved = await labOrderRepository.save(labOrder);
      // TypeORM save() can return array, but we passed single entity, so ensure single
      const savedLabOrder = Array.isArray(saved) ? saved[0] : saved;
      const observations = ObservationMapper.labOrderToFhir(savedLabOrder, tenantId);
      return observations[0];
    }
  }

  async updateObservation(id: string, fhirObservation: any, tenantDb: DataSource, tenantId: string) {
    if (fhirObservation.resourceType !== 'Observation') {
      throw new BadRequestException('Resource must be of type Observation');
    }

    // Get existing observation to determine type
    const existing = await this.getObservation(id, tenantDb, tenantId);
    const category = existing.category?.[0]?.coding?.[0]?.code || fhirObservation.category?.[0]?.coding?.[0]?.code;

    if (category === 'vital-signs') {
      // Update vital
      // Extract UUID from observation ID (format: {vitalsId}-{type})
      // UUID format: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx (36 chars = 5 parts)
      const parts = id.split('-');
      let vitalsId: string;
      
      if (parts.length >= 5) {
        // Reconstruct UUID (first 5 parts)
        vitalsId = parts.slice(0, 5).join('-');
      } else {
        // Fallback: try first part as UUID
        vitalsId = parts[0];
      }
      
      const vitalData = ObservationMapper.fromFhirToVitals(fhirObservation, tenantId);
      
      // Remove empty recordedBy if not provided
      if (!vitalData.recordedBy) {
        delete vitalData.recordedBy;
      }
      
      const vitalsRepository = tenantDb.getRepository(Vitals);
      const existing = await vitalsRepository.findOne({ where: { id: vitalsId } });
      
      if (!existing) {
        throw new NotFoundException(`Observation with ID ${id} not found`);
      }
      
      await vitalsRepository.update(vitalsId, vitalData);
      
      const updated = await vitalsRepository.findOne({ where: { id: vitalsId } });
      if (!updated) {
        throw new NotFoundException(`Observation with ID ${id} not found after update`);
      }
      
      const observations = ObservationMapper.vitalsToFhir(updated, tenantId);
      // Find observation matching the code from input
      const code = fhirObservation.code?.coding?.[0]?.code;
      return observations.find(obs => obs.code?.coding?.[0]?.code === code) || observations.find(obs => obs.id === id) || observations[0];
    } else {
      // Update lab order — same {labOrderId}-{index} UUID-reconstruction fix
      // as getObservation() above (A-B003/MOAS-13).
      const parts = id.split('-');
      const labOrderId = parts.length >= 5 ? parts.slice(0, 5).join('-') : parts[0];
      
      const labData = ObservationMapper.fromFhirToLabOrder(fhirObservation, tenantId);
      
      const labOrderRepository = tenantDb.getRepository(LabOrder);
      const existing = await labOrderRepository.findOne({ where: { id: labOrderId } });
      
      if (!existing) {
        throw new NotFoundException(`Observation with ID ${id} not found`);
      }
      
      await labOrderRepository.update(labOrderId, labData);
      
      const updated = await labOrderRepository.findOne({ where: { id: labOrderId } });
      if (!updated) {
        throw new NotFoundException(`Observation with ID ${id} not found after update`);
      }
      
      const observations = ObservationMapper.labOrderToFhir(updated, tenantId);
      // Find observation matching the code from input
      const code = fhirObservation.code?.coding?.[0]?.code;
      return observations.find(obs => obs.code?.coding?.[0]?.code === code) || observations.find(obs => obs.id === id) || observations[0];
    }
  }

  async searchEncounters(query: any, tenantDb: DataSource, tenantId: string) {
    const appointmentRepository = tenantDb.getRepository(Appointment);
    const admissionRepository = tenantDb.getRepository(Admission);
    const entries: BundleEntry[] = [];

    // Search Appointments using QueryBuilder
    let appointmentQueryBuilder = appointmentRepository.createQueryBuilder('appointment');

    if (query.patient) {
      const patientId = this.fhirValidator?.extractIdFromReference(query.patient) || this.extractId(query.patient);
      if (patientId) {
        appointmentQueryBuilder.andWhere('appointment.patientId = :patientId', { patientId });
      }
    }
    if (query.status) {
      // Map FHIR status to appointment status
      const statusMap: Record<string, string> = {
        'planned': 'scheduled',
        'arrived': 'checked-in',
        'in-progress': 'in-progress',
        'finished': 'completed',
        'cancelled': 'cancelled',
      };
      const mappedStatus = statusMap[query.status] || query.status;
      appointmentQueryBuilder.andWhere('appointment.status = :status', { status: mappedStatus });
    }
    if (query.date) {
      // Support date ranges: date=le2020-01-01, date=ge2020-01-01, date=2020-01-01
      if (query.date.startsWith('le')) {
        const date = query.date.substring(2);
        appointmentQueryBuilder.andWhere('appointment.appointmentDate <= :date', { date });
      } else if (query.date.startsWith('ge')) {
        const date = query.date.substring(2);
        appointmentQueryBuilder.andWhere('appointment.appointmentDate >= :date', { date });
      } else {
        appointmentQueryBuilder.andWhere('DATE(appointment.appointmentDate) = :date', { date: query.date });
      }
    }

    appointmentQueryBuilder.orderBy('appointment.appointmentDate', 'DESC').take(100);
    const appointments = await appointmentQueryBuilder.getMany();

    appointments.forEach(appointment => {
      entries.push({
        resource: EncounterMapper.appointmentToFhir(appointment, tenantId),
        search: { mode: 'match' as const },
      });
    });

    // Search Admissions using QueryBuilder
    let admissionQueryBuilder = admissionRepository.createQueryBuilder('admission');

    if (query.patient) {
      const patientId = this.fhirValidator?.extractIdFromReference(query.patient) || this.extractId(query.patient);
      if (patientId) {
        admissionQueryBuilder.andWhere('admission.patientId = :patientId', { patientId });
      }
    }
    if (query.status) {
      const statusMap: Record<string, string> = {
        'in-progress': 'active',
        'finished': 'discharged',
        'cancelled': 'cancelled',
      };
      const mappedStatus = statusMap[query.status] || query.status;
      admissionQueryBuilder.andWhere('admission.admissionStatus = :status', { status: mappedStatus });
    }
    if (query.date) {
      // Support date ranges: date=le2020-01-01, date=ge2020-01-01, date=2020-01-01
      if (query.date.startsWith('le')) {
        const date = query.date.substring(2);
        admissionQueryBuilder.andWhere('admission.admissionDate <= :date', { date });
      } else if (query.date.startsWith('ge')) {
        const date = query.date.substring(2);
        admissionQueryBuilder.andWhere('admission.admissionDate >= :date', { date });
      } else {
        admissionQueryBuilder.andWhere('DATE(admission.admissionDate) = :date', { date: query.date });
      }
    }

    admissionQueryBuilder.orderBy('admission.admissionDate', 'DESC').take(100);
    const admissions = await admissionQueryBuilder.getMany();

    admissions.forEach(admission => {
      entries.push({
        resource: EncounterMapper.admissionToFhir(admission, tenantId),
        search: { mode: 'match' as const },
      });
    });

    // Pagination
    const page = parseInt(query._page) || 1;
    const count = Math.min(parseInt(query._count) || 10, 100);
    const offset = (page - 1) * count;
    const paginatedEntries = entries.slice(offset, offset + count);

    return {
      resourceType: 'Bundle',
      id: `search-encounters-${Date.now()}`,
      type: 'searchset',
      total: entries.length,
      link: [
        {
          relation: 'self',
          url: `?${new URLSearchParams(query).toString()}`,
        },
        ...(page > 1 ? [{
          relation: 'previous',
          url: `?_page=${page - 1}&_count=${count}`,
        }] : []),
        ...(offset + count < entries.length ? [{
          relation: 'next',
          url: `?_page=${page + 1}&_count=${count}`,
        }] : []),
      ],
      entry: paginatedEntries,
    };
  }

  async getEncounter(id: string, tenantDb: DataSource, tenantId: string) {
    // Try appointment first
    const appointmentRepository = tenantDb.getRepository(Appointment);
    const appointment = await appointmentRepository.findOne({ where: { id } });
    
    if (appointment) {
      return EncounterMapper.appointmentToFhir(appointment, tenantId);
    }

    // Try admission
    const admissionRepository = tenantDb.getRepository(Admission);
    const admission = await admissionRepository.findOne({ where: { id } });
    
    if (admission) {
      return EncounterMapper.admissionToFhir(admission, tenantId);
    }

    throw new NotFoundException(`Encounter with ID ${id} not found`);
  }

  async createEncounter(fhirEncounter: any, tenantDb: DataSource, tenantId: string) {
    if (fhirEncounter.resourceType !== 'Encounter') {
      throw new BadRequestException('Resource must be of type Encounter');
    }

    const classCode = fhirEncounter.class?.code;
    const patientId = this.fhirValidator?.extractIdFromReference(fhirEncounter.subject?.reference) ||
                      this.extractId(fhirEncounter.subject?.reference) ||
                      fhirEncounter.subject?.reference?.split('/')[1];
    
    if (!patientId) {
      throw new BadRequestException('Patient reference is required');
    }

    // Determine if it's an appointment (AMB/VR) or admission (IMP/EMER/OBSENC)
    if (classCode === 'AMB' || classCode === 'VR') {
      // Create appointment
      const appointmentData = EncounterMapper.fromFhirToAppointment(fhirEncounter, tenantId);
      const appointmentRepository = tenantDb.getRepository(Appointment);
      
      const appointment = appointmentRepository.create({
        ...appointmentData,
        patientId,
      } as any);
      
      const saved = await appointmentRepository.save(appointment);
      // TypeORM save() can return array, but we passed single entity, so ensure single
      const savedAppointment = Array.isArray(saved) ? saved[0] : saved;
      return EncounterMapper.appointmentToFhir(savedAppointment, tenantId);
    } else {
      // Create admission
      const admissionData = EncounterMapper.fromFhirToAdmission(fhirEncounter, tenantId);
      const admissionRepository = tenantDb.getRepository(Admission);
      
      const admission = admissionRepository.create({
        ...admissionData,
        patientId,
      } as any);
      
      const saved = await admissionRepository.save(admission);
      // TypeORM save() can return array, but we passed single entity, so ensure single
      const savedAdmission = Array.isArray(saved) ? saved[0] : saved;
      return EncounterMapper.admissionToFhir(savedAdmission, tenantId);
    }
  }

  async updateEncounter(id: string, fhirEncounter: any, tenantDb: DataSource, tenantId: string) {
    if (fhirEncounter.resourceType !== 'Encounter') {
      throw new BadRequestException('Resource must be of type Encounter');
    }

    // Try appointment first
    const appointmentRepository = tenantDb.getRepository(Appointment);
    const existingAppointment = await appointmentRepository.findOne({ where: { id } });
    
    if (existingAppointment) {
      const appointmentData = EncounterMapper.fromFhirToAppointment(fhirEncounter, tenantId);
      await appointmentRepository.update(id, appointmentData);
      
      const updated = await appointmentRepository.findOne({ where: { id } });
      if (!updated) {
        throw new NotFoundException(`Encounter with ID ${id} not found after update`);
      }
      
      return EncounterMapper.appointmentToFhir(updated, tenantId);
    }

    // Try admission
    const admissionRepository = tenantDb.getRepository(Admission);
    const existingAdmission = await admissionRepository.findOne({ where: { id } });
    
    if (existingAdmission) {
      const admissionData = EncounterMapper.fromFhirToAdmission(fhirEncounter, tenantId);
      await admissionRepository.update(id, admissionData);
      
      const updated = await admissionRepository.findOne({ where: { id } });
      if (!updated) {
        throw new NotFoundException(`Encounter with ID ${id} not found after update`);
      }
      
      return EncounterMapper.admissionToFhir(updated, tenantId);
    }

    throw new NotFoundException(`Encounter with ID ${id} not found`);
  }

  async searchMedicationRequests(query: any, tenantDb: DataSource, tenantId: string) {
    const prescriptionRepository = tenantDb.getRepository(Prescription);
    let queryBuilder = prescriptionRepository.createQueryBuilder('prescription');

    // FHIR Search Parameters
    if (query.patient) {
      const patientId = this.fhirValidator?.extractIdFromReference(query.patient) || this.extractId(query.patient);
      if (patientId) {
        queryBuilder.andWhere('prescription.patientId = :patientId', { patientId });
      }
    }

    if (query.status) {
      // Map FHIR status to PrescriptionStatus
      const statusMap: Record<string, PrescriptionStatus> = {
        'active': PrescriptionStatus.ACTIVE,
        'completed': PrescriptionStatus.COMPLETED,
        'cancelled': PrescriptionStatus.CANCELLED,
        'stopped': PrescriptionStatus.EXPIRED,
        'entered-in-error': PrescriptionStatus.CANCELLED,
        'draft': PrescriptionStatus.ACTIVE,
        'on-hold': PrescriptionStatus.ACTIVE,
      };
      const mappedStatus = statusMap[query.status] || PrescriptionStatus.ACTIVE;
      queryBuilder.andWhere('prescription.status = :status', { status: mappedStatus });
    }

    if (query.medication) {
      // Search by medication name or SNOMED code (RxNorm columns don't exist in DB)
      const medicationValue = this.extractId(query.medication) || query.medication;
      queryBuilder.andWhere(
        '(prescription.medication_name ILIKE :medication OR prescription.medication_name_snomed_code = :medicationCode)',
        { medication: `%${medicationValue}%`, medicationCode: medicationValue }
      );
    }

    if (query.date) {
      // Support date ranges: date=le2020-01-01, date=ge2020-01-01, date=2020-01-01
      // Use prescribed_date column (not startDate which doesn't exist)
      if (query.date.startsWith('le')) {
        const date = query.date.substring(2);
        queryBuilder.andWhere('prescription.prescribed_date <= :date', { date });
      } else if (query.date.startsWith('ge')) {
        const date = query.date.substring(2);
        queryBuilder.andWhere('prescription.prescribed_date >= :date', { date });
      } else {
        queryBuilder.andWhere('DATE(prescription.prescribed_date) = :date', { date: query.date });
      }
    }

    if (query.intent) {
      // All prescriptions are 'order' intent, but we can filter if needed
      // For now, just validate it's 'order'
      if (query.intent !== 'order') {
        // Return empty bundle if intent is not 'order'
        return this.buildBundle([]);
      }
    }

    // Pagination
    const page = parseInt(query._page) || 1;
    const count = Math.min(parseInt(query._count) || 10, 100);
    const offset = (page - 1) * count;

    queryBuilder.orderBy('prescription.createdAt', 'DESC').skip(offset).take(count);
    const [prescriptions, total] = await queryBuilder.getManyAndCount();

    const entries = prescriptions.map((prescription) => ({
      resource: MedicationRequestMapper.toFhir(prescription, tenantId),
      search: { mode: 'match' as const },
    }));

    return {
      resourceType: 'Bundle',
      id: `search-medication-requests-${Date.now()}`,
      type: 'searchset',
      total,
      link: [
        {
          relation: 'self',
          url: `MedicationRequest?${new URLSearchParams(query).toString()}`,
        },
      ],
      entry: entries,
    };
  }

  async getMedicationRequest(id: string, tenantDb: DataSource, tenantId: string) {
    const prescriptionRepository = tenantDb.getRepository(Prescription);
    const prescription = await prescriptionRepository.findOne({ where: { id } });

    if (!prescription) {
      throw new NotFoundException(`MedicationRequest with ID ${id} not found`);
    }

    return MedicationRequestMapper.toFhir(prescription, tenantId);
  }

  async createMedicationRequest(fhirMedicationRequest: any, tenantDb: DataSource, tenantId: string) {
    // Validate FHIR resource
    if (fhirMedicationRequest.resourceType !== 'MedicationRequest') {
      throw new BadRequestException('Resource must be of type MedicationRequest');
    }

    // Map from FHIR to entity
    const prescriptionData = MedicationRequestMapper.fromFhir(fhirMedicationRequest, tenantId);
    
    // Extract patient ID from subject reference
    const patientId = this.fhirValidator?.extractIdFromReference(fhirMedicationRequest.subject?.reference) ||
                      this.extractId(fhirMedicationRequest.subject?.reference) ||
                      fhirMedicationRequest.subject?.reference?.split('/')[1];
    
    if (!patientId) {
      throw new BadRequestException('Patient reference is required');
    }

    // Extract prescriber ID from requester reference
    const prescriberId = this.fhirValidator?.extractIdFromReference(fhirMedicationRequest.requester?.reference) ||
                         this.extractId(fhirMedicationRequest.requester?.reference) ||
                         fhirMedicationRequest.requester?.reference?.split('/')[1];
    
    if (!prescriberId) {
      throw new BadRequestException('Requester (prescriber) reference is required');
    }

    // Create prescription
    const prescriptionRepository = tenantDb.getRepository(Prescription);
    // Map only fields that exist in database schema (RxNorm columns don't exist)
    const prescription = prescriptionRepository.create({
      medicationName: prescriptionData.medicationName,
      medicationNameSnomedCode: prescriptionData.medicationNameSnomedCode,
      medicationNameSnomedTerm: prescriptionData.medicationNameSnomedTerm,
      medicationNameSnomedModuleId: prescriptionData.medicationNameSnomedModuleId,
      medicationNameSnomedDefinitionStatus: prescriptionData.medicationNameSnomedDefinitionStatus,
      dosage: prescriptionData.dosage || '',
      frequency: prescriptionData.frequency || '',
      // A-B003/MOAS-13: `duration` is NOT NULL on prescriptions, but
      // MedicationRequestMapper.fromFhir only sets it when the FHIR
      // `dispenseRequest.expectedSupplyDuration` element is present — which
      // is legitimately optional per the FHIR spec (e.g. PRN/ongoing
      // orders). Previously left undefined here, so any spec-valid
      // MedicationRequest without that element failed with an opaque
      // "null value in column duration" 500 instead of persisting like
      // dosage/frequency do above.
      duration: prescriptionData.duration || '',
      quantity: prescriptionData.quantity || 1,
      instructions: prescriptionData.instructions,
      status: prescriptionData.status || PrescriptionStatus.ACTIVE,
      patientId,
      prescriberId: prescriberId, // Maps to doctor_id column
      medicalRecordId: prescriptionData.medicalRecordId,
      prescribedDate: prescriptionData.startDate ? new Date(prescriptionData.startDate) : new Date(),
    } as any);

    const saved = await prescriptionRepository.save(prescription);
    // TypeORM save() can return array, but we passed single entity, so ensure single
    const savedPrescription = Array.isArray(saved) ? saved[0] : saved;
    return MedicationRequestMapper.toFhir(savedPrescription, tenantId);
  }

  async updateMedicationRequest(
    id: string,
    fhirMedicationRequest: any,
    tenantDb: DataSource,
    tenantId: string,
    expectedVersion?: number | null,
  ) {
    // Validate
    if (fhirMedicationRequest.resourceType !== 'MedicationRequest') {
      throw new BadRequestException('Resource must be of type MedicationRequest');
    }

    // Get existing
    const prescriptionRepository = tenantDb.getRepository(Prescription);
    const existing = await prescriptionRepository.findOne({ where: { id } });

    if (!existing) {
      throw new NotFoundException(`MedicationRequest with ID ${id} not found`);
    }

    // Map the incoming payload against the row the writer based on.
    const updates = MedicationRequestMapper.fromFhir(fhirMedicationRequest, tenantId);

    // R8 / O-001: stale bases get 409 before any field is overwritten.
    // The FHIR-native carrier is the If-Match header (mapped by the
    // controller to expectedVersion); meta.versionId is echoed back on
    // every response so clients can round-trip it.
    const baseVersion = expectedVersion ?? this.ifMatchVersion(fhirMedicationRequest);
    await this.versions().checkAndBumpPrescription(tenantDb, id, baseVersion, (current) => {
      // Update - only update fields that exist in database schema
      const patch: any = {
        medicationName: updates.medicationName || current.medicationName,
        medicationNameSnomedCode: updates.medicationNameSnomedCode,
        medicationNameSnomedTerm: updates.medicationNameSnomedTerm,
        medicationNameSnomedModuleId: updates.medicationNameSnomedModuleId,
        medicationNameSnomedDefinitionStatus: updates.medicationNameSnomedDefinitionStatus,
        dosage: updates.dosage || current.dosage,
        frequency: updates.frequency || current.frequency,
        duration: updates.duration,
        quantity: updates.quantity !== undefined ? updates.quantity : current.quantity,
        instructions: updates.instructions,
        status: updates.status || current.status,
      };
      if (updates.startDate) {
        patch.prescribedDate = new Date(updates.startDate);
      }
      return patch;
    });

    // Re-read as an entity for FHIR mapping (query builder avoids the
    // updated_at column issue the raw RETURNING row would also carry
    // as strings rather than Dates).
    const saved = await prescriptionRepository
      .createQueryBuilder('prescription')
      .where('prescription.id = :id', { id })
      .getOne();

    if (!saved) {
      throw new NotFoundException(`MedicationRequest with ID ${id} not found after update`);
    }

    return MedicationRequestMapper.toFhir(saved, tenantId);
  }

  /**
   * R8 / O-001: extract the base version the writer based their edit on
   * from a FHIR payload (`meta.versionId` round-tripped from a read).
   * Returns null when the payload carries none, so the guard fails
   * closed with 409 rather than silently overwriting.
   */
  private ifMatchVersion(fhirResource: any): number | null {
    const raw = fhirResource?.meta?.versionId;
    const parsed = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
  }

  async deleteMedicationRequest(id: string, tenantDb: DataSource, tenantId: string) {
    const prescriptionRepository = tenantDb.getRepository(Prescription);
    const prescription = await prescriptionRepository.findOne({ where: { id } });

    if (!prescription) {
      throw new NotFoundException(`MedicationRequest with ID ${id} not found`);
    }

    // Cancel the prescription (soft delete by changing status)
    // Use update() instead of save() to avoid updated_at column issue
    await prescriptionRepository.update(id, { status: PrescriptionStatus.CANCELLED });
    // Use query builder to avoid updated_at column issue
    const saved = await prescriptionRepository
      .createQueryBuilder('prescription')
      .where('prescription.id = :id', { id })
      .getOne();

    if (!saved) {
      throw new NotFoundException(`MedicationRequest with ID ${id} not found after cancellation`);
    }

    return MedicationRequestMapper.toFhir(saved, tenantId);
  }

  async searchDiagnosticReports(query: any, tenantDb: DataSource, tenantId: string) {
    const labOrderRepository = tenantDb.getRepository(LabOrder);
    let queryBuilder = labOrderRepository.createQueryBuilder('labOrder');

    if (query.patient) {
      const patientId = this.fhirValidator?.extractIdFromReference(query.patient) || this.extractId(query.patient);
      if (patientId) {
        queryBuilder.andWhere('labOrder.patient_id = :patientId', { patientId });
      }
    }

    if (query.status) {
      // Map FHIR status to LabOrderStatus
      const statusMap: Record<string, LabOrderStatus> = {
        'registered': LabOrderStatus.ORDERED,
        'partial': LabOrderStatus.COLLECTED,
        'preliminary': LabOrderStatus.IN_PROGRESS,
        'final': LabOrderStatus.COMPLETED,
        'amended': LabOrderStatus.COMPLETED,
        'corrected': LabOrderStatus.COMPLETED,
        'appended': LabOrderStatus.COMPLETED,
        'cancelled': LabOrderStatus.CANCELLED,
      };
      const mappedStatus = statusMap[query.status] || LabOrderStatus.ORDERED;
      queryBuilder.andWhere('labOrder.status = :status', { status: mappedStatus });
    }

    if (query.date) {
      // Support date ranges: date=le2020-01-01, date=ge2020-01-01, date=2020-01-01
      if (query.date.startsWith('le')) {
        const date = query.date.substring(2);
        queryBuilder.andWhere('labOrder.collected_at <= :date OR labOrder.scheduled_date_time <= :date', { date });
      } else if (query.date.startsWith('ge')) {
        const date = query.date.substring(2);
        queryBuilder.andWhere('labOrder.collected_at >= :date OR labOrder.scheduled_date_time >= :date', { date });
      } else {
        queryBuilder.andWhere('DATE(labOrder.collected_at) = :date OR DATE(labOrder.scheduled_date_time) = :date', { date: query.date });
      }
    }

    if (query.code) {
      // Search by LOINC, SNOMED, or CPT code
      const codeValue = this.extractId(query.code) || query.code;
      queryBuilder.andWhere(
        '(labOrder.loinc_code = :code OR labOrder.snomed_concept_id = :code OR labOrder.cpt_code = :code)',
        { code: codeValue }
      );
    }

    // Pagination
    const page = parseInt(query._page) || 1;
    const count = Math.min(parseInt(query._count) || 10, 100);
    const offset = (page - 1) * count;

    queryBuilder.orderBy('labOrder.created_at', 'DESC').skip(offset).take(count);
    const [labOrders, total] = await queryBuilder.getManyAndCount();

    const entries = labOrders.map((labOrder) => ({
      resource: DiagnosticReportMapper.toFhir(labOrder, tenantId),
      search: { mode: 'match' as const },
    }));

    return {
      resourceType: 'Bundle',
      id: `search-diagnostic-reports-${Date.now()}`,
      type: 'searchset',
      total,
      link: [
        {
          relation: 'self',
          url: `DiagnosticReport?${new URLSearchParams(query).toString()}`,
        },
      ],
      entry: entries,
    };
  }

  async getDiagnosticReport(id: string, tenantDb: DataSource, tenantId: string) {
    const labOrderRepository = tenantDb.getRepository(LabOrder);
    const labOrder = await labOrderRepository.findOne({ where: { id } });

    if (!labOrder) {
      throw new NotFoundException(`DiagnosticReport with ID ${id} not found`);
    }

    return DiagnosticReportMapper.toFhir(labOrder, tenantId);
  }

  labOrderToDiagnosticReport(labOrder: LabOrder, tenantId?: string) {
    return DiagnosticReportMapper.toFhir(labOrder, tenantId);
  }

  async createDiagnosticReport(fhirDiagnosticReport: any, tenantDb: DataSource, tenantId: string) {
    if (fhirDiagnosticReport.resourceType !== 'DiagnosticReport') {
      throw new BadRequestException('Resource must be of type DiagnosticReport');
    }

    const labOrderData = DiagnosticReportMapper.fromFhir(fhirDiagnosticReport, tenantId);
    
    const patientId = this.fhirValidator?.extractIdFromReference(fhirDiagnosticReport.subject?.reference) ||
                      this.extractId(fhirDiagnosticReport.subject?.reference) ||
                      fhirDiagnosticReport.subject?.reference?.split('/')[1];
    
    if (!patientId) {
      throw new BadRequestException('Patient reference is required');
    }

    const orderingProviderId = this.fhirValidator?.extractIdFromReference(fhirDiagnosticReport.performer?.[0]?.reference) ||
                               this.extractId(fhirDiagnosticReport.performer?.[0]?.reference) ||
                               fhirDiagnosticReport.performer?.[0]?.reference?.split('/')[1];
    
    if (!orderingProviderId) {
      throw new BadRequestException('Performer (ordering provider) reference is required');
    }

    const labOrderRepository = tenantDb.getRepository(LabOrder);
    const labOrder = labOrderRepository.create({
      ...labOrderData,
      patientId,
      orderingProviderId,
    } as any);

    const saved = await labOrderRepository.save(labOrder);
    // TypeORM save() can return array, but we passed single entity, so ensure single
    const savedLabOrder = Array.isArray(saved) ? saved[0] : saved;
    return DiagnosticReportMapper.toFhir(savedLabOrder, tenantId);
  }

  async updateDiagnosticReport(id: string, fhirDiagnosticReport: any, tenantDb: DataSource, tenantId: string) {
    if (fhirDiagnosticReport.resourceType !== 'DiagnosticReport') {
      throw new BadRequestException('Resource must be of type DiagnosticReport');
    }

    const labOrderRepository = tenantDb.getRepository(LabOrder);
    const existing = await labOrderRepository.findOne({ where: { id } });

    if (!existing) {
      throw new NotFoundException(`DiagnosticReport with ID ${id} not found`);
    }

    const updates = DiagnosticReportMapper.fromFhir(fhirDiagnosticReport, tenantId);
    
    // Update only fields that exist in database schema
    const updateData: any = {
      tests: updates.tests || existing.tests,
      loincCode: updates.loincCode,
      loincLongName: updates.loincLongName,
      snomedConceptId: updates.snomedConceptId,
      snomedTerm: updates.snomedTerm,
      cptCode: updates.cptCode,
      status: updates.status || existing.status,
      priority: updates.priority || existing.priority,
      clinicalInfo: updates.clinicalInfo,
      specialInstructions: updates.specialInstructions,
      scheduledDateTime: updates.scheduledDateTime,
      collectedAt: updates.collectedAt,
      collectedById: updates.collectedById,
      results: updates.results,
      interpretation: updates.interpretation,
      reviewedById: updates.reviewedById,
      reviewedAt: updates.reviewedAt,
      attachments: updates.attachments,
    };
    
    await labOrderRepository.update(id, updateData);
    const saved = await labOrderRepository
      .createQueryBuilder('labOrder')
      .where('labOrder.id = :id', { id })
      .getOne();

    if (!saved) {
      throw new NotFoundException(`DiagnosticReport with ID ${id} not found after update`);
    }

    return DiagnosticReportMapper.toFhir(saved, tenantId);
  }

  async searchConditions(query: any, tenantDb: DataSource, tenantId: string) {
    const problemRepository = tenantDb.getRepository(Problem);
    let queryBuilder = problemRepository.createQueryBuilder('problem');

    if (query.patient) {
      const patientId = this.fhirValidator?.extractIdFromReference(query.patient) || this.extractId(query.patient);
      if (patientId) {
        queryBuilder.andWhere('problem.patient_id = :patientId', { patientId });
      }
    }

    if (query['clinical-status']) {
      // Map FHIR clinical status to Problem status
      const clinicalStatus = query['clinical-status'];
      if (clinicalStatus === 'resolved' || clinicalStatus === 'inactive') {
        queryBuilder.andWhere('problem.status = :status', { status: 'resolved' });
      } else if (clinicalStatus === 'active' || clinicalStatus === 'recurrence' || clinicalStatus === 'relapse') {
        queryBuilder.andWhere('problem.status = :status', { status: 'active' });
      }
    }

    if (query.category) {
      // Category filtering - for now we only support problem-list-item
      // Could be extended to filter by encounter-diagnosis if we add that field
      if (query.category !== 'problem-list-item') {
        // Return empty bundle if category doesn't match
        return {
          resourceType: 'Bundle',
          id: `search-conditions-${Date.now()}`,
          type: 'searchset',
          total: 0,
          entry: [],
        };
      }
    }

    if (query.severity) {
      // Severity is stored in notes, so we search in notes
      const severityValue = query.severity.toLowerCase();
      queryBuilder.andWhere('LOWER(problem.notes) LIKE :severity', { severity: `%${severityValue}%` });
    }

    if (query['onset-date']) {
      // Support date ranges: onset-date=le2020-01-01, onset-date=ge2020-01-01, onset-date=2020-01-01
      const dateParam = query['onset-date'];
      if (dateParam.startsWith('le')) {
        const date = dateParam.substring(2);
        queryBuilder.andWhere('problem.onset_date <= :date', { date });
      } else if (dateParam.startsWith('ge')) {
        const date = dateParam.substring(2);
        queryBuilder.andWhere('problem.onset_date >= :date', { date });
      } else {
        queryBuilder.andWhere('DATE(problem.onset_date) = :date', { date: dateParam });
      }
    }

    // Pagination
    const page = parseInt(query._page) || 1;
    const count = Math.min(parseInt(query._count) || 10, 100);
    const offset = (page - 1) * count;

    queryBuilder.orderBy('problem.created_at', 'DESC').skip(offset).take(count);
    const [problems, total] = await queryBuilder.getManyAndCount();

    const entries = problems.map((problem) => ({
      resource: ConditionMapper.toFhir(problem, tenantId),
      search: { mode: 'match' as const },
    }));

    return {
      resourceType: 'Bundle',
      id: `search-conditions-${Date.now()}`,
      type: 'searchset',
      total,
      link: [
        {
          relation: 'self',
          url: `Condition?${new URLSearchParams(query).toString()}`,
        },
      ],
      entry: entries,
    };
  }

  async getCondition(id: string, tenantDb: DataSource, tenantId: string) {
    const problemRepository = tenantDb.getRepository(Problem);
    const problem = await problemRepository.findOne({ where: { id } });

    if (!problem) {
      throw new NotFoundException(`Condition with ID ${id} not found`);
    }

    return ConditionMapper.toFhir(problem, tenantId);
  }

  async createCondition(fhirCondition: any, tenantDb: DataSource, tenantId: string) {
    if (fhirCondition.resourceType !== 'Condition') {
      throw new BadRequestException('Resource must be of type Condition');
    }

    const problemData = ConditionMapper.fromFhir(fhirCondition, tenantId);
    
    const patientId = this.fhirValidator?.extractIdFromReference(fhirCondition.subject?.reference) ||
                      this.extractId(fhirCondition.subject?.reference) ||
                      fhirCondition.subject?.reference?.split('/')[1];
    
    if (!patientId) {
      throw new BadRequestException('Patient reference is required');
    }

    const problemRepository = tenantDb.getRepository(Problem);
    const problem = problemRepository.create({
      ...problemData,
      patientId,
    } as any);

    const saved = await problemRepository.save(problem);
    // TypeORM save() can return array, but we passed single entity, so ensure single
    const savedProblem = Array.isArray(saved) ? saved[0] : saved;
    return ConditionMapper.toFhir(savedProblem, tenantId);
  }

  async updateCondition(id: string, fhirCondition: any, tenantDb: DataSource, tenantId: string) {
    if (fhirCondition.resourceType !== 'Condition') {
      throw new BadRequestException('Resource must be of type Condition');
    }

    const problemRepository = tenantDb.getRepository(Problem);
    const existing = await problemRepository.findOne({ where: { id } });

    if (!existing) {
      throw new NotFoundException(`Condition with ID ${id} not found`);
    }

    const updates = ConditionMapper.fromFhir(fhirCondition, tenantId);
    
    // Update only fields that exist in database schema
    const updateData: any = {
      code: updates.code || existing.code,
      codeSystem: updates.codeSystem || existing.codeSystem,
      snomedConceptId: updates.snomedConceptId,
      snomedTerm: updates.snomedTerm,
      description: updates.description || existing.description,
      status: updates.status || existing.status,
      onsetDate: updates.onsetDate,
      resolvedDate: updates.resolvedDate,
      notes: updates.notes,
    };
    
    await problemRepository.update(id, updateData);
    const saved = await problemRepository
      .createQueryBuilder('problem')
      .where('problem.id = :id', { id })
      .getOne();

    if (!saved) {
      throw new NotFoundException(`Condition with ID ${id} not found after update`);
    }

    return ConditionMapper.toFhir(saved, tenantId);
  }

  async searchAllergyIntolerances(query: any, tenantDb: DataSource, tenantId: string) {
    const allergyRepository = tenantDb.getRepository(Allergy);
    const where: Record<string, any> = {};

    if (query.patient) {
      where.patientId = this.extractId(query.patient);
    }

    if (query['clinical-status']) {
      where.clinicalStatus = query['clinical-status'];
    }

    if (query['verification-status']) {
      where.verificationStatus = query['verification-status'];
    }

    const allergies = await allergyRepository.find({
      where,
      order: { recordedAt: 'DESC' },
    });

    const entries = allergies.map((allergy) => ({
      resource: AllergyIntoleranceMapper.toFhir(allergy, tenantId),
      search: { mode: 'match' as const },
    }));

    return this.buildBundle(entries);
  }

  async getAllergyIntolerance(id: string, tenantDb: DataSource, tenantId: string) {
    const allergyRepository = tenantDb.getRepository(Allergy);
    const allergy = await allergyRepository.findOne({ where: { id } });
    
    if (!allergy) {
      throw new NotFoundException(OperationOutcomeUtil.notFound('AllergyIntolerance', id));
    }

    return AllergyIntoleranceMapper.toFhir(allergy, tenantId);
  }

  async createAllergyIntolerance(fhirAllergy: any, tenantDb: DataSource, tenantId: string) {
    if (fhirAllergy.resourceType !== 'AllergyIntolerance') {
      throw new BadRequestException(
        OperationOutcomeUtil.badRequest('Resource must be of type AllergyIntolerance')
      );
    }

    const allergyData = AllergyIntoleranceMapper.fromFhir(fhirAllergy, tenantId);
    
    // Ensure recordedBy is provided
    if (!allergyData.recordedBy) {
      const userRepository = tenantDb.getRepository(User);
      const defaultUser = await userRepository.findOne({ where: { role: 'nurse' } });
      if (defaultUser) {
        allergyData.recordedBy = defaultUser.id;
      } else {
        throw new BadRequestException(
          OperationOutcomeUtil.badRequest('recordedBy is required for creating allergies')
        );
      }
    }

    const allergyRepository = tenantDb.getRepository(Allergy);
    const allergy = allergyRepository.create(allergyData as any);
    const saved = await allergyRepository.save(allergy);
    // TypeORM save() can return array, but we passed single entity, so ensure single
    const savedAllergy = Array.isArray(saved) ? saved[0] : saved;
    return AllergyIntoleranceMapper.toFhir(savedAllergy, tenantId);
  }

  async updateAllergyIntolerance(id: string, fhirAllergy: any, tenantDb: DataSource, tenantId: string) {
    if (fhirAllergy.resourceType !== 'AllergyIntolerance') {
      throw new BadRequestException(
        OperationOutcomeUtil.badRequest('Resource must be of type AllergyIntolerance')
      );
    }

    const allergyRepository = tenantDb.getRepository(Allergy);
    const existing = await allergyRepository.findOne({ where: { id } });
    
    if (!existing) {
      throw new NotFoundException(OperationOutcomeUtil.notFound('AllergyIntolerance', id));
    }

    const allergyData = AllergyIntoleranceMapper.fromFhir(fhirAllergy, tenantId);
    
    // Remove empty recordedBy if not provided
    if (!allergyData.recordedBy) {
      delete allergyData.recordedBy;
    }

    await allergyRepository.update(id, allergyData);
    
    const updated = await allergyRepository.findOne({ where: { id } });
    if (!updated) {
      throw new NotFoundException(OperationOutcomeUtil.notFound('AllergyIntolerance', id));
    }

    return AllergyIntoleranceMapper.toFhir(updated, tenantId);
  }

  async deleteAllergyIntolerance(id: string, tenantDb: DataSource) {
    const allergyRepository = tenantDb.getRepository(Allergy);
    const allergy = await allergyRepository.findOne({ where: { id } });
    
    if (!allergy) {
      throw new NotFoundException(OperationOutcomeUtil.notFound('AllergyIntolerance', id));
    }

    await allergyRepository.remove(allergy);
    return { success: true };
  }

  async searchServiceRequests(query: any, tenantDb: DataSource, tenantId: string) {
    const labOrderRepository = tenantDb.getRepository(LabOrder);
    const where: Record<string, any> = {};

    if (query.patient) {
      where.patientId = this.extractId(query.patient);
    }
    if (query.status) {
      // Map FHIR status to internal status
      const statusMap: Record<string, string> = {
        draft: 'ordered',
        active: 'in_progress',
        completed: 'completed',
        revoked: 'cancelled',
        'on-hold': 'on_hold',
      };
      where.status = statusMap[query.status] || query.status;
    }
    if (query.priority) {
      where.priority = query.priority;
    }

    const labOrders = await labOrderRepository.find({
      where,
      order: { createdAt: 'DESC' },
    });

    const entries = labOrders.map((order) => ({
      resource: ServiceRequestMapper.toFhir(order, tenantId),
      search: { mode: 'match' as const },
    }));

    return this.buildBundle(entries);
  }

  async getServiceRequest(id: string, tenantDb: DataSource, tenantId: string) {
    const labOrderRepository = tenantDb.getRepository(LabOrder);
    const labOrder = await labOrderRepository.findOne({ where: { id } });
    
    if (!labOrder) {
      throw new NotFoundException(OperationOutcomeUtil.notFound('ServiceRequest', id));
    }

    return ServiceRequestMapper.toFhir(labOrder, tenantId);
  }

  async createServiceRequest(fhirServiceRequest: any, tenantDb: DataSource, tenantId: string) {
    if (fhirServiceRequest.resourceType !== 'ServiceRequest') {
      throw new BadRequestException(
        OperationOutcomeUtil.badRequest('Resource must be of type ServiceRequest')
      );
    }

    const labOrderData = ServiceRequestMapper.fromFhir(fhirServiceRequest, tenantId);
    
    // Ensure orderingProviderId is provided
    if (!labOrderData.orderingProviderId) {
      const userRepository = tenantDb.getRepository(User);
      const defaultUser = await userRepository.findOne({ where: { role: 'doctor' } });
      if (defaultUser) {
        labOrderData.orderingProviderId = defaultUser.id;
      } else {
        throw new BadRequestException(
          OperationOutcomeUtil.badRequest('orderingProviderId is required for creating service requests')
        );
      }
    }

    const labOrderRepository = tenantDb.getRepository(LabOrder);
    const labOrder = labOrderRepository.create(labOrderData as any);
    const saved = await labOrderRepository.save(labOrder);
    // TypeORM save() can return array, but we passed single entity, so ensure single
    const savedLabOrder = Array.isArray(saved) ? saved[0] : saved;
    return ServiceRequestMapper.toFhir(savedLabOrder, tenantId);
  }

  async updateServiceRequest(id: string, fhirServiceRequest: any, tenantDb: DataSource, tenantId: string) {
    if (fhirServiceRequest.resourceType !== 'ServiceRequest') {
      throw new BadRequestException(
        OperationOutcomeUtil.badRequest('Resource must be of type ServiceRequest')
      );
    }

    const labOrderRepository = tenantDb.getRepository(LabOrder);
    const existing = await labOrderRepository.findOne({ where: { id } });
    
    if (!existing) {
      throw new NotFoundException(OperationOutcomeUtil.notFound('ServiceRequest', id));
    }

    const labOrderData = ServiceRequestMapper.fromFhir(fhirServiceRequest, tenantId);
    
    // Remove empty orderingProviderId if not provided
    if (!labOrderData.orderingProviderId) {
      delete labOrderData.orderingProviderId;
    }

    await labOrderRepository.update(id, labOrderData);
    
    const updated = await labOrderRepository.findOne({ where: { id } });
    if (!updated) {
      throw new NotFoundException(OperationOutcomeUtil.notFound('ServiceRequest', id));
    }

    return ServiceRequestMapper.toFhir(updated, tenantId);
  }

  async deleteServiceRequest(id: string, tenantDb: DataSource) {
    const labOrderRepository = tenantDb.getRepository(LabOrder);
    const labOrder = await labOrderRepository.findOne({ where: { id } });
    
    if (!labOrder) {
      throw new NotFoundException(OperationOutcomeUtil.notFound('ServiceRequest', id));
    }

    // Soft delete by setting status to cancelled
    labOrder.status = LabOrderStatus.CANCELLED;
    await labOrderRepository.save(labOrder);

    return { success: true };
  }

  async searchDocumentReferences(query: any, tenantDb: DataSource, tenantId: string) {
    const medicalRecordRepository = tenantDb.getRepository(MedicalRecord);
    const where: Record<string, any> = {};

    if (query.patient) {
      where.patientId = this.extractId(query.patient);
    }
    if (query.type) {
      // Map FHIR document type codes to internal record types
      const typeMap: Record<string, string> = {
        '51848-0': 'consultation',
        '11502-2': 'diagnosis',
        '18726-0': 'treatment',
        '28570-0': 'procedure',
        '26436-6': 'lab_result',
        '18748-4': 'imaging',
        '57833-6': 'prescription',
        '11369-6': 'vaccination',
        '18842-5': 'discharge',
      };
      where.type = typeMap[query.type] || query.type;
    }
    if (query.status) {
      if (query.status === 'entered-in-error') {
        where.isConfidential = true;
      } else if (query.status === 'current') {
        where.isConfidential = false;
      }
    }

    // Use find() - TypeORM handles column mapping
    // The recordNumber issue is handled by making it nullable in entity
    // If it doesn't exist in DB, it will just be undefined
    try {
      const records = await medicalRecordRepository.find({
        where,
        order: { recordDate: 'DESC' },
      });
      return this.buildBundle(records.map((record) => ({
        resource: DocumentReferenceMapper.toFhir(record, tenantId),
        search: { mode: 'match' as const },
      })));
    } catch (error: any) {
      // If recordNumber column doesn't exist, use raw query with correct column names
      if (error.message?.includes('recordNumber') || error.message?.includes('column')) {
        // Database schema: patient_id, doctor_id, visit_date, chief_complaint, etc.
        // Entity expects: patientId, providerId, recordDate, chiefComplaint, etc.
        // Map actual database columns to entity properties
        // diagnosis_codes is TEXT[] not JSONB, convert it
        // Convert diagnosis_codes TEXT[] to JSONB array format
        let sql = `SELECT id, patient_id as "patientId", appointment_id as "appointmentId", doctor_id as "providerId", 'consultation'::varchar as type, visit_date as "recordDate", chief_complaint as "chiefComplaint", history_present_illness as "historyOfPresentIllness", physical_examination as "physicalExamination", assessment, plan, vital_signs as "vitalSigns", 
          COALESCE(
            (SELECT jsonb_agg(jsonb_build_object('code', code, 'description', code, 'type', 'primary'))
             FROM unnest(diagnosis_codes) code),
            '[]'::jsonb
          ) as diagnoses,
          NULL::jsonb as procedures, NULL::text as "followUpInstructions", NULL::jsonb as attachments, false as "isConfidential", created_at as "createdAt", updated_at as "updatedAt" 
          FROM medical_records WHERE 1=1`;
        const params: any[] = [];
        let paramIndex = 1;

        if (where.patientId) {
          sql += ` AND patient_id = $${paramIndex}`;
          params.push(where.patientId);
          paramIndex++;
        }
        // Note: type and is_confidential columns don't exist in medical_records table
        // All records are treated as 'consultation' type and non-confidential in the SELECT above
        sql += ' ORDER BY visit_date DESC';

        const rawRecords = await medicalRecordRepository.query(sql, params);
        // Map to entity instances, setting recordNumber to undefined
        const records = rawRecords.map((raw: any) => {
          const record = new MedicalRecord();
          Object.assign(record, raw);
          record.recordNumber = undefined; // Column doesn't exist
          return record;
        });
        
        return this.buildBundle(records.map((record) => ({
          resource: DocumentReferenceMapper.toFhir(record, tenantId),
          search: { mode: 'match' as const },
        })));
      }
      throw error;
    }
  }

  async getDocumentReference(id: string, tenantDb: DataSource, tenantId: string) {
    const medicalRecordRepository = tenantDb.getRepository(MedicalRecord);
    
    // Use raw query to avoid recordNumber column issue.
    // A-B003/MOAS-14: this previously selected `diagnosis_codes` (a column
    // that exists on medical_aid_claims, not medical_records — apparent
    // copy/paste from claims code) and hardcoded type as a literal
    // 'consultation' string, silently discarding the real record_type on
    // every read. Fixed to read the real `diagnoses` jsonb column and the
    // real `record_type` column.
    const sql = `SELECT id, patient_id as "patientId", appointment_id as "appointmentId", doctor_id as "providerId", record_type as type, title, content, visit_date as "recordDate", chief_complaint as "chiefComplaint", history_present_illness as "historyOfPresentIllness", physical_examination as "physicalExamination", assessment, plan, vital_signs as "vitalSigns",
      COALESCE(diagnoses, '[]'::jsonb) as diagnoses,
      NULL::jsonb as procedures, NULL::text as "followUpInstructions", attachments, is_confidential as "isConfidential", created_at as "createdAt", updated_at as "updatedAt"
      FROM medical_records WHERE id = $1`;
    
    const result = await medicalRecordRepository.query(sql, [id]);
    
    if (!result || result.length === 0) {
      throw new NotFoundException(OperationOutcomeUtil.notFound('DocumentReference', id));
    }

    // Map to entity instance
    const record = new MedicalRecord();
    Object.assign(record, result[0]);
    record.recordNumber = undefined; // Column doesn't exist

    return DocumentReferenceMapper.toFhir(record, tenantId);
  }

  async createDocumentReference(fhirDocRef: any, tenantDb: DataSource, tenantId: string) {
    if (fhirDocRef.resourceType !== 'DocumentReference') {
      throw new BadRequestException(
        OperationOutcomeUtil.badRequest('Resource must be of type DocumentReference')
      );
    }

    const recordData = await DocumentReferenceMapper.fromFhir(fhirDocRef, tenantDb, tenantId);

    // Remove recordNumber if it exists (column doesn't exist in database)
    const { recordNumber, isConfidential, ...dataWithoutRecordNumber } = recordData;

    // A-B003/MOAS-14: `record_type`, `title`, `content` and `created_by` are
    // all NOT NULL on medical_records, but this insert previously omitted
    // all four entirely — DocumentReferenceMapper.fromFhir() DOES compute
    // `type` (record_type), it just was never read here, and there was no
    // title/content/created_by derivation at all. Every FHIR DocumentReference
    // create has always failed with a NOT NULL violation as a result.
    const attachment = fhirDocRef.content?.[0]?.attachment;
    const title = attachment?.title || fhirDocRef.type?.text || 'Clinical Document';
    let content = dataWithoutRecordNumber.chiefComplaint || fhirDocRef.description || '';
    if (attachment?.data) {
      try {
        content = Buffer.from(attachment.data, 'base64').toString('utf-8');
      } catch {
        // Not valid base64 — keep the chiefComplaint/description fallback above.
      }
    }

    // Map entity property names to database column names
    const dbData: any = {
      patient_id: dataWithoutRecordNumber.patientId,
      doctor_id: dataWithoutRecordNumber.providerId,
      created_by: dataWithoutRecordNumber.providerId,
      record_type: dataWithoutRecordNumber.type,
      title,
      content: content || 'No content provided',
      visit_date: dataWithoutRecordNumber.recordDate,
      chief_complaint: dataWithoutRecordNumber.chiefComplaint,
      history_present_illness: dataWithoutRecordNumber.historyOfPresentIllness || null,
      physical_examination: dataWithoutRecordNumber.physicalExamination || null,
      assessment: dataWithoutRecordNumber.assessment || null,
      plan: dataWithoutRecordNumber.plan || null,
      vital_signs: dataWithoutRecordNumber.vitalSigns || null,
      ...(dataWithoutRecordNumber.appointmentId && { appointment_id: dataWithoutRecordNumber.appointmentId }),
    };

    // Use raw query to insert (avoids TypeORM trying to save recordNumber column)
    const medicalRecordRepository = tenantDb.getRepository(MedicalRecord);
    const result = await medicalRecordRepository.query(
      `INSERT INTO medical_records (${Object.keys(dbData).join(', ')})
       VALUES (${Object.keys(dbData).map((_, i) => `$${i + 1}`).join(', ')})
       RETURNING id, patient_id as "patientId", appointment_id as "appointmentId", doctor_id as "providerId", record_type as "type", title, content, visit_date as "recordDate", chief_complaint as "chiefComplaint", history_present_illness as "historyOfPresentIllness", physical_examination as "physicalExamination", assessment, plan, vital_signs as "vitalSigns", created_at as "createdAt", updated_at as "updatedAt"`,
      Object.values(dbData)
    );
    
    // Map raw result to entity-like object
    const saved = new MedicalRecord();
    Object.assign(saved, result[0]);

    return DocumentReferenceMapper.toFhir(saved, tenantId);
  }

  async updateDocumentReference(id: string, fhirDocRef: any, tenantDb: DataSource, tenantId: string) {
    if (fhirDocRef.resourceType !== 'DocumentReference') {
      throw new BadRequestException(
        OperationOutcomeUtil.badRequest('Resource must be of type DocumentReference')
      );
    }

    const medicalRecordRepository = tenantDb.getRepository(MedicalRecord);
    
    // Check if record exists using raw query
    const checkSql = `SELECT id FROM medical_records WHERE id = $1`;
    const existing = await medicalRecordRepository.query(checkSql, [id]);
    
    if (!existing || existing.length === 0) {
      throw new NotFoundException(OperationOutcomeUtil.notFound('DocumentReference', id));
    }

    const recordData = await DocumentReferenceMapper.fromFhir(fhirDocRef, tenantDb, tenantId);
    
    // Remove recordNumber and isConfidential (columns don't exist)
    const { recordNumber, isConfidential, ...dataWithoutRecordNumber } = recordData;

    // Map entity property names to database column names
    const updateFields: string[] = [];
    const updateValues: any[] = [];
    let paramIndex = 1;

    if (dataWithoutRecordNumber.patientId) {
      updateFields.push(`patient_id = $${paramIndex}`);
      updateValues.push(dataWithoutRecordNumber.patientId);
      paramIndex++;
    }
    if (dataWithoutRecordNumber.providerId) {
      updateFields.push(`doctor_id = $${paramIndex}`);
      updateValues.push(dataWithoutRecordNumber.providerId);
      paramIndex++;
    }
    if (dataWithoutRecordNumber.recordDate) {
      updateFields.push(`visit_date = $${paramIndex}`);
      updateValues.push(dataWithoutRecordNumber.recordDate);
      paramIndex++;
    }
    if (dataWithoutRecordNumber.chiefComplaint !== undefined) {
      updateFields.push(`chief_complaint = $${paramIndex}`);
      updateValues.push(dataWithoutRecordNumber.chiefComplaint);
      paramIndex++;
    }
    if (dataWithoutRecordNumber.historyOfPresentIllness !== undefined) {
      updateFields.push(`history_present_illness = $${paramIndex}`);
      updateValues.push(dataWithoutRecordNumber.historyOfPresentIllness);
      paramIndex++;
    }
    if (dataWithoutRecordNumber.physicalExamination !== undefined) {
      updateFields.push(`physical_examination = $${paramIndex}`);
      updateValues.push(dataWithoutRecordNumber.physicalExamination);
      paramIndex++;
    }
    if (dataWithoutRecordNumber.assessment !== undefined) {
      updateFields.push(`assessment = $${paramIndex}`);
      updateValues.push(dataWithoutRecordNumber.assessment);
      paramIndex++;
    }
    if (dataWithoutRecordNumber.plan !== undefined) {
      updateFields.push(`plan = $${paramIndex}`);
      updateValues.push(dataWithoutRecordNumber.plan);
      paramIndex++;
    }
    if (dataWithoutRecordNumber.vitalSigns !== undefined) {
      updateFields.push(`vital_signs = $${paramIndex}`);
      updateValues.push(JSON.stringify(dataWithoutRecordNumber.vitalSigns));
      paramIndex++;
    }
    if (dataWithoutRecordNumber.appointmentId !== undefined) {
      updateFields.push(`appointment_id = $${paramIndex}`);
      updateValues.push(dataWithoutRecordNumber.appointmentId);
      paramIndex++;
    }

    if (updateFields.length === 0) {
      // No fields to update, just return existing record
      return this.getDocumentReference(id, tenantDb, tenantId);
    }

    // Add updated_at
    updateFields.push(`updated_at = NOW()`);
    updateValues.push(id);

    // Use raw query to update
    const updateSql = `UPDATE medical_records SET ${updateFields.join(', ')} WHERE id = $${paramIndex} RETURNING id, patient_id as "patientId", appointment_id as "appointmentId", doctor_id as "providerId", visit_date as "recordDate", chief_complaint as "chiefComplaint", history_present_illness as "historyOfPresentIllness", physical_examination as "physicalExamination", assessment, plan, vital_signs as "vitalSigns", created_at as "createdAt", updated_at as "updatedAt"`;
    
    const result = await medicalRecordRepository.query(updateSql, updateValues);

    const row = firstReturningRow(result);
    if (!row) {
      throw new NotFoundException(OperationOutcomeUtil.notFound('DocumentReference', id));
    }

    // Map to entity instance
    const updated = new MedicalRecord();
    Object.assign(updated, row);
    updated.recordNumber = undefined; // Column doesn't exist

    return DocumentReferenceMapper.toFhir(updated, tenantId);
  }

  async deleteDocumentReference(id: string, tenantDb: DataSource) {
    const medicalRecordRepository = tenantDb.getRepository(MedicalRecord);
    
    // Check if record exists using raw query
    const checkSql = `SELECT id FROM medical_records WHERE id = $1`;
    const existing = await medicalRecordRepository.query(checkSql, [id]);
    
    if (!existing || existing.length === 0) {
      throw new NotFoundException(OperationOutcomeUtil.notFound('DocumentReference', id));
    }

    // Hard delete using raw query (is_confidential column doesn't exist for soft delete)
    await medicalRecordRepository.query(`DELETE FROM medical_records WHERE id = $1`, [id]);

    return { success: true };
  }

  patientToFhir(patient: Patient): any {
    const extendedPatient = patient as Patient & {
      middleName?: string;
      province?: string;
      postalCode?: string;
      maritalStatus?: string;
    };
    return {
      resourceType: 'Patient',
      id: patient.id,
      identifier: [
        {
          use: 'usual',
          system: 'http://umoya.health/fhir/patient-number',
          value: patient.patientNumber
        },
        ...(patient.nationalId ? [{
          use: 'official',
          system: 'http://zimbabwe.gov.zw/national-id',
          value: patient.nationalId
        }] : [])
      ],
      active: patient.isActive,
      name: [
        {
          use: 'official',
          family: patient.lastName,
          given: [patient.firstName, ...(extendedPatient.middleName ? [extendedPatient.middleName] : [])],
        },
      ],
      telecom: [
        {
          system: 'phone',
          value: patient.phone,
          use: 'mobile'
        },
        ...(patient.email ? [{
          system: 'email',
          value: patient.email
        }] : [])
      ],
      gender: patient.gender,
      birthDate: patient.dateOfBirth.toISOString().split('T')[0],
      address: [{
        use: 'home',
        text: patient.address,
        city: patient.city,
        state: extendedPatient.province,
        postalCode: extendedPatient.postalCode,
      }],
      maritalStatus: extendedPatient.maritalStatus
        ? {
        coding: [{
          system: 'http://terminology.hl7.org/CodeSystem/v3-MaritalStatus',
            code: extendedPatient.maritalStatus.toUpperCase(),
            display: extendedPatient.maritalStatus,
        }]
          }
        : undefined,
      contact: patient.emergencyContactName ? [{
        relationship: [{
          coding: [{
            system: 'http://terminology.hl7.org/CodeSystem/v2-0131',
            code: 'E',
            display: 'Emergency Contact'
          }]
        }],
        name: {
          text: patient.emergencyContactName
        },
        telecom: [{
          system: 'phone',
          value: patient.emergencyContactPhone
        }]
      }] : undefined
    };
  }

  private fhirToPatient(fhirPatient: any): Partial<Patient> {
    const name = fhirPatient.name?.[0];
    
    return {
      firstName: name?.given?.[0] || '',
      lastName: name?.family || '',
      dateOfBirth: new Date(fhirPatient.birthDate),
      gender: fhirPatient.gender,
      phone: fhirPatient.telecom?.find(t => t.system === 'phone')?.value || '',
      email: fhirPatient.telecom?.find(t => t.system === 'email')?.value,
      address: fhirPatient.address?.[0]?.text || '',
      city: fhirPatient.address?.[0]?.city,
      nationalId: fhirPatient.identifier?.find(i => i.system === 'http://zimbabwe.gov.zw/national-id')?.value,
      isActive: fhirPatient.active !== false
    };
  }

  private vitalsToObservation(vitals: Vitals | null): any | null {
    if (!vitals) {
      return null;
    }

    const components = [];

    if (vitals.bloodPressure) {
      const [systolic, diastolic] = vitals.bloodPressure.split('/').map((value) => parseInt(value, 10));
      if (!Number.isNaN(systolic)) {
        components.push({
          code: {
            coding: [
              {
                system: 'http://loinc.org',
                code: '8480-6',
                display: 'Systolic blood pressure',
              },
            ],
            text: 'Systolic blood pressure',
          },
          valueQuantity: {
            value: systolic,
            unit: 'mmHg',
            system: 'http://unitsofmeasure.org',
            code: 'mm[Hg]',
          },
        });
      }
      if (!Number.isNaN(diastolic)) {
        components.push({
          code: {
            coding: [
              {
                system: 'http://loinc.org',
                code: '8462-4',
                display: 'Diastolic blood pressure',
              },
            ],
            text: 'Diastolic blood pressure',
          },
          valueQuantity: {
            value: diastolic,
            unit: 'mmHg',
            system: 'http://unitsofmeasure.org',
            code: 'mm[Hg]',
          },
        });
      }
    }

    if (vitals.heartRate !== undefined && vitals.heartRate !== null) {
      components.push({
        code: {
          coding: [
            {
              system: 'http://loinc.org',
              code: '8867-4',
              display: 'Heart rate',
            },
          ],
          text: 'Heart rate',
        },
        valueQuantity: {
          value: vitals.heartRate,
          unit: 'beats/minute',
          system: 'http://unitsofmeasure.org',
          code: '/min',
        },
      });
    }

    if (vitals.temperature !== undefined && vitals.temperature !== null) {
      components.push({
        code: {
          coding: [
            {
              system: 'http://loinc.org',
              code: '8310-5',
              display: 'Body temperature',
            },
          ],
          text: 'Body temperature',
        },
        valueQuantity: {
          value: Number(vitals.temperature),
          unit: '°C',
          system: 'http://unitsofmeasure.org',
          code: 'Cel',
        },
      });
    }

    if (vitals.oxygenSaturation !== undefined && vitals.oxygenSaturation !== null) {
      components.push({
        code: {
          coding: [
            {
              system: 'http://loinc.org',
              code: '59408-5',
              display: 'Oxygen saturation in Arterial blood by Pulse oximetry',
            },
          ],
          text: 'Oxygen saturation',
        },
        valueQuantity: {
          value: vitals.oxygenSaturation,
          unit: '%',
          system: 'http://unitsofmeasure.org',
          code: '%',
        },
      });
    }

    if (vitals.respiratoryRate !== undefined && vitals.respiratoryRate !== null) {
      components.push({
        code: {
          coding: [
            {
              system: 'http://loinc.org',
              code: '9279-1',
              display: 'Respiratory rate',
            },
          ],
          text: 'Respiratory rate',
        },
        valueQuantity: {
          value: vitals.respiratoryRate,
          unit: 'breaths/minute',
          system: 'http://unitsofmeasure.org',
          code: '/min',
        },
      });
    }

    if (vitals.weight !== undefined && vitals.weight !== null) {
      components.push({
        code: {
          coding: [
            {
              system: 'http://loinc.org',
              code: '29463-7',
              display: 'Body weight',
            },
          ],
          text: 'Body weight',
        },
        valueQuantity: {
          value: Number(vitals.weight),
          unit: 'kg',
          system: 'http://unitsofmeasure.org',
          code: 'kg',
        },
      });
    }

    if (vitals.height !== undefined && vitals.height !== null) {
      components.push({
        code: {
          coding: [
            {
              system: 'http://loinc.org',
              code: '8302-2',
              display: 'Body height',
            },
          ],
          text: 'Body height',
        },
        valueQuantity: {
          value: Number(vitals.height),
          unit: 'cm',
          system: 'http://unitsofmeasure.org',
          code: 'cm',
        },
      });
    }

    if (vitals.bmi !== undefined && vitals.bmi !== null) {
      components.push({
        code: {
          coding: [
            {
              system: 'http://loinc.org',
              code: '39156-5',
              display: 'Body mass index (BMI) [Ratio]',
            },
          ],
          text: 'Body mass index',
        },
        valueQuantity: {
          value: Number(vitals.bmi),
          unit: 'kg/m2',
          system: 'http://unitsofmeasure.org',
          code: 'kg/m2',
        },
      });
    }

    if (vitals.painLevel !== undefined && vitals.painLevel !== null) {
      components.push({
        code: {
          coding: [
            {
              system: 'http://loinc.org',
              code: '72514-3',
              display: 'Pain severity - 0-10 verbal numeric rating [Score]',
            },
          ],
          text: 'Pain level',
        },
        valueQuantity: {
          value: vitals.painLevel,
        },
      });
    }

    if (vitals.bloodGlucose !== undefined && vitals.bloodGlucose !== null) {
      components.push({
        code: {
          coding: [
            {
              system: 'http://loinc.org',
              code: '15074-8',
              display: 'Glucose [Moles/volume] in Blood',
            },
          ],
          text: 'Blood glucose',
        },
        valueQuantity: {
          value: Number(vitals.bloodGlucose),
          unit: 'mmol/L',
          system: 'http://unitsofmeasure.org',
          code: 'mmol/L',
        },
      });
    }

    if (components.length === 0) {
      return null;
    }

    const observation: any = {
      resourceType: 'Observation',
      id: vitals.id,
      status: 'final',
      category: [
        {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/observation-category',
              code: 'vital-signs',
              display: 'Vital Signs',
            },
          ],
          text: 'Vital Signs',
        },
      ],
      code: {
        coding: [
          {
            system: 'http://loinc.org',
            code: '85353-1',
            display: 'Vital signs, weight, height, head circumference, oxygen saturation and BMI panel',
          },
        ],
        text: 'Vital signs panel',
      },
      subject: {
        reference: `Patient/${vitals.patientId}`,
      },
      effectiveDateTime: vitals.recordedAt?.toISOString(),
      issued: vitals.recordedAt?.toISOString(),
      component: components,
    };

    if (vitals.recordedBy) {
      observation.performer = [
        {
          reference: `Practitioner/${vitals.recordedBy}`,
        },
      ];
    }

    if (vitals.notes) {
      observation.note = [
        {
          text: vitals.notes,
        },
      ];
    }

    return observation;
  }

  appointmentToEncounter(appointment: Appointment): any {
    const status = this.mapEncounterStatus(appointment.status);
    const start = appointment.actualStartTime || appointment.appointmentDate;
    const end = appointment.actualEndTime || (appointment.durationMinutes
      ? new Date((appointment.actualStartTime || appointment.appointmentDate).getTime() + appointment.durationMinutes * 60000)
      : null);

    return {
      resourceType: 'Encounter',
      id: appointment.id,
      status,
      class: {
        system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
        code: appointment.isTelehealth ? 'VR' : 'AMB',
        display: appointment.isTelehealth ? 'Virtual' : 'Ambulatory',
      },
      type: appointment.appointmentType
        ? [
            {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/v2-0276',
                  code: appointment.appointmentType,
                },
              ],
              text: appointment.appointmentType,
            },
          ]
        : undefined,
      subject: {
        reference: `Patient/${appointment.patientId}`,
      },
      participant: appointment.doctorId
        ? [
            {
              individual: {
                reference: `Practitioner/${appointment.doctorId}`,
              },
            },
          ]
        : undefined,
      period: {
        start: start?.toISOString(),
        end: end?.toISOString(),
      },
      reasonCode: appointment.reason
        ? [
            {
              text: appointment.reason,
            },
          ]
        : undefined,
      statusHistory: [
        {
          status,
          period: {
            start: appointment.createdAt?.toISOString(),
            end: appointment.updatedAt?.toISOString(),
          },
        },
      ],
    };
  }

  prescriptionToMedicationRequest(prescription: Prescription): any {
    const status = this.mapMedicationStatus(prescription.status);

    return {
      resourceType: 'MedicationRequest',
      id: prescription.id,
      status,
      intent: 'order',
      medicationCodeableConcept: {
        text: prescription.medicationName,
        coding: [
          {
            system: 'http://www.nlm.nih.gov/research/umls/rxnorm',
            code: prescription.medicationName,
            display: prescription.medicationName,
          },
        ],
      },
      subject: {
        reference: `Patient/${prescription.patientId}`,
      },
      requester: prescription.prescriberId
        ? {
            reference: `Practitioner/${prescription.prescriberId}`,
          }
        : undefined,
      authoredOn: prescription.createdAt?.toISOString(),
      dosageInstruction: [
        {
          text: prescription.instructions || `${prescription.dosage} ${prescription.frequency} via ${prescription.route}`,
          timing: {
            repeat: {
              frequency: 1,
              period: 1,
              periodUnit: 'd',
            },
          },
          route: {
            text: prescription.route,
          },
          doseAndRate: [
            {
              doseQuantity: {
                value: prescription.quantity,
              },
            },
          ],
        },
      ],
      dispenseRequest: {
        quantity: {
          value: prescription.quantity,
        },
        numberOfRepeatsAllowed: prescription.refills ?? 0,
        expectedSupplyDuration:
          prescription.startDate && prescription.endDate
            ? {
                value:
                  (prescription.endDate.getTime() - prescription.startDate.getTime()) /
                  (1000 * 60 * 60 * 24),
                unit: 'days',
              }
            : undefined,
      },
      note: prescription.pharmacyNotes
        ? [
            {
              text: prescription.pharmacyNotes,
            },
          ]
        : undefined,
      reasonCode: prescription.indication
        ? [
            {
              text: prescription.indication,
            },
          ]
        : undefined,
    };
  }

  // Removed: labOrderToDiagnosticReport - now using DiagnosticReportMapper

  private problemToCondition(problem: Problem): any {
    return {
      resourceType: 'Condition',
      id: problem.id,
      clinicalStatus: {
        coding: [
          {
            system: 'http://terminology.hl7.org/CodeSystem/condition-clinical',
            code: problem.status === 'resolved' ? 'resolved' : 'active',
          },
        ],
      },
      verificationStatus: {
        coding: [
          {
            system: 'http://terminology.hl7.org/CodeSystem/condition-ver-status',
            code: 'confirmed',
          },
        ],
      },
      category: [
        {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/condition-category',
              code: 'encounter-diagnosis',
              display: 'Encounter Diagnosis',
            },
          ],
        },
      ],
      code: problem.snomedConceptId || problem.code
        ? {
            coding: [
              {
                system: 'http://snomed.info/sct',
                code: problem.snomedConceptId || problem.code,
                display: problem.snomedTerm || problem.description,
              },
            ],
            text: problem.snomedTerm || problem.description,
          }
        : {
            text: problem.description,
          },
      subject: {
        reference: `Patient/${problem.patientId}`,
      },
      onsetDateTime: problem.onsetDate?.toISOString(),
      abatementDateTime: problem.resolvedDate?.toISOString(),
      note: problem.notes
        ? [
            {
              text: problem.notes,
            },
          ]
        : undefined,
      recordedDate: problem.createdAt?.toISOString(),
    };
  }

  // A-B003/MOAS-13: resource types whose controller actually implements a
  // DELETE endpoint (services/ehr-service/src/controllers/fhir.controller.ts)
  // — the CapabilityStatement must declare exactly the interactions that
  // exist, since a partner integrating against this server has no other way
  // to discover that e.g. MedicationRequest supports delete but Encounter
  // does not.
  private static readonly RESOURCES_SUPPORTING_DELETE = new Set([
    'Patient',
    'MedicationRequest',
    'Medication',
    'MedicationDispense',
    'AllergyIntolerance',
    'ServiceRequest',
    'DocumentReference',
  ]);

  // These reference/directory resources only have @Get search+read routes in
  // fhir.controller.ts (no @Post/@Put) — declaring create/update for them
  // previously told partners an interaction existed that would 404.
  private static readonly READ_ONLY_RESOURCES = new Set([
    'Location',
    'Organization',
    'Practitioner',
    'PractitionerRole',
    'CarePlan',
    'ImagingStudy',
  ]);

  private buildResourceCapability(resourceType: string) {
    const readOnly = FhirService.READ_ONLY_RESOURCES.has(resourceType);
    const interaction = readOnly
      ? [{ code: 'read' }, { code: 'search-type' }]
      : [{ code: 'read' }, { code: 'search-type' }, { code: 'create' }, { code: 'update' }];
    if (FhirService.RESOURCES_SUPPORTING_DELETE.has(resourceType)) {
      interaction.push({ code: 'delete' });
    }
    return {
      type: resourceType,
      interaction,
      versioning: 'no-version',
      readHistory: false,
      updateCreate: false,
    };
  }

  private extractId(reference?: string | null): string | undefined {
    if (!reference) {
      return undefined;
    }
    const parts = reference.split('/');
    return parts[parts.length - 1] || undefined;
  }

  /**
   * Helper method to build pagination links for FHIR bundles
   */
  private buildPaginationLinks(query: any, page: number, count: number, total: number) {
    const buildLink = (pageNum: number) => {
      const linkQuery = { ...query, _page: pageNum.toString(), _count: count.toString() };
      return `?${new URLSearchParams(linkQuery).toString()}`;
    };

    const links: any[] = [
      {
        relation: 'self',
        url: buildLink(page),
      },
      {
        relation: 'first',
        url: buildLink(1),
      },
    ];

    if (page > 1) {
      links.push({
        relation: 'previous',
        url: buildLink(page - 1),
      });
    }

    if (page * count < total) {
      links.push({
        relation: 'next',
        url: buildLink(page + 1),
      });
    }

    if (total > 0) {
      links.push({
        relation: 'last',
        url: buildLink(Math.ceil(total / count)),
      });
    }

    return links;
  }

  /**
   * Helper method to apply FHIR sorting to query builder
   */
  private applySorting(queryBuilder: any, query: any, sortMap: Record<string, string>, defaultSort: { field: string; direction: 'ASC' | 'DESC' }) {
    if (query._sort) {
      const sortParams = query._sort.split(',');
      for (const sortParam of sortParams) {
        const direction = sortParam.startsWith('-') ? 'DESC' : 'ASC';
        const field = sortParam.replace(/^-/, '');
        const dbField = sortMap[sortParam] || sortMap[field] || field;
        
        if (sortParam === sortParams[0]) {
          queryBuilder.orderBy(dbField, direction);
        } else {
          queryBuilder.addOrderBy(dbField, direction);
        }
      }
    } else {
      queryBuilder.orderBy(defaultSort.field, defaultSort.direction);
    }
  }

  private buildBundle(entries: BundleEntry[], type: 'searchset' | 'collection' = 'searchset') {
    return {
      resourceType: 'Bundle',
      id: `bundle-${Date.now()}`,
      type,
      total: entries.length,
      entry: entries,
    };
  }

  private mapEncounterStatus(status: string) {
    switch (status) {
      case 'completed':
        return 'finished';
      case 'in_progress':
      case 'in-progress':
        return 'in-progress';
      case 'cancelled':
        return 'cancelled';
      case 'no_show':
      case 'no-show':
        return 'cancelled';
      default:
        return 'planned';
    }
  }

  private mapMedicationStatus(status: string) {
    switch (status) {
      case 'active':
      case 'issued':
        return 'active';
      case 'completed':
        return 'completed';
      case 'stopped':
      case 'cancelled':
        return 'stopped';
      case 'draft':
        return 'draft';
      default:
        return 'active';
    }
  }

  // Removed: mapDiagnosticReportStatus - now using DiagnosticReportMapper

  // Removed: medicalRecordToDocumentReference - now using DocumentReferenceMapper

  // Legacy method - kept for backward compatibility but should use DocumentReferenceMapper
  private medicalRecordToDocumentReference(record: MedicalRecord) {
    const narrative =
      [record.chiefComplaint, record.historyOfPresentIllness, record.assessment, record.plan]
        .filter(Boolean)
        .join('\n\n') || 'Clinical note';

    return {
      resourceType: 'DocumentReference',
      id: record.id,
      status: 'current',
      type: {
        text: record.type,
      },
      subject: {
        reference: `Patient/${record.patientId}`,
      },
      author: record.providerId
        ? [
            {
              reference: `Practitioner/${record.providerId}`,
            },
          ]
        : undefined,
      date: record.recordDate?.toISOString(),
      description: record.chiefComplaint,
      content: record.attachments?.length
        ? record.attachments.map((attachment) => ({
            attachment: {
              title: attachment.filename,
              url: attachment.url,
              contentType: attachment.type || 'application/octet-stream',
            },
          }))
        : [
            {
              attachment: {
                contentType: 'text/plain',
                data: Buffer.from(narrative).toString('base64'),
              },
            },
          ],
    };
  }

  private allergyToFhir(allergy: Allergy): any {
    return {
      resourceType: 'AllergyIntolerance',
      id: allergy.id,
      clinicalStatus: {
        coding: [
          {
            system: 'http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical',
            code: 'active',
            display: 'Active',
          },
        ],
      },
      verificationStatus: {
        coding: [
          {
            system: 'http://terminology.hl7.org/CodeSystem/allergyintolerance-verification',
            code: 'confirmed',
          },
        ],
      },
      type: 'allergy',
      category: ['medication'],
      code: allergy.allergenSnomedCode
        ? {
            coding: [
              {
                system: 'http://snomed.info/sct',
                code: allergy.allergenSnomedCode,
                display: allergy.allergenSnomedTerm || allergy.allergen,
              },
            ],
            text: allergy.allergenSnomedTerm || allergy.allergen,
          }
        : {
            text: allergy.allergen,
          },
      patient: {
        reference: `Patient/${allergy.patientId}`,
      },
      recordedDate: allergy.recordedAt?.toISOString(),
      recorder: allergy.recordedBy
        ? {
            reference: `Practitioner/${allergy.recordedBy}`,
          }
        : undefined,
      reaction:
        allergy.reaction || allergy.severity
          ? [
              {
                description: allergy.reactionSnomedTerm || allergy.reaction || undefined,
                manifestation: allergy.reactionSnomedCode
                  ? [
                      {
                        coding: [
                          {
                            system: 'http://snomed.info/sct',
                            code: allergy.reactionSnomedCode,
                            display: allergy.reactionSnomedTerm || allergy.reaction,
                          },
                        ],
                        text: allergy.reactionSnomedTerm || allergy.reaction || undefined,
                      },
                    ]
                  : undefined,
                severity: allergy.severity,
              },
            ]
          : undefined,
    };
  }

  // Removed: labOrderToServiceRequest - now using ServiceRequestMapper

  // Legacy method - kept for backward compatibility but should use ServiceRequestMapper
  private labOrderToServiceRequest(order: LabOrder): any {
    const tests = order.tests ?? [];
    const primaryTest = tests[0];

    const categoryCoding = {
      system: 'http://terminology.hl7.org/CodeSystem/service-category',
      code: 'laboratory',
      display: 'Laboratory',
    };

    const code = primaryTest
      ? {
          text: primaryTest.testName,
          coding: primaryTest.testCode
            ? [
                {
                  system: 'http://loinc.org',
                  code: primaryTest.testCode,
                  display: primaryTest.testName,
                },
              ]
            : undefined,
        }
      : undefined;

    const specimen =
      tests.length > 0
        ? tests
            .filter((test) => !!test.specimenType)
            .map((test) => ({
              display: test.specimenType,
            }))
        : undefined;

    const additionalNotes: Array<{ text: string }> = [];
    if (order.specialInstructions) {
      additionalNotes.push({ text: order.specialInstructions });
    }
    if (order.clinicalInfo) {
      additionalNotes.push({ text: order.clinicalInfo });
    }

    return {
      resourceType: 'ServiceRequest',
      id: order.id,
      status: this.mapServiceRequestStatus(order.status),
      intent: 'order',
      category: [
        {
          coding: [categoryCoding],
        },
      ],
      priority: this.mapPriorityToFhir(order.priority),
      code,
      subject: {
        reference: `Patient/${order.patientId}`,
      },
      requester: order.orderingProviderId
        ? {
            reference: `Practitioner/${order.orderingProviderId}`,
          }
        : undefined,
      reasonCode: order.clinicalInfo
        ? [
            {
              text: order.clinicalInfo,
            },
          ]
        : undefined,
      occurrenceDateTime: order.scheduledDateTime
        ? order.scheduledDateTime.toISOString()
        : undefined,
      authoredOn: order.createdAt ? order.createdAt.toISOString() : undefined,
      specimen,
      note: additionalNotes.length ? additionalNotes : undefined,
      supportingInfo:
        tests.length > 1
          ? tests.slice(1).map((test) => ({
              display: test.testName,
            }))
          : undefined,
    };
  }

  private mapServiceRequestStatus(status: LabOrderStatus): string {
    switch (status) {
      case LabOrderStatus.AWAITING_PAYMENT:
        return 'draft';
      case LabOrderStatus.ORDERED:
        return 'active';
      case LabOrderStatus.IN_PROGRESS:
      case LabOrderStatus.COLLECTED:
        return 'in-progress';
      case LabOrderStatus.COMPLETED:
        return 'completed';
      case LabOrderStatus.CANCELLED:
        return 'revoked';
      default:
        return 'unknown';
    }
  }

  private mapPriorityToFhir(priority: Priority | null | undefined): string | undefined {
    switch (priority) {
      case Priority.URGENT:
        return 'urgent';
      case Priority.STAT:
        return 'stat';
      case Priority.ROUTINE:
        return 'routine';
      default:
        return undefined;
    }
  }

  // ========== Immunization Resource ==========

  async searchImmunizations(query: any, tenantDb: DataSource, tenantId: string) {
    const immunizationRepository = tenantDb.getRepository(Immunization);
    let queryBuilder = immunizationRepository.createQueryBuilder('immunization');

    if (query.patient) {
      const patientId = this.fhirValidator?.extractIdFromReference(query.patient) || this.extractId(query.patient);
      if (patientId) {
        queryBuilder.andWhere('immunization.patient_id = :patientId', { patientId });
      }
    }

    if (query.status) {
      // Map FHIR status to completionStatus
      const statusMap: Record<string, string> = {
        'completed': 'completed',
        'entered-in-error': 'entered-in-error',
        'not-done': 'not-done',
      };
      const mappedStatus = statusMap[query.status] || 'completed';
      queryBuilder.andWhere('immunization.completion_status = :status', { status: mappedStatus });
    }

    if (query.date) {
      // Support date ranges: date=le2020-01-01, date=ge2020-01-01, date=2020-01-01
      if (query.date.startsWith('le')) {
        const date = query.date.substring(2);
        queryBuilder.andWhere('immunization.administration_date <= :date', { date });
      } else if (query.date.startsWith('ge')) {
        const date = query.date.substring(2);
        queryBuilder.andWhere('immunization.administration_date >= :date', { date });
      } else {
        queryBuilder.andWhere('DATE(immunization.administration_date) = :date', { date: query.date });
      }
    }

    if (query['vaccine-code']) {
      // Search by vaccine code (CVX) or name
      const vaccineValue = this.extractId(query['vaccine-code']) || query['vaccine-code'];
      queryBuilder.andWhere(
        '(immunization.vaccine_code = :vaccineCode OR immunization.vaccine_name ILIKE :vaccineName)',
        { vaccineCode: vaccineValue, vaccineName: `%${vaccineValue}%` }
      );
    }

    // Pagination
    const page = parseInt(query._page) || 1;
    const count = Math.min(parseInt(query._count) || 10, 100);
    const offset = (page - 1) * count;

    queryBuilder.orderBy('immunization.administration_date', 'DESC').skip(offset).take(count);
    const [immunizations, total] = await queryBuilder.getManyAndCount();

    const entries = immunizations.map((immunization) => ({
      resource: ImmunizationMapper.toFhir(immunization, tenantId),
      search: { mode: 'match' as const },
    }));

    return {
      resourceType: 'Bundle',
      id: `search-immunizations-${Date.now()}`,
      type: 'searchset',
      total,
      link: [
        {
          relation: 'self',
          url: `Immunization?${new URLSearchParams(query).toString()}`,
        },
      ],
      entry: entries,
    };
  }

  async getImmunization(id: string, tenantDb: DataSource, tenantId: string) {
    const immunizationRepository = tenantDb.getRepository(Immunization);
    const immunization = await immunizationRepository.findOne({ where: { id } });

    if (!immunization) {
      throw new NotFoundException(`Immunization with ID ${id} not found`);
    }

    return ImmunizationMapper.toFhir(immunization, tenantId);
  }

  async createImmunization(fhirImmunization: any, tenantDb: DataSource, tenantId: string) {
    if (fhirImmunization.resourceType !== 'Immunization') {
      throw new BadRequestException('Resource must be of type Immunization');
    }

    const immunizationData = ImmunizationMapper.fromFhir(fhirImmunization, tenantId);
    
    const patientId = this.fhirValidator?.extractIdFromReference(fhirImmunization.patient?.reference) ||
                      this.extractId(fhirImmunization.patient?.reference) ||
                      fhirImmunization.patient?.reference?.split('/')[1];
    
    if (!patientId) {
      throw new BadRequestException('Patient reference is required');
    }

    const immunizationRepository = tenantDb.getRepository(Immunization);
    const immunization = immunizationRepository.create({
      ...immunizationData,
      patientId,
    } as any);

    const saved = await immunizationRepository.save(immunization);
    // TypeORM save() can return array, but we passed single entity, so ensure single
    const savedImmunization = Array.isArray(saved) ? saved[0] : saved;
    return ImmunizationMapper.toFhir(savedImmunization, tenantId);
  }

  async updateImmunization(id: string, fhirImmunization: any, tenantDb: DataSource, tenantId: string) {
    if (fhirImmunization.resourceType !== 'Immunization') {
      throw new BadRequestException('Resource must be of type Immunization');
    }

    const immunizationRepository = tenantDb.getRepository(Immunization);
    const existing = await immunizationRepository.findOne({ where: { id } });

    if (!existing) {
      throw new NotFoundException(`Immunization with ID ${id} not found`);
    }

    const updates = ImmunizationMapper.fromFhir(fhirImmunization, tenantId);
    await immunizationRepository.update(id, updates);
    
    const saved = await immunizationRepository
      .createQueryBuilder('immunization')
      .where('immunization.id = :id', { id })
      .getOne();

    if (!saved) {
      throw new NotFoundException(`Immunization with ID ${id} not found after update`);
    }

    return ImmunizationMapper.toFhir(saved, tenantId);
  }

  // ========== Procedure Resource ==========

  async searchProcedures(query: any, tenantDb: DataSource, tenantId: string) {
    const surgicalCaseRepository = tenantDb.getRepository(SurgicalCase);
    let queryBuilder = surgicalCaseRepository.createQueryBuilder('surgicalCase');

    if (query.patient) {
      const patientId = this.fhirValidator?.extractIdFromReference(query.patient) || this.extractId(query.patient);
      if (patientId) {
        queryBuilder.andWhere('surgicalCase.patient_id = :patientId', { patientId });
      }
    }

    if (query.status) {
      // Map FHIR status to SurgicalCase status
      const statusMap: Record<string, string> = {
        'preparation': 'scheduled',
        'in-progress': 'in-progress',
        'completed': 'completed',
        'not-done': 'cancelled',
        'on-hold': 'on-hold',
      };
      const mappedStatus = statusMap[query.status] || 'scheduled';
      queryBuilder.andWhere('surgicalCase.status = :status', { status: mappedStatus });
    }

    if (query.date) {
      // Support date ranges: date=le2020-01-01, date=ge2020-01-01, date=2020-01-01
      if (query.date.startsWith('le')) {
        const date = query.date.substring(2);
        queryBuilder.andWhere('surgicalCase.scheduled_date <= :date OR surgicalCase.actual_start_time <= :date', { date });
      } else if (query.date.startsWith('ge')) {
        const date = query.date.substring(2);
        queryBuilder.andWhere('surgicalCase.scheduled_date >= :date OR surgicalCase.actual_start_time >= :date', { date });
      } else {
        queryBuilder.andWhere('DATE(surgicalCase.scheduled_date) = :date OR DATE(surgicalCase.actual_start_time) = :date', { date: query.date });
      }
    }

    if (query.code) {
      // Search by CPT or SNOMED code
      const codeValue = this.extractId(query.code) || query.code;
      queryBuilder.andWhere(
        '(surgicalCase.procedure_code_cpt = :code OR surgicalCase.procedure_code_snomed = :code)',
        { code: codeValue }
      );
    }

    // Pagination
    const page = parseInt(query._page) || 1;
    const count = Math.min(parseInt(query._count) || 10, 100);
    const offset = (page - 1) * count;

    queryBuilder.orderBy('surgicalCase.scheduled_date', 'DESC').skip(offset).take(count);
    const [surgicalCases, total] = await queryBuilder.getManyAndCount();

    const entries = surgicalCases.map((surgicalCase) => ({
      resource: ProcedureMapper.toFhir(surgicalCase, tenantId),
      search: { mode: 'match' as const },
    }));

    return {
      resourceType: 'Bundle',
      id: `search-procedures-${Date.now()}`,
      type: 'searchset',
      total,
      link: [
        {
          relation: 'self',
          url: `Procedure?${new URLSearchParams(query).toString()}`,
        },
      ],
      entry: entries,
    };
  }

  async getProcedure(id: string, tenantDb: DataSource, tenantId: string) {
    const surgicalCaseRepository = tenantDb.getRepository(SurgicalCase);
    const surgicalCase = await surgicalCaseRepository.findOne({ where: { id } });

    if (!surgicalCase) {
      throw new NotFoundException(`Procedure with ID ${id} not found`);
    }

    return ProcedureMapper.toFhir(surgicalCase, tenantId);
  }

  async createProcedure(fhirProcedure: any, tenantDb: DataSource, tenantId: string) {
    if (fhirProcedure.resourceType !== 'Procedure') {
      throw new BadRequestException('Resource must be of type Procedure');
    }

    const procedureData = ProcedureMapper.fromFhir(fhirProcedure, tenantId);
    
    const patientId = this.fhirValidator?.extractIdFromReference(fhirProcedure.subject?.reference) ||
                      this.extractId(fhirProcedure.subject?.reference) ||
                      fhirProcedure.subject?.reference?.split('/')[1];
    
    if (!patientId) {
      throw new BadRequestException('Patient reference is required');
    }

    const surgicalCaseRepository = tenantDb.getRepository(SurgicalCase);
    const surgicalCase = surgicalCaseRepository.create({
      ...procedureData,
      patientId,
    } as any);

    const saved = await surgicalCaseRepository.save(surgicalCase);
    // TypeORM save() can return array, but we passed single entity, so ensure single
    const savedSurgicalCase = Array.isArray(saved) ? saved[0] : saved;
    return ProcedureMapper.toFhir(savedSurgicalCase, tenantId);
  }

  async updateProcedure(id: string, fhirProcedure: any, tenantDb: DataSource, tenantId: string) {
    if (fhirProcedure.resourceType !== 'Procedure') {
      throw new BadRequestException('Resource must be of type Procedure');
    }

    const surgicalCaseRepository = tenantDb.getRepository(SurgicalCase);
    const existing = await surgicalCaseRepository.findOne({ where: { id } });

    if (!existing) {
      throw new NotFoundException(`Procedure with ID ${id} not found`);
    }

    const updates = ProcedureMapper.fromFhir(fhirProcedure, tenantId);
    await surgicalCaseRepository.update(id, updates);
    
    const saved = await surgicalCaseRepository
      .createQueryBuilder('surgicalCase')
      .where('surgicalCase.id = :id', { id })
      .getOne();

    if (!saved) {
      throw new NotFoundException(`Procedure with ID ${id} not found after update`);
    }

    return ProcedureMapper.toFhir(saved, tenantId);
  }

  private procedureToFhir(proc: any, record: MedicalRecord): any {
    return {
      resourceType: 'Procedure',
      id: `${record.id}-${proc.code || 'proc'}`,
      status: 'completed',
      code: {
        text: proc.description || proc.code || 'Procedure',
        coding: proc.code ? [
          {
            system: 'http://snomed.info/sct',
            code: proc.code,
            display: proc.description,
          },
        ] : undefined,
      },
      subject: {
        reference: `Patient/${record.patientId}`,
      },
      performedDateTime: proc.date ? new Date(proc.date).toISOString() : record.recordDate?.toISOString(),
      performer: proc.provider ? [
        {
          actor: {
            display: proc.provider,
          },
        },
      ] : record.providerId ? [
        {
          actor: {
            reference: `Practitioner/${record.providerId}`,
          },
        },
      ] : undefined,
    };
  }

  // ========== Location Resource ==========

  // A-B003/MOAS-15: this used to return a hardcoded "Umoya Clinic" object
  // for every tenant regardless of which clinic was actually asking. There
  // is genuinely no per-clinic-building `locations` table in this system —
  // a tenant is one clinic — so the real, non-fabricated source of truth is
  // the tenant's own registration record (name/address/contact) in the
  // master `tenants` table, which we now read via TenantService instead.
  private async buildLocationFromTenant(id: string, tenantId: string) {
    const meta = this.tenantService ? await this.tenantService.getTenantMetadata(tenantId) : null;
    return {
      resourceType: 'Location',
      id,
      status: 'active',
      name: meta?.clinicName || 'Unknown Clinic',
      description: 'Primary clinic location',
      type: [
        {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/v3-RoleCode',
              code: 'HOSP',
              display: 'Hospital',
            },
          ],
        },
      ],
      address: meta
        ? {
            use: 'work',
            line: meta.address ? [meta.address] : undefined,
            city: meta.city || undefined,
            country: meta.country || undefined,
          }
        : { use: 'work' },
      telecom: meta?.contactPhone || meta?.contactEmail
        ? [
            ...(meta.contactPhone ? [{ system: 'phone', value: meta.contactPhone }] : []),
            ...(meta.contactEmail ? [{ system: 'email', value: meta.contactEmail }] : []),
          ]
        : undefined,
    };
  }

  async searchLocations(query: any, tenantDb: DataSource, tenantId: string) {
    const location = await this.buildLocationFromTenant('clinic', tenantId);
    return this.buildBundle([
      {
        resource: location,
        search: { mode: 'match' as const }
      }
    ]);
  }

  async getLocation(id: string, tenantDb: DataSource, tenantId: string) {
    return this.buildLocationFromTenant(id, tenantId);
  }

  // ========== Organization Resource ==========

  private async buildOrganizationFromTenant(id: string, tenantId: string) {
    const meta = this.tenantService ? await this.tenantService.getTenantMetadata(tenantId) : null;
    return {
      resourceType: 'Organization',
      id,
      active: true,
      name: meta?.clinicName || 'Unknown Organization',
      type: [
        {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/organization-type',
              code: 'prov',
              display: 'Healthcare Provider',
            },
          ],
        },
      ],
      telecom: meta?.contactPhone || meta?.contactEmail
        ? [
            ...(meta.contactPhone ? [{ system: 'phone', value: meta.contactPhone }] : []),
            ...(meta.contactEmail ? [{ system: 'email', value: meta.contactEmail }] : []),
          ]
        : undefined,
      address: meta?.address || meta?.city || meta?.country
        ? [{ line: meta.address ? [meta.address] : undefined, city: meta.city || undefined, country: meta.country || undefined }]
        : undefined,
    };
  }

  async searchOrganizations(query: any, tenantDb: DataSource, tenantId: string) {
    const organization = await this.buildOrganizationFromTenant('umoya', tenantId);
    return this.buildBundle([
      {
        resource: organization,
        search: { mode: 'match' as const }
      }
    ]);
  }

  async getOrganization(id: string, tenantDb: DataSource, tenantId: string) {
    return this.buildOrganizationFromTenant(id, tenantId);
  }

  // ========== Practitioner Resource ==========

  async searchPractitioners(query: any, tenantDb: DataSource) {
    const userRepository = tenantDb.getRepository(User);
    
    let queryBuilder = userRepository.createQueryBuilder('user')
      .where('user.isActive = :isActive', { isActive: true });

    if (query.name) {
      queryBuilder.andWhere(
        '(user.firstName ILIKE :name OR user.lastName ILIKE :name)',
        { name: `%${query.name}%` }
      );
    }

    if (query.identifier) {
      queryBuilder.andWhere(
        '(user.licenseNumber = :identifier OR user.email = :identifier)',
        { identifier: query.identifier }
      );
    }

    const users = await queryBuilder.getMany();

    return this.buildBundle(
      users.map(user => ({
        resource: this.userToPractitioner(user),
        search: { mode: 'match' as const }
      }))
    );
  }

  async getPractitioner(id: string, tenantDb: DataSource) {
    const userRepository = tenantDb.getRepository(User);
    const user = await userRepository.findOne({ where: { id } });
    
    if (!user) {
      throw new Error('Practitioner not found');
    }

    return this.userToPractitioner(user);
  }

  private userToPractitioner(user: User): any {
    return {
      resourceType: 'Practitioner',
      id: user.id,
      active: user.isActive,
      name: [
        {
          use: 'official',
          family: user.lastName,
          given: [user.firstName],
        },
      ],
      telecom: [
        ...(user.email ? [{
          system: 'email',
          value: user.email,
        }] : []),
        ...(user.phone ? [{
          system: 'phone',
          value: user.phone,
        }] : []),
      ],
      identifier: user.licenseNumber ? [
        {
          system: 'http://umoya.health/fhir/license',
          value: user.licenseNumber,
        },
      ] : undefined,
      qualification: user.specialization ? [
        {
          code: {
            text: user.specialization,
          },
        },
      ] : undefined,
    };
  }

  // ========== PractitionerRole Resource ==========

  async searchPractitionerRoles(query: any, tenantDb: DataSource) {
    const userRepository = tenantDb.getRepository(User);
    
    let queryBuilder = userRepository.createQueryBuilder('user')
      .where('user.isActive = :isActive', { isActive: true });

    if (query.practitioner) {
      const practitionerId = this.extractId(query.practitioner);
      if (practitionerId) {
        queryBuilder.andWhere('user.id = :practitionerId', { practitionerId });
      }
    }

    const users = await queryBuilder.getMany();

    return this.buildBundle(
      users.map(user => ({
        resource: this.userToPractitionerRole(user),
        search: { mode: 'match' as const }
      }))
    );
  }

  async getPractitionerRole(id: string, tenantDb: DataSource) {
    const userRepository = tenantDb.getRepository(User);
    const user = await userRepository.findOne({ where: { id } });
    
    if (!user) {
      throw new Error('PractitionerRole not found');
    }

    return this.userToPractitionerRole(user);
  }

  private userToPractitionerRole(user: User): any {
    const roleCode = this.mapUserRoleToFhir(user.role);

    return {
      resourceType: 'PractitionerRole',
      id: `${user.id}-role`,
      active: user.isActive,
      practitioner: {
        reference: `Practitioner/${user.id}`,
      },
      organization: {
        reference: 'Organization/umoya',
      },
      code: roleCode ? [
        {
          coding: [roleCode],
        },
      ] : undefined,
      specialty: user.specialization ? [
        {
          coding: [
            {
              text: user.specialization,
            },
          ],
        },
      ] : undefined,
    };
  }

  private mapUserRoleToFhir(role: string): any {
    const roleMap: Record<string, any> = {
      doctor: {
        system: 'http://terminology.hl7.org/CodeSystem/practitioner-role',
        code: 'doctor',
        display: 'Doctor',
      },
      nurse: {
        system: 'http://terminology.hl7.org/CodeSystem/practitioner-role',
        code: 'nurse',
        display: 'Nurse',
      },
      pharmacist: {
        system: 'http://terminology.hl7.org/CodeSystem/practitioner-role',
        code: 'pharmacist',
        display: 'Pharmacist',
      },
      lab_tech: {
        system: 'http://terminology.hl7.org/CodeSystem/practitioner-role',
        code: 'lab',
        display: 'Laboratory Technician',
      },
      radiologist: {
        system: 'http://terminology.hl7.org/CodeSystem/practitioner-role',
        code: 'radiologist',
        display: 'Radiologist',
      },
    };

    return roleMap[role];
  }

  // ========== CarePlan Resource ==========

  // ========== ImagingStudy Resource (A-B003/MOAS-14) ==========
  // Read-only: backed by the real dicom_studies table, no fabricated create
  // path (see ImagingStudyMapper's docstring for why).

  async searchImagingStudies(query: any, tenantDb: DataSource, tenantId: string) {
    const dicomStudyRepository = tenantDb.getRepository(DicomStudy);
    const queryBuilder = dicomStudyRepository.createQueryBuilder('study');

    if (query.patient) {
      queryBuilder.andWhere('study.patientId = :patientId', { patientId: this.extractId(query.patient) || query.patient });
    }
    if (query.modality) {
      queryBuilder.andWhere('study.modality = :modality', { modality: query.modality });
    }

    const studies = await queryBuilder.orderBy('study.uploadedAt', 'DESC').getMany();
    const entries = studies.map((study) => ({
      resource: ImagingStudyMapper.toFhir(study, tenantId),
      search: { mode: 'match' as const },
    }));

    return this.buildBundle(entries);
  }

  async getImagingStudy(id: string, tenantDb: DataSource, tenantId: string) {
    const dicomStudyRepository = tenantDb.getRepository(DicomStudy);
    const study = await dicomStudyRepository.findOne({ where: { id } });

    if (!study) {
      throw new NotFoundException(OperationOutcomeUtil.notFound('ImagingStudy', id));
    }

    return ImagingStudyMapper.toFhir(study, tenantId);
  }

  async searchCarePlans(query: any, tenantDb: DataSource) {
    // Care plans can be derived from various sources
    // For now, return empty bundle - can be extended with diabetes care plans, oncology care plans, etc.
    return this.buildBundle([]);
  }

  async getCarePlan(id: string, tenantDb: DataSource) {
    // Placeholder - can be extended to fetch from diabetes_registry, oncology_cases, etc.
    throw new Error('CarePlan not found');
  }

  // ========== Medication Resource ==========

  async searchMedications(query: any, tenantDb: DataSource, tenantId: string) {
    const drugRepository = tenantDb.getRepository(Drug);
    const queryBuilder = drugRepository.createQueryBuilder('drug');

    // Search by code (RxNorm, SNOMED, ATC, NDC)
    if (query.code) {
      queryBuilder.andWhere(
        '(drug.rxnormCode = :code OR drug.snomedCode = :code OR drug.atcCode = :code OR drug.ndcCode = :code)',
        { code: query.code }
      );
    }

    // Search by status
    if (query.status) {
      queryBuilder.andWhere('drug.status = :status', { status: query.status });
    } else {
      // Default to active medications
      queryBuilder.andWhere('(drug.status = :status OR drug.isActive = :isActive)', {
        status: 'active',
        isActive: true,
      });
    }

    // Search by form (dosage form)
    if (query.form) {
      queryBuilder.andWhere('drug.dosageForms @> ARRAY[:form]', { form: query.form });
    }

    // Search by ingredient (active ingredient)
    if (query.ingredient) {
      queryBuilder.andWhere('drug.activeIngredients @> ARRAY[:ingredient]', {
        ingredient: query.ingredient,
      });
    }

    // Search by name (generic name or RxNorm name)
    if (query.name) {
      queryBuilder.andWhere(
        '(LOWER(drug.genericName) LIKE LOWER(:name) OR LOWER(drug.rxnormName) LIKE LOWER(:name))',
        { name: `%${query.name}%` }
      );
    }

    // Limit results
    const limit = query._count ? parseInt(query._count) : 50;
    queryBuilder.limit(Math.min(limit, 100));

    const drugs = await queryBuilder.getMany();

    return this.buildBundle(
      drugs.map(drug => ({
        resource: MedicationMapper.toFhir(drug, tenantId),
        search: { mode: 'match' as const },
      }))
    );
  }

  async getMedication(id: string, tenantDb: DataSource, tenantId: string) {
    const drugRepository = tenantDb.getRepository(Drug);
    const drug = await drugRepository.findOne({ where: { id } });

    if (!drug) {
      throw new NotFoundException(`Medication with ID ${id} not found`);
    }

    return MedicationMapper.toFhir(drug, tenantId);
  }

  async createMedication(fhirMedication: any, tenantDb: DataSource, tenantId: string) {
    // Validate FHIR resource
    if (this.fhirValidator) {
      await this.fhirValidator.validateResource(fhirMedication, 'Medication');
    }

    // Map to entity
    const drugRepository = tenantDb.getRepository(Drug);
    const drugData = MedicationMapper.fromFhir(fhirMedication);

    // Check if drug with same RxNorm code already exists
    if (drugData.rxnormCode) {
      const existing = await drugRepository.findOne({
        where: { rxnormCode: drugData.rxnormCode },
      });
      if (existing) {
        throw new BadRequestException(
          `Medication with RxNorm code ${drugData.rxnormCode} already exists`
        );
      }
    }

    // Create and save
    const drug = drugRepository.create(drugData);
    const savedDrug = await drugRepository.save(drug);

    return MedicationMapper.toFhir(savedDrug, tenantId);
  }

  /**
   * Process FHIR Batch operation
   * Processes entries independently - continues on errors
   */
  async processBatch(bundle: any, tenantDb: DataSource, tenantId: string, accessor: Accessor): Promise<any> {
    if (bundle.resourceType !== 'Bundle' || bundle.type !== 'batch') {
      throw new BadRequestException(
        OperationOutcomeUtil.badRequest('Bundle must be of type "batch"')
      );
    }

    const entries = bundle.entry || [];
    const results: any[] = [];

    for (const entry of entries) {
      try {
        const result = await this.processBundleEntry(entry, tenantDb, tenantId, accessor);
        results.push({
          response: {
            status: result.status || '200',
            location: result.location,
            ...(result.resource && { resource: result.resource }),
          },
        });
      } catch (error: any) {
        // In batch, continue processing even on errors
        results.push({
          response: {
            status: error.status || '400',
            outcome: OperationOutcomeUtil.error(
              error.message || 'Processing failed',
              IssueType.EXCEPTION
            ),
          },
        });
      }
    }

    return {
      resourceType: 'Bundle',
      id: `batch-response-${Date.now()}`,
      type: 'batch-response',
      entry: results,
    };
  }

  /**
   * Process FHIR Transaction operation
   * Processes entries atomically - rolls back on any error
   */
  async processTransaction(bundle: any, tenantDb: DataSource, tenantId: string, accessor: Accessor): Promise<any> {
    if (bundle.resourceType !== 'Bundle' || bundle.type !== 'transaction') {
      throw new BadRequestException(
        OperationOutcomeUtil.badRequest('Bundle must be of type "transaction"')
      );
    }

    const entries = bundle.entry || [];
    const results: any[] = [];
    const queryRunner = tenantDb.createQueryRunner();
    
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      for (const entry of entries) {
        const result = await this.processBundleEntry(entry, tenantDb, tenantId, accessor, queryRunner);
        results.push({
          response: {
            status: result.status || '200',
            location: result.location,
            ...(result.resource && { resource: result.resource }),
          },
        });
      }

      await queryRunner.commitTransaction();

      return {
        resourceType: 'Bundle',
        id: `transaction-response-${Date.now()}`,
        type: 'transaction-response',
        entry: results,
      };
    } catch (error: any) {
      await queryRunner.rollbackTransaction();
      throw new BadRequestException(
        OperationOutcomeUtil.error(
          `Transaction failed: ${error.message}`,
          IssueType.EXCEPTION
        )
      );
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * Process a single bundle entry
   */
  private async processBundleEntry(
    entry: any,
    tenantDb: DataSource,
    tenantId: string,
    accessor: Accessor,
    queryRunner?: any
  ): Promise<{ status: string; location?: string; resource?: any }> {
    const request = entry.request;
    if (!request) {
      throw new BadRequestException(OperationOutcomeUtil.badRequest('Entry must have a request'));
    }

    const method = request.method;
    const url = request.url;
    const resource = entry.resource;

    // Parse URL to determine resource type and ID
    const urlParts = url.split('/');
    const resourceType = urlParts[0];
    const resourceId = urlParts.length > 1 ? urlParts[1] : null;

    switch (method.toUpperCase()) {
      case 'GET':
        return await this.handleGetRequest(resourceType, resourceId, tenantDb, tenantId, accessor);
      
      case 'PUT':
        if (!resource || !resourceId) {
          throw new BadRequestException(OperationOutcomeUtil.badRequest('PUT requires resource and ID'));
        }
        // R2 gap-close: overwriting ANY patient-linked record needs a
        // relationship (uniform owner check; directories pass through).
        await this.assertResourceAccess(tenantDb, accessor, resourceType, resourceId, 'chart-write');
        return await this.handlePutRequest(resourceType, resourceId, resource, tenantDb, tenantId);

      case 'POST': {
        if (!resource) {
          throw new BadRequestException(OperationOutcomeUtil.badRequest('POST requires a resource'));
        }
        // R2 gap-close: creating a record under another patient's chart
        // needs a relationship; subject-less bodies (catalog/definitional)
        // and brand-new Patient registrations pass through.
        const ref = resource?.subject?.reference || resource?.patient?.reference;
        if (typeof ref === 'string' && ref.startsWith('Patient/')) {
          await this.assertResourceAccess(tenantDb, accessor, 'Patient', ref.slice('Patient/'.length), 'chart-write');
        }
        return await this.handlePostRequest(resourceType, resource, tenantDb, tenantId);
      }

      case 'DELETE':
        if (!resourceId) {
          throw new BadRequestException(OperationOutcomeUtil.badRequest('DELETE requires an ID'));
        }
        // R2 gap-close: deleting ANY patient-linked record needs a
        // relationship (uniform owner check; directories pass through).
        await this.assertResourceAccess(tenantDb, accessor, resourceType, resourceId, 'chart-write');
        return await this.handleDeleteRequest(resourceType, resourceId, tenantDb);
      
      default:
        throw new BadRequestException(
          OperationOutcomeUtil.notSupported(`Method ${method}`)
        );
    }
  }

  private async handleGetRequest(
    resourceType: string,
    resourceId: string | null,
    tenantDb: DataSource,
    tenantId: string,
    accessor: Accessor
  ): Promise<{ status: string; location?: string; resource?: any }> {
    // Handle search requests (no ID)
    if (!resourceId) {
      const searchMethods: Record<string, (query: any, db: DataSource, tid: string) => Promise<any>> = {
        Patient: (q, db, tid) => this.searchPatients(q, db, tid, accessor),
        Observation: (q, db, tid) => this.searchObservations(q, db, tid),
        Encounter: (q, db, tid) => this.searchEncounters(q, db, tid),
        Condition: (q, db, tid) => this.searchConditions(q, db, tid),
        AllergyIntolerance: (q, db, tid) => this.searchAllergyIntolerances(q, db, tid),
      };

      const searchMethod = searchMethods[resourceType];
      if (!searchMethod) {
        throw new BadRequestException(
          OperationOutcomeUtil.notSupported(`Search for ${resourceType}`)
        );
      }

      const result = await searchMethod({}, tenantDb, tenantId);
      // R2 gap-close: batch searches funnel through the same owner filter.
      const filtered = await this.filterBundleResult(tenantDb, accessor, resourceType, result);
      return { status: '200', resource: filtered };
    }

    // R2 gap-close: uniform pre-check for EVERY resource type — owner
    // resolved via the single map, layer enforced, directories pass through.
    await this.assertResourceAccess(tenantDb, accessor, resourceType, resourceId, 'chart-read');
    // Handle get by ID
    const getMethods: Record<string, (id: string, db: DataSource, tid: string) => Promise<any>> = {
      Patient: (id, db, tid) => this.getPatient(id, db, tid, accessor),
      Observation: (id, db, tid) => this.getObservation(id, db, tid),
      Encounter: (id, db, tid) => this.getEncounter(id, db, tid),
      Condition: (id, db, tid) => this.getCondition(id, db, tid),
      AllergyIntolerance: (id, db, tid) => this.getAllergyIntolerance(id, db, tid),
      Medication: (id, db, tid) => this.getMedication(id, db, tid),
      MedicationRequest: (id, db, tid) => this.getMedicationRequest(id, db, tid),
      MedicationDispense: (id, db, tid) => this.getMedicationDispense(id, db, tid),
      DiagnosticReport: (id, db, tid) => this.getDiagnosticReport(id, db, tid),
      Procedure: (id, db, tid) => this.getProcedure(id, db, tid),
      Immunization: (id, db, tid) => this.getImmunization(id, db, tid),
    };

    const getMethod = getMethods[resourceType];
    if (!getMethod) {
      throw new BadRequestException(
        OperationOutcomeUtil.notSupported(`GET for ${resourceType}`)
      );
    }

    const resource = await getMethod(resourceId, tenantDb, tenantId);
    return { status: '200', location: `${resourceType}/${resourceId}`, resource };
  }

  // R2 gap-close: filter a search Bundle to entries the caller may see.
  private async filterBundleResult(db: any, accessor: Accessor, resourceType: string, bundle: any): Promise<any> {
    const entries: any[] = bundle?.entry ?? [];
    if (entries.length === 0) return bundle;
    const ids = entries.map((e) => e?.resource?.id).filter((id) => typeof id === 'string');
    const allowed = await this.filterResourcesByAccess(db, accessor, resourceType, ids);
    const kept = entries.filter((e) => allowed.includes(e?.resource?.id));
    return { ...bundle, entry: kept, total: kept.length };
  }

  private async handlePostRequest(
    resourceType: string,
    resource: any,
    tenantDb: DataSource,
    tenantId: string
  ): Promise<{ status: string; location?: string; resource?: any }> {
    const createMethods: Record<string, (resource: any, db: DataSource, tid: string) => Promise<any>> = {
      Patient: (r, db, tid) => this.createPatient(r, db, tid),
      Observation: (r, db, tid) => this.createObservation(r, db, tid),
      Encounter: (r, db, tid) => this.createEncounter(r, db, tid),
      Condition: (r, db, tid) => this.createCondition(r, db, tid),
      AllergyIntolerance: (r, db, tid) => this.createAllergyIntolerance(r, db, tid),
      Medication: (r, db, tid) => this.createMedication(r, db, tid),
      MedicationRequest: (r, db, tid) => this.createMedicationRequest(r, db, tid),
      MedicationDispense: (r, db, tid) => this.createMedicationDispense(r, db, tid),
      DiagnosticReport: (r, db, tid) => this.createDiagnosticReport(r, db, tid),
      Procedure: (r, db, tid) => this.createProcedure(r, db, tid),
      Immunization: (r, db, tid) => this.createImmunization(r, db, tid),
    };

    const createMethod = createMethods[resourceType];
    if (!createMethod) {
      throw new BadRequestException(
        OperationOutcomeUtil.notSupported(`POST for ${resourceType}`)
      );
    }

    const created = await createMethod(resource, tenantDb, tenantId);
    return {
      status: '201',
      location: `${resourceType}/${created.id}`,
      resource: created,
    };
  }

  private async handlePutRequest(
    resourceType: string,
    resourceId: string,
    resource: any,
    tenantDb: DataSource,
    tenantId: string
  ): Promise<{ status: string; location?: string; resource?: any }> {
    const updateMethods: Record<string, (id: string, resource: any, db: DataSource, tid: string) => Promise<any>> = {
      Patient: (id, r, db, tid) => this.updatePatient(id, r, db, tid),
      Observation: (id, r, db, tid) => this.updateObservation(id, r, db, tid),
      Encounter: (id, r, db, tid) => this.updateEncounter(id, r, db, tid),
      Condition: (id, r, db, tid) => this.updateCondition(id, r, db, tid),
      AllergyIntolerance: (id, r, db, tid) => this.updateAllergyIntolerance(id, r, db, tid),
      Medication: (id, r, db, tid) => this.updateMedication(id, r, db, tid),
      MedicationRequest: (id, r, db, tid) => this.updateMedicationRequest(id, r, db, tid),
      MedicationDispense: (id, r, db, tid) => this.updateMedicationDispense(id, r, db, tid),
      DiagnosticReport: (id, r, db, tid) => this.updateDiagnosticReport(id, r, db, tid),
      Procedure: (id, r, db, tid) => this.updateProcedure(id, r, db, tid),
      Immunization: (id, r, db, tid) => this.updateImmunization(id, r, db, tid),
    };

    const updateMethod = updateMethods[resourceType];
    if (!updateMethod) {
      throw new BadRequestException(
        OperationOutcomeUtil.notSupported(`PUT for ${resourceType}`)
      );
    }

    const updated = await updateMethod(resourceId, resource, tenantDb, tenantId);
    return {
      status: '200',
      location: `${resourceType}/${resourceId}`,
      resource: updated,
    };
  }

  private async handleDeleteRequest(
    resourceType: string,
    resourceId: string,
    tenantDb: DataSource
  ): Promise<{ status: string }> {
    const deleteMethods: Record<string, (id: string, db: DataSource) => Promise<any>> = {
      AllergyIntolerance: (id, db) => this.deleteAllergyIntolerance(id, db),
      Medication: (id, db) => this.deleteMedication(id, db),
    };

    const deleteMethod = deleteMethods[resourceType];
    if (!deleteMethod) {
      throw new BadRequestException(
        OperationOutcomeUtil.notSupported(`DELETE for ${resourceType}`)
      );
    }

    await deleteMethod(resourceId, tenantDb);
    return { status: '204' };
  }

  async updateMedication(id: string, fhirMedication: any, tenantDb: DataSource, tenantId: string) {
    // Validate FHIR resource
    if (this.fhirValidator) {
      await this.fhirValidator.validateResource(fhirMedication, 'Medication');
    }

    const drugRepository = tenantDb.getRepository(Drug);
    const drug = await drugRepository.findOne({ where: { id } });

    if (!drug) {
      throw new NotFoundException(`Medication with ID ${id} not found`);
    }

    // Map to entity
    const drugData = MedicationMapper.fromFhir(fhirMedication);

    // Update drug
    Object.assign(drug, drugData);
    const updatedDrug = await drugRepository.save(drug);

    return MedicationMapper.toFhir(updatedDrug, tenantId);
  }

  async deleteMedication(id: string, tenantDb: DataSource) {
    const drugRepository = tenantDb.getRepository(Drug);
    const drug = await drugRepository.findOne({ where: { id } });

    if (!drug) {
      throw new NotFoundException(`Medication with ID ${id} not found`);
    }

    // Soft delete by setting status to inactive
    drug.status = 'inactive';
    drug.isActive = false;
    await drugRepository.save(drug);

    return { status: 'deleted', id };
  }

  // ========== MedicationDispense Resource ==========

  async searchMedicationDispenses(query: any, tenantDb: DataSource, tenantId: string) {
    const dispensingRepository = tenantDb.getRepository(PharmacyDispensing);
    const queryBuilder = dispensingRepository.createQueryBuilder('dispensing')
      .leftJoinAndSelect('dispensing.patient', 'patient')
      .leftJoinAndSelect('dispensing.prescription', 'prescription')
      .leftJoinAndSelect('dispensing.dispensedBy', 'dispensedBy');

    // Search by patient
    if (query.patient) {
      const patientId = this.extractId(query.patient);
      if (patientId) {
        queryBuilder.andWhere('dispensing.patientId = :patientId', { patientId });
      }
    }

    // Search by status
    if (query.status) {
      queryBuilder.andWhere('dispensing.status = :status', { status: query.status });
    }

    // Search by prescription (MedicationRequest)
    if (query.prescription) {
      const prescriptionId = this.extractId(query.prescription);
      if (prescriptionId) {
        queryBuilder.andWhere('dispensing.prescriptionId = :prescriptionId', { prescriptionId });
      }
    }

    // Search by performer (pharmacist)
    if (query.performer) {
      const performerId = this.extractId(query.performer);
      if (performerId) {
        queryBuilder.andWhere('dispensing.dispensedById = :performerId', { performerId });
      }
    }

    // Search by medication (via items) - will filter after loading items
    // Note: This requires loading items separately for accurate filtering
    // For now, we'll load all and filter in memory if needed
    
    // Search by code (RxNorm code) - will filter after loading items

    // Limit results
    const limit = query._count ? parseInt(query._count) : 50;
    queryBuilder.limit(Math.min(limit, 100));
    queryBuilder.orderBy('dispensing.dispensingDate', 'DESC');

    const dispensings = await queryBuilder.getMany();

    // Load items for each dispensing
    const itemsRepository = tenantDb.getRepository(PharmacyDispensingItem);
    const results = await Promise.all(
      dispensings.map(async (dispensing) => {
        const items = await itemsRepository.find({
          where: { dispensingId: dispensing.id },
        });
        return {
          dispensing,
          items,
        };
      })
    );

    // Filter out null results if filtering was applied
    const validResults = results.filter((r): r is { dispensing: PharmacyDispensing; items: PharmacyDispensingItem[] } => r !== null);
    
    return this.buildBundle(
      validResults.map(({ dispensing, items }) => ({
        resource: MedicationDispenseMapper.toFhir(
          dispensing,
          items,
          dispensing.prescription,
          tenantId
        ),
        search: { mode: 'match' as const },
      }))
    );
  }

  async getMedicationDispense(id: string, tenantDb: DataSource, tenantId: string) {
    const dispensingRepository = tenantDb.getRepository(PharmacyDispensing);
    const dispensing = await dispensingRepository.findOne({
      where: { id },
      relations: ['patient', 'prescription', 'dispensedBy'],
    });

    if (!dispensing) {
      throw new NotFoundException(`MedicationDispense with ID ${id} not found`);
    }

    // Load items (without relations to avoid TypeORM issues)
    const itemsRepository = tenantDb.getRepository(PharmacyDispensingItem);
    const items = await itemsRepository.find({
      where: { dispensingId: dispensing.id },
    });

    return MedicationDispenseMapper.toFhir(
      dispensing,
      items,
      dispensing.prescription,
      tenantId
    );
  }

  async createMedicationDispense(fhirDispense: any, tenantDb: DataSource, tenantId: string) {
    // Validate FHIR resource
    if (this.fhirValidator) {
      await this.fhirValidator.validateResource(fhirDispense, 'MedicationDispense');
    }

    // Map to entity
    const dispensingRepository = tenantDb.getRepository(PharmacyDispensing);
    const dispensingData = MedicationDispenseMapper.fromFhir(fhirDispense);

    // Create dispensing
    const dispensing = dispensingRepository.create(dispensingData);
    const savedDispensing = await dispensingRepository.save(dispensing);

    // Load items for response (if any exist)
    // Note: Items may not exist yet for a new dispensing, so we load empty array
    const itemsRepository = tenantDb.getRepository(PharmacyDispensingItem);
    const items: PharmacyDispensingItem[] = await itemsRepository.find({
      where: { dispensingId: savedDispensing.id },
    });

    // Load prescription if available
    const prescriptionRepository = tenantDb.getRepository(Prescription);
    const prescription = savedDispensing.prescriptionId
      ? await prescriptionRepository.findOne({
          where: { id: savedDispensing.prescriptionId },
        })
      : undefined;

    return MedicationDispenseMapper.toFhir(
      savedDispensing,
      items,
      prescription as any,
      tenantId
    );
  }

  async updateMedicationDispense(id: string, fhirDispense: any, tenantDb: DataSource, tenantId: string) {
    // Validate FHIR resource
    if (this.fhirValidator) {
      await this.fhirValidator.validateResource(fhirDispense, 'MedicationDispense');
    }

    const dispensingRepository = tenantDb.getRepository(PharmacyDispensing);
    const dispensing = await dispensingRepository.findOne({
      where: { id },
      relations: ['patient', 'prescription', 'dispensedBy'],
    });

    if (!dispensing) {
      throw new NotFoundException(`MedicationDispense with ID ${id} not found`);
    }

    // Map to entity
    const dispensingData = MedicationDispenseMapper.fromFhir(fhirDispense);

    // Update dispensing
    Object.assign(dispensing, dispensingData);
    const updatedDispensing = await dispensingRepository.save(dispensing);

    // Load items for response
    const itemsRepository = tenantDb.getRepository(PharmacyDispensingItem);
    const items = await itemsRepository.find({
      where: { dispensingId: updatedDispensing.id },
    });

    return MedicationDispenseMapper.toFhir(
      updatedDispensing,
      items,
      updatedDispensing.prescription,
      tenantId
    );
  }

  async deleteMedicationDispense(id: string, tenantDb: DataSource) {
    const dispensingRepository = tenantDb.getRepository(PharmacyDispensing);
    const dispensing = await dispensingRepository.findOne({ where: { id } });

    if (!dispensing) {
      throw new NotFoundException(`MedicationDispense with ID ${id} not found`);
    }

    // Soft delete by setting status to cancelled
    dispensing.status = 'cancelled';
    await dispensingRepository.save(dispensing);

    return { status: 'deleted', id };
  }
}