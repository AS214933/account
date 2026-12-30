"""Review and apply a single trusted mailbox verification inside Authentik.

No entry point, scheduled task or connection on import. Default mode only counts
outcomes. The two callbacks must be supplied by the instance administrator, never
by a browser, a prompt field or an editable profile attribute.
"""

from collections import Counter
from dataclasses import dataclass

STAGE = "h11-email-mfa"
SOURCES = {
    "h11-public-enrollment",
    "h11-internal-enrollment",
    "h11-email-change",
    "reviewed-history",
}


@dataclass(frozen=True, repr=False)
class VerifiedMailbox:
    # Bind a server-side verification record to a fresh user snapshot.
    # The revision detects changes AFTER review. It is not evidence of ownership.
    user_uuid: str
    address: str
    revision: object
    source: str
    previous_address: str = ""


def decide(user, proof, ordinary, devices, duplicate):
    """Return one reason, without emitting any address, user id or OTP."""
    if not user.is_active or user.type not in ("internal", "external"):
        return "inactive-or-service"
    if (
        user.is_superuser
        or ordinary is not True
        or user.has_perm("authentik_rbac.access_admin_interface")
    ):
        return "privileged-or-unreviewed"
    if not user.email or user.email != user.email.strip():
        return "missing-or-invalid-address"
    if duplicate:
        return "shared-address"
    if len(devices) > 1:
        return "review-multiple-devices"
    device = devices[0] if devices else None
    if device and device.email == user.email:
        return "already-configured" if device.confirmed else "review-unconfirmed"
    if (
        not isinstance(proof, VerifiedMailbox)
        or proof.source not in SOURCES
        or proof.user_uuid != str(user.uuid)
        or proof.address != user.email
        or not proof.revision
        or proof.revision != user.last_updated
    ):
        return "missing-or-stale-proof"
    if not device:
        return "create"
    if (
        proof.source == "h11-email-change"
        and proof.previous_address == device.email
        and proof.previous_address
        and device.confirmed
        and device.stage.name == STAGE
    ):
        return "rotate"
    return "review-address-conflict"


def reconcile(user_pk, *, ordinary_user, verified_mailbox, apply=False):
    """Review one record or write within an approved server transaction.

    The change-email handler must call this within the same transaction as the
    verified user update and roll it back on any unresolved address conflict.
    """
    from django.core.exceptions import ValidationError
    from django.core.validators import validate_email
    from django.db import connection, transaction
    from django.utils.timezone import now

    from authentik.core.models import User
    from authentik.stages.authenticator_email.models import AuthenticatorEmailStage, EmailDevice

    if apply is not True and apply is not False:
        raise ValueError("apply must be a boolean")
    # The caller must own the transaction, including verification, any email
    # change and the audit trail. No standalone writes from a shell invocation.
    if apply and not connection.in_atomic_block:
        raise RuntimeError("An outer transaction is required for email MFA writes")
    with transaction.atomic():
        users = User.objects.select_for_update() if apply else User.objects
        user = users.get(pk=user_pk)
        try:
            validate_email(user.email or "")
        except ValidationError:
            if apply:
                raise
            return "missing-or-invalid-address"
        rows = EmailDevice.objects.filter(user_id=user.pk).select_related("stage")
        if apply:
            rows = rows.select_for_update(of=("self",))
        devices = list(rows[:2])
        duplicate = (
            User.objects.filter(email__iexact=user.email).exclude(pk=user.pk).exists()
            or EmailDevice.objects.filter(email__iexact=user.email).exclude(user_id=user.pk).exists()
        )
        decision = decide(user, verified_mailbox(user), ordinary_user(user), devices, duplicate)
        if apply and any(d.email != user.email for d in devices) and decision != "rotate":
            raise RuntimeError("Previous email authenticator needs review")
        if not apply or decision not in ("create", "rotate"):
            return decision
        stage = AuthenticatorEmailStage.objects.get(name=STAGE)
        if decision == "create":
            EmailDevice.objects.create(
                user=user, stage=stage, email=user.email, name="邮箱验证码", confirmed=True
            )
        else:
            # Never carry an outstanding OTP to the new address or reset throttling.
            device = devices[0]
            device.email = user.email
            device.token = None
            device.valid_until = now()
            device.save(update_fields=["email", "token", "valid_until"])
        return decision


def review_population(*, ordinary_user, verified_mailbox):
    """Source-local dry run only. Return aggregate counts, with no account data."""
    from authentik.core.models import User

    return Counter(
        reconcile(pk, ordinary_user=ordinary_user, verified_mailbox=verified_mailbox)
        for pk in User.objects.values_list("pk", flat=True).iterator()
    )
