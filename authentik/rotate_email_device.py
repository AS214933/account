"""Helper embedded in the h11-contact-confirm-email expression policy.

Call only after the existing ownership, OTP and unique-address checks, while
holding the active owner's row lock in the same transaction as the email save.
Never attach this as a standalone policy or run it from the policy tester.
"""


def rotate_email_device(owner, previous, address):
    from django.db import connection
    from django.utils.timezone import now
    from authentik.stages.authenticator_email.models import EmailDevice

    if not connection.in_atomic_block or owner.email != previous or not address:
        return False
    devices = list(EmailDevice.objects.select_for_update().filter(user_id=owner.pk)[:2])
    if EmailDevice.objects.filter(email__iexact=address).exclude(user_id=owner.pk).exists():
        return False
    if not devices:
        return True
    device = devices[0]
    if (
        len(devices) != 1 or not previous or device.email != previous
        or not device.confirmed or device.stage.name != "h11-email-mfa"
    ):
        return False
    device.email = address
    device.token = None
    device.valid_until = now()
    device.save(update_fields=["email", "token", "valid_until"])
    return True
