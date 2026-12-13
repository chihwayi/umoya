import { ForbiddenException, Injectable, Logger, Optional } from '@nestjs/common';
import { ConsentRecordsService, CONSENT_TYPES, type ConsentType } from './consent-records.service';
import type { Accessor } from './patient-access.service';

// R7 / S-010 — ONE central consent-enforcement point.
//
// The audit found consent is RECORDED (patient_consent_records, R6 model)
// but never ENFORCED: reads, FHIR export, DHIS2 push, interop pulls, and
// LLM calls all proceeded regardless of consent state. This service is
// the single enforcement gate every PHI-exfil boundary calls — it reuses
// R2's PatientAccessService accessor contract (required accessor: missing
// throws) and R6's consent-record storage (hasActiveConsent). No third
// parallel consent mechanism.
//
// Scope -> stored consent-type mapping uses the EXISTING CONSENT_TYPES
// vocabulary (extended additively with telehealth/ai_processing):
//   data-sharing | research | export  -> data_sharing_research
//   ai-processing                     -> ai_processing
//   telehealth                        -> telehealth
//   treatment                         -> treatment
// Fail closed: check errors deny; denials throw ForbiddenException with
// the scope and purpose (auditable by the caller).

export type ConsentScope =
  | 'treatment'
  | 'data-sharing'
  | 'research'
  | 'telehealth'
  | 'ai-processing'
  | 'export';

const SCOPE_TO_CONSENT: Record<ConsentScope, ConsentType> = {
  treatment: CONSENT_TYPES.TREATMENT,
  'data-sharing': CONSENT_TYPES.DATA_SHARING_RESEARCH,
  research: CONSENT_TYPES.DATA_SHARING_RESEARCH,
  export: CONSENT_TYPES.DATA_SHARING_RESEARCH,
  telehealth: CONSENT_TYPES.TELEHEALTH,
  'ai-processing': CONSENT_TYPES.AI_PROCESSING,
};

export interface ConsentDecision {
  allowed: boolean;
  reason: string;
}

@Injectable()
export class ConsentEnforcementService {
  private readonly logger = new Logger(ConsentEnforcementService.name);

  constructor(
    @Optional() private readonly records?: ConsentRecordsService,
  ) {}

  private store(): ConsentRecordsService {
    return this.records ?? new ConsentRecordsService();
  }

  scopeConsentType(scope: ConsentScope): ConsentType {
    return SCOPE_TO_CONSENT[scope];
  }

  async checkConsent(db: any, patientId: string, scope: ConsentScope): Promise<ConsentDecision> {
    try {
      const ok = await this.store().hasActiveConsent(
        patientId,
        SCOPE_TO_CONSENT[scope],
        db,
      );
      return ok
        ? { allowed: true, reason: `active ${SCOPE_TO_CONSENT[scope]} consent` }
        : { allowed: false, reason: `no active ${SCOPE_TO_CONSENT[scope]} consent for scope ${scope}` };
    } catch (e: any) {
      this.logger.error(`consent check failed closed: ${e?.message}`);
      return { allowed: false, reason: 'check-error' };
    }
  }

  /**
   * R2 lesson — no optional-parameter bypass: the accessor is REQUIRED.
   * Every denial throws (fail closed); callers pushing aggregates skip the
   * denied patient and count it, callers sending a single-patient payload
   * propagate the throw.
   */
  async requireConsent(
    db: any,
    accessor: Accessor,
    patientId: string,
    scope: ConsentScope,
    purpose: string,
  ): Promise<void> {
    if (!accessor?.userId || !accessor?.role) {
      throw new ForbiddenException('Consent check requires an accessor — denying');
    }
    const decision = await this.checkConsent(db, patientId, scope);
    if (!decision.allowed) {
      this.logger.warn(
        `consent denied: user=${accessor.userId} patient=${patientId} scope=${scope} purpose=${purpose} reason=${decision.reason}`,
      );
      throw new ForbiddenException(
        `Data-sharing consent required (scope: ${scope}, purpose: ${purpose}): ${decision.reason}`,
      );
    }
  }
}
