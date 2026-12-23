#!/usr/bin/env python3
"""Safe standalone FinQuery ON/FX-swap source refresh (no market model writes).

Publishes only proven source observations to market/finquery-liquidity.json.
Never synthesizes an ON rate, FX swap point or an HNX futures volume.
"""
from __future__ import annotations
import argparse
import json
import re
import sys
import unicodedata
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from vbma_curve_reader import VBMA_URLS, parse_vbma_curve

ON_URL = "https://stockbiz.vn/vi-mo/du-lieu/lai-suat-lien-ngan-hang"
ON_CROSS = "https://dulieukinhte.com/du-lieu-dong/lai-suat-thi-truong-lien-ngan-hang-qua-dem-34248"
SWAP_URL = VBMA_URLS["swap"]
VN = timezone(timedelta(hours=7))
UA = "FinQueryDataQuality/1.0 (+https://finquery.info.vn/)"
TENORS = ["ON", "1W", "2W", "1M", "2M", "3M", "6M", "9M", "1Y"]

class ExtractText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.data = []
        self.skip = 0
    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"): self.skip += 1
    def handle_endtag(self, tag):
        if tag in ("script", "style") and self.skip: self.skip -= 1
    def handle_data(self, data):
        if not self.skip and data.strip(): self.data.append(data.strip())
    @property
    def text(self):
        return " ".join(self.data)

def fetch(url, timeout=12):
    allowed = {ON_URL, ON_CROSS, *VBMA_URLS.values()}
    if url not in allowed:
        raise ValueError("Not an approved feed")
    # VBMA export URLs in the original source script include a cache-busting
    # query. Without it, two public CSVs can remain pinned at older 600-row
    # snapshots. Only the exact allowlisted VBMA paths get this parameter.
    request_url=(url+"?t="+str(int(datetime.now(timezone.utc).timestamp()))) if url in VBMA_URLS.values() else url
    with urlopen(Request(request_url, headers={"User-Agent": UA, "Accept": "text/html,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}), timeout=timeout) as resp:
        if resp.geturl().split("?")[0] not in allowed:
            raise ValueError("Source redirected")
        raw = resp.read(1_000_001)
        if len(raw) > 1_000_000:
            raise ValueError("Response too large")
        return raw

def parse_on_history(html, reference=None):
    p=ExtractText();p.feed(html.decode("utf-8-sig", errors="replace"))
    text=re.sub(r"\s+", " ", p.text)
    # Only read the dated history table, never an unrelated interest-rate widget.
    marker=text.find("Số liệu các kỳ gần đây")
    if marker<0:
        raise ValueError("Missing dated ON history section")
    region=text[marker:marker+10000].split('Về chỉ tiêu này')[0]
    if 'qua đêm' not in text[:marker].casefold(): raise ValueError('Not the overnight series')
    pattern=re.compile(r"(?<!\d)(\d{2})/(\d{2})/(20\d{2})\s+(\d{1,2}(?:[.,]\d{1,3})?)\s*%")
    today=(reference or datetime.now(VN).date())
    observed={}
    for day,month,year,rate in pattern.findall(region):
        try: dt=date(int(year),int(month),int(day))
        except ValueError: continue
        value=float(rate.replace(",","."))
        if 0<=value<=25 and dt<=today and (today-dt).days<200:
            if dt.isoformat() in observed and observed[dt.isoformat()]['value']!=value:
                raise ValueError('Conflicting primary ON rates')
            observed[dt.isoformat()]={"date":dt.isoformat(),"value":value}
    points=[observed[k] for k in sorted(observed)]
    if len(points)<2:
        raise ValueError("Insufficient dated ON observations")
    if (today-date.fromisoformat(points[-1]["date"])).days>14:
        raise ValueError("ON source too stale")
    return points

class RateRows(HTMLParser):
    """Keep empty cells so missing publications cannot shift a rate to another day."""
    def __init__(self):
        super().__init__()
        self.tables, self.table, self.row, self.cell = [], None, None, None

    def handle_starttag(self, tag, attrs):
        if tag == 'table':
            self.table = []
            self.tables.append(self.table)
        elif tag == 'tr' and self.table is not None:
            self.row = []
            self.table.append(self.row)
        elif tag in ('td','th') and self.row is not None:
            self.cell = []
            self.row.append(self.cell)

    def handle_endtag(self, tag):
        if tag in ('td','th'): self.cell = None
        if tag == 'tr': self.row = None
        if tag == 'table': self.table = None

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)

def cross_rates(html):
    doc=html.decode('utf-8-sig',errors='replace')
    parser=RateRows()
    parser.feed(doc)
    rates={}
    def record(day, value):
        try:
            key=datetime.strptime(day,'%d-%m-%Y').date().isoformat()
        except ValueError:
            return
        number=float(value.replace(',','.'))
        if key in rates and rates[key]!=number:
            raise ValueError("Conflicting ON comparator values")
        if 0<=number<=25: rates[key]=number
    for table in parser.tables:
        days={}
        for cells in table:
            row=[' '.join(''.join(c).split()) for c in cells]
            dates={i:v for i,v in enumerate(row) if re.fullmatch(r'\d\d-\d\d-20\d\d',v)}
            if dates:
                days=dates
                continue
            if not days: continue
            # Align the data starting immediately after the tenor label. Some
            # headers span the checkbox and label columns in one cell.
            label=next((i for i,v in enumerate(row) if v.casefold()=='qua đêm'),None)
            if label is None: continue
            if len(row)-label-1!=len(days): continue
            if list(days)!=list(range(min(days),max(days)+1)): continue
            for day,value in zip(days.values(),row[label+1:]):
                if re.fullmatch(r'\d{1,2}(?:[.,]\d{1,4})?%?',value):
                    record(day,value.rstrip('%'))
    if not parser.tables:
        p=ExtractText();p.feed(doc)
        for day,value in re.findall(r'(\d\d-\d\d-20\d\d)\s*·\s*Qua đêm:\s*(\d{1,2}(?:[.,]\d{1,4})?)\s*%/năm',p.text):
            record(day,value)
    return rates

def verify_crosscheck(html, point):
    return cross_rates(html).get(point['date'])==point['value']

def refresh_on(updated, fetcher, today):
    on=updated['interbank']
    primary=parse_on_history(fetcher(ON_URL),today)
    comparator=cross_rates(fetcher(ON_CROSS))
    if not comparator: raise ValueError('No dated ON comparator row')
    old={r['date']:r for r in on.get('observations',[]) if isinstance(r.get('value'),(int,float))}
    prior=max(old,default='')
    by_day={r['date']:r for r in primary}
    matched={k:r for k,r in by_day.items() if comparator.get(k)==r['value']}
    if not matched or max(matched)<prior:
        raise ValueError('No matching ON date at or after previous publication')
    latest=max(matched)
    # Never overwrite even a historical date with a single-source value.
    for key,row in matched.items():
        old[key]=row
    on['observations']=[old[k] for k in sorted(old)][-1500:]
    on.update(asOf=latest,status='secondary_source_crosschecked',source=ON_URL,crossCheck=ON_CROSS,
              checkedAt=updated['lastCheckedAt'],verifiedDates=sorted(set(on.get('verifiedDates',[]))|set(matched))[-1500:])
    updated['asOf']=max(updated.get('asOf',''),latest)
    if latest<max(max(by_day),max(comparator)):
        raise ValueError('Newer ON date not confirmed by both feeds')
    if (today-date.fromisoformat(latest)).days>4:
        raise ValueError('Latest confirmed ON date more than four days old')

def parse_swap_verified(raw, asof):
    """Compatibility entrypoint: accept actual dated VBMA tenor layouts."""
    try:
        value = parse_vbma_curve(raw, "swap", asof)
    except ValueError:
        return None
    return value if value["unit"] == "swap points" else None


def refresh(snapshot, fetcher=fetch, allow_swap_publication=False, clock=None):
    today=clock or datetime.now(VN).date()
    updated=json.loads(json.dumps(snapshot))
    updated["lastCheckedAt"]=datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    issues=[]
    # ON: retain last trusted source date when source unavailable, never publish an unverified jump.
    try:
        refresh_on(updated,fetcher,today)
        updated['interbank']['checkState']='confirmed'
    except Exception as exc:
        updated["interbank"]["checkState"]="retained"
        updated["interbank"]["checkedAt"]=updated["lastCheckedAt"]
        issues.append("ON "+type(exc).__name__+": "+str(exc)[:110])
    # All four source curves are probed independently. A failure must never
    # erase the previous verified snapshot, and no source is relabelled.
    curves = updated.setdefault("vbmaCurves", {})
    for kind, url in VBMA_URLS.items():
        try:
            parsed = parse_vbma_curve(fetcher(url), kind, today)
            old = (updated.get("vbmaSwap", {}) if kind == "swap" else curves.get(kind, {}))
            if parsed["unit"] is None:
                issues.append("VBMA " + kind + ": unit cannot be established from the official product")
            elif parsed["status"] == "stale":
                # Preserve the last verified observation; a stale curve must
                # never replace a newer published curve or carry a current badge.
                issues.append("VBMA " + kind + ": source observation stale " + parsed["asOf"])
            elif parsed["status"] == "verified":
                # Publish only the latest small factual tenor snapshot, not the
                # provider's historical CSV database. Keep source attribution
                # and distinguish this from a confirmed commercial license.
                parsed["licenseStatus"] = "approved" if (
                    old.get("licenseStatus") == "approved" or
                    (kind == "swap" and allow_swap_publication)
                ) else "source_attributed"
                parsed["sourceName"] = "VBMA"
                parsed["sourceAttribution"] = "VBMA public reference curve"
                if kind == "swap":
                    updated["vbmaSwap"].update(parsed)
                    curves[kind] = parsed
                else:
                    curves[kind] = parsed
            else:
                issues.append("VBMA " + kind + ": observation did not pass validation")

        except Exception as exc:
            issues.append("VBMA " + kind + " " + type(exc).__name__ + ": " + str(exc)[:95])
            curves.setdefault(kind, {"source": url, "status": "unavailable", "points": []})
    updated["sourceIssues"]=issues[:10]
    return updated

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--snapshot",required=True)
    args=parser.parse_args()
    path=Path(args.snapshot)
    raw=json.loads(path.read_text(encoding="utf-8"))
    # Never let an unaudited env var silently grant distribution rights.
    updated=refresh(raw,allow_swap_publication=raw.get("vbmaSwap",{}).get("licenseStatus")=="approved")
    pending=path.with_suffix(".tmp")
    pending.write_text(json.dumps(updated,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    pending.replace(path)
    print(json.dumps({"on":updated["interbank"]["asOf"],
                      "hnx":updated["derivatives"]["lastMonth"],
                      "swap":updated["vbmaSwap"]["status"],
                      "issues":updated["sourceIssues"]},ensure_ascii=False))

if __name__=="__main__":main()
