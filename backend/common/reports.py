"""Reports about things that aren't listings (lost and found posts, boarding offers): filed against the account, so staff see them in the usual reports queue."""
from post import moderation
from post.models import Report


def report_to_staff(request, account, what):
    reason, details = moderation.read_report(request.data)
    text = f'{what}\n{details}'.strip()[:1000]
    if not Report.objects.filter(reporter=request.user, reported_account=account, status=Report.Status.PENDING, details=text).exists():
        Report.objects.create(reporter=request.user, reported_account=account, reason=reason, details=text)
