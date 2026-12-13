import { Injectable, Optional, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { Patient } from '../entities/patient.entity';
import { LabOrder } from '../entities/lab-order.entity';
import { MedicalRecord } from '../entities/medical-record.entity';
import { ClinicalWorkflowService } from './clinical-workflow.service';

@Injectable()
export class Hl7Service {
  private readonly logger = new Logger(Hl7Service.name);

  constructor(@Optional() private workflowService?: ClinicalWorkflowService) {}

  /**
   * R7 / I-005: build a real HL7 ACK (MSA|AA) or NACK (MSA|AE) string.
   * controlId echoes MSH-10 so the sender can correlate. This is the
   * ACK/NACK the audit found missing; success results carry `ack`,
   * failures carry `nack` (see processMessage envelope + controller).
   */
  buildAck(controlId: string, accepted: boolean, text: string): string {
    const timestamp = this.formatHl7DateTime(new Date());
    const ackId = `ACK${Date.now()}`;
    const code = accepted ? 'AA' : 'AE';
    return [
      `MSH|^~\\&|UMOYA|CLINIC|SENDING|FAC|${timestamp}||ACK|${ackId}|P|2.5`,
      `MSA|${code}|${controlId || ''}|${text}`,
    ].join('\r');
  }

  /**
   * R7 / I-005: envelope that never throws for message-level failures —
   * it routes by MSH-9 and returns either an ACK result or a NACK result
   * (HTTP/MLLP transport stays OK; the ACK/NACK carries accept/reject).
   * Fail closed: unparseable MSH, unknown message type, or a missing PID
   * segment all yield a NACK, never a silent ghost row.
   */
  async processMessage(hl7Message: string, tenantDb: DataSource) {
    let controlId = '';
    try {
      const segments = this.parseHl7Message(hl7Message);
      const mshSeg = segments.find(s => s.startsWith('MSH'));
      if (!mshSeg) {
        return { status: 'rejected' as const, nack: this.buildAck('', false, 'Missing MSH segment') };
      }
      const msh = this.parseSegment(mshSeg);
      controlId = msh[9]?.[0] || '';
      const msgType = msh[8]?.[0] || '';
      if (msgType.startsWith('ADT')) return await this.processAdtMessage(hl7Message, tenantDb);
      if (msgType.startsWith('ORM')) return await this.processOrmMessage(hl7Message, tenantDb);
      if (msgType.startsWith('ORU')) return await this.processOruMessage(hl7Message, tenantDb);
      if (msgType.startsWith('MDM')) return await this.processMdmMessage(hl7Message, tenantDb);
      return { status: 'rejected' as const, nack: this.buildAck(controlId, false, `Unsupported message type: ${msgType}`) };
    } catch (error: any) {
      const nack = error?.nack || this.buildAck(controlId, false, error?.message || 'Processing failure');
      return { status: 'rejected' as const, nack, error: error?.message };
    }
  }

  private controlIdOf(hl7Message: string): string {
    try {
      const mshSeg = this.parseHl7Message(hl7Message).find(s => s.startsWith('MSH'));
      if (!mshSeg) return '';
      return this.parseSegment(mshSeg)[9]?.[0] || '';
    } catch {
      return '';
    }
  }

  /** R7 / I-005: missing PID (or missing PID-3 identifier) is a hard
   * failure — attach a NACK to the thrown error and create NO row. */
  private requirePid(hl7Message: string, context: string): { pid: string[][]; controlId: string } {
    const controlId = this.controlIdOf(hl7Message);
    const pidSeg = this.parseHl7Message(hl7Message).find(s => s.startsWith('PID'));
    if (!pidSeg) {
      const err: any = new Error(`HL7 ${context}: missing required PID segment — message rejected, no patient row created`);
      err.nack = this.buildAck(controlId, false, 'Missing required PID segment');
      throw err;
    }
    const pid = this.parseSegment(pidSeg);
    if (!pid[3]?.[0]) {
      const err: any = new Error(`HL7 ${context}: PID-3 patient identifier is missing — message rejected, no patient row created`);
      err.nack = this.buildAck(controlId, false, 'Missing PID-3 patient identifier');
      throw err;
    }
    return { pid, controlId };
  }

  async processAdtMessage(hl7Message: string, tenantDb: DataSource) {
    try {
      const segments = this.parseHl7Message(hl7Message);
      const msh = this.parseSegment(segments.find(s => s.startsWith('MSH')));
      const controlId = msh[9]?.[0] || '';
      // R7 / I-005: PID is REQUIRED — no PID, no row (ghost-row fix).
      // parseSegment already splits fields into '^' components, so index
      // components directly: the old code re-split '^' AGAIN
      // (pid[5][0].split('^')[1]), which is always undefined — dropping
      // first/middle names and city/province/postal on every message.
      const { pid } = this.requirePid(hl7Message, 'ADT');
      const evn = this.parseSegment(segments.find(s => s.startsWith('EVN')));

      const patientRepository = tenantDb.getRepository(Patient);

      // Extract patient information
      const patientData = {
        patientNumber: pid[3]?.[0],
        firstName: pid[5]?.[1],
        lastName: pid[5]?.[0],
        middleName: pid[5]?.[2],
        dateOfBirth: this.parseHl7Date(pid[7]?.[0]),
        gender: pid[8]?.[0]?.toLowerCase(),
        phone: pid[13]?.[0],
        address: pid[11]?.[0],
        city: pid[11]?.[2],
        province: pid[11]?.[3],
        postalCode: pid[11]?.[4]
      };

      // Check if patient exists
      let patient = await patientRepository.findOne({
        where: { patientNumber: patientData.patientNumber }
      });

      if (!patient) {
        // Create new patient
        patient = patientRepository.create(patientData as any) as any;
        await patientRepository.save(patient);
      } else {
        // Update existing patient
        Object.assign(patient, patientData);
        await patientRepository.save(patient);
      }

      return {
        messageType: 'ADT',
        eventType: evn[1]?.[0],
        patientId: patient.id,
        status: 'processed',
        timestamp: new Date().toISOString(),
        ack: this.buildAck(controlId, true, `ADT ${evn[1]?.[0] || ''} processed for patient ${patient.id}`),
      };

    } catch (error: any) {
      if (error?.nack) throw error; // already a NACK-carrying rejection
      const nack = this.buildAck(this.controlIdOf(hl7Message), false, error?.message || 'ADT processing failure');
      const err: any = new Error(`Failed to process ADT message: ${error?.message}`);
      err.nack = nack;
      throw err;
    }
  }

  async processOrmMessage(hl7Message: string, tenantDb: DataSource) {
    try {
      const segments = this.parseHl7Message(hl7Message);
      const msh = this.parseSegment(segments.find(s => s.startsWith('MSH')));
      const controlId = msh[9]?.[0] || '';
      // R7 / I-005: PID required + direct component indexing (no re-split).
      const { pid } = this.requirePid(hl7Message, 'ORM');
      const orc = this.parseSegment(segments.find(s => s.startsWith('ORC')));
      const obr = this.parseSegment(segments.find(s => s.startsWith('OBR')));

      const labOrderRepository = tenantDb.getRepository(LabOrder);
      const patientRepository = tenantDb.getRepository(Patient);

      // Find patient
      const patient = await patientRepository.findOne({
        where: { patientNumber: pid[3]?.[0] }
      });

      if (!patient) {
        throw new Error('Patient not found');
      }

      // Create lab order
      const labOrder = labOrderRepository.create({
        orderNumber: orc[2]?.[0],
        patientId: patient.id,
        orderingProviderId: orc[12]?.[0], // This would need to be mapped to actual provider
        tests: [{
          testCode: obr[4]?.[0],
          testName: obr[4]?.[1],
          category: 'hematology' as any, // Default, should be mapped from test code
          specimenType: obr[15]?.[0]
        }],
        clinicalInfo: obr[13]?.[0],
        scheduledDateTime: this.parseHl7DateTime(obr[6]?.[0])
      });

      await labOrderRepository.save(labOrder);

      return {
        messageType: 'ORM',
        orderId: labOrder.id,
        orderNumber: labOrder.orderNumber,
        patientId: patient.id,
        status: 'processed',
        timestamp: new Date().toISOString(),
        ack: this.buildAck(controlId, true, `ORM processed, order ${labOrder.orderNumber}`),
      };

    } catch (error: any) {
      if (error?.nack) throw error;
      const nack = this.buildAck(this.controlIdOf(hl7Message), false, error?.message || 'ORM processing failure');
      const err: any = new Error(`Failed to process ORM message: ${error?.message}`);
      err.nack = nack;
      throw err;
    }
  }

  async processOruMessage(hl7Message: string, tenantDb: DataSource) {
    try {
      const segments = this.parseHl7Message(hl7Message);
      const msh = this.parseSegment(segments.find(s => s.startsWith('MSH')));
      const controlId = msh[9]?.[0] || '';
      // R7 / I-005: PID required on results too — never attach a result to
      // an anonymous context.
      this.requirePid(hl7Message, 'ORU');
      const obr = this.parseSegment(segments.find(s => s.startsWith('OBR')));
      const obxSegments = segments.filter(s => s.startsWith('OBX')).map(s => this.parseSegment(s));

      const labOrderRepository = tenantDb.getRepository(LabOrder);

      // Find lab order by order number
      const labOrder = await labOrderRepository.findOne({
        where: { orderNumber: obr[2]?.[0] }
      });

      if (!labOrder) {
        throw new Error('Lab order not found');
      }

      // Process results (R7 / I-005: direct component indexing)
      const results = obxSegments.map(obx => ({
        id: randomUUID(),
        testCode: obx[3]?.[0],
        testName: obx[3]?.[1],
        value: obx[5]?.[0],
        unit: obx[6]?.[0],
        referenceRange: obx[7]?.[0],
        flag: this.mapAbnormalFlag(obx[8]?.[0]),
        resultDate: new Date(),
        performedBy: obx[16]?.[0]
      }));

      // Update lab order with results
      labOrder.results = results;
      labOrder.status = 'completed' as any;
      await labOrderRepository.save(labOrder);

      // Trigger workflow for lab_result_received
      if (this.workflowService) {
        try {
          await this.workflowService.executeWorkflow(
            'lab_result_received',
            {
              entityType: 'lab_order',
              entityId: labOrder.id,
              patientId: labOrder.patientId,
              data: {
                resultsCount: results.length,
                hasCriticalValues: results.some((r: any) => r.flag === 'critical' || r.flag === 'high' || r.flag === 'low'),
              },
            },
            tenantDb,
          );
        } catch (error) {
          this.logger.warn(`Failed to trigger workflow for lab_result_received: ${error instanceof Error ? error.message : error}`);
        }
      }

      return {
        messageType: 'ORU',
        orderId: labOrder.id,
        resultsCount: results.length,
        status: 'processed',
        timestamp: new Date().toISOString(),
        ack: this.buildAck(controlId, true, `ORU processed, ${results.length} results on order ${labOrder.id}`),
      };

    } catch (error: any) {
      if (error?.nack) throw error;
      const nack = this.buildAck(this.controlIdOf(hl7Message), false, error?.message || 'ORU processing failure');
      const err: any = new Error(`Failed to process ORU message: ${error?.message}`);
      err.nack = nack;
      throw err;
    }
  }

  async processMdmMessage(hl7Message: string, tenantDb: DataSource) {
    try {
      const segments = this.parseHl7Message(hl7Message);
      const msh = this.parseSegment(segments.find(s => s.startsWith('MSH')));
      const controlId = msh[9]?.[0] || '';
      this.requirePid(hl7Message, 'MDM');
      const evn = this.parseSegment(segments.find(s => s.startsWith('EVN')));
      const txa = this.parseSegment(segments.find(s => s.startsWith('TXA')));

      // Process medical document
      return {
        messageType: 'MDM',
        documentType: txa[2]?.[0],
        documentId: txa[12]?.[0],
        status: 'processed',
        timestamp: new Date().toISOString(),
        ack: this.buildAck(controlId, true, 'MDM processed'),
      };

    } catch (error: any) {
      if (error?.nack) throw error;
      const nack = this.buildAck(this.controlIdOf(hl7Message), false, error?.message || 'MDM processing failure');
      const err: any = new Error(`Failed to process MDM message: ${error?.message}`);
      err.nack = nack;
      throw err;
    }
  }

  async generateAdtMessage(patientId: string, tenantDb: DataSource) {
    const patientRepository = tenantDb.getRepository(Patient);
    const patient = await patientRepository.findOne({ where: { id: patientId } });

    if (!patient) {
      throw new Error('Patient not found');
    }

    const timestamp = this.formatHl7DateTime(new Date());
    const messageControlId = `ADT${Date.now()}`;

    const extendedPatient = patient as Patient & {
      middleName?: string;
      province?: string;
      postalCode?: string;
    };

    const hl7Message = [
      `MSH|^~\\&|UMOYA|CLINIC|HIS|HOSPITAL|${timestamp}||ADT^A04^ADT_A01|${messageControlId}|P|2.5`,
      `EVN||${timestamp}|||^SYSTEM^UMOYA`,
      `PID|1||${patient.patientNumber}^^^UMOYA^MR||${patient.lastName}^${patient.firstName}^${extendedPatient.middleName || ''}||${this.formatHl7Date(patient.dateOfBirth)}|${patient.gender?.toUpperCase()}|||${patient.address}^^${patient.city}^${extendedPatient.province || ''}^${extendedPatient.postalCode || ''}||${patient.phone}|||||||||||||||||||`,
      `PV1|1|O|||||||||||||||||||||||||||||||||||||||||||||||||`
    ].join('\r');

    return {
      message: hl7Message,
      messageType: 'ADT^A04',
      messageControlId,
      timestamp
    };
  }

  async generateOrmMessage(orderId: string, tenantDb: DataSource) {
    const labOrderRepository = tenantDb.getRepository(LabOrder);
    const labOrder = await labOrderRepository.findOne({
      where: { id: orderId },
      relations: ['patient']
    });

    if (!labOrder) {
      throw new Error('Lab order not found');
    }

    const timestamp = this.formatHl7DateTime(new Date());
    const messageControlId = `ORM${Date.now()}`;

    const hl7Message = [
      `MSH|^~\\&|UMOYA|CLINIC|LIS|LAB|${timestamp}||ORM^O01^ORM_O01|${messageControlId}|P|2.5`,
      `PID|1||${labOrder.patient.patientNumber}^^^UMOYA^MR||${labOrder.patient.lastName}^${labOrder.patient.firstName}||${this.formatHl7Date(labOrder.patient.dateOfBirth)}|${labOrder.patient.gender?.toUpperCase()}`,
      `ORC|NW|${labOrder.orderNumber}||||||${this.formatHl7DateTime(labOrder.createdAt)}`,
      ...labOrder.tests.map(test => 
        `OBR|1|${labOrder.orderNumber}||${test.testCode}^${test.testName}|||${this.formatHl7DateTime(labOrder.scheduledDateTime || labOrder.createdAt)}||||||||${labOrder.clinicalInfo}||||||||||F`
      )
    ].join('\r');

    return {
      message: hl7Message,
      messageType: 'ORM^O01',
      messageControlId,
      timestamp
    };
  }

  /**
   * R7 / I-005: split on ALL standard HL7 framings — CR (the MLLP
   * standard), LF, and CRLF. The old split (/\r?\n/) glued a CR-only
   * message into one segment, so PID was never found and a ghost patient
   * row with all-null demographics was stored as 'processed'.
   */
  private parseHl7Message(message: string): string[] {
    return message.split(/\r\n|\r|\n/).filter(line => line.trim());
  }

  private parseSegment(segment: string): string[][] {
    if (!segment) return [];
    
    const fields = segment.split('|');
    return fields.map(field => field.split('^'));
  }

  private parseHl7Date(hl7Date: string): Date {
    if (!hl7Date) return null;
    
    // HL7 date format: YYYYMMDD
    const year = parseInt(hl7Date.substring(0, 4));
    const month = parseInt(hl7Date.substring(4, 6)) - 1; // Month is 0-indexed
    const day = parseInt(hl7Date.substring(6, 8));
    
    return new Date(year, month, day);
  }

  private parseHl7DateTime(hl7DateTime: string): Date {
    if (!hl7DateTime) return null;
    
    // HL7 datetime format: YYYYMMDDHHMMSS
    const year = parseInt(hl7DateTime.substring(0, 4));
    const month = parseInt(hl7DateTime.substring(4, 6)) - 1;
    const day = parseInt(hl7DateTime.substring(6, 8));
    const hour = parseInt(hl7DateTime.substring(8, 10)) || 0;
    const minute = parseInt(hl7DateTime.substring(10, 12)) || 0;
    const second = parseInt(hl7DateTime.substring(12, 14)) || 0;
    
    return new Date(year, month, day, hour, minute, second);
  }

  private formatHl7Date(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    
    return `${year}${month}${day}`;
  }

  private formatHl7DateTime(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hour = String(date.getHours()).padStart(2, '0');
    const minute = String(date.getMinutes()).padStart(2, '0');
    const second = String(date.getSeconds()).padStart(2, '0');
    
    return `${year}${month}${day}${hour}${minute}${second}`;
  }

  private mapAbnormalFlag(flag: string): 'normal' | 'high' | 'low' | 'critical' {
    switch (flag?.toUpperCase()) {
      case 'H': return 'high';
      case 'L': return 'low';
      case 'HH':
      case 'LL':
      case 'AA': return 'critical';
      default: return 'normal';
    }
  }
}