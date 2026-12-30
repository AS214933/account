"""Run in a separate Python process with Django and PyYAML. No production access."""

import sys
from datetime import timedelta
from pathlib import Path
from textwrap import indent
from types import ModuleType, SimpleNamespace
from unittest.mock import patch

import django
import yaml
from django.conf import settings

settings.configure(
    INSTALLED_APPS=[],
    DATABASES={"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}},
    USE_TZ=True,
)
django.setup()

from django.db import connection, models, transaction
from django.utils.timezone import now

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "authentik"))
from rotate_email_device import rotate_email_device


class User(models.Model):
    email = models.EmailField()
    type = models.TextField(default="internal")
    is_active = models.BooleanField(default=True)
    is_authenticated = True

    class Meta:
        app_label = "fixture"


class Flow(models.Model):
    slug = models.TextField()

    class Meta:
        app_label = "fixture"


class AuthenticatorEmailStage(models.Model):
    name = models.TextField(unique=True)
    use_global_settings = models.BooleanField(default=False)
    configure_flow = models.ForeignKey(Flow, on_delete=models.PROTECT, null=True)

    class Meta:
        app_label = "fixture"


class EmailDevice(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    stage = models.ForeignKey(AuthenticatorEmailStage, on_delete=models.PROTECT)
    email = models.EmailField()
    confirmed = models.BooleanField(default=True)
    token = models.TextField(null=True)
    valid_until = models.DateTimeField(default=now)
    last_used = models.DateTimeField(auto_now=True)
    throttle = models.IntegerField(default=2)

    class Meta:
        app_label = "fixture"
        unique_together = (("user", "email"),)


def setup_guard():
    # Parse nodes without constructing tags or resolving any instance values.
    tree = yaml.compose((root / "authentik/h11-email-mfa.yaml").read_text(encoding="utf-8"), Loader=yaml.SafeLoader)
    def field(node, key):
        return next(value for name, value in node.value if name.value == key)

    policy = field(tree, "entries").value[3]
    expression = field(field(policy, "attrs"), "expression").value
    scope = {}
    exec("def guard(request, context):\n" + indent(expression, "    "), scope)
    return scope["guard"]


def verify():
    guard = setup_guard()
    stage = AuthenticatorEmailStage.objects.create(name="h11-email-mfa")
    flow = Flow.objects.create(slug="h11-email-mfa-setup")
    other_stage = AuthenticatorEmailStage.objects.create(name="other")
    owner = User.objects.create(email="one@example.org")
    other = User.objects.create(email="other@example.org")
    request = SimpleNamespace(http_request=SimpleNamespace(user=owner))
    key = "goauthentik.io/stages/authenticator_email/email_device"
    old = owner.email
    address = "new@example.org"
    assert not guard(request, {})
    stage.configure_flow = flow
    stage.save()
    assert guard(request, {"pending_user": owner})
    assert not guard(request, {"pending_user": other})
    assert not guard(request, {key: SimpleNamespace(user_id=owner.pk, email=address)})
    assert not guard(request, {key: SimpleNamespace(user_id=other.pk, email=old)})
    assert guard(request, {key: SimpleNamespace(user_id=owner.pk, email=old)})
    User.objects.filter(pk=owner.pk).update(email=address)
    assert not guard(request, {})
    User.objects.filter(pk=owner.pk).update(email=old, type="service_account")
    assert not guard(request, {})
    User.objects.filter(pk=owner.pk).update(type="external", is_active=False)
    assert not guard(request, {})
    User.objects.filter(pk=owner.pk).update(is_active=True)
    User.objects.filter(pk=other.pk).update(email=old.upper())
    assert not guard(request, {})
    User.objects.filter(pk=other.pk).update(email=other.email)
    assert guard(request, {})

    def rotate():
        current = User.objects.select_for_update().get(pk=owner.pk)
        if not rotate_email_device(current, old, address):
            return False
        current.email = address
        current.save()
        return True

    assert not rotate_email_device(owner, old, address)
    with transaction.atomic():
        assert rotate()
        assert not EmailDevice.objects.exists()
        transaction.set_rollback(True)
    device = EmailDevice.objects.create(
        user=owner, stage=stage, email=old, token="fixture", valid_until=now() + timedelta(minutes=5)
    )
    assert not guard(request, {})
    last_used = device.last_used
    with transaction.atomic():
        assert rotate()
        transaction.set_rollback(True)
    device.refresh_from_db()
    assert device.email == old and device.token == "fixture"
    for changes in ({"confirmed": False}, {"stage": other_stage}, {"email": "stale@example.org"}):
        with transaction.atomic():
            EmailDevice.objects.filter(pk=device.pk).update(**changes)
            assert not rotate()
            transaction.set_rollback(True)
    for user in (owner, other):
        with transaction.atomic():
            EmailDevice.objects.create(user=user, stage=other_stage, email=address.upper())
            assert not rotate()
            transaction.set_rollback(True)
    with transaction.atomic():
        assert rotate()
    device.refresh_from_db()
    owner.refresh_from_db()
    assert device.email == owner.email == address
    assert device.confirmed and device.last_used == last_used and device.throttle == 2
    assert device.token is None and device.valid_until <= now()
    assert EmailDevice.objects.count() == 1


if __name__ == "__main__":
    with connection.schema_editor() as schema:
        for model in (User, Flow, AuthenticatorEmailStage, EmailDevice):
            schema.create_model(model)
    core = ModuleType("authentik.core.models")
    core.User = User
    mail = ModuleType("authentik.stages.authenticator_email.models")
    mail.EmailDevice = EmailDevice
    mail.AuthenticatorEmailStage = AuthenticatorEmailStage
    with patch.dict(sys.modules, {core.__name__: core, mail.__name__: mail}):
        verify()
    print("Email setup eligibility, conflicts, rotation, rollback and OTP invalidation passed.")
