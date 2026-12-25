import pytest

from app.amounts import parse_amount
from app.text import is_arabizi, normalize_text, redact


def test_normalization():
    normalized, flags = normalize_text("عايز فيلا ٣ مليون جداااا")
    assert normalized == "عايز فيلا 3 مليون جدا"
    assert flags["stretch_collapsed"] is True
    assert normalize_text("price 2000000")[0] == "price 2000000"
    assert normalize_text("٢٫٥ مليون")[0] == "2.5 مليون"


@pytest.mark.parametrize("text", [
    "3ayez sha2a fel tagamo3", "bkam el metr", "msh 3aref lessa", "ana gowa el compound", "momken a3rf the price?",
    "2 bedrooms bas 3ala el sare3",
])
def test_arabizi_is_detected(text):
    assert is_arabizi(text)


@pytest.mark.parametrize("text", [
    "How much is it?", "Which one should I check?", "Can you share the brochure?", "3BR 150sqm, DP 500k",
    "2nd floor, 3 bedrooms, 2 baths", "Call me at 5pm", "Delivery Q4 2027", "O West or Hyde Park", "I am in the UK",
    "unit B12 in phase 3", "El Sheikh Zayed", "عايز شقة 3 غرف", "عايز شقة في sodic", "<PHONE>", "👍", "",
])
def test_english_and_arabic_are_not_arabizi(text):
    assert not is_arabizi(normalize_text(text)[0])


@pytest.mark.parametrize("text, expected", [
    ("call 01012345678 or a@b.com", "call <PHONE> or <EMAIL>"),
    ("+20 101 234 5678", "<PHONE>"),
    ("010-1234-5678", "<PHONE>"),
    ("٠١٠١٢٣٤٥٦٧٨", "<PHONE>"),
    ("\u200e+20 10 1234 5678\u202c", "<PHONE>"),
    ("0223456789", "<PHONE>"),
    ("+971 50 123 4567", "<PHONE>"),
    ("29901011234567", "<ID>"),
    ("see https://example.com/a?b=1 or www.example.com", "see <LINK> or <LINK>"),
    ("price 1250000 to 1,500,000 in 2027", "price 1250000 to 1,500,000 in 2027"),
])
def test_redaction(text, expected):
    assert redact(normalize_text(text)[0]) == expected


def test_names_are_redacted_as_whole_words():
    terms = ["Ahmed Zaki", "ahmed", "أحمد"]
    assert redact("Ahmed Zaki's brother, AHMED", terms) == "<NAME>'s brother, <NAME>"
    assert redact("يا احمد كلم لأحمد", terms) == "يا <NAME> كلم ل<NAME>"
    assert redact("نورا ساكنة هنا", ["نور"]) == "نورا ساكنة هنا"
    # An empty or one-letter term would remove everything
    assert redact("a villa", ["", "a"]) == "a villa"


@pytest.mark.parametrize("text, expected", [
    ("2 مليون", 2_000_000), ("مليون ونص", 1_500_000), ("2 مليون ونص", 2_500_000), ("نص مليون", 500_000),
    ("مليونين وربع", 2_250_000), ("2 مليون و 500 ألف", 2_500_000), ("٢٫٥ مليون", 2_500_000),
    ("500k", 500_000), ("5M", 5_000_000), ("2,000,000", 2_000_000), ("50 ألف", 50_000),
    ("من 3 لـ 5 مليون", {"min": 3_000_000, "max": 5_000_000}),
    ("3-5 million", {"min": 3_000_000, "max": 5_000_000}),
    ("بين 3 و 5 مليون", {"min": 3_000_000, "max": 5_000_000}),
    ("500 الف ل 1 مليون", {"min": 500_000, "max": 1_000_000}),
    ("150m", None), ("150 متر", None), ("بكرة", None), ("2 مليون مقدم 1 مليون", None),
])
def test_amounts(text, expected):
    assert parse_amount(normalize_text(text)[0]) == expected
