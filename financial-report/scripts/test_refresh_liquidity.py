import copy
import unittest
from datetime import date
import refresh_liquidity as ingest

BASE={
 "schemaVersion":1,"asOf":"2026-10-22",
 "interbank":{"status":"secondary_source_crosschecked","asOf":"2026-10-22",
              "observations":[{"date":"2026-10-21","value":3.39},{"date":"2026-10-22","value":4.31}]},
 "derivatives":{"lastMonth":"2026-09","months":[{"month":"2026-08"},{"month":"2026-09"}]},
 "vbmaSwap":{"status":"awaiting_verified_source","licenseStatus":"review_required",
             "asOf":None,"points":[],"unit":None}
}
ON_TEXT="""<html><body><h1>Lãi suất liên ngân hàng qua đêm</h1>
<h2>Số liệu các kỳ gần đây</h2>
<table><tr><td>22/10/2026</td><td>4,31%</td></tr>
<tr><td>21/10/2026</td><td>3,39%</td></tr>
<tr><td>20/10/2026</td><td>3,71%</td></tr></table></body></html>""".encode()
CROSS="""<html><body><h2>Lãi suất thị trường liên ngân hàng qua đêm</h2>
<div>22-10-2026 · Qua đêm: 4,31%/năm</div></body></html>""".encode()
MALFORMED_CSV=b"<html>503 Service unavailable</html>"
def fetcher(url):
    if url==ingest.ON_URL:return ON_TEXT
    if url==ingest.ON_CROSS:return CROSS
    if url==ingest.SWAP_URL:return MALFORMED_CSV
    raise AssertionError("Unexpected URL")

class LiquidityIngestionTests(unittest.TestCase):
    def test_dated_on_rates_are_parsed_correctly(self):
        pts=ingest.parse_on_history(ON_TEXT,date(2026,10,24))
        self.assertEqual(pts[-1],{"date":"2026-10-22","value":4.31})
        self.assertEqual(len(pts),3)

    def test_stale_or_wrong_content_rejected(self):
        with self.assertRaises(ValueError):
            ingest.parse_on_history(b"<html>4,31% today</html>",date(2026,10,24))
        with self.assertRaises(ValueError):
            ingest.parse_on_history(ON_TEXT,date(2026,11,20))

    def test_independent_source_must_match_on_date_and_rate(self):
        self.assertTrue(ingest.verify_crosscheck(CROSS,{"date":"2026-10-22","value":4.31}))
        self.assertFalse(ingest.verify_crosscheck(CROSS,{"date":"2026-10-22","value":9.99}))
        self.assertFalse(ingest.verify_crosscheck(CROSS,{"date":"2026-10-23","value":4.31}))

    def test_refresh_retains_actual_futures_and_disallows_unverified_swap(self):
        data=ingest.refresh(copy.deepcopy(BASE),fetcher=fetcher,clock=date(2026,10,24))
        self.assertEqual(data["interbank"]["observations"][-1]["value"],4.31)
        self.assertEqual(data["derivatives"],BASE["derivatives"])
        self.assertEqual(data["vbmaSwap"]["status"],"awaiting_verified_source")
        self.assertEqual(data["vbmaSwap"]["points"],[])
        self.assertTrue(data["sourceIssues"])

    def test_vbma_fetch_uses_allowlisted_cachebuster_as_in_original_export_code(self):
        from unittest.mock import patch
        requested=[]
        class Reply:
            def __init__(self,url): self.url=url
            def __enter__(self): return self
            def __exit__(self,*_): return False
            def geturl(self): return self.url
            def read(self,limit): return b"sample source body"
        def opener(req,timeout=12):
            requested.append(req.full_url)
            return Reply(req.full_url)
        with patch.object(ingest,"urlopen",side_effect=opener):
            ingest.fetch(ingest.SWAP_URL)
            ingest.fetch(ingest.ON_URL)
        self.assertRegex(requested[0],r"/fx_swap_curve\.csv\?t=\d+$")
        self.assertEqual(requested[1],ingest.ON_URL)

    def test_no_feeds_keeps_existing_snapshot(self):
        def offline(url): raise ConnectionError("offline")
        data=ingest.refresh(copy.deepcopy(BASE),fetcher=offline,clock=date(2026,10,24))
        self.assertEqual(data["interbank"]["observations"],BASE["interbank"]["observations"])
        self.assertEqual(data["derivatives"],BASE["derivatives"])
        self.assertEqual(data["vbmaSwap"]["points"],[])

    def test_swap_curve_without_explicit_unit_is_not_published(self):
        csv=b"Date,ON,1W,1M,3M\n22/10/2026,4.2,4.3,4.6,4.9\n"
        self.assertIsNone(ingest.parse_swap_verified(csv,date(2026,10,24)))

    def test_exact_date_column_and_tenor(self):
        doc="""<table><tr><th>Chỉ tiêu</th><th>23-12-2026</th><th>22-12-2026</th><th>21-12-2026</th></tr>
        <tr><td></td><td><a>Qua đêm</a></td><td></td><td>2,79</td><td>3,82</td></tr>
        <tr><td></td><td>1 Tuần</td><td>2,79</td><td>3,82</td><td>4,19</td></tr></table>""".encode()
        self.assertEqual(ingest.cross_rates(doc),{'2026-12-22':2.79,'2026-12-21':3.82})
        self.assertFalse(ingest.verify_crosscheck(doc,{'date':'2026-12-22','value':3.82}))

    def test_no_rollback_or_single_source_revisions(self):
        data=ingest.refresh(copy.deepcopy(BASE),fetcher=fetcher,clock=date(2026,10,24))
        self.assertEqual(data['interbank']['observations'], BASE['interbank']['observations'])
        data['interbank']['observations'].append({'date':'2026-10-23','value':3.9})
        data['interbank']['asOf']='2026-10-23'
        out=ingest.refresh(data,fetcher=fetcher,clock=date(2026,10,24))
        self.assertEqual(out['interbank']['asOf'],'2026-10-23')
        self.assertEqual(out['interbank']['checkState'],'retained')

    def test_tenor_rows_ignore_on_and_missing_days(self):
        html="""<table><tr><th>Chỉ tiêu</th><th>22-12-2026</th><th>21-12-2026</th></tr>
        <tr><td>Qua đêm</td><td>2,79</td><td>3,82</td></tr>
        <tr><td>1 Tháng</td><td>8,56</td><td></td></tr>
        <tr><td>3 tháng</td><td></td><td>8,25</td></tr></table>""".encode()
        self.assertEqual(ingest.parse_term_matrix(html,date(2026,12,23)),{'1M':{'2026-12-22':8.56},'3M':{'2026-12-21':8.25}})

    def test_conflict_never_substitutes_another_term(self):
        source="""<table><tr><th>Chỉ tiêu</th><th>22-12-2026</th></tr><tr><td>1 tháng</td><td>8,56</td></tr><tr><td>3 tháng</td><td>8,59</td></tr></table>""".encode()
        check="""Ngày áp dụng 22/12/2026<table><tr><th>Kỳ hạn</th><th>Lãi suất</th><th>Doanh số</th></tr>
        <tr><td>1 Tháng</td><td>8,59%</td><td>4250</td></tr><tr><td>3 Tháng</td><td>8,59%</td><td>3493</td></tr></table>""".encode()
        data=dict(lastCheckedAt='2026-12-23T10:00:00Z')
        ingest.refresh_terms(data,lambda url: source if url==ingest.TERM_URL else check,date(2026,12,23),[])
        self.assertEqual(list(data['interbankTerms']),['3M'])
        self.assertEqual(data['interbankTerms']['3M']['observations'][0]['value'],8.59)

if __name__=="__main__":
    unittest.main()
