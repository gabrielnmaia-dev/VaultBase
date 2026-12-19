from datetime import date, datetime

import pytest

from app.core.props import (
    coerce_prop_value,
    extract_indexed_prop,
    infer_prop_type,
    normalize_relation_for_write,
    parse_relation_value,
)


def test_infer_prop_type():
    # bool é subclasse de int em Python: deve inferir checkbox antes de number.
    assert infer_prop_type(True) == "checkbox"
    assert infer_prop_type(False) == "checkbox"
    assert infer_prop_type(42) == "number"
    assert infer_prop_type(3.14) == "number"
    assert infer_prop_type(date(2026, 5, 1)) == "date"
    assert infer_prop_type(datetime(2026, 5, 1, 10, 30)) == "date"
    assert infer_prop_type(["a", "b"]) == "list"
    assert infer_prop_type("texto") == "text"
    assert infer_prop_type(None) == "text"


@pytest.mark.parametrize(
    ("raw", "expected_type", "expected_value", "expected_valid"),
    [
        ("olá", "text", "olá", True),
        (123, "text", "123", True),
        (42, "number", 42.0, True),
        ("3.5", "number", 3.5, True),
        ("abc", "number", "abc", False),
        (True, "number", True, False),
        (True, "checkbox", True, True),
        ("sim", "checkbox", True, True),
        ("false", "checkbox", False, True),
        ("talvez", "checkbox", "talvez", False),
        (date(2026, 12, 31), "date", "2026-12-31", True),
        ("2026-12-31", "date", "2026-12-31", True),
        ("2026-12-31T14:30:00", "date", "2026-12-31T14:30:00", True),
        ("amanhã", "date", "amanhã", False),
        ("https://example.com", "url", "https://example.com", True),
        ("javascript:alert(1)", "url", "javascript:alert(1)", False),
        ("não é url", "url", "não é url", False),
        (["a", "b"], "list", ["a", "b"], True),
        ("a", "list", ["a"], True),
    ],
)
def test_coerce_prop_value_basic(raw, expected_type, expected_value, expected_valid):
    res = coerce_prop_value(raw, expected_type)
    assert res["type"] == expected_type
    assert res["value"] == expected_value
    assert res["valid"] is expected_valid


def test_coerce_select_and_multi_select():
    ok = coerce_prop_value("fazendo", "select", options=["ideia", "fazendo", "feito"])
    assert ok == {"value": "fazendo", "type": "select", "valid": True}

    bad = coerce_prop_value("invalido", "select", options=["ideia", "fazendo"])
    assert bad == {"value": "invalido", "type": "select", "valid": False}

    ms_ok = coerce_prop_value(
        ["ideia", "feito"], "multi_select", options=["ideia", "fazendo", "feito"]
    )
    assert ms_ok == {"value": ["ideia", "feito"], "type": "multi_select", "valid": True}

    ms_bad = coerce_prop_value(
        ["ideia", "desconhecido"], "multi_select", options=["ideia", "fazendo"]
    )
    assert ms_bad == {
        "value": ["ideia", "desconhecido"],
        "type": "multi_select",
        "valid": False,
    }


def test_relation_parses_quoted_and_nested_yaml_forms():
    # Forma string entre aspas
    assert parse_relation_value("[[Cliente A]]") == ["Cliente A"]
    assert parse_relation_value("[[Cliente A|Alias]]") == ["Cliente A"]
    assert parse_relation_value("[[pasta/Cliente A#seção]]") == ["pasta/Cliente A"]
    # Forma lista aninhada produzida por YAML quando [[X]] vem sem aspas
    assert parse_relation_value([["Cliente A"]]) == ["Cliente A"]
    # Lista de relações
    assert parse_relation_value(["[[A]]", [["B"]]]) == ["A", "B"]

    res_str = coerce_prop_value("[[Cliente A]]", "relation")
    assert res_str == {"value": ["Cliente A"], "type": "relation", "valid": True}

    res_nested = coerce_prop_value([["Cliente A"]], "relation")
    assert res_nested == {"value": ["Cliente A"], "type": "relation", "valid": True}

    res_bad = coerce_prop_value("sem colchetes", "relation")
    assert res_bad["valid"] is False


def test_normalize_relation_for_write():
    assert normalize_relation_for_write("Cliente A") == "[[Cliente A]]"
    assert normalize_relation_for_write("[[Cliente A]]") == "[[Cliente A]]"
    assert normalize_relation_for_write([["Cliente A"]]) == "[[Cliente A]]"
    assert normalize_relation_for_write(["A", "[[B]]"]) == ["[[A]]", "[[B]]"]


def test_extract_indexed_prop_columns():
    assert extract_indexed_prop(42)["value_type"] == "number"
    assert extract_indexed_prop(42)["value_num"] == 42.0
    assert extract_indexed_prop(True)["value_type"] == "checkbox"
    assert extract_indexed_prop(True)["value_num"] == 1.0
    assert extract_indexed_prop(date(2026, 3, 15))["value_type"] == "date"
    assert extract_indexed_prop(date(2026, 3, 15))["value_date"] == "2026-03-15"
    assert extract_indexed_prop([["Cliente"]])["value_text"] is not None
    assert extract_indexed_prop("fazendo")["value_text"] == "fazendo"
