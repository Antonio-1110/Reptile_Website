from django.db import models

from account.models import Account


class SavedReply(models.Model):
    """
    A seller's ready answer to a question buyers often ask ("Is it eating?", "Can you ship?"), to copy
    into a LINE chat or a reply on the site. Private to the seller, so it may hold their own contact
    details; text they paste into a public place is still checked there (common/contact_text.py).
    """
    account = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='saved_replies')
    title = models.CharField(max_length=60)
    body = models.TextField(max_length=1000)
    position = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'Saved reply'
        verbose_name_plural = 'Saved replies'
        ordering = ['position', 'id']

    def __str__(self):
        return f'{self.account}: {self.title}'
