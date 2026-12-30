"""Offline tests using synthetic user metadata. No Django or database required."""

import unittest
from dataclasses import replace
from types import SimpleNamespace

from scripts.authentik_email_mfa import STAGE, VerifiedMailbox, decide


class TestEmailMfa(unittest.TestCase):
    def setUp(self):
        self.user = SimpleNamespace(
            uuid="unique-fixture",
            type="internal",
            email="current@example.org",
            last_updated="current-snapshot",
            is_superuser=False,
            is_active=True,
            has_perm=lambda _: False,
        )
        self.proof = VerifiedMailbox(
            self.user.uuid, self.user.email, self.user.last_updated, "reviewed-history"
        )
        self.device = SimpleNamespace(
            email=self.user.email, confirmed=True, stage=SimpleNamespace(name=STAGE)
        )

    def check(self, *devices, ordinary=True, duplicate=False):
        return decide(self.user, self.proof, ordinary, devices, duplicate)

    def test_both_enrollments_and_history(self):
        for source in ["reviewed-history", "h11-public-enrollment", "h11-internal-enrollment"]:
            self.proof = replace(self.proof, source=source)
            for kind in ("external", "internal"):
                self.user.type = kind
                self.assertEqual(self.check(), "create")

    def test_proof_must_bind_to_the_current_user_and_address(self):
        for field in [
            {"user_uuid": "another-user"},
            {"address": "old@example.org"},
            {"source": "self-reported"},
            {"revision": "previous-snapshot"},
        ]:
            self.assertEqual(
                decide(self.user, replace(self.proof, **field), True, [], False),
                "missing-or-stale-proof",
            )
        self.proof = None
        self.assertEqual(self.check(), "missing-or-stale-proof")

    def test_service_accounts_and_inactive_users(self):
        for kind in ("service_account", "internal_service_account", "unknown"):
            self.user.type = kind
            self.assertEqual(self.check(), "inactive-or-service")
        self.user.type = "internal"
        self.user.is_active = False
        self.assertEqual(self.check(), "inactive-or-service")

    def test_unreviewed_and_privileged_accounts(self):
        for ordinary in (False, None, "True", 1):
            self.assertEqual(self.check(ordinary=ordinary), "privileged-or-unreviewed")
        self.user.is_superuser = True
        self.assertEqual(self.check(), "privileged-or-unreviewed")
        self.user.is_superuser = False
        self.user.has_perm = lambda name: name == "authentik_rbac.access_admin_interface"
        self.assertEqual(self.check(), "privileged-or-unreviewed")

    def test_no_silent_replacement_or_confirmation(self):
        self.assertEqual(self.check(self.device), "already-configured")
        self.assertEqual(self.check(self.device, self.device), "review-multiple-devices")
        self.assertEqual(self.check(duplicate=True), "shared-address")
        self.device.confirmed = False
        self.assertEqual(self.check(self.device), "review-unconfirmed")
        self.user.email = ""
        self.assertEqual(self.check(), "missing-or-invalid-address")

    def test_rotate_only_our_confirmed_device_from_the_proven_previous_address(self):
        self.device.email = "old@example.org"
        self.assertEqual(self.check(self.device), "review-address-conflict")
        self.proof = replace(self.proof, source="h11-email-change", previous_address="other@example.org")
        self.assertEqual(self.check(self.device), "review-address-conflict")
        self.proof = replace(self.proof, previous_address=self.device.email)
        self.assertEqual(self.check(self.device), "rotate")
        self.device.stage.name = "foreign"
        self.assertEqual(self.check(self.device), "review-address-conflict")


if __name__ == "__main__":
    unittest.main()
