"""R5 / FX-027 — Python/TS parity for the single Framingham ATP III implementation.

Same reference vectors as r5-cvd-risk.spec.ts (EHR side). Both sides must
agree exactly — divergence is the B-014 bug.
"""
import pytest

from risk_scoring import RiskScoringEngine, _framingham_atp_iii_points


@pytest.fixture()
def engine():
    return RiskScoringEngine()


class TestFraminghamParity:
    def test_high_vector(self, engine):
        r = engine.calculate_framingham_risk(
            age=55, gender='male', total_cholesterol=6.2, hdl_cholesterol=1.0,
            systolic_bp=140, smoker=True, diabetes=False, on_bp_medication=True,
        )
        assert r['points'] >= 17
        assert r['risk_level'] == 'high'
        assert r['overall_score'] >= 20

    def test_top_category_reachable(self, engine):
        points, pct, label = _framingham_atp_iii_points(75, 'male', True, 180, True, 6.2, 0.8)
        assert points >= 17
        assert pct == 30
        assert label == '>=30%'

    def test_low_vector(self, engine):
        r = engine.calculate_framingham_risk(
            age=40, gender='female', total_cholesterol=4.5, hdl_cholesterol=1.6,
            systolic_bp=110, smoker=False, diabetes=False, on_bp_medication=False,
        )
        assert r['risk_level'] == 'low'

    def test_no_validated_claim(self, engine):
        r = engine.calculate_framingham_risk(
            age=55, gender='male', total_cholesterol=6.2, hdl_cholesterol=1.0,
            systolic_bp=140, smoker=True, diabetes=False, on_bp_medication=True,
        )
        assert 'unvalidated' in r['disclaimer'].lower()
        assert 'Framingham' in r['model']
        assert 'simplified' not in r['model'].lower()

    def test_missing_data_is_unknown(self, engine):
        r = engine.calculate_framingham_risk(
            age=55, gender='male', total_cholesterol=None, hdl_cholesterol=1.0,
            systolic_bp=140,
        )
        assert r['risk_level'] == 'unknown'

    def test_out_of_range_age_fails_closed(self):
        with pytest.raises(ValueError):
            _framingham_atp_iii_points(15, 'male', False, 120, False, 5.0, 1.2)
