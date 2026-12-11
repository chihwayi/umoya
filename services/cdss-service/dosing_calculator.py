"""
Dosing Calculator
Provides medication dosing recommendations based on patient factors:
- Renal function adjustments
- Weight-based dosing
- Age-based adjustments
- Hepatic function considerations
"""
from typing import Dict, List, Optional, Any
import math


class DosingCalculator:
    """Medication dosing calculator with pharmacokinetic adjustments"""

    # R5 / FX-015 (B-002): canonical creatinine unit handling. The clinical
    # conversion is exact by definition: 1 mg/dL == 88.4 umol/L (molecular
    # weight of creatinine 113.12 g/mol). All internal math uses mg/dL
    # (Cockcroft-Gault, Gault et al. 1976; CKD-EPI, Inker et al. NEJM 2021).
    CREATININE_UMOL_PER_MGDL = 88.4

    # R5 / FX-015 (B-004): operational plausibility bounds. These are input
    # validation gates, not clinical limits — values outside them are
    # rejected (fail closed) rather than silently dosed. Exact per-patient
    # exceptions belong behind pharmacist verification, not silent scaling.
    MAX_WEIGHT_KG = 300.0
    MAX_AGE_YEARS = 120
    # Serum creatinine plausible window in mg/dL. Normal adult range is
    # ~0.6-1.2 mg/dL (men) / ~0.5-1.1 mg/dL (women) per standard lab
    # references (Tietz / ARUP); ESRD values can exceed 15 mg/dL, but
    # anything above 30 mg/dL (2650 umol/L) or at/below zero is
    # non-physiological and indicates a unit or transcription error.
    MIN_SCR_MGDL = 0.1
    MAX_SCR_MGDL = 30.0

    # R5 / FX-015 (B-004): interim per-drug maximum daily doses. Sources:
    # BNF 87 (2024) monograph maxima and widely-published SPC ranges.
    # INTERIM: requires pharmacist sign-off before pilot — see
    # remediation/NEEDS_CLINICAL_REVIEW.md (R5 max-dose table).
    MAX_DAILY_DOSE_MG = {
        'gentamicin': 600.0,    # BNF: once-daily 5-7 mg/kg; absolute cap for verification
        'amikacin': 1500.0,     # BNF: 15 mg/kg OD; 1.5 g/day cap
        'vancomycin': 4000.0,   # ASHP/IDSA 2020: 15-20 mg/kg q8-12h; 4 g/day cap
        'digoxin': 1.0,         # BNF: maintenance 62.5-500 mcg/day; 1 mg/day cap
        'metformin': 2000.0,    # BNF: max 2 g/day (standard release)
        'enalapril': 40.0,      # BNF: max 40 mg/day
        'lisinopril': 80.0,     # BNF: max 80 mg/day
        'furosemide': 500.0,    # BNF: resistant oedema specialist doses; cap for verification
        'ceftriaxone': 4000.0,  # BNF: max 4 g/day
        'ciprofloxacin': 1500.0,  # BNF: max 750 mg BD
        'metronidazole': 4000.0,  # BNF: max ~4 g/day IV/oral divided
        'azithromycin': 2000.0,  # single 2 g dose is the highest licensed use
        'amoxicillin': 3000.0,  # BNF: severe infection 1 g TDS
        'ampicillin': 8000.0,   # BNF: high-dose IV regimens; cap for verification
        'paracetamol': 4000.0,  # BNF: max 4 g/day adult
    }
    
    # Common drug dosing database (simplified - in production would be comprehensive)
    DRUG_DOSING_DB = {
        'vancomycin': {
            'standard_dose': '15-20 mg/kg',
            'dosing_interval': 'q8-12h',
            'renal_adjustment': True,
            'weight_based': True,
            'monitoring': ['trough levels', 'creatinine']
        },
        'gentamicin': {
            'standard_dose': '5-7 mg/kg',
            'dosing_interval': 'q24h or q8h',
            'renal_adjustment': True,
            'weight_based': True,
            'monitoring': ['peak/trough levels', 'creatinine']
        },
        'digoxin': {
            'standard_dose': '0.125-0.25 mg',
            'dosing_interval': 'daily',
            'renal_adjustment': True,
            'weight_based': False,
            'monitoring': ['serum levels', 'eGFR']
        },
        'amikacin': {
            'standard_dose': '15-20 mg/kg',
            'dosing_interval': 'q8-12h',
            'renal_adjustment': True,
            'weight_based': True,
            'monitoring': ['trough levels']
        },
        'warfarin': {
            'standard_dose': '2-10 mg',
            'dosing_interval': 'daily',
            'renal_adjustment': False,
            'weight_based': False,
            'monitoring': ['INR']
        },
        'metformin': {
            'standard_dose': '500-1000 mg',
            'dosing_interval': 'BID or TID',
            'renal_adjustment': True,
            'contraindicated_eGFR': 30,
            'monitoring': ['eGFR', 'lactic acid']
        },
        'enalapril': {
            'standard_dose': '2.5-40 mg',
            'dosing_interval': 'BID',
            'renal_adjustment': True,
            'weight_based': False,
            'monitoring': ['creatinine', 'potassium']
        },
        'lisinopril': {
            'standard_dose': '5-40 mg',
            'dosing_interval': 'daily',
            'renal_adjustment': True,
            'weight_based': False,
            'monitoring': ['creatinine', 'potassium']
        },
        'furosemide': {
            'standard_dose': '20-80 mg',
            'dosing_interval': 'BID or TID',
            'renal_adjustment': True,
            'weight_based': False,
            'monitoring': ['electrolytes', 'renal function']
        },
        'ceftriaxone': {
            'standard_dose': '1000-2000 mg',
            'dosing_interval': 'daily',
            'renal_adjustment': False,
            'weight_based': False,
            'monitoring': ['clinical response', 'renal function if prolonged course']
        },
        'paracetamol': {
            'standard_dose': '500-1000 mg',
            'dosing_interval': 'q4-6h, max 4g/24h',
            'renal_adjustment': False,
            'weight_based': False,
            'monitoring': ['hepatic function if prolonged/high dose']
        },
        'amoxicillin': {
            'standard_dose': '500-875 mg',
            'dosing_interval': 'BID or TID',
            'renal_adjustment': True,
            'weight_based': False,
            'monitoring': ['clinical response']
        },
        'ciprofloxacin': {
            'standard_dose': '250-750 mg',
            'dosing_interval': 'BID',
            'renal_adjustment': True,
            'weight_based': False,
            'monitoring': ['renal function', 'tendon symptoms']
        },
        'azithromycin': {
            'standard_dose': '250-500 mg',
            'dosing_interval': 'daily',
            'renal_adjustment': False,
            'weight_based': False,
            'monitoring': ['QT interval if cardiac risk factors', 'hepatic function']
        },
        'metronidazole': {
            'standard_dose': '400-500 mg',
            'dosing_interval': 'q8h',
            'renal_adjustment': False,
            'weight_based': False,
            'monitoring': ['hepatic function', 'neurological symptoms if prolonged']
        },
        'ampicillin': {
            'standard_dose': '1000-2000 mg',
            'dosing_interval': 'q6h',
            'renal_adjustment': True,
            'weight_based': False,
            'monitoring': ['clinical response', 'renal function']
        }
    }
    
    @staticmethod
    def canonicalise_creatinine(
        serum_creatinine: float, unit: Optional[str] = 'mg/dL'
    ) -> float:
        """Return serum creatinine in mg/dL, validating plausibility.

        R5 / FX-015 (B-002): the unit trap that returned CrCl ~1.1 for a
        normal 88.4 umol/L value. Callers must state the unit; a bare value
        is assumed mg/dL ONLY if it falls inside the physiological mg/dL
        window — an 88.4 arriving as "mg/dL" is rejected, never computed.
        Raises ValueError (fail closed) on missing/unitless-implausible/
        out-of-range input.
        """
        if serum_creatinine is None:
            raise ValueError('Serum creatinine is required (with unit)')
        try:
            value = float(serum_creatinine)
        except (TypeError, ValueError):
            raise ValueError(f'Serum creatinine is not numeric: {serum_creatinine!r}')
        if not math.isfinite(value) or value <= 0:
            raise ValueError(f'Serum creatinine must be positive, got {serum_creatinine!r}')

        normalised = (unit or 'mg/dL').strip().lower().replace('\u00b5', 'u').replace('μ', 'u')
        if normalised in ('mg/dl', 'mgdl', 'mg'):
            mgdl = value
        elif normalised in ('umol/l', 'umol', 'µmol/l', 'μmol/l', 'micromol/l'):
            mgdl = value / DosingCalculator.CREATININE_UMOL_PER_MGDL
        else:
            raise ValueError(
                f'Unknown creatinine unit {unit!r}: use "mg/dL" or "umol/L"')

        if not (DosingCalculator.MIN_SCR_MGDL <= mgdl <= DosingCalculator.MAX_SCR_MGDL):
            raise ValueError(
                f'Serum creatinine {mgdl:.2f} mg/dL outside plausible window '
                f'[{DosingCalculator.MIN_SCR_MGDL}, {DosingCalculator.MAX_SCR_MGDL}] '
                f'mg/dL — check units/transcription')
        return mgdl

    @staticmethod
    def validate_dosing_inputs(
        age: Optional[float], weight_kg: Optional[float]
    ) -> None:
        """Reject non-physiological age/weight (R5 / FX-015 B-004)."""
        if age is not None:
            if not math.isfinite(float(age)) or age < 0 or age > DosingCalculator.MAX_AGE_YEARS:
                raise ValueError(
                    f'Age {age!r} outside plausible window [0, {DosingCalculator.MAX_AGE_YEARS}] years')
        if weight_kg is not None:
            if not math.isfinite(float(weight_kg)) or weight_kg <= 0 or weight_kg > DosingCalculator.MAX_WEIGHT_KG:
                raise ValueError(
                    f'Weight {weight_kg!r} kg outside plausible window '
                    f'(0, {DosingCalculator.MAX_WEIGHT_KG}] kg — verify before dosing')

    def calculate_creatinine_clearance(
        self,
        age: int,
        gender: str,
        weight_kg: float,
        serum_creatinine: float,
        serum_creatinine_unit: str = 'mg/dL'
    ) -> float:
        """
        Calculate CrCl using Cockcroft-Gault equation
        (Cockcroft & Gault, J Clin Pharmacol 1976).

        CrCl (mL/min) = [(140 - age) × weight × gender_factor] / (72 × SCr)
        gender_factor: 1.0 for male, 0.85 for female.
        SCr is canonicalised to mg/dL with plausibility rejection (B-002).
        NOT validated in children — paediatric callers must prefer Schwartz
        eGFR and surface a warning (B-004).
        """
        self.validate_dosing_inputs(age, weight_kg)
        scr_mgdl = self.canonicalise_creatinine(serum_creatinine, serum_creatinine_unit)

        gender_factor = 1.0 if str(gender).lower() in ['male', 'm'] else 0.85
        crcl = ((140 - age) * weight_kg * gender_factor) / (72 * scr_mgdl)

        # Cap at reasonable values
        return min(max(crcl, 0), 150)

    def calculate_egfr_ckd_epi_2021(
        self,
        age: int,
        gender: str,
        serum_creatinine: float,
        serum_creatinine_unit: str = 'mg/dL'
    ) -> float:
        """eGFR via the race-free CKD-EPI 2021 creatinine equation.

        Source: Inker LA, Eneanya ND, Coresh J, et al. New creatinine- and
        cystatin C-based equations to estimate GFR without race. N Engl J Med.
        2021;385(19):1737-1749.
        eGFR = 142 × min(SCr/κ,1)^α × max(SCr/κ,1)^-1.200 × 0.9938^age
               × 1.012 [if female]; κ = 0.7 (F) / 0.9 (M);
               α = -0.241 (F) / -0.302 (M); SCr in mg/dL.
        Validated in adults (≥18 y). For children use Schwartz eGFR.
        """
        self.validate_dosing_inputs(age, None)
        scr = self.canonicalise_creatinine(serum_creatinine, serum_creatinine_unit)
        is_female = str(gender).lower() not in ['male', 'm']
        kappa = 0.7 if is_female else 0.9
        alpha = -0.241 if is_female else -0.302
        ratio = scr / kappa
        egfr = (142.0
                * (min(ratio, 1.0) ** alpha)
                * (max(ratio, 1.0) ** -1.200)
                * (0.9938 ** age)
                * (1.012 if is_female else 1.0))
        return round(egfr, 1)

    def calculate_egfr_schwartz(
        self,
        height_cm: float,
        serum_creatinine: float,
        serum_creatinine_unit: str = 'mg/dL'
    ) -> float:
        """Paediatric eGFR via the bedside Schwartz formula.

        Source: Schwartz GJ, Work DF. Measurement and estimation of GFR in
        children and adolescents. J Am Soc Nephrol. 2009 (IDMS-traceable
        bedside formula): eGFR = 0.413 × height(cm) / SCr(mg/dL).
        Validated in children ~1-17 y; NOT validated in neonates <1 y or
        in low-birth-weight infants — values there require specialist review.
        """
        if height_cm is None or not math.isfinite(float(height_cm)) or float(height_cm) <= 0:
            raise ValueError(f'Height must be positive cm, got {height_cm!r}')
        scr = self.canonicalise_creatinine(serum_creatinine, serum_creatinine_unit)
        return round(0.413 * float(height_cm) / scr, 1)
    
    def adjust_for_renal_function(
        self,
        drug_name: str,
        standard_dose: float,
        eGFR: Optional[float] = None,
        crCl: Optional[float] = None
    ) -> Dict[str, Any]:
        """
        Adjust medication dose based on renal function
        
        Returns adjusted dose, interval, and warnings
        """
        drug_lower = drug_name.lower()
        drug_info = None
        
        # Find drug in database
        for drug_key, drug_data in self.DRUG_DOSING_DB.items():
            if drug_key in drug_lower or drug_lower in drug_key:
                drug_info = drug_data
                break
        
        if not drug_info or not drug_info.get('renal_adjustment'):
            return {
                'adjusted_dose': standard_dose,
                'adjusted_interval': 'unchanged',
                'adjustment_reason': 'No renal adjustment needed for this medication',
                'warnings': []
            }
        
        # Use eGFR if available, otherwise CrCl
        renal_function = eGFR if eGFR is not None else crCl

        if renal_function is None or renal_function <= 0:
            # R5 / FX-015 (B-003): fail CLOSED. A renally-cleared drug with
            # unknown renal function returns NO dose, with an explicit
            # override path — never the standard dose with a warn-and-continue
            # string that callers may not surface.
            return {
                'adjusted_dose': None,
                'adjusted_interval': 'withheld',
                'adjustment_reason': 'Renal function unknown - no dose returned for renally-cleared drug',
                'warnings': ['RENAL FUNCTION UNKNOWN - dose withheld. Confirm eGFR/CrCl or supply a reasoned override.'],
                'blocked': True,
                'requiresOverride': True,
            }
        
        # Check for contraindications
        if drug_lower == 'metformin' and eGFR and eGFR < 30:
            return {
                'adjusted_dose': 0,
                'adjusted_interval': 'contraindicated',
                'adjustment_reason': 'Metformin contraindicated if eGFR < 30 mL/min/1.73m²',
                'warnings': ['DO NOT GIVE - Metformin contraindicated with severe renal impairment']
            }
        
        # Renal dosing adjustments based on CrCl/eGFR ranges
        adjustments = []
        warnings = []
        
        if renal_function >= 60:
            # Normal renal function - no adjustment
            adjusted_dose = standard_dose
            adjusted_interval = 'unchanged'
            adjustment_reason = 'Normal renal function - standard dosing'
        elif renal_function >= 30:
            # Mild to moderate impairment
            if drug_lower in ['gentamicin', 'amikacin', 'vancomycin']:
                # Extend interval for aminoglycosides
                adjusted_dose = standard_dose
                adjusted_interval = 'q24h' if standard_dose else 'extended interval'
                adjustment_reason = f'Renal function {renal_function:.1f} - extended interval dosing'
            else:
                # Reduce dose by 25-50%
                adjusted_dose = standard_dose * 0.75
                adjusted_interval = 'unchanged'
                adjustment_reason = f'Renal function {renal_function:.1f} - reduce dose by 25%'
            warnings.append('Monitor renal function closely')
        elif renal_function >= 15:
            # Moderate to severe impairment
            if drug_lower in ['gentamicin', 'amikacin', 'vancomycin']:
                adjusted_dose = standard_dose
                adjusted_interval = 'q48h'
                adjustment_reason = f'Renal function {renal_function:.1f} - extended interval (q48h)'
            else:
                adjusted_dose = standard_dose * 0.5
                adjusted_interval = 'unchanged'
                adjustment_reason = f'Renal function {renal_function:.1f} - reduce dose by 50%'
            warnings.append('Significant renal impairment - dose reduction required')
        else:
            # Severe impairment / dialysis
            if drug_lower in ['gentamicin', 'amikacin']:
                adjusted_dose = 0
                adjusted_interval = 'avoid'
                adjustment_reason = 'Severe renal impairment - consider alternative'
                warnings.append('Consider alternative antibiotic or dose after dialysis')
            else:
                adjusted_dose = standard_dose * 0.25
                adjusted_interval = 'unchanged'
                adjustment_reason = f'Severe renal impairment (eGFR {renal_function:.1f}) - reduce dose by 75%'
            warnings.append('Severe renal impairment - consult nephrology if needed')
        
        return {
            'adjusted_dose': round(adjusted_dose, 2) if adjusted_dose else 0,
            'adjusted_interval': adjusted_interval,
            'adjustment_reason': adjustment_reason,
            'warnings': warnings
        }
    
    def calculate_weight_based_dose(
        self,
        drug_name: str,
        weight_kg: float,
        dose_per_kg: Optional[float] = None
    ) -> Dict[str, Any]:
        """
        Calculate weight-based dosing.
        R5 / FX-015 (B-004): weight plausibility is a hard gate — the audit's
        700 kg input (→ 4200 mg gentamicin) is rejected, never scaled.
        """
        try:
            self.validate_dosing_inputs(None, weight_kg)
        except ValueError as exc:
            return {
                'calculated_dose': 0,
                'dose_units': 'mg',
                'errors': [str(exc)]
            }
        
        drug_lower = drug_name.lower()
        
        # Default dosing per kg if not provided
        if not dose_per_kg:
            if 'vancomycin' in drug_lower:
                dose_per_kg = 15.0  # mg/kg
            elif 'gentamicin' in drug_lower:
                dose_per_kg = 6.0
            elif 'amikacin' in drug_lower:
                dose_per_kg = 15.0
            else:
                return {
                    'calculated_dose': 0,
                    'dose_units': 'mg',
                    'errors': ['No weight-based dosing information available for this drug']
                }
        
        calculated_dose = weight_kg * dose_per_kg
        
        # Round to practical dosing amounts
        if calculated_dose < 50:
            calculated_dose = round(calculated_dose, 1)
        elif calculated_dose < 500:
            calculated_dose = round(calculated_dose, 0)
        else:
            calculated_dose = round(calculated_dose / 50) * 50  # Round to nearest 50mg
        
        return {
            'calculated_dose': calculated_dose,
            'dose_per_kg': dose_per_kg,
            'dose_units': 'mg',
            'weight_kg': weight_kg
        }
    
    def adjust_for_age(
        self,
        age: int,
        standard_dose: float,
        drug_name: str = ''
    ) -> Dict[str, Any]:
        """
        Age-based dose adjustments (pediatric and geriatric)
        """
        adjustments = []
        warnings = []
        adjusted_dose = standard_dose
        
        # Pediatric dosing (age < 18)
        if age < 18:
            if age < 2:
                adjusted_dose = standard_dose * 0.25
                adjustments.append('Pediatric: <2 years - reduce to 25% of adult dose')
                warnings.append('Pediatric dosing - consult pediatric references')
            elif age < 6:
                adjusted_dose = standard_dose * 0.5
                adjustments.append('Pediatric: 2-6 years - reduce to 50% of adult dose')
            elif age < 12:
                adjusted_dose = standard_dose * 0.75
                adjustments.append('Pediatric: 6-12 years - reduce to 75% of adult dose')
            else:
                adjusted_dose = standard_dose
                adjustments.append('Pediatric: 12-18 years - adult dose used')
                warnings.append(
                    'Adolescent 12-18 y: adult fraction applied without weight check - '
                    'verify against weight-based paediatric reference before prescribing')
        
        # Geriatric dosing (age >= 65)
        elif age >= 65:
            # Start with lower doses in elderly
            adjusted_dose = standard_dose * 0.75
            adjustments.append(f'Geriatric (age {age}) - consider starting at 75% of standard dose')
            warnings.append('Start low, go slow - monitor for adverse effects')
        
        return {
            'adjusted_dose': round(adjusted_dose, 2),
            'adjustments': adjustments,
            'warnings': warnings
        }
    
    @staticmethod
    def classify_hepatic_function(
        hepatic_function: Optional[str]
    ) -> Optional[str]:
        """Map free-text hepatic status to a Child-Pugh-informed band.

        R5 / FX-015 (B-004): the old matcher only understood exact strings
        ("severe", "cirrhosis", "hepatic failure"), so "moderate" or a
        Child-Pugh B value passed silently at full dose. Child-Pugh classes
        (Pugh et al., 1973: A 5-6, B 7-9, C 10-15 points) are now understood.
        Returns 'A' | 'B' | 'C' | None (unknown/unimpaired).
        """
        if not hepatic_function:
            return None
        text = str(hepatic_function).strip().lower()
        if any(token in text for token in (
                'child-pugh c', 'child pugh c', 'childs-pugh c', 'cp-c', 'cp c',
                'class c', 'cirrhosis', 'hepatic failure', 'liver failure',
                'decompensat', 'severe')):
            return 'C'
        if any(token in text for token in (
                'child-pugh b', 'child pugh b', 'cp-b', 'cp b', 'class b',
                'moderate')):
            return 'B'
        if any(token in text for token in (
                'child-pugh a', 'child pugh a', 'cp-a', 'cp a', 'class a',
                'mild')):
            return 'A'
        return None

    def recommend_dosing(
        self,
        drug_name: str,
        patient_age: int,
        patient_weight_kg: Optional[float] = None,
        patient_gender: Optional[str] = None,
        eGFR: Optional[float] = None,
        serum_creatinine: Optional[float] = None,
        serum_creatinine_unit: str = 'mg/dL',
        crCl: Optional[float] = None,
        hepatic_function: Optional[str] = None,
        standard_dose: Optional[float] = None,
        height_cm: Optional[float] = None
    ) -> Dict[str, Any]:
        """
        Comprehensive dosing recommendation considering all factors
        
        Returns:
            recommended_dose: Final recommended dose
            frequency: Dosing frequency
            adjustments: List of adjustments made
            warnings: Clinical warnings
            monitoring: Required monitoring
        """
        drug_lower = drug_name.lower()
        drug_info = None
        
        # Find drug in database
        for drug_key, drug_data in self.DRUG_DOSING_DB.items():
            if drug_key in drug_lower or drug_lower in drug_key:
                drug_info = drug_data
                break
        
        # R5 / FX-015 (B-004): plausibility gates fail closed, never scaled.
        try:
            self.validate_dosing_inputs(patient_age, patient_weight_kg)
        except ValueError as exc:
            return {
                'recommended_dose': 0,
                'frequency': 'withheld',
                'adjustments': [],
                'warnings': [f'Implausible input - no dose returned: {exc}'],
                'monitoring': [],
                'drug_name': drug_name,
                'base_dose': standard_dose or 0,
                'blocked': True,
                'requiresOverride': True,
            }

        # Get standard dose from database or use provided
        if not standard_dose:
            if drug_info:
                # Parse standard dose from database (e.g., "15-20 mg/kg")
                dose_str = drug_info.get('standard_dose', '')
                if 'mg/kg' in dose_str:
                    # Extract mg/kg value
                    try:
                        dose_range = dose_str.split('mg/kg')[0].strip()
                        if '-' in dose_range:
                            dose_min, dose_max = dose_range.split('-')
                            dose_per_kg = (float(dose_min) + float(dose_max)) / 2
                        else:
                            dose_per_kg = float(dose_range)

                        if patient_weight_kg:
                            standard_dose = patient_weight_kg * dose_per_kg
                        else:
                            standard_dose = None
                    except:
                        standard_dose = None
                elif ' mg' in dose_str or dose_str.endswith('mg'):
                    # Fixed (non-weight-based) range, e.g. "500-1000 mg" —
                    # take the midpoint so a real number is returned instead
                    # of silently falling through to 0 (which reads as "give
                    # a zero dose" rather than "not weight-based").
                    try:
                        dose_range = dose_str.replace('mg', '').strip()
                        if '-' in dose_range:
                            dose_min, dose_max = dose_range.split('-')
                            standard_dose = (float(dose_min) + float(dose_max)) / 2
                        else:
                            standard_dose = float(dose_range)
                    except:
                        standard_dose = None
        
        if not standard_dose:
            standard_dose = 0  # Default if cannot determine
        
        all_adjustments = []
        all_warnings = []
        final_dose = standard_dose
        dosing_interval = drug_info.get('dosing_interval', 'as directed') if drug_info else 'as directed'
        
        # 1. Weight-based dosing
        if drug_info and drug_info.get('weight_based') and patient_weight_kg:
            weight_dose = self.calculate_weight_based_dose(drug_name, patient_weight_kg)
            if weight_dose.get('calculated_dose'):
                final_dose = weight_dose['calculated_dose']
                all_adjustments.append(f"Weight-based: {weight_dose['calculated_dose']} mg ({weight_dose.get('dose_per_kg', 'N/A')} mg/kg)")
        
        # 2. Age-based adjustments
        if patient_age:
            age_adj = self.adjust_for_age(patient_age, final_dose, drug_name)
            if age_adj['adjusted_dose'] != final_dose:
                final_dose = age_adj['adjusted_dose']
                all_adjustments.extend(age_adj['adjustments'])
                all_warnings.extend(age_adj['warnings'])
        
        # 3. Calculate CrCl if not provided but we have the data.
        # R5 / FX-015 (B-004, B-013): Cockcroft-Gault is NOT validated in
        # children — paediatric callers get Schwartz eGFR (when height is
        # available) plus an explicit warning, never a silent CG value.
        if not crCl and not eGFR:
            if patient_age is not None and patient_age < 18:
                if height_cm and serum_creatinine:
                    try:
                        eGFR = self.calculate_egfr_schwartz(
                            height_cm, serum_creatinine, serum_creatinine_unit)
                        all_adjustments.append(
                            f"Paediatric Schwartz eGFR: {eGFR:.1f} mL/min/1.73m²")
                    except ValueError as exc:
                        all_warnings.append(f'Schwartz eGFR unavailable: {exc}')
                all_warnings.append(
                    'Cockcroft-Gault is not validated in children - Schwartz '
                    'eGFR preferred; neonatal values require specialist review')
            if patient_age and patient_weight_kg and serum_creatinine:
                crCl = self.calculate_creatinine_clearance(
                    patient_age,
                    patient_gender or 'unknown',
                    patient_weight_kg,
                    serum_creatinine,
                    serum_creatinine_unit
                )
                all_adjustments.append(f"Calculated CrCl: {crCl:.1f} mL/min")
        
        # 4. Renal function adjustments.
        # R5 / FX-015 (B-003): when the drug is renally cleared and NO renal
        # data exists at all, the fail-closed branch of
        # adjust_for_renal_function applies — no dose, explicit override.
        if drug_info and drug_info.get('renal_adjustment'):
            renal_adj = self.adjust_for_renal_function(drug_name, final_dose, eGFR, crCl)
            if renal_adj.get('blocked'):
                return {
                    'recommended_dose': None,
                    'frequency': renal_adj['adjusted_interval'],
                    'adjustments': all_adjustments + [renal_adj['adjustment_reason']],
                    'warnings': list(set(all_warnings + renal_adj['warnings'])),
                    'monitoring': renal_adj.get('monitoring', drug_info.get('monitoring', [])),
                    'drug_name': drug_name,
                    'base_dose': standard_dose,
                    'blocked': True,
                    'requiresOverride': True,
                }
            if renal_adj['adjusted_dose'] != final_dose:
                final_dose = renal_adj['adjusted_dose']
                if renal_adj['adjusted_interval'] != 'unchanged':
                    dosing_interval = renal_adj['adjusted_interval']
                all_adjustments.append(renal_adj['adjustment_reason'])
                all_warnings.extend(renal_adj['warnings'])
        
        # 5. Hepatic function considerations.
        # R5 / FX-015 (B-004): Child-Pugh-informed bands (Pugh et al., 1973).
        # Dosing fractions here are conservative operational defaults, NOT
        # drug-specific guidance — every band requires pharmacist/specialist
        # verification (see NEEDS_CLINICAL_REVIEW.md). Moderate impairment
        # (Child-Pugh B) no longer passes silently at full dose.
        hepatic_band = self.classify_hepatic_function(hepatic_function)
        if hepatic_band == 'B':
            final_dose = final_dose * 0.5
            all_adjustments.append(
                'Moderate hepatic impairment (Child-Pugh B) - reduce dose by 50%')
            all_warnings.append(
                'Child-Pugh B: verify against drug-specific hepatic guidance; monitor for toxicity')
        elif hepatic_band == 'C':
            final_dose = final_dose * 0.5
            all_adjustments.append(
                'Severe hepatic impairment (Child-Pugh C) - reduce dose by 50%')
            all_warnings.append(
                'Child-Pugh C: avoid hepatically-cleared drugs if possible - specialist review required')
        elif hepatic_band == 'A':
            all_adjustments.append(
                'Mild hepatic impairment (Child-Pugh A) - standard dose with monitoring')
            all_warnings.append('Monitor for hepatic toxicity')

        # 6. Per-drug maximum daily dose (R5 / FX-015 B-004). A computed dose
        # above the interim table is REJECTED, never silently capped — a 10x
        # overdose must surface, not be quietly trimmed.
        max_daily = None
        for drug_key, cap in self.MAX_DAILY_DOSE_MG.items():
            if drug_key in drug_lower or drug_lower in drug_key:
                max_daily = cap
                break
        if max_daily is not None and final_dose and final_dose > max_daily:
            return {
                'recommended_dose': 0,
                'frequency': 'withheld',
                'adjustments': all_adjustments + [
                    f'Computed dose {final_dose:.1f} mg exceeds interim maximum '
                    f'{max_daily:.1f} mg/day for {drug_name}'],
                'warnings': list(set(all_warnings + [
                    f'DOSE EXCEEDS MAXIMUM ({final_dose:.1f} mg > {max_daily:.1f} mg/day) - '
                    'dose withheld. Verify weight, units, and indication with a pharmacist.']),
                ),
                'monitoring': drug_info.get('monitoring', []) if drug_info else [],
                'drug_name': drug_name,
                'base_dose': standard_dose,
                'blocked': True,
                'requiresOverride': True,
            }

        # Get monitoring requirements
        monitoring = drug_info.get('monitoring', []) if drug_info else []

        return {
            'recommended_dose': round(final_dose, 2) if final_dose else 0,
            'frequency': dosing_interval,
            'adjustments': all_adjustments,
            'warnings': list(set(all_warnings)),  # Remove duplicates
            'monitoring': monitoring,
            'drug_name': drug_name,
            'base_dose': standard_dose
        }

