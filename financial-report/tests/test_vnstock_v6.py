"""Offline regression tests for the optional Vnstock 6 ten-year bridge."""
import copy
import pathlib
import sys
import unittest

import pandas as pd
ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from backend.vnstock_v6 import parse_long_v6, merge_missing_annual_years


class Vnstock6BackfillTest(unittest.TestCase):
    def fixture(self):
        years = list(range(2018, 2026))
        sections = []
        by_kind = {}
        for kind in ('balance_sheet', 'income_statement', 'cash_flow'):
            old_rows = [
                {'id':kind+'_old_'+str(i),'label':kind+' original '+str(i),
                 'unit':'triệu đồng','level':0,
                 'values':{str(y):1000+i for y in years}}
                for i in range(3)
            ]
            sections.append({'id':kind,'name':kind,'source':'audited',
                             'rows':old_rows,'periods':years,'years':years})
            extra = []
            for i in range(3):
                extra.append({
                    'id':'vas6_'+kind+'_'+str(i),'label':kind+' new '+str(i),
                    'unit':'triệu đồng','level':1,
                    'values':{'2015':99,'2016':100+i,'2017':200+i,'2018':999999}
                })
            by_kind[kind] = extra
        return {'symbol':'MBB','years':years,'sections':sections}, by_kind

    def test_documented_v6_long_format_scales_money_not_eps(self):
        f = pd.DataFrame([
            {'period':'2016','id':'BS_TOTAL_ASSETS','name':'Tổng cộng tài sản',
             'value':1200000000000,'unit':'VNĐ','level':1},
            {'period':'2017','id':'BS_TOTAL_ASSETS','name':'Tổng cộng tài sản',
             'value':1500000000000,'unit':'VNĐ','level':1},
            {'period':'2017','id':'IS_EPS','name':'EPS',
             'value':2850,'unit':'VNĐ/cp','level':2},
        ])
        rows = parse_long_v6(f,'balance_sheet')
        by_id = {r['id']:r for r in rows}
        self.assertEqual(by_id['vas6_BS_TOTAL_ASSETS']['values']['2016'],1200000)
        self.assertEqual(by_id['vas6_BS_TOTAL_ASSETS']['values']['2017'],1500000)
        self.assertEqual(by_id['vas6_IS_EPS']['unit'],'đồng/cp')
        self.assertEqual(by_id['vas6_IS_EPS']['values']['2017'],2850)

    def test_complete_older_years_only_and_no_overwrite(self):
        original, by_kind = self.fixture()
        data = copy.deepcopy(original)
        years, output = merge_missing_annual_years(data, by_kind, max_years=10)
        self.assertEqual(years,[2016,2017])
        self.assertEqual(output['sections'][0]['rows'][0]['values']['2018'],1000)
        self.assertTrue(all(len([r for r in s['rows'] if r['id'].startswith('vas6_')])==3
                            for s in output['sections']))
        self.assertNotIn('2015',str(output['sections']))
        self.assertEqual(output['v6HistoricalSource'],'FHSC')

    def test_no_year_with_missing_core_statement(self):
        original, by_kind = self.fixture()
        by_kind['cash_flow']=[{**r,'values':{'2017':2}} for r in by_kind['cash_flow']]
        years, output = merge_missing_annual_years(original,by_kind,max_years=10)
        self.assertEqual(years,[2017])
        self.assertFalse(any('2016' in r['values'] for s in output['sections'] for r in s['rows']
                             if r['id'].startswith('vas6_')))

    def test_malformed_source_does_not_create_report_years(self):
        with self.assertRaisesRegex(ValueError,'missing documented'):
            parse_long_v6(pd.DataFrame([{'year':2017,'close':10}]),'cash_flow')


if __name__=='__main__':
    unittest.main()
