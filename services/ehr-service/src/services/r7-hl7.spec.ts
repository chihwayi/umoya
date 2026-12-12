// R7 / I-005 RED — HL7v2 ingestion framing, PID parsing, ACK/NACK.
//
// Audit reproductions pinned here (hl7p4/hl7p5):
// - CR-only (MLLP-standard \r) framing produces a "ghost patient" row
//   with every demographic null, reported as 'processed'.
// - LF-joined messages parse but first/middle names + city/province/
//   postal are ALWAYS undefined (double-split on PID-5: parseSegment
//   already splits components, then the call site splits '^' AGAIN,
//   so [1]/[2] are undefined).
// - A message with NO PID segment is still accepted as 'processed'.
// - No ACK/NACK exists anywhere.
import { Hl7Service } from './hl7.service';

function adtA01(pidFields?: string): string {
  const msh = 'MSH|^~\\&|SENDING|FAC|RECEIVING|FAC|20260101120000||ADT^A01^ADT_A01|MSG00001|P|2.5';
  const evn = 'EVN||20260101120000';
  const pid =
    pidFields ??
    'PID|1||PAT123^^^UMOYA^MR||DOE^JOHN^MIDDLE||19800101|M|||123 Main St^^Springfield^IL^62701||555-1234';
  const pv1 = 'PV1|1|O';
  return [msh, evn, pid, pv1].join('\r');
}

function mockDb() {
  const saved: any[] = [];
  const store: Record<string, any> = {};
  return {
    saved,
    tenantDb: {
      getRepository: () => ({
        findOne: async (q: any) => store[q?.where?.patientNumber] ?? null,
        create: (x: any) => ({ ...x, id: 'new-id-1' }),
        save: async (x: any) => {
          saved.push(x);
          if (x.patientNumber) store[x.patientNumber] = x;
          return x;
        },
      }),
    },
  };
}

describe('R7 I-005 HL7v2 framing + PID + ACK', () => {
  it('parses CR-only (MLLP-standard) framing without a ghost row', async () => {
    const svc = new Hl7Service();
    const { saved, tenantDb } = mockDb();
    const res = await svc.processAdtMessage(adtA01(), tenantDb as any);
    expect(res.status).toBe('processed');
    expect(saved.length).toBe(1);
    // No null-demographic ghost row: real names must land.
    expect(saved[0].firstName).toBe('JOHN');
    expect(saved[0].lastName).toBe('DOE');
  });

  it('maps first/middle/city/province/postal (no double-split loss)', async () => {
    const svc = new Hl7Service();
    const { saved, tenantDb } = mockDb();
    await svc.processAdtMessage(
      adtA01().split('\r').join('\n'),
      tenantDb as any,
    );
    expect(saved[0].firstName).toBe('JOHN');
    expect(saved[0].middleName).toBe('MIDDLE');
    expect(saved[0].city).toBe('Springfield');
    expect(saved[0].province).toBe('IL');
    expect(saved[0].postalCode).toBe('62701');
  });

  it('rejects a message with no PID segment (fail closed, NACK)', async () => {
    const svc = new Hl7Service();
    const { tenantDb } = mockDb();
    const noPid = [
      'MSH|^~\\&|SENDING|FAC|RECEIVING|FAC|20260101120000||ADT^A01^ADT_A01|MSG00002|P|2.5',
      'EVN||20260101120000',
      'PV1|1|O',
    ].join('\r');
    await expect(svc.processAdtMessage(noPid, tenantDb as any)).rejects.toThrow(
      /PID/i,
    );
  });

  it('returns a real ACK on success (MSA|AA + control ID echo)', async () => {
    const svc = new Hl7Service();
    const { tenantDb } = mockDb();
    const res = await svc.processAdtMessage(adtA01(), tenantDb as any);
    expect((res as any).ack).toContain('MSA|AA|MSG00001');
  });

  it('CRLF framing also parses', async () => {
    const svc = new Hl7Service();
    const { saved, tenantDb } = mockDb();
    await svc.processAdtMessage(adtA01().split('\r').join('\r\n'), tenantDb as any);
    expect(saved[0].firstName).toBe('JOHN');
  });

  // R7 / I-013 (lab leg): a matched ORU flows order -> results with NO
  // human typing — the result lands on the order, ACK returned. Only
  // UNMATCHED orders still need the manual linkResultToPatient step.
  it('auto-links a matched ORU to its order with no rekeying', async () => {
    const svc = new Hl7Service();
    const store: Record<string, any> = {
      'ORD-1': { id: 'lab-1', orderNumber: 'ORD-1', patientId: 'p-1', results: null, status: 'ordered' },
    };
    const tenantDb: any = {
      getRepository: (entity: any) => ({
        findOne: async (q: any) => store[q?.where?.orderNumber] ?? null,
        create: (x: any) => x,
        save: async (x: any) => {
          store[x.orderNumber] = x;
          return x;
        },
      }),
    };
    const oru = [
      'MSH|^~\\&|LIS|LAB|UMOYA|CLINIC|20260102120000||ORU^R01^ORU_R01|MSG00009|P|2.5',
      'PID|1||PAT123^^^UMOYA^MR||DOE^JOHN||19800101|M',
      'OBR|1|ORD-1||CBC^Complete Blood Count',
      'OBX|1|NM|HB^Haemoglobin||13.2|g/dL|12-16|N|||F',
    ].join('\r');
    const res = await svc.processOruMessage(oru, tenantDb);
    expect(res.status).toBe('processed');
    expect(res.resultsCount).toBe(1);
    expect(store['ORD-1'].results[0].testCode).toBe('HB');
    expect(store['ORD-1'].results[0].value).toBe('13.2');
    expect((res as any).ack).toContain('MSA|AA|MSG00009');
  });
});
