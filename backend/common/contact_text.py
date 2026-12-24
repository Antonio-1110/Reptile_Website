"""
Contact details typed into public text.

A seller's phone number, email or LINE ID is never shown to someone just for asking (see AGENTS.md,
"Privacy"): buyers reach sellers through the site, so scrapers can't harvest them. That rule means
little if the same details sit in a listing's description or a shop's story, so text that anyone can
read is checked here before it's saved. Private messages between two people (an inquiry, a reply to a
wanted ad, a waitlist note) aren't checked: sharing your own details with someone you chose is fine.

It looks for Taiwan phone numbers (also written with spaces, dashes or full-width digits), emails,
LINE IDs and links, and links or handles for other messaging and social sites. It errs towards letting
text through: "line bred", prices and dates must never be refused.
"""
import re
import unicodedata

from django.utils.translation import gettext as _
from rest_framework import serializers

# Digits with the separators people put between them; at least 8 characters to be worth a look.
_NUMBER_RUN = re.compile(r'\+?\d[\d\s\-_.()/]{6,}\d')
# A Taiwan mobile (09xx xxx xxx) or landline (0x xxxx xxxx), with or without +886.
_TW_PHONE = re.compile(r'^(?:\+?886|0)(?:9\d{8}|[2-8]\d{7,8})$')
_EMAIL = re.compile(r'[\w.+-]+\s*(?:@|\(at\)|\[at\])\s*[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}', re.IGNORECASE)
# Spelled out to dodge the check above: "abc @ gmail . com", "abc at gmail dot com", "abc(at)gmail(dot)com",
# "abc 小老鼠 gmail 點 com". Each form needs something prose doesn't have (a real "@", a spelled-out "dot",
# or a dot inside a word), so "pick up at 3pm. Net weight 40 g" isn't caught.
_TLD = r'(?:com|net|org|edu|gov|tw)\b'
_AT_WORD = r'(?:[(\[]\s*at\s*[)\]]|\s+at\s+|\s*小老鼠\s*)'
_DOT_WORD = r'(?:\s*[(\[]\s*dot\s*[)\]]\s*|\s+dot\s+|\s*[點点]\s*)'
_SPELLED_EMAIL = [
    re.compile(rf'[\w.+-]+\s*@\s*[\w-]+(?:\s*\.\s*[\w-]+)*\s*\.\s*{_TLD}', re.IGNORECASE),
    re.compile(rf'[\w.+-]+(?:@|{_AT_WORD})[\w-]+(?:(?:\.|{_DOT_WORD})[\w-]+)*{_DOT_WORD}{_TLD}', re.IGNORECASE),
    re.compile(rf'[\w.+-]+{_AT_WORD}[\w-]+(?:\.[\w-]+)*\.{_TLD}', re.IGNORECASE),
]
# Digits written as Chinese numerals or keycap emoji ("零九一二…", "0️⃣9️⃣…") still spell a phone number.
_DIGIT_WORDS = str.maketrans({
    **{ch: str(n) for n, ch in enumerate('零一二三四五六七八九')},
    **{ch: str(n) for n, ch in enumerate('〇壹貳參肆伍陸柒捌玖')},
    '○': '0', '洞': '0', '么': '1', '兩': '2', '贰': '2', '叁': '3',
})
_KEYCAP = re.compile('[\ufe0f\u20e3]')
_LINE = [
    # LINE: links, "LINE ID", "LINE: abc", "line@abc", and the Chinese ways of saying "add my LINE".
    re.compile(r'(?:line\.me|lin\.ee|page\.line\.me)/', re.IGNORECASE),
    re.compile(r'\bline\s*id\b', re.IGNORECASE),
    re.compile(r'(?<!blood )\bline\s*[:：=]\s*@?[\w.-]{3,}', re.IGNORECASE),
    re.compile(r'(?:\bline|賴)\s*@\s*[\w.-]{3,}', re.IGNORECASE),
    # "LINE me: abc", "line我: abc", "賴我 @abc".
    re.compile(r'(?:\bline|賴)\s*(?:me|我)\s*[:：=@]\s*@?[\w.-]{3,}', re.IGNORECASE),
    re.compile(r'[加私密]\s*(?:line|賴|LINE)|賴\s*[:：]|官方帳號\s*[:：]', re.IGNORECASE),
    # "LINE abc123", "賴 gecko_88": an ID right after the word, with no colon. Only IDs with a digit or
    # underscore count, so "line bred" and "line breeding" stay fine.
    re.compile(r'(?:\bline|賴)\s+(?:id\s*)?@?(?=[\w.-]*[\d_])[a-z][\w.-]{3,}', re.IGNORECASE),
]
# Other messaging and social sites.
_SOCIAL = [
    re.compile(
        r'(?:instagram\.com|instagr\.am|facebook\.com|fb\.com|fb\.me|m\.me|t\.me|telegram\.me|wa\.me|'
        r'threads\.net|x\.com|twitter\.com|weixin\.qq\.com)/', re.IGNORECASE,
    ),
    re.compile(
        r'\b(?:ig|instagram|fb|facebook|telegram|whatsapp|wechat|threads)\s*(?:id)?\s*[:：=]\s*@?[\w.-]{2,}',
        re.IGNORECASE,
    ),
    re.compile(r'(?:微信|臉書|电报|電報)\s*[:：]', re.IGNORECASE),
    # "IG gecko_88", "Instagram gecko.tw": a handle right after the name, with no colon. Only handles
    # with a digit, underscore or dot, so "follow us on Instagram for updates" stays fine.
    re.compile(r'\b(?:ig|instagram|threads|telegram|wechat|微信)\s+@?(?=[\w.]*[\d_.])[a-z0-9][\w.]{2,}', re.IGNORECASE),
    # "@handle" on its own (3+ characters, not the middle of an email): how Instagram handles and LINE
    # official account IDs are written, and listings have no other use for one.
    re.compile(r'(?<![\w.@])@[a-z0-9_][\w.]{2,}', re.IGNORECASE),
]


def _normalize(text):
    # Full-width digits, letters and "＠" become plain ones, so ０９１２ reads as 0912.
    return _KEYCAP.sub('', unicodedata.normalize('NFKC', text or ''))


def find_contact_details(text):
    """
    The kinds of contact details `text` seems to contain, from "phone", "email", "line" and "social",
    in that order; an empty list for clean text.
    """
    text = _normalize(text)
    if not text.strip():
        return []
    found = []
    for run in _NUMBER_RUN.findall(text) + _NUMBER_RUN.findall(text.translate(_DIGIT_WORDS)):
        digits = ('+' if run.startswith('+') else '') + re.sub(r'\D', '', run)
        if _TW_PHONE.match(digits):
            found.append('phone')
            break
    if _EMAIL.search(text) or any(pattern.search(text) for pattern in _SPELLED_EMAIL):
        found.append('email')
    if any(pattern.search(text) for pattern in _LINE):
        found.append('line')
    if any(pattern.search(text) for pattern in _SOCIAL):
        found.append('social')
    return found


def has_contact_details(text):
    return bool(find_contact_details(text))


def contact_details_message():
    return _(
        "Remove the phone number, email, LINE ID or social link. Buyers contact you through Reptilian, "
        "which keeps your details away from scrapers."
    )


def reject_contact_details(value):
    """A serializer field validator: refuses public text that contains contact details."""
    if isinstance(value, str) and has_contact_details(value):
        raise serializers.ValidationError(contact_details_message())
    return value


class NoContactTextMixin:
    """
    Refuses contact details in the serializer's `contact_free_fields`, which name public text fields as
    they appear in the request. Added to a serializer class with those fields listed on it.
    """
    contact_free_fields = ()

    def to_internal_value(self, data):
        errors = {}
        if hasattr(data, 'get'):
            for name in self.contact_free_fields:
                value = data.get(name)
                if isinstance(value, str) and has_contact_details(value):
                    errors[name] = [contact_details_message()]
        try:
            value = super().to_internal_value(data)
        except serializers.ValidationError as exc:
            if errors and isinstance(exc.detail, dict):
                exc.detail.update({key: val for key, val in errors.items() if key not in exc.detail})
            raise
        if errors:
            raise serializers.ValidationError(errors)
        return value
