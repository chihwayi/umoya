"""
Risk Scoring Algorithms
Cardiovascular risk, readmission risk, medication adherence risk calculations
"""
from typing import Dict, List, Optional, Any
import math


class RiskScoringEngine:
    """Patient risk scoring algorithms"""
    
    def calculate_framingham_risk(
        self,
        age: int,
        gender: str,
        total_cholesterol: float,
        hdl_cholesterol: float,
        systolic_bp: int,
        smoker: bool = False,
        diabetes: bool = False,
        on_bp_medication: bool = False
    ) -> Dict[str, Any]:
        """
        Framingham Risk Score for 10-year cardiovascular risk
        
        Returns:
            risk_score: 0-100%
            risk_level: low (<10%), moderate (10-20%), high (>20%)
            factors: Contributing risk factors
        """
        if not all([age, gender, total_cholesterol, hdl_cholesterol, systolic_bp]):
            return {
                'overall_score': 0.0,
                'risk_level': 'unknown',
                'factors': [{'factor': 'Incomplete data', 'impact': 'Cannot calculate Framingham risk'}],
                'recommendations': ['Complete lipid panel and blood pressure for risk assessment']
            }

        # R5 / FX-027 (B-014): converged on ONE algorithm — the Framingham
        # ATP III points table (Wilson et al., Circulation 1998; NIH ATP III,
        # JAMA 2001), shared with the EHR-side cvd-risk.ts module. The old
        # simplified multipliers and the 40% cap are deleted, not adjusted.
        # This remains an UNVALIDATED estimate (see NEEDS_CLINICAL_REVIEW.md).
        points, risk_pct, label = _framingham_atp_iii_points(
            int(age), str(gender), bool(smoker), systolic_bp,
            bool(on_bp_medication), float(total_cholesterol), float(hdl_cholesterol),
        )
        risk_level = 'high' if risk_pct >= 20 else 'moderate' if risk_pct >= 10 else 'low'
        factors = [{'factor': f'ATP III points total: {points} ({label} 10-year hard-CHD risk)', 'impact': 'major' if risk_level == 'high' else 'moderate'}]
        if diabetes:
            factors.append({'factor': 'Diabetes: major CVD risk factor outside the ATP III points model — manage per diabetes guidance', 'impact': 'major'})
        return {
            'overall_score': risk_pct,
            '10_yr_chd_risk': label,
            'risk_level': risk_level,
            'points': points,
            'factors': factors,
            'recommendations': [
                'Unvalidated estimate — not for triage or clinical decision-making.',
                'High estimated risk: discuss statin therapy, BP control, smoking cessation with a clinician.',
            ],
            'disclaimer': 'Unvalidated estimate — not for triage or clinical decision-making.',
            'model': 'Framingham ATP III points table (unvalidated estimate)',
        }

    
    def calculate_readmission_risk(
        self,
        age: int,
        number_of_medications: int,
        number_of_comorbidities: int,
        previous_admissions: int = 0,
        emergency_department_visits: int = 0
    ) -> Dict[str, Any]:
        """
        Hospital readmission risk calculator
        
        Returns:
            risk_score: 0-100%
            risk_level: low, moderate, high, critical
        """
        risk_score = 0
        factors = []
        
        # Age factor
        if age >= 75:
            risk_score += 20
            factors.append({'factor': 'Age ≥75', 'impact': 'moderate'})
        elif age >= 65:
            risk_score += 10
            factors.append({'factor': 'Age ≥65', 'impact': 'mild'})
        
        # Polypharmacy
        if number_of_medications >= 10:
            risk_score += 25
            factors.append({'factor': f'Polypharmacy ({number_of_medications} medications)', 'impact': 'major'})
        elif number_of_medications >= 5:
            risk_score += 10
            factors.append({'factor': f'Multiple medications ({number_of_medications})', 'impact': 'moderate'})
        
        # Comorbidities
        if number_of_comorbidities >= 5:
            risk_score += 20
            factors.append({'factor': f'Multiple comorbidities ({number_of_comorbidities})', 'impact': 'major'})
        elif number_of_comorbidities >= 3:
            risk_score += 10
            factors.append({'factor': f'Comorbidities ({number_of_comorbidities})', 'impact': 'moderate'})
        
        # Previous admissions
        if previous_admissions >= 3:
            risk_score += 30
            factors.append({'factor': f'History of frequent admissions ({previous_admissions})', 'impact': 'major'})
        elif previous_admissions >= 1:
            risk_score += 15
            factors.append({'factor': f'Previous admission ({previous_admissions})', 'impact': 'moderate'})
        
        # ED visits
        if emergency_department_visits >= 2:
            risk_score += 15
            factors.append({'factor': f'Frequent ED visits ({emergency_department_visits})', 'impact': 'moderate'})
        
        # Cap at 100
        risk_score = min(risk_score, 100)
        
        # Determine risk level
        if risk_score >= 60:
            risk_level = 'critical'
            recommendations = [
                'Very high readmission risk - intensive discharge planning needed',
                'Consider home health services',
                'Medication reconciliation essential',
                'Follow-up within 48 hours',
                'Patient education and caregiver support'
            ]
        elif risk_score >= 40:
            risk_level = 'high'
            recommendations = [
                'High readmission risk',
                'Ensure medication understanding',
                'Schedule follow-up within 7 days',
                'Coordinate with primary care'
            ]
        elif risk_score >= 20:
            risk_level = 'moderate'
            recommendations = [
                'Moderate readmission risk',
                'Standard discharge planning',
                'Follow-up within 14 days'
            ]
        else:
            risk_level = 'low'
            recommendations = [
                'Low readmission risk',
                'Standard discharge instructions',
                'Routine follow-up'
            ]
        
        return {
            'overall_score': risk_score,
            'risk_level': risk_level,
            'factors': factors,
            'recommendations': recommendations,
            'model': 'Readmission Risk Score'
        }
    
    def calculate_adherence_risk(
        self,
        number_of_medications: int,
        medication_frequency: List[str],  # e.g., ['once daily', 'twice daily', 'three times daily']
        patient_age: Optional[int] = None,
        cognitive_impairment: bool = False,
        cost_concerns: bool = False
    ) -> Dict[str, Any]:
        """
        Medication adherence risk assessment
        
        Returns:
            risk_score: 0-100%
            risk_level: low, moderate, high
        """
        risk_score = 0
        factors = []
        
        # Number of medications
        if number_of_medications >= 10:
            risk_score += 30
            factors.append({'factor': f'Complex regimen ({number_of_medications} medications)', 'impact': 'major'})
        elif number_of_medications >= 5:
            risk_score += 15
            factors.append({'factor': f'Multiple medications ({number_of_medications})', 'impact': 'moderate'})
        
        # Dosing frequency complexity
        complex_dosing = sum(1 for freq in medication_frequency if 'three times' in freq.lower() or 'four times' in freq.lower())
        if complex_dosing >= 2:
            risk_score += 20
            factors.append({'factor': f'Complex dosing schedule ({complex_dosing} TID/QID medications)', 'impact': 'moderate'})
        elif complex_dosing >= 1:
            risk_score += 10
            factors.append({'factor': 'Complex dosing schedule', 'impact': 'mild'})
        
        # Age
        if patient_age and patient_age >= 75:
            risk_score += 15
            factors.append({'factor': 'Advanced age', 'impact': 'moderate'})
        
        # Cognitive impairment
        if cognitive_impairment:
            risk_score += 25
            factors.append({'factor': 'Cognitive impairment', 'impact': 'major'})
        
        # Cost concerns
        if cost_concerns:
            risk_score += 20
            factors.append({'factor': 'Cost/accessibility concerns', 'impact': 'moderate'})
        
        risk_score = min(risk_score, 100)
        
        # Determine risk level
        if risk_score >= 50:
            risk_level = 'high'
            recommendations = [
                'High risk of medication non-adherence',
                'Simplify regimen if possible',
                'Consider medication synchronization',
                'Provide pill boxes or blister packs',
                'Involve caregiver/family',
                'Regular adherence monitoring'
            ]
        elif risk_score >= 30:
            risk_level = 'moderate'
            recommendations = [
                'Moderate adherence risk',
                'Simplify dosing schedule if possible',
                'Patient education on importance',
                'Use medication reminders'
            ]
        else:
            risk_level = 'low'
            recommendations = [
                'Low adherence risk',
                'Maintain current regimen',
                'Routine adherence checks'
            ]
        
        return {
            'overall_score': risk_score,
            'risk_level': risk_level,
            'factors': factors,
            'recommendations': recommendations,
            'model': 'Medication Adherence Risk'
        }


def _framingham_atp_iii_points(age, sex, smoker, sbp, on_bp_meds, total_chol_mmol, hdl_mmol):
    """Framingham ATP III points table — shared with EHR cvd-risk.ts.

    Sources: Wilson PWF et al., Circulation 1998; NIH ATP III executive
    summary, JAMA 2001. Cholesterol inputs in mmol/L (local lab unit),
    converted at 38.67 mg/dL per mmol/L. Returns (points, risk_pct, label);
    risk_pct 30 means ">=30%" (ATP III top band, honestly covered — no cap).
    Raises ValueError outside the validated 20-79 age range or on
    non-positive inputs (fail closed, never a guessed low).
    """
    age = int(age)
    if age < 20 or age > 79:
        raise ValueError(f"Framingham ATP III is validated for ages 20-79, got {age}")
    for name, value in (("sbp", sbp), ("total_cholesterol", total_chol_mmol), ("hdl", hdl_mmol)):
        if value is None or float(value) <= 0:
            raise ValueError(f"Framingham estimate requires a positive {name}")
    female = str(sex or "").strip().lower() in ("female", "f")
    chol = float(total_chol_mmol) * 38.67
    hdl = float(hdl_mmol) * 38.67
    sbp = float(sbp)

    age_idx = (0 if age < 35 else 1 if age < 40 else 2 if age < 45 else 3 if age < 50
               else 4 if age < 55 else 5 if age < 60 else 6 if age < 65 else 7 if age < 70
               else 8 if age < 75 else 9)
    points = [-9, -4, 0, 3, 6, 8, 10, 11, 12, 13][age_idx] if not female \
        else [-7, -3, 0, 3, 6, 8, 10, 12, 14, 16][age_idx]

    tc_row = 0 if chol < 160 else 1 if chol < 200 else 2 if chol < 240 else 3 if chol < 280 else 4
    tc_col = 0 if age < 40 else 1 if age < 50 else 2 if age < 60 else 3 if age < 70 else 4
    tc_tables = {
        False: [[0, 0, 0, 0, 0], [4, 3, 2, 1, 0], [7, 5, 3, 1, 0],
                [9, 6, 4, 2, 1], [11, 8, 5, 3, 1]],
        True: [[0, 0, 0, 0, 0], [4, 3, 2, 1, 1], [8, 6, 4, 2, 1],
               [11, 8, 5, 3, 2], [13, 10, 7, 4, 2]],
    }
    points += tc_tables[female][tc_row][tc_col]

    if smoker:
        points += [8, 5, 3, 1, 1][tc_col] if not female else [9, 7, 4, 2, 1][tc_col]

    points += -1 if hdl >= 60 else 0 if hdl >= 50 else 1 if hdl >= 40 else 2

    sbp_tables = {
        (False, False): [0, 0, 1, 1, 2],
        (False, True): [0, 1, 2, 2, 3],
        (True, False): [0, 1, 2, 3, 4],
        (True, True): [0, 3, 4, 5, 6],
    }
    sbp_row = 0 if sbp < 120 else 1 if sbp < 130 else 2 if sbp < 140 else 3 if sbp < 160 else 4
    points += sbp_tables[(female, bool(on_bp_meds))][sbp_row]

    risk_tables = {
        False: [(0, 1), (5, 2), (7, 3), (8, 4), (9, 5), (10, 6), (11, 8),
                (12, 10), (13, 12), (14, 16), (15, 20), (16, 25), (17, 30)],
        True: [(9, 1), (13, 2), (15, 3), (16, 4), (17, 5), (18, 6), (19, 8),
               (20, 11), (21, 14), (22, 17), (23, 22), (24, 27), (25, 30)],
    }
    table = risk_tables[female]
    if points < table[0][0]:
        return points, 1, "<1%"
    for i, (cut, pct) in enumerate(table):
        if points == cut:
            return points, pct, ">=30%" if pct >= 30 else f"{pct}%"
        if points < cut:
            return points, table[i - 1][1], f"{table[i - 1][1]}%"
    return points, 30, ">=30%"
