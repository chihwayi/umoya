"""R10 / B-015 LOCK-IN — Zimbabwe national HIV testing algorithm.

The audit (audit/01_who_dak.md Step B.4) already executed
`hiv_testing_algorithm.process_test_sequence` 8/8 correct and marked it
VERIFIED. This file converts that verified behavior into a permanent
regression test so it can never silently regress. It asserts OBSERVED
behavior only; the algorithm itself is NOT modified here.

Caveat (for the record): this is Zimbabwe's national testing algorithm,
not a direct CQL derivation of the WHO HIV.B7 decision table. Alignment
between the two is by inspection, not proof, and is NOT resolved by this
sprint.
"""
import pytest

from hiv_testing_algorithm import (
    AlgorithmResult,
    ZimbabweHIVTestingAlgorithm,
)


@pytest.fixture()
def algo():
    return ZimbabweHIVTestingAlgorithm()


def t(kit, result, date="2026-01-01", by="nurse"):
    return {
        "test_kit_name": kit,
        "test_result": result,
        "test_date": date,
        "tested_by": by,
    }


class TestZimbabweAlgorithmLockIn:
    def test_single_non_reactive_is_negative(self, algo):
        out = algo.process_test_sequence([t("Determine HIV-1/2", "non_reactive")])
        assert out["algorithm_result"] == AlgorithmResult.NEGATIVE
        assert out["confidence"] == "high"

    def test_two_reactives_is_positive(self, algo):
        out = algo.process_test_sequence(
            [
                t("Determine HIV-1/2", "reactive", "2026-01-01"),
                t("Unigold HIV", "reactive", "2026-01-02"),
            ]
        )
        assert out["algorithm_result"] == AlgorithmResult.POSITIVE
        assert out["confidence"] == "high"

    def test_discordant_without_tiebreaker_is_indeterminate_with_referral(self, algo):
        out = algo.process_test_sequence(
            [
                t("Determine HIV-1/2", "reactive", "2026-01-01"),
                t("Unigold HIV", "non_reactive", "2026-01-02"),
            ]
        )
        assert out["algorithm_result"] == AlgorithmResult.INDETERMINATE
        assert out["confidence"] == "low"
        assert "laboratory" in out["next_step"].lower() or "retest" in out["next_step"].lower()

    def test_tiebreaker_reactive_is_positive(self, algo):
        out = algo.process_test_sequence(
            [
                t("Determine HIV-1/2", "reactive", "2026-01-01"),
                t("Unigold HIV", "non_reactive", "2026-01-02"),
                t("First Response HIV 1-2", "reactive", "2026-01-03"),
            ]
        )
        assert out["algorithm_result"] == AlgorithmResult.POSITIVE
        assert out["confidence"] == "high"

    def test_tiebreaker_non_reactive_is_negative(self, algo):
        out = algo.process_test_sequence(
            [
                t("Determine HIV-1/2", "reactive", "2026-01-01"),
                t("Unigold HIV", "non_reactive", "2026-01-02"),
                t("First Response HIV 1-2", "non_reactive", "2026-01-03"),
            ]
        )
        assert out["algorithm_result"] == AlgorithmResult.NEGATIVE
        assert out["confidence"] == "moderate"

    def test_invalid_first_test_requires_retest(self, algo):
        out = algo.process_test_sequence([t("Determine HIV-1/2", "invalid")])
        assert out["algorithm_result"] == AlgorithmResult.INCOMPLETE
        assert "retest" in out["next_step"].lower()

    def test_wrong_kit_at_step2_warns_but_resolves_positive(self, algo):
        out = algo.process_test_sequence(
            [
                t("Determine HIV-1/2", "reactive", "2026-01-01"),
                t("Some Other Kit", "reactive", "2026-01-02"),
            ]
        )
        assert out["algorithm_result"] == AlgorithmResult.POSITIVE
        warnings = [s.get("warning", "") for s in out["algorithm_steps"]]
        assert any("Unigold" in w or "First Response" in w for w in warnings)

    def test_inputs_are_case_insensitive(self, algo):
        out = algo.process_test_sequence(
            [
                t("determine hiv-1/2", "REACTIVE", "2026-01-01"),
                t("UNIGOLD HIV", "ReActive", "2026-01-02"),
            ]
        )
        assert out["algorithm_result"] == AlgorithmResult.POSITIVE
