import { Prescription, PrescriptionStatus } from '../../entities/prescription.entity';
import type * as fhir from 'fhir/r4';

export class MedicationRequestMapper {
  /**
   * Convert Prescription entity to FHIR MedicationRequest resource
   */
  static toFhir(prescription: Prescription, tenantId?: string): fhir.MedicationRequest {
    // Map status
    const status = this.mapStatus(prescription.status);
    
    // Map intent (always 'order' for prescriptions)
    const intent: fhir.MedicationRequest['intent'] = 'order';
    
    // Map priority (default to routine)
    const priority: fhir.MedicationRequest['priority'] = 'routine';
    
    // Build medication reference
    const medicationCodeableConcept: fhir.CodeableConcept = {
      coding: [],
      text: prescription.medicationName,
    };
    
    // Add RxNorm code if available
    if (prescription.medicationNameRxnormCode) {
      medicationCodeableConcept.coding.push({
        system: 'http://www.nlm.nih.gov/research/umls/rxnorm',
        code: prescription.medicationNameRxnormCode,
        display: prescription.medicationNameRxnormName || prescription.medicationName,
      });
    }
    
    // Add SNOMED code if available
    if (prescription.medicationNameSnomedCode) {
      medicationCodeableConcept.coding.push({
        system: 'http://snomed.info/sct',
        code: prescription.medicationNameSnomedCode,
        display: prescription.medicationNameSnomedTerm || prescription.medicationName,
      });
    }
    
    // R7 / I-002: combination-drug dosages (e.g. "300/300/50mg") must
    // survive verbatim. The old parseDosage() kept only the first number
    // ("300"), silently changing the dose. We now emit one doseAndRate
    // entry per '/'-separated component AND preserve the exact original
    // string in an extension so fromFhir restores it losslessly.
    const doseComponents = this.parseDosageComponents(prescription.dosage);
    // Build dosage instructions
    const dosageInstruction: fhir.Dosage = {
      text: this.buildDosageText(prescription),
      extension: [{
        url: 'http://umoya.health/fhir/StructureDefinition/original-dosage',
        valueString: prescription.dosage,
      }],
      timing: {
        repeat: {
          frequency: this.parseFrequency(prescription.frequency),
          period: 1,
          periodUnit: 'd', // days
        },
      },
      route: prescription.route ? {
        coding: [{
          system: 'http://snomed.info/sct',
          code: this.mapRouteToSnomed(prescription.route),
          display: prescription.route,
        }],
        text: prescription.route,
      } : undefined,
      doseAndRate: doseComponents.map(c => ({
        doseQuantity: {
          value: c.value,
          unit: c.unit || prescription.strength || 'unit',
          system: 'http://unitsofmeasure.org',
        },
      })),
    };
    
    // Add additional instructions if present
    if (prescription.instructions) {
      dosageInstruction.additionalInstruction = [{
        text: prescription.instructions,
      }];
    }
    
    // Build dispense request
    // Calculate end date from duration if available, otherwise use prescribedDate + 30 days default
    const startDate = prescription.prescribedDate || prescription.createdAt;
    let endDate: Date | undefined;
    if (prescription.duration) {
      // Parse duration (e.g., "10 days", "2 weeks", "1 month")
      const durationMatch = prescription.duration.match(/(\d+)\s*(day|days|week|weeks|month|months)/i);
      if (durationMatch) {
        const value = parseInt(durationMatch[1]);
        const unit = durationMatch[2].toLowerCase();
        endDate = new Date(startDate);
        if (unit.includes('day')) {
          endDate.setDate(endDate.getDate() + value);
        } else if (unit.includes('week')) {
          endDate.setDate(endDate.getDate() + (value * 7));
        } else if (unit.includes('month')) {
          endDate.setMonth(endDate.getMonth() + value);
        }
      }
    }
    
    const dispenseRequest: fhir.MedicationRequestDispenseRequest = {
      quantity: {
        value: prescription.quantity,
        unit: prescription.form ? this.mapFormToUnit(prescription.form) : 'unit',
        system: 'http://terminology.hl7.org/CodeSystem/v3-orderableDrugForm',
      },
      numberOfRepeatsAllowed: prescription.refills || 0,
      expectedSupplyDuration: endDate
        ? {
            value: Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)),
            unit: 'days',
            system: 'http://unitsofmeasure.org',
            code: 'd',
          }
        : undefined,
    };
    
    // Build reason reference if indication exists
    const reasonCode: fhir.CodeableConcept[] | undefined = prescription.indication
      ? [{
          text: prescription.indication,
        }]
      : undefined;
    
    return {
      resourceType: 'MedicationRequest',
      id: prescription.id,
      meta: {
        // R8 / O-001: echo the row version so writers can round-trip it
        // (If-Match / meta.versionId) on update. Rows predating the
        // version column report '0', which the guard treats as a real
        // base (not "no version") — missing version means 409, not LWW.
        versionId: String(prescription.version ?? 0),
        lastUpdated: prescription.createdAt.toISOString(),
      },
      status,
      intent,
      priority,
      medicationCodeableConcept,
      subject: {
        reference: `Patient/${prescription.patientId}`,
      },
      authoredOn: (prescription.prescribedDate || prescription.createdAt).toISOString(),
      requester: {
        reference: `Practitioner/${prescription.prescriberId}`,
      },
      dosageInstruction: [dosageInstruction],
      dispenseRequest,
      reasonCode,
      note: prescription.pharmacyNotes ? [{
        text: prescription.pharmacyNotes,
      }] : undefined,
    };
  }
  
  /**
   * Convert FHIR MedicationRequest to Prescription entity data
   */
  static fromFhir(fhirMedicationRequest: fhir.MedicationRequest, tenantId?: string): Partial<Prescription> {
    const medication = fhirMedicationRequest.medicationCodeableConcept || 
                      (fhirMedicationRequest.medicationReference ? {} : {});
    
    const medicationName = medication.text || 
                          medication.coding?.[0]?.display || 
                          'Unknown Medication';
    
    const rxnormCode = medication.coding?.find(c => c.system?.includes('rxnorm'))?.code;
    const snomedCode = medication.coding?.find(c => c.system?.includes('snomed'))?.code;
    
    const dosageInstruction = fhirMedicationRequest.dosageInstruction?.[0];
    // R7 / I-002: restore the exact original dosage string first (written
    // by toFhir); fall back to rejoining per-component quantities so a
    // combination dose never collapses to its first number. Patient
    // instructions live ONLY in additionalInstruction — generated dosage
    // text must never masquerade as the patient's instructions.
    const originalDosageExt = (dosageInstruction as any)?.extension?.find(
      (e: any) => e?.url === 'http://umoya.health/fhir/StructureDefinition/original-dosage',
    );
    const rateValues = (dosageInstruction?.doseAndRate || [])
      .map((r: any) => r?.doseQuantity?.value)
      .filter((v: any) => v !== undefined && v !== null);
    const dosage = originalDosageExt?.valueString
      ?? (rateValues.length > 1 ? rateValues.join('/') : rateValues.length === 1 ? String(rateValues[0]) : '');
    const route = dosageInstruction?.route?.text || dosageInstruction?.route?.coding?.[0]?.display || '';
    const frequency = this.extractFrequency(dosageInstruction);
    
    const dispenseRequest = fhirMedicationRequest.dispenseRequest;
    const quantity = dispenseRequest?.quantity?.value || 1;
    const refills = dispenseRequest?.numberOfRepeatsAllowed || 0;
    
    const startDate = fhirMedicationRequest.authoredOn 
      ? new Date(fhirMedicationRequest.authoredOn)
      : new Date();
    
    // Calculate duration from expectedSupplyDuration if available
    let duration: string | undefined;
    if (dispenseRequest?.expectedSupplyDuration?.value) {
      const days = dispenseRequest.expectedSupplyDuration.value;
      duration = `${days} ${days === 1 ? 'day' : 'days'}`;
    }
    
    return {
      medicationName,
      medicationNameRxnormCode: rxnormCode,
      medicationNameSnomedCode: snomedCode,
      dosage,
      frequency,
      route,
      quantity,
      refills,
      startDate,
      duration,
      instructions: dosageInstruction?.additionalInstruction?.[0]?.text,
      indication: fhirMedicationRequest.reasonCode?.[0]?.text,
      status: this.mapStatusFromFhir(fhirMedicationRequest.status),
      pharmacyNotes: fhirMedicationRequest.note?.[0]?.text,
    };
  }
  
  /**
   * Map PrescriptionStatus to FHIR MedicationRequest status
   */
  private static mapStatus(status: PrescriptionStatus): fhir.MedicationRequest['status'] {
    const statusMap: Record<PrescriptionStatus, fhir.MedicationRequest['status']> = {
      [PrescriptionStatus.ACTIVE]: 'active',
      [PrescriptionStatus.COMPLETED]: 'completed',
      [PrescriptionStatus.CANCELLED]: 'cancelled',
      [PrescriptionStatus.EXPIRED]: 'stopped',
    };
    return statusMap[status] || 'unknown';
  }
  
  /**
   * Map FHIR MedicationRequest status to PrescriptionStatus
   */
  private static mapStatusFromFhir(status?: fhir.MedicationRequest['status']): PrescriptionStatus {
    const statusMap: Record<string, PrescriptionStatus> = {
      'active': PrescriptionStatus.ACTIVE,
      'completed': PrescriptionStatus.COMPLETED,
      'cancelled': PrescriptionStatus.CANCELLED,
      'stopped': PrescriptionStatus.EXPIRED,
      'entered-in-error': PrescriptionStatus.CANCELLED,
      'draft': PrescriptionStatus.ACTIVE,
      'on-hold': PrescriptionStatus.ACTIVE,
    };
    return statusMap[status || 'active'] || PrescriptionStatus.ACTIVE;
  }
  
  /**
   * Build dosage text from prescription
   */
  private static buildDosageText(prescription: Prescription): string {
    const parts: string[] = [];
    if (prescription.dosage) parts.push(prescription.dosage);
    if (prescription.strength) parts.push(prescription.strength);
    if (prescription.form) parts.push(prescription.form);
    if (prescription.frequency) parts.push(prescription.frequency);
    if (prescription.route) parts.push(`via ${prescription.route}`);
    return parts.join(' ');
  }
  
  /**
   * Parse frequency string to number
   */
  private static parseFrequency(frequency: string): number {
    // Examples: "twice daily" = 2, "once daily" = 1, "every 8 hours" = 3
    const lower = frequency.toLowerCase();
    if (lower.includes('twice') || lower.includes('2x')) return 2;
    if (lower.includes('three times') || lower.includes('3x')) return 3;
    if (lower.includes('four times') || lower.includes('4x')) return 4;
    if (lower.includes('every 8 hours') || lower.includes('q8h')) return 3;
    if (lower.includes('every 6 hours') || lower.includes('q6h')) return 4;
    if (lower.includes('every 12 hours') || lower.includes('q12h')) return 2;
    return 1; // default to once daily
  }
  
  /**
   * Extract frequency from FHIR dosage instruction
   */
  private static extractFrequency(dosageInstruction?: fhir.Dosage): string {
    if (!dosageInstruction?.timing?.repeat) return 'once daily';
    const freq = dosageInstruction.timing.repeat.frequency || 1;
    const period = dosageInstruction.timing.repeat.period || 1;
    const periodUnit = dosageInstruction.timing.repeat.periodUnit || 'd';
    
    if (periodUnit === 'd' && period === 1) {
      if (freq === 1) return 'once daily';
      if (freq === 2) return 'twice daily';
      if (freq === 3) return 'three times daily';
      if (freq === 4) return 'four times daily';
      return `${freq} times daily`;
    }
    
    if (periodUnit === 'h') {
      return `every ${period} hours`;
    }
    
    return `${freq} times per ${period} ${periodUnit}`;
  }
  
  /**
   * R7 / I-002: parse EACH '/'-separated component of a dosage string so
   * combination drugs keep every component ("300/300/50mg" -> three
   * entries, not value 300). Single-component strings behave as before.
   */
  static parseDosageComponents(dosage: string): Array<{ value: number; unit?: string }> {
    if (!dosage) return [{ value: 1 }];
    const parts = String(dosage).split('/');
    const out: Array<{ value: number; unit?: string }> = [];
    for (const part of parts) {
      const m = part.match(/(\d+(?:\.\d+)?)\s*([a-zA-Zµμ]*)/);
      if (m) out.push({ value: parseFloat(m[1]), unit: m[2] || undefined });
    }
    return out.length ? out : [{ value: 1 }];
  }

  /**
   * Parse dosage value (single-component legacy helper — kept for
   * callers that only need the first component; NOT used for export).
   */
  private static parseDosage(dosage: string): number {
    const match = dosage.match(/(\d+(?:\.\d+)?)/);
    return match ? parseFloat(match[1]) : 1;
  }
  
  /**
   * Map route to SNOMED code
   */
  private static mapRouteToSnomed(route: string): string {
    const routeMap: Record<string, string> = {
      'oral': '26643006',
      'intravenous': '47625008',
      'intramuscular': '78421000',
      'subcutaneous': '34206005',
      'topical': '6064005',
      'inhalation': '26643006',
      'rectal': '37161004',
      'vaginal': '16857009',
    };
    return routeMap[route.toLowerCase()] || '26643006'; // default to oral
  }
  
  /**
   * Map form to unit
   */
  private static mapFormToUnit(form: string): string {
    const formMap: Record<string, string> = {
      'tablet': 'tablet',
      'capsule': 'capsule',
      'liquid': 'ml',
      'injection': 'ml',
      'cream': 'g',
      'ointment': 'g',
      'drops': 'drops',
      'inhaler': 'dose',
      'patch': 'patch',
    };
    return formMap[form.toLowerCase()] || 'unit';
  }

  /**
   * Map unit back to form
   */
  private static mapUnitToForm(unit: string): string {
    const unitMap: Record<string, string> = {
      'tablet': 'tablet',
      'capsule': 'capsule',
      'ml': 'liquid',
      'g': 'cream',
      'drops': 'drops',
      'dose': 'inhaler',
      'patch': 'patch',
    };
    return unitMap[unit.toLowerCase()] || 'tablet'; // default to tablet
  }
}

