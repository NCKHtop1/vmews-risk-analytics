"""Optional Vnstock 6 / FHSC annual backfill for up to ten *available* years.

The regular daily scan continues to use verified Vietcap statements. This
module is invoked only when an FHSC Open API key is configured and never
replaces existing audited/Vietcap statement values.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
import math
import re

CORE = ('balance_sheet', 'income_statement', 'cash_flow')
MIN_ROWS = {'balance_sheet': 3, 'income_statement': 3, 'cash_flow': 3}


def normalized_label(label):
    import unicodedata
    s = unicodedata.normalize('NFKD', str(label or '').lower().replace('đ', 'd'))
    s = ''.join(c for c in s if not unicodedata.combining(c))
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()


def parse_long_v6(frame, kind):
    """Parse the documented v6 compat=v5 long layout; VND to million VND.

    Expected fields: period, id, name, level, unit, value. No assumption
    about a fixed number of source years or the company's accounting template.
    """
    required = {'period', 'id', 'name', 'value', 'unit'}
    if frame is None or not required.issubset(set(frame.columns)):
        raise ValueError(f'Vnstock 6 {kind}: missing documented long-form columns')
    result = {}
    for record in frame.to_dict('records'):
        period = str(record.get('period') or '').strip()
        if not re.fullmatch(r'(19|20)\\d{2}', period):
            continue
        item_id = str(record.get('id') or '').strip()
        label = str(record.get('name') or '').strip()
        if not item_id or not label:
            continue
        raw = record.get('value')
        try:
            value = float(raw) if raw is not None else None
            if value is not None and not math.isfinite(value):
                value = None
        except (ValueError, TypeError):
            value = None
        if value is None:
            continue
        unit = normalized_label(record.get('unit'))
        per_share = ('per share' in unit or 'dong cp' in unit or
                     'dong co phieu' in unit or 'eps' in normalized_label(label) or
                     item_id.upper().endswith('_EPS'))
        shares = 'co phieu' in unit and not per_share
        if shares:
            display_unit, display_value = 'cổ phiếu', value
        elif per_share:
            display_unit, display_value = 'đồng/cp', value
        else:
            # Fundamental 6 documents financial values in raw VND.
            if unit not in ('vnd', 'vnđ', 'dong', 'vn d', ''):
                continue
            display_unit, display_value = 'triệu đồng', value / 1_000_000
        key = 'vas6_' + item_id
        row = result.setdefault(key, {
            'id': key, 'label': label, 'unit': display_unit,
            'level': int(record.get('level') or 0), 'values': {}
        })
        if period in row['values'] and row['values'][period] != display_value:
            raise ValueError(f'Conflicting Vnstock 6 values: {kind}/{item_id}/{period}')
        row['values'][period] = display_value
    return list(result.values())


def fetch_annual_fhsc(symbol):
    """Use the current documented Vnstock 6 API and explicit FHSC source."""
    from vnstock import Fundamental
    equity = Fundamental().equity(symbol)
    rows = {}
    for kind in CORE:
        frame = getattr(equity, kind)(
            period='year', source='fhsc', format='long',
            lang='vi', drop_empty=False, compat='v5')
        rows[kind] = parse_long_v6(frame, kind)
    return rows


def merge_missing_annual_years(data, by_kind, max_years=10):
    """Add *only* older periods evidenced in all three financial statements.

    Prevents fake ten-year coverage: no interpolation, no overwrite of an
    existing year, and no year where any core statement is absent.
    """
    current = sorted(int(y) for y in data.get('years', []))
    if not current or max_years < 1:
        return [], data
    newest = current[-1]
    earliest = newest - max_years + 1
    present = set(current)
    by_year = {}
    for kind in CORE:
        rows = by_kind.get(kind) or []
        counts = defaultdict(int)
        for row in rows:
            for y, v in (row.get('values') or {}).items():
                if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v):
                    counts[str(y)] += 1
        by_year[kind] = {y for y, count in counts.items() if count >= MIN_ROWS[kind]}
    valid = set.intersection(*(by_year[k] for k in CORE))
    years = sorted(int(y) for y in valid if y.isdigit() and
                   earliest <= int(y) <= newest and int(y) not in present)
    if not years:
        return [], data
    selected = set(map(str, years))
    for section in data['sections']:
        kind = section.get('id')
        if kind not in CORE:
            continue
        existing = {(normalized_label(row['label']), row.get('unit')): row
                    for row in section.get('rows', [])}
        ids = {row['id'] for row in section['rows']}
        added = False
        for row in by_kind[kind]:
            vals = {y: v for y, v in row.get('values', {}).items() if y in selected}
            if not vals:
                continue
            match = existing.get((normalized_label(row['label']), row.get('unit')))
            if match is not None:
                for y, value in vals.items():
                    if match['values'].get(y) is None:
                        match['values'][y] = value
            elif row['id'] not in ids:
                copy_row = {**row, 'values': vals.copy()}
                section['rows'].append(copy_row)
                ids.add(copy_row['id'])
            added = True
        if added:
            section['historicalBackfillSource'] = 'Vnstock 6 / FHSC Open API (older periods only)'
    data['v6HistoricalYears'] = years
    data['v6HistoricalSource'] = 'FHSC'
    return years, data
