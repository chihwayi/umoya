// R6 / FX-020 RED — one canonical de-identification mechanism.
//
// Audit RES-001: two divergent drop lists (12-key vs 25-key) each leak
// different subsets of the 18 HIPAA identifiers; _at timestamps pass raw;
// no free-text scrubbing exists anywhere. This spec pins the single
// mechanism both call sites share: one drop-list, one date rule, one
// scrubber with measured recall, salt-gated pseudo-IDs, min-rows
// suppression. If scrubber recall < 0.95, free-text export stays suspended.
import { randomBytes } from 'crypto';
import {
  deidentifyRecord,
  deidentifyBatch,
  scrubFreeText,
  requireResearchSalts,
  deriveTenantSalt,
  computePseudoId,
  IDENTIFIER_KEYS,
  type DeidContext,
} from './deidentify';

function freshSalts() {
  return {
    pseudoSalt: randomBytes(32).toString('hex'),
    dateSalt: randomBytes(32).toString('hex'),
  };
}

function ctx(overrides: Partial<DeidContext> = {}): DeidContext {
  return {
    accessor: { userId: 'u-researcher', role: 'researcher' },
    tenantId: 'tenant-lesotho',
    salts: freshSalts(),
    freeText: 'scrub',
    ...overrides,
  } as DeidContext;
}

// Seeded PHI battery: one synthetic record embedding every audit-named
// leak class, in structured fields AND free text.
function batteryRecord() {
  return {
    patient_id: 'PAT-001-UUID',
    medical_record_number: 'MRN-88231',
    full_name: 'Thabo Molefe',
    first_name: 'Thabo',
    date_of_birth: '1952-03-04',
    age: 93,
    age_years: 93,
    phone: '+266 5888 1234',
    phone_number: '+266 5888 1234',
    address: '14 Main Street, Maseru',
    city: 'Maseru',
    ward: 'Ha Hoohlo',
    district: 'Maseru',
    zip: '100',
    national_id: '8801011234088',
    passport_number: 'RA1234567',
    email: 'thabo.molefe@example.com',
    ip_address: '192.168.10.25',
    device_id: 'IMEI-490154203237518',
    photo: 'photo IMG_20240112_0931.jpg attached',
    biometric: 'thumbprint enrolled, fingerprint verified',
    account_number: '622019384756',
    certificate_number: 'BC-2019-88412',
    vehicle_id: 'ABC 1234 D',
    url: 'https://clinic.example.com/records/PAT-001',
    license_number: 'D8841201',
    encounter_date: '2024-03-15',
    created_at: '2024-03-15T09:31:00.000Z',
    clinical_notes:
      'Thabo Molefe (DOB 04/03/1952, 93-year-old) from Ha Hoohlo ward, Maseru district ' +
      'called from +266 5888 1234, email thabo.molefe@example.com. ' +
      'National ID 8801011234088, passport RA1234567. ' +
      'Lives at 14 Main Street, Maseru, postal 100. ' +
      'Device IMEI-490154203237518, portal IP 192.168.10.25, see photo IMG_20240112_0931.jpg. ' +
      'Thumbprint on file. Account 622019384756, birth certificate BC-2019-88412. ' +
      'Drives vehicle ABC 1234 D, licence D8841201. Chart: https://clinic.example.com/records/PAT-001.',
    diagnosis: 'T2DM on metformin',
    sex: 'male',
  };
}

const RAW_MARKERS = [
  'PAT-001-UUID', 'MRN-88231', 'Thabo Molefe', 'Thabo', '1952-03-04', '04/03/1952',
  '+266 5888 1234', '14 Main Street', 'Ha Hoohlo', 'Maseru district', 'Maseru, postal 100',
  '8801011234088', 'RA1234567', 'thabo.molefe@example.com', '192.168.10.25',
  '490154203237518', 'IMG_20240112', 'Thumbprint', 'thumbprint', '622019384756',
  'BC-2019-88412', 'ABC 1234 D', 'clinic.example.com/records/PAT-001', 'D8841201',
  '2024-03-15',
];

describe('R6 FX-020 canonical structured de-id (red)', () => {
  test('zero residual identifiers in structured + scrubbed output', () => {
    const out = deidentifyRecord(batteryRecord(), ctx());
    const blob = JSON.stringify(out);
    for (const marker of RAW_MARKERS) {
      expect(blob).not.toContain(marker);
    }
  });

  test('ages >89 become 90+, never raw', () => {
    const out = deidentifyRecord({ patient_id: 'P-1', age: 93, age_years: 93 }, ctx());
    expect(JSON.stringify(out)).not.toContain('93');
    expect(out.age_band ?? out.age).toMatch(/90\+/);
  });

  test('dates truncate to year, including _at timestamps', () => {
    const out = deidentifyRecord(
      { patient_id: 'P-1', encounter_date: '2024-03-15', created_at: '2024-03-15T09:31:00.000Z' },
      ctx(),
    );
    expect(JSON.stringify(out)).not.toContain('2024-03');
    expect(out.encounter_date).toBe('2024');
  });

  test('DOB becomes age band, never a date', () => {
    const out = deidentifyRecord({ patient_id: 'P-1', date_of_birth: '1952-03-04' }, ctx());
    expect(out.date_of_birth).toBeUndefined();
    expect(out.age_band).toBeDefined();
  });

  test('accessor and tenant are required — omission throws, never skips', () => {
    expect(() => deidentifyRecord({ a: 1 }, { salts: freshSalts() } as any)).toThrow();
    expect(() => deidentifyRecord({ a: 1 }, ctx({ accessor: undefined as any }))).toThrow();
  });

  test('free text drops by default (suspended unless explicitly scrub-approved)', () => {
    const out = deidentifyRecord(batteryRecord(), ctx({ freeText: 'drop' }));
    expect(out.clinical_notes).toBeUndefined();
    expect(out.freeTextSuspended).toBe(true);
  });
});

describe('R6 FX-020 scrubber recall battery (red)', () => {
  // Every category the audit names must be caught in free text.
  const ITEMS: Array<[string, string]> = [
    ['name', 'Thabo Molefe'],
    ['dob', '04/03/1952'],
    ['age>89', '93-year-old'],
    ['phone', '+266 5888 1234'],
    ['address', '14 Main Street'],
    ['city', 'Maseru'],
    ['ward', 'Ha Hoohlo'],
    ['district', 'Maseru district'],
    ['zip', 'postal 100'],
    ['national_id', '8801011234088'],
    ['passport', 'RA1234567'],
    ['email', 'thabo.molefe@example.com'],
    ['ip', '192.168.10.25'],
    ['device', 'IMEI-490154203237518'],
    ['photo', 'IMG_20240112_0931.jpg'],
    ['biometric', 'Thumbprint'],
    ['account', '622019384756'],
    ['certificate', 'BC-2019-88412'],
    ['vehicle', 'ABC 1234 D'],
    ['url', 'https://clinic.example.com/records/PAT-001'],
    ['license', 'D8841201'],
    ['iso-date', '2024-03-15'],
  ];

  test('measured recall across all identifier categories meets the 0.95 floor', () => {
    const known = {
      names: ['Thabo Molefe'],
      places: ['Maseru', 'Ha Hoohlo'],
      phones: ['+266 5888 1234'],
    };
    let hits = 0;
    const misses: string[] = [];
    for (const [category, item] of ITEMS) {
      const { text } = scrubFreeText(`Visit note: patient reports ${item} today.`, known);
      if (!text.includes(item)) {
        hits++;
      } else {
        misses.push(`${category}:${item}`);
      }
    }
    const recall = hits / ITEMS.length;
    // eslint-disable-next-line no-console
    console.log(`PHI scrubber recall: ${hits}/${ITEMS.length} = ${recall.toFixed(3)}${misses.length ? ` misses=[${misses.join(', ')}]` : ''}`);
    expect(recall).toBeGreaterThanOrEqual(0.95);
  });
});

describe('R6 FX-020 salts and linkage (red)', () => {
  test('default-shaped or missing salts throw outside dev', () => {
    const OLD = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      expect(() => requireResearchSalts({} as any)).toThrow();
      expect(() =>
        requireResearchSalts({
          RESEARCH_PSEUDO_ID_SALT: 'default-pseudo-salt-change-in-prod',
          RESEARCH_DATE_SHIFT_SALT: 'x'.repeat(40),
        } as any),
      ).toThrow();
      expect(() =>
        requireResearchSalts({
          RESEARCH_PSEUDO_ID_SALT: 'a'.repeat(40),
          RESEARCH_DATE_SHIFT_SALT: 'a'.repeat(40),
        } as any),
      ).toThrow(/distinct|same/i);
    } finally {
      process.env.NODE_ENV = OLD;
    }
  });

  test('clean-room default-salt recomputation does not match live pseudo-IDs', () => {
    const salts = freshSalts();
    const tenantSalt = deriveTenantSalt(salts.pseudoSalt, 'tenant-lesotho');
    const live = computePseudoId('PAT-001-UUID', tenantSalt, 'export:abc123');
    const cleanRoomDefault = require('crypto')
      .createHash('sha256')
      .update('PAT-001-UUID' + 'default-pseudo-salt-change-in-prod')
      .digest('hex')
      .substring(0, 16);
    expect(live).not.toBe(cleanRoomDefault);
  });

  test('pseudo-IDs unlinkable across exports unless explicitly approved', () => {
    const salts = freshSalts();
    const tenantSalt = deriveTenantSalt(salts.pseudoSalt, 'tenant-lesotho');
    const a = computePseudoId('PAT-001', tenantSalt, 'export:one');
    const b = computePseudoId('PAT-001', tenantSalt, 'export:two');
    expect(a).not.toBe(b);
    const la = computePseudoId('PAT-001', tenantSalt, 'linked:ethics-2026-04');
    const lb = computePseudoId('PAT-001', tenantSalt, 'linked:ethics-2026-04');
    expect(la).toBe(lb);
  });

  test('different tenants derive different salts', () => {
    const salts = freshSalts();
    expect(deriveTenantSalt(salts.pseudoSalt, 'tenant-a')).not.toBe(
      deriveTenantSalt(salts.pseudoSalt, 'tenant-b'),
    );
  });

  test('small cells suppress below the minimum row threshold', () => {
    const rows = [{ patient_id: 'P1', sex: 'male' }];
    const out = deidentifyBatch(rows, ctx(), 5);
    expect(out.suppressed).toBe(true);
    expect(out.records).toEqual([]);
  });
});
