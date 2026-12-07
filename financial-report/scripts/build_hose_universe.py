#!/usr/bin/env python3
"""Build the tiered HOSE universe used by FinQuery market intelligence.

The financial-report module remains the verified VN100 Core.  The market layer
adds liquid HOSE names that pass objective liquidity/data gates, while every
remaining current HOSE symbol stays in Discovery for EOD technical screening.

This file deliberately does not change the forecast model itself.  Forecasts
are already produced market-wide; this layer controls which symbols are
promoted for live market/scanner use and which remain discovery-only.
"""
from __future__ import annotations

import gzip
import json
import os
import statistics
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from refresh_market import technical_scan_symbol  # noqa:E402

REPO = Path(__file__).resolve().parents[2]
FINANCIAL = REPO / "financial-report"
DEFAULT_OUTPUT = FINANCIAL / "data" / "universe.json"
VN_TZ = timezone(timedelta(hours=7))

MIN_MEDIAN_TURNOVER_20 = float(os.environ.get("FINQUERY_LIQUID_MIN_MEDIAN_VALUE_20", "10000000000"))
MIN_ACTIVE_20 = int(os.environ.get("FINQUERY_LIQUID_MIN_ACTIVE_20", "18"))
MIN_HISTORY = int(os.environ.get("FINQUERY_LIQUID_MIN_HISTORY", "61"))
MAX_LIQUID_EXTRA = int(os.environ.get("FINQUERY_LIQUID_MAX_EXTRA", "120"))
DISCOVERY_MIN_HISTORY = int(os.environ.get("FINQUERY_DISCOVERY_MIN_HISTORY", "35"))
DISCOVERY_MIN_ACTIVE_20 = int(os.environ.get("FINQUERY_DISCOVERY_MIN_ACTIVE_20", "10"))
SEED_BAR_COUNT = int(os.environ.get("FINQUERY_UNIVERSE_SEED_BARS", "180"))


def number(value: Any) -> float | None:
    if isinstance(value, bool) or value is None:
        return None
    try:
        out = float(value)
    except (TypeError, ValueError):
        return None
    return out if out == out and abs(out) != float("inf") else None


def normalize_bars(rows: list[dict[str, Any]] | None) -> list[dict[str, Any]]:
    merged: dict[str, dict[str, Any]] = {}
    for row in rows or []:
        if not isinstance(row, dict):
            continue
        day = str(row.get("time") or row.get("date") or "")[:10]
        close = number(row.get("rawClose"))
        if close is None:
            close = number(row.get("close"))
        volume = number(row.get("volume"))
        if len(day) != 10 or close is None or close <= 0 or volume is None or volume < 0:
            continue
        open_ = number(row.get("open")) or close
        high = number(row.get("high")) or max(open_, close)
        low = number(row.get("low")) or min(open_, close)
        merged[day] = {
            "time": day,
            "open": open_,
            "high": max(high, open_, close),
            "low": min(low, open_, close),
            "close": close,
            "volume": volume,
        }
    return [merged[key] for key in sorted(merged)]


def liquidity_metrics(bars: list[dict[str, Any]]) -> dict[str, Any]:
    window = bars[-20:]
    turnovers = [float(row["close"]) * float(row["volume"]) for row in window]
    active = sum(float(row["volume"]) > 0 for row in window)
    median_turnover = statistics.median(turnovers) if turnovers else 0.0
    average_turnover = statistics.fmean(turnovers) if turnovers else 0.0
    return {
        "historyBars": len(bars),
        "activeSessions20": active,
        "observedSessions20": len(window),
        "medianTurnover20": round(median_turnover),
        "averageTurnover20": round(average_turnover),
        "latestDate": bars[-1]["time"] if bars else None,
    }


def build_universe(
    core_companies: list[dict[str, Any]],
    current_hose: set[str],
    histories: dict[str, list[dict[str, Any]]],
    dashboard: dict[str, Any] | None = None,
    live_quote_members: dict[str, Any] | None = None,
) -> dict[str, Any]:
    dashboard = dashboard or {}
    core_by_symbol = {
        str(row.get("symbol") or "").upper(): row
        for row in core_companies
        if str(row.get("symbol") or "").strip()
    }
    core_symbols = set(core_by_symbol)
    charts = dashboard.get("charts") or {}
    snapshots = dashboard.get("symbols") or {}
    # Market freshness is derived from market history, never from the forecast
    # dashboard clock. Forecast data may lag without freezing the market universe.
    market_dates = []
    for rows in histories.values():
        normalized = normalize_bars(rows)
        if normalized:
            market_dates.append(normalized[-1]["time"])
    as_of = max(market_dates) if market_dates else (str(dashboard.get("asOf") or "")[:10] or None)
    symbols = sorted({str(x).upper() for x in current_hose if str(x).strip()} | core_symbols)

    prepared: dict[str, dict[str, Any]] = {}
    candidate_liquid: list[tuple[float, str]] = []

    for symbol in symbols:
        chart_rows = charts.get(symbol) if isinstance(charts, dict) else None
        chart_bars = normalize_bars(chart_rows)
        history_bars = normalize_bars(histories.get(symbol))
        # Always prefer the fresher market history. Forecast charts are only a
        # fallback when they are at least as current, never a freshness clock.
        chart_last = chart_bars[-1]["time"] if chart_bars else ""
        history_last = history_bars[-1]["time"] if history_bars else ""
        if history_last > chart_last or (history_last == chart_last and len(history_bars) >= len(chart_bars)):
            bars = history_bars
        else:
            bars = chart_bars
        metrics = liquidity_metrics(bars)
        fresh = bool(metrics["latestDate"]) and (not as_of or metrics["latestDate"] == as_of)
        data_sufficient = (
            metrics["historyBars"] >= MIN_HISTORY
            and metrics["activeSessions20"] >= MIN_ACTIVE_20
            and metrics["observedSessions20"] >= min(20, MIN_ACTIVE_20)
        )
        liquid_gate = (
            symbol not in core_symbols
            and fresh
            and data_sufficient
            and metrics["medianTurnover20"] >= MIN_MEDIAN_TURNOVER_20
        )
        if liquid_gate:
            candidate_liquid.append((metrics["medianTurnover20"], symbol))
        snapshot = snapshots.get(symbol) if isinstance(snapshots, dict) else {}
        name = (
            (core_by_symbol.get(symbol) or {}).get("name")
            or (snapshot or {}).get("name")
            or (snapshot or {}).get("companyName")
            or symbol
        )
        prepared[symbol] = {
            "symbol": symbol,
            "name": name,
            "exchange": "HOSE",
            "coreMember": symbol in core_symbols,
            "fresh": fresh,
            "dataSufficient": data_sufficient,
            **metrics,
            "_bars": bars,
        }

    candidate_liquid.sort(key=lambda item: (-item[0], item[1]))
    # A member of the verified quote roster may hover just below the 20-session
    # turnover gate within the same published session. Retain it with a clearly
    # labelled 5% hysteresis buffer so quotes, scanner and risk share one roster.
    # Never retain a stale quote, unsupported symbol or an illiquid candidate.
    quote_day = str((live_quote_members or {}).get('day') or '')
    session_members = {str(x).upper() for x in (live_quote_members or {}).get('symbols') or []} if quote_day == as_of else set()
    quote_held = {
        sym for sym in session_members
        if sym not in core_symbols and sym in prepared and prepared[sym]['fresh']
        and prepared[sym]['dataSufficient']
        and prepared[sym]['medianTurnover20'] >= MIN_MEDIAN_TURNOVER_20 * 0.95
    }
    if len(quote_held) > MAX_LIQUID_EXTRA:
        raise ValueError('Verified live quote roster exceeds the liquid tier cap')
    liquid_symbols = set(quote_held)
    for _, sym in candidate_liquid:
        if len(liquid_symbols) >= MAX_LIQUID_EXTRA:
            break
        liquid_symbols.add(sym)
    passed_liquid_gate = {symbol for _, symbol in candidate_liquid}

    public_symbols: dict[str, dict[str, Any]] = {}
    discovery_technical: dict[str, dict[str, Any]] = {}
    live_market_symbols: list[str] = []
    scanner_symbols: list[str] = []
    forecast_eligible_symbols: list[str] = []

    for symbol in symbols:
        raw = prepared[symbol]
        bars = raw.pop("_bars")
        if symbol in core_symbols:
            tier = "CORE"
        elif symbol in liquid_symbols:
            tier = "LIQUID"
        else:
            tier = "DISCOVERY"

        scanner_eligible = (
            raw["historyBars"] >= DISCOVERY_MIN_HISTORY
            and raw["activeSessions20"] >= DISCOVERY_MIN_ACTIVE_20
            and bool(raw["latestDate"])
        )
        live_market_eligible = tier in {"CORE", "LIQUID"}
        forecast_eligible = (
            tier in {"CORE", "LIQUID"}
            and raw["fresh"]
            and raw["dataSufficient"]
        )

        row = {
            **raw,
            "tier": tier,
            "liveMarketEligible": live_market_eligible,
            "scannerEligible": scanner_eligible,
            "forecastEligible": forecast_eligible,
            "liquidityGatePassed": symbol in passed_liquid_gate,
            "quoteRosterHeld": symbol in quote_held and symbol not in passed_liquid_gate,
        }

        if tier == "LIQUID":
            row["seedBars"] = bars[-SEED_BAR_COUNT:]

        if tier == "DISCOVERY" and scanner_eligible:
            technical = technical_scan_symbol(symbol, bars)
            if technical:
                discovery_technical[symbol] = {
                    **technical,
                    "tier": "DISCOVERY",
                    "cadence": "EOD",
                    "sourceTime": None,
                }

        public_symbols[symbol] = row
        if live_market_eligible:
            live_market_symbols.append(symbol)
        if scanner_eligible:
            scanner_symbols.append(symbol)
        if forecast_eligible:
            forecast_eligible_symbols.append(symbol)

    counts = {
        "listedHOSE": len(symbols),
        "core": sum(row["tier"] == "CORE" for row in public_symbols.values()),
        "liquid": sum(row["tier"] == "LIQUID" for row in public_symbols.values()),
        "discovery": sum(row["tier"] == "DISCOVERY" for row in public_symbols.values()),
        "liveMarket": len(live_market_symbols),
        "scannerEligible": len(scanner_symbols),
        "forecastEligible": len(forecast_eligible_symbols),
        "discoveryTechnical": len(discovery_technical),
        "quoteRosterHeld": sum(row.get('quoteRosterHeld',False) for row in public_symbols.values()),
    }
    return {
        "version": "FINQUERY-HOSE-UNIVERSE-1.0",
        "generatedAt": datetime.now(VN_TZ).isoformat(timespec="seconds"),
        "asOf": as_of,
        "policy": {
            "core": "Verified VN100 financial-report universe; membership is retained independently of liquidity.",
            "liquid": "Non-core HOSE symbols promoted by objective 20-session turnover, trading activity and history gates.",
            "discovery": "Remaining current HOSE symbols; EOD technical discovery only until liquidity/data gates are met.",
            "medianTurnover20MinVND": int(MIN_MEDIAN_TURNOVER_20),
            "activeSessions20Min": MIN_ACTIVE_20,
            "historyBarsMin": MIN_HISTORY,
            "liquidExtraCap": MAX_LIQUID_EXTRA,
            "discoveryHistoryBarsMin": DISCOVERY_MIN_HISTORY,
            "discoveryActiveSessions20Min": DISCOVERY_MIN_ACTIVE_20,
            "promotion": "Dynamic from current HOSE membership and market-history liquidity/data gates; independent of forecast freshness.",
            "quoteRosterHysteresisPct": 5,
            "quoteRosterPolicy": "Retain active-session quoted liquid names within 5% of the turnover threshold; never overwrite stale prices or source timestamps.",
        },
        "counts": counts,
        "liveMarketSymbols": sorted(live_market_symbols),
        "scannerSymbols": sorted(scanner_symbols),
        "forecastEligibleSymbols": sorted(forecast_eligible_symbols),
        "discoveryTechnical": discovery_technical,
        "symbols": public_symbols,
    }


def load_inputs() -> tuple[list[dict[str, Any]], set[str], dict[str, list[dict[str, Any]]], dict[str, Any], dict[str, Any]]:
    core = json.loads((FINANCIAL / "data" / "companies.json").read_text(encoding="utf-8"))
    dashboard_path = REPO / "data" / "forecast-dashboard-v12.json"
    dashboard = json.loads(dashboard_path.read_text(encoding="utf-8")) if dashboard_path.exists() else {}
    frozen_path = REPO / "data" / "v12-frozen-source.json.gz"
    with gzip.open(frozen_path, "rt", encoding="utf-8") as stream:
        frozen = json.load(stream)
    current_hose = {str(symbol).upper() for symbol in frozen.get("currentHOSESymbols", [])}
    histories = {
        str(symbol).upper(): rows
        for symbol, rows in (frozen.get("histories") or {}).items()
        if isinstance(rows, list)
    }
    market_dir_raw = os.environ.get("FINQUERY_MARKET_DIR")
    market_dir = Path(market_dir_raw) if market_dir_raw else None
    live_quote_members: dict[str, Any] = {}
    if market_dir and market_dir.exists():
        read_json = {}
        universe_path = market_dir / "universe.json"
        if universe_path.exists():
            try:
                read_json = json.loads(universe_path.read_text(encoding="utf-8"))
                published_symbols = set((read_json.get("symbols") or {}).keys())
                if published_symbols:
                    current_hose = {str(x).upper() for x in published_symbols}
            except (OSError, ValueError, TypeError):
                pass
        # Read only verified current-session quote members; old/retained quotes
        # never become a reason to keep a stock in the live tier.
        quote_path = market_dir / 'quotes.json'
        if quote_path.exists():
            try:
                bundle = json.loads(quote_path.read_text(encoding='utf-8'))
                stamp = str(bundle.get('latestSourceTime') or '')
                quoted_day = datetime.fromisoformat(stamp.replace('Z','+00:00')).astimezone(VN_TZ).date().isoformat()
                members = [
                    str(sym).upper() for sym, quote in (bundle.get('quotes') or {}).items()
                    if isinstance(quote,dict) and quote.get('status') == 'ok'
                    and number(quote.get('price')) is not None and number(quote.get('price')) > 0
                    and quote.get('sourceTime')
                    and datetime.fromisoformat(str(quote['sourceTime']).replace('Z','+00:00')).astimezone(VN_TZ).date().isoformat() == quoted_day
                ]
                if members:
                    live_quote_members = {'day': quoted_day, 'symbols': members}
            except (OSError, ValueError, TypeError, OverflowError):
                pass
        history_dir = market_dir / "history"
        if history_dir.exists():
            for symbol in current_hose:
                file = history_dir / f"{symbol}.json"
                if not file.exists():
                    continue
                try:
                    row = json.loads(file.read_text(encoding="utf-8"))
                    bars = row.get("bars") or []
                    if bars:
                        histories[symbol] = bars
                except (OSError, ValueError, TypeError):
                    continue
    return core, current_hose, histories, dashboard, live_quote_members


def main() -> None:
    core, current_hose, histories, dashboard, live_quote_members = load_inputs()
    universe = build_universe(core, current_hose, histories, dashboard, live_quote_members)
    output = Path(os.environ.get("FINQUERY_UNIVERSE_OUTPUT", str(DEFAULT_OUTPUT)))
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(
        json.dumps(universe, ensure_ascii=False, separators=(",", ":"), allow_nan=False),
        encoding="utf-8",
    )
    print(json.dumps({
        "status": "PASS",
        "output": str(output),
        "asOf": universe.get("asOf"),
        **universe.get("counts", {}),
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
