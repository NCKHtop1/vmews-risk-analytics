import importlib.util
import pathlib
import unittest
from datetime import datetime, timezone

ROOT=pathlib.Path(__file__).resolve().parents[1]

spec=importlib.util.spec_from_file_location('news_intelligence',ROOT/'scripts/news_intelligence.py')
ni=importlib.util.module_from_spec(spec);spec.loader.exec_module(ni)

plan_spec=importlib.util.spec_from_file_location('refresh_business_plans',ROOT/'scripts/refresh_business_plans.py')
bp=importlib.util.module_from_spec(plan_spec);plan_spec.loader.exec_module(bp)

COMPANIES=[
 {'symbol':'HCM','name':'Công ty Cổ phần Chứng khoán Thành phố Hồ Chí Minh'},
 {'symbol':'VIX','name':'Công ty Cổ phần Chứng khoán VIX'},
 {'symbol':'VND','name':'Công ty Cổ phần Chứng khoán VNDIRECT'},
 {'symbol':'CEO','name':'Công ty Cổ phần Tập đoàn C.E.O'},
 {'symbol':'GAS','name':'Tổng Công ty Khí Việt Nam - CTCP'},
 {'symbol':'FPT','name':'Công ty Cổ phần FPT'},
 {'symbol':'FRT','name':'Công ty Cổ phần Bán lẻ Kỹ thuật số FPT'},
]
ALIASES={'FPT':['Tập đoàn FPT'],'FRT':['FPT Retail'],'VND':['VNDirect'],'VIX':['Chứng khoán VIX'],'HCM':['Chứng khoán HCM','HSC'],'GAS':['PV GAS']}

class NewsIntelligenceTests(unittest.TestCase):
    def symbols(self,title,body=''):
        return [x['symbol'] for x in ni.resolve_company_symbols(COMPANIES,title,body,ALIASES)]

    def test_ambiguous_hcm_city_is_not_hcm_securities(self):
        self.assertNotIn('HCM',self.symbols('Ngân hàng ở TPHCM bơm 5,8 triệu tỷ đồng ra thị trường'))
        self.assertIn('HCM',self.symbols('Chứng khoán HCM báo lãi quý III tăng 25%'))

    def test_ambiguous_vix_index_is_not_vix_securities(self):
        self.assertNotIn('VIX',self.symbols('The VIX Is Calm as Stocks Fall. Should Investors Worry?'))
        self.assertNotIn('VIX',self.symbols('CBOE VIX rises to 18 points as Wall Street falls'))
        self.assertIn('VIX',self.symbols('Chứng khoán VIX báo lợi nhuận quý III tăng mạnh'))

    def test_ambiguous_vnd_currency_is_not_vndirect(self):
        self.assertNotIn('VND',self.symbols('Giá vàng đạt 143,5 triệu VND mỗi lượng'))
        self.assertNotIn('VND',self.symbols('Tỷ giá USD/VND tăng nhẹ'))
        self.assertIn('VND',self.symbols('VNDirect công bố kế hoạch lợi nhuận năm 2026'))

    def test_fpt_retail_does_not_become_fpt(self):
        syms=self.symbols('Chủ tịch FPT Retail Nguyễn Bạch Điệp vào Top 100 phụ nữ quyền lực')
        self.assertIn('FRT',syms)
        self.assertNotIn('FPT',syms)

    def test_gold_idiom_and_bare_usd_are_not_market_topics(self):
        topics,evidence=ni.classify_semantics('Vingroup chọn mặt gửi vàng cho đối tác châu Âu','Dự án trị giá 5,6 tỷ USD',[])
        self.assertNotIn('gold',topics)
        self.assertNotIn('fx',topics)
        self.assertNotIn('gold',evidence)
        self.assertNotIn('fx',evidence)

    def test_true_gold_and_fx_are_detected(self):
        topics,evidence=ni.classify_semantics('Giá vàng SJC tăng khi tỷ giá USD/VND biến động mạnh','',[])
        self.assertIn('gold',topics)
        self.assertIn('fx',topics)

    def test_story_cluster_groups_similar_headlines_and_keeps_lineage(self):
        rows=[
          {'title':'Fed phát tín hiệu còn tăng lãi suất','source':'Reuters','publisher':'Reuters','url':'https://reuters.example/a','publishedAt':'2026-10-08T01:00:00+00:00','symbols':[],'impactTag':'FED','sourcePriority':80,'topics':['rates']},
          {'title':'Fed sees higher rates ahead','source':'Bloomberg','publisher':'Bloomberg','url':'https://bloomberg.example/b','publishedAt':'2026-10-08T01:05:00+00:00','symbols':[],'impactTag':'FED','sourcePriority':80,'topics':['rates']},
        ]
        enriched,stories=ni.cluster_stories(rows,threshold=.10)
        self.assertEqual(len(stories),1)
        self.assertEqual(stories[0]['sourceCount'],2)
        self.assertEqual(len(enriched),2)
        self.assertEqual(enriched[0]['storyId'],enriched[1]['storyId'])

    def test_observed_reaction_uses_first_trade_after_news(self):
        row={'publishedAt':'2026-10-07T02:15:20+00:00','symbols':['FPT']}
        bars=[
          {'time':'2026-10-07T02:16:00+00:00','close':100},
          {'time':'2026-10-07T02:31:00+00:00','close':102},
          {'time':'2026-10-07T03:16:00+00:00','close':101},
          {'time':'2026-10-07T07:45:00+00:00','close':103},
        ]
        r=ni.realized_reaction(row,bars)
        self.assertEqual(r['basePrice'],100)
        self.assertEqual(r['return15mPct'],2.0)
        self.assertEqual(r['return60mPct'],1.0)
        self.assertEqual(r['returnEodPct'],3.0)

    def test_24hmoney_live_parser_keeps_metadata_only(self):
        # Current Live markup places the relative time BEFORE the headline.
        raw='''<html><body><div>37 phút</div><div>#Chứng khoán</div><a href="/news/fpt-ky-hop-dong-ai-c1a123.html?utm_medium=live_page">FPT ký hợp đồng AI mới, mở rộng thị trường quốc tế</a></body></html>'''
        rows=ni.parse_24hmoney_live(raw,datetime(2026,10,8,2,0,tzinfo=timezone.utc),COMPANIES,ALIASES)
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]['source'],'24HMoney')
        self.assertIn('FPT',rows[0]['symbols'])
        self.assertEqual(rows[0]['contentType'],'news')
        self.assertEqual(rows[0]['timePrecision'],'relative')
        self.assertTrue(rows[0]['url'].endswith('.html'))
        self.assertLessEqual(len(rows[0]['summary']),1)

    def test_24hmoney_expert_content_is_separated_from_news(self):
        raw='''<html><body><span>Pro</span><span>#Chuyên gia</span><a href="/news/fpt-ai-c30a123.html">FPT tăng trưởng mảng AI và doanh thu ký mới</a><span>2 giờ</span></body></html>'''
        rows=ni.parse_24hmoney_live(raw,datetime(2026,10,8,2,0,tzinfo=timezone.utc),COMPANIES,ALIASES)
        self.assertEqual(rows[0]['contentType'],'expert_analysis')
        self.assertEqual(rows[0]['sourceTier'],'expert')

    def test_24hmoney_uses_nearest_card_timestamp(self):
        current=datetime(2026,10,8,3,0,tzinfo=timezone.utc)
        raw='''<html><body>
        <div>Hôm qua</div><a href="/news/doi-song-c1a1.html">Khách sạn lâu đời nhất Hà Nội qua ảnh tư liệu trăm năm</a>
        <div>37 phút</div><div>#Chứng khoán</div><a href="/news/fpt-ai-c1a2.html">FPT ký hợp đồng AI mới, mở rộng thị trường quốc tế</a>
        </body></html>'''
        rows=ni.parse_24hmoney_live(raw,current,COMPANIES,ALIASES)
        fpt=next(x for x in rows if 'FPT' in (x.get('symbols') or []))
        stamp=datetime.fromisoformat(fpt['publishedAt'])
        self.assertAlmostEqual((current-stamp).total_seconds()/60,37,delta=1)
        self.assertEqual(fpt['timePrecision'],'relative')

    def test_24hmoney_filters_non_financial_live_noise(self):
        current=datetime(2026,10,8,3,0,tzinfo=timezone.utc)
        cases=[
            '''<html><body><div>20 phút</div><div>#Bất Động Sản</div><a href="/news/ks-c1a1.html">Khách sạn lâu đời nhất Hà Nội qua ảnh tư liệu trăm năm</a></body></html>''',
            '''<html><body><div>20 phút</div><div>#Pháp luật</div><a href="/news/phap-y-c1a2.html">Cần có công an bảo vệ 24/7 ở Viện Pháp y tâm thần sau vụ dung túng tội phạm</a></body></html>''',
            '''<html><body><div>20 phút</div><a href="/news/tien-chay-c1a3.html">Bất ngờ số tiền nhận lại khi cặp vợ chồng già mang gần 800 triệu đồng bị cháy đen đến đổi ở ngân hàng</a></body></html>''',
        ]
        for raw in cases:
            filtered=ni.parse_24hmoney_live(raw,current,COMPANIES,ALIASES)
            raw_rows=ni.parse_24hmoney_live(raw,current,COMPANIES,ALIASES,financial_only=False)
            self.assertEqual(filtered,[])
            self.assertEqual(len(raw_rows),1)
            self.assertFalse(raw_rows[0]['financialRelevance'])
            self.assertEqual(raw_rows[0]['relevanceReason'],'non_financial')

    def test_24hmoney_keeps_strong_market_and_realestate_items(self):
        current=datetime(2026,10,8,3,0,tzinfo=timezone.utc)
        stock='''<html><body><div>15 phút</div><a href="/news/khoi-ngoai-c1a4.html">102.000 tỷ bị khối ngoại bán ròng: Ai đang âm thầm gom?</a></body></html>'''
        project='''<html><body><div>15 phút</div><div>#Bất Động Sản</div><a href="/news/khu-do-thi-c1a5.html">Doanh nghiệp vừa thành lập đã trúng khu đô thị 15.600 tỷ đồng tại Hưng Yên</a></body></html>'''
        self.assertEqual(len(ni.parse_24hmoney_live(stock,current,COMPANIES,ALIASES)),1)
        rows=ni.parse_24hmoney_live(project,current,COMPANIES,ALIASES)
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]['relevanceReason'],'realestate_investment')

    def test_24hmoney_detail_exact_timestamp_metadata(self):
        current=datetime(2026,10,8,3,0,tzinfo=timezone.utc)
        raw='''<html><head><meta property="article:published_time" content="2026-10-08T09:41:00+07:00"></head><body></body></html>'''
        stamp,precision,verified,basis=ni.parse_24hmoney_detail_timestamp(raw,current)
        self.assertEqual(stamp.isoformat(),'2026-10-08T02:41:00+00:00')
        self.assertEqual(precision,'minute')
        self.assertTrue(verified)
        self.assertEqual(basis,'metadata')

    def test_24hmoney_detail_exact_timestamp_date_line(self):
        current=datetime(2026,10,8,3,0,tzinfo=timezone.utc)
        raw='''<html><body>Thứ tư, ngày 07/10/2026 18:31 PM (GMT+7)</body></html>'''
        stamp,precision,verified,basis=ni.parse_24hmoney_detail_timestamp(raw,current)
        self.assertEqual(stamp.isoformat(),'2026-10-07T11:31:00+00:00')
        self.assertEqual(precision,'minute')
        self.assertTrue(verified)
        self.assertEqual(basis,'date_line')

    def test_daily_brief_excludes_viewpoint_content(self):
        current=datetime(2026,10,8,3,0,tzinfo=timezone.utc)
        rows=[
            {'title':'Fed giữ lãi suất, thị trường chờ tín hiệu mới','url':'https://example.com/a','source':'Official','publishedAt':'2026-10-08T02:40:00+00:00','contentType':'official','topics':['rates','macro'],'newsPriority':80,'sourcePriority':100,'symbols':[],'impactTag':'FED','storyId':'s1'},
            {'title':'FPT tăng trưởng lợi nhuận quý III','url':'https://example.com/b','source':'Press','publishedAt':'2026-10-08T02:30:00+00:00','contentType':'news','topics':['company','stocks'],'newsPriority':70,'sourcePriority':80,'symbols':['FPT'],'impactTag':'DOANH NGHIỆP','storyId':'s2'},
            {'title':'Chuyên gia đánh giá FPT tích cực','url':'https://example.com/c','source':'24HMoney','publishedAt':'2026-10-08T02:20:00+00:00','contentType':'expert_analysis','topics':['expert','stocks'],'newsPriority':60,'sourcePriority':54,'symbols':['FPT'],'storyId':'s3'},
            {'title':'Cộng đồng tranh luận FPT','url':'https://example.com/d','source':'24HMoney','publishedAt':'2026-10-08T02:10:00+00:00','contentType':'community','topics':['community','stocks'],'newsPriority':20,'sourcePriority':36,'symbols':['FPT'],'storyId':'s4'},
        ]
        brief=ni.build_daily_brief(rows,current,24)
        titles=[x['title'] for x in brief['topStories']]
        self.assertIn('Fed giữ lãi suất, thị trường chờ tín hiệu mới',titles)
        self.assertIn('FPT tăng trưởng lợi nhuận quý III',titles)
        self.assertNotIn('Chuyên gia đánh giá FPT tích cực',titles)
        self.assertNotIn('Cộng đồng tranh luận FPT',titles)
        self.assertEqual(brief['topSymbols'][0]['symbol'],'FPT')

    def test_ecb_machine_release_is_not_top_news(self):
        current=datetime(2026,10,8,4,30,tzinfo=timezone.utc)
        bad={'title':'Compounded_EURO-SHORT-TERM-RATE_Indicators_MSG','url':'https://mid.ecb.europa.eu/rel/id.xml','source':'ECB','publishedAt':'2026-10-08T04:00:00+00:00','newsPriority':99,'sourcePriority':100,'storyId':'bad'}
        good={'title':'ECB announces monetary policy decisions','url':'https://www.ecb.europa.eu/press/pr/date/2026/html/test.html','source':'ECB','publishedAt':'2026-10-08T03:00:00+00:00','newsPriority':80,'sourcePriority':100,'storyId':'good','topics':['rates'],'contentType':'official'}
        self.assertTrue(ni.is_operational_release(bad))
        self.assertFalse(ni.is_operational_release(good))
        self.assertEqual([x['title'] for x in ni.build_daily_brief([bad,good],current)['topStories']],[good['title']])

    def test_daily_brief_excludes_low_signal_operational_notices(self):
        current=datetime(2026,10,8,4,30,tzinfo=timezone.utc)
        rows=[
            {'title':'T2S is operating normally','url':'https://example.com/t2s','source':'ECB','publishedAt':'2026-10-08T03:00:00+00:00','contentType':'news','topics':['central_bank','global','macro','rates'],'newsPriority':90,'sourcePriority':100,'symbols':[],'impactTag':'ECB','storyId':'ops'},
            {'title':'Lãi suất thị trường 2 giảm sâu, NHNN hút ròng','url':'https://example.com/rate','source':'CafeF','publishedAt':'2026-10-08T04:18:00+00:00','contentType':'news','topics':['rates','finance'],'newsPriority':74,'sourcePriority':80,'symbols':[],'impactTag':'NHNN','storyId':'rates'},
        ]
        brief=ni.build_daily_brief(rows,current,24)
        titles=[x['title'] for x in brief['topStories']]
        self.assertNotIn('T2S is operating normally',titles)
        self.assertIn('Lãi suất thị trường 2 giảm sâu, NHNN hút ròng',titles)
        self.assertEqual(brief['method'],'deterministic_story_priority_v2')

    def test_viewpoint_stance_understands_vietnamese_directional_language(self):
        current=datetime(2026,10,8,4,30,tzinfo=timezone.utc)
        rows=[
            {'title':'Ngành phân bón: giảm thuế xuất khẩu về 0% - Tích cực cho DCM & DPM','url':'https://example.com/pos','source':'24HMoney','publishedAt':'2026-10-08T04:10:00+00:00','contentType':'expert_analysis','symbols':['DCM','DPM'],'expectedImpact':{'direction':'unknown','confidence':0}},
            {'title':'BCM Q2-2026: Sụt giảm mạnh do cách hạch toán mới','url':'https://example.com/neg','source':'24HMoney','publishedAt':'2026-10-08T03:50:00+00:00','contentType':'expert_analysis','symbols':['BCM'],'expectedImpact':{'direction':'unknown','confidence':0}},
            {'title':'VGI, CTR nổi sóng tăng trưởng','url':'https://example.com/community','source':'24HMoney','publishedAt':'2026-10-08T03:40:00+00:00','contentType':'community','symbols':['CTR'],'expectedImpact':{'direction':'unknown','confidence':0}},
        ]
        out=ni.build_viewpoint_sentiment(rows,current,72)
        self.assertEqual(out['expert']['positive'],1)
        self.assertEqual(out['expert']['negative'],1)
        self.assertEqual(out['expert']['label'],'mixed')
        self.assertEqual(out['community']['positive'],1)
        self.assertEqual(out['community']['label'],'positive')
        self.assertEqual(out['method'],'deterministic_viewpoint_summary_v2')

    def test_viewpoint_sentiment_keeps_expert_and_community_separate(self):
        current=datetime(2026,10,8,3,0,tzinfo=timezone.utc)
        rows=[
            {'title':'FPT lợi nhuận tăng mạnh, chuyên gia nâng khuyến nghị','url':'https://example.com/e','source':'24HMoney','publishedAt':'2026-10-08T02:20:00+00:00','contentType':'expert_analysis','topics':['expert','stocks'],'symbols':['FPT'],'expectedImpact':{'direction':'positive','confidence':0.68}},
            {'title':'Cộng đồng lo ngại FPT giảm lợi nhuận','url':'https://example.com/f','source':'24HMoney','publishedAt':'2026-10-08T02:10:00+00:00','contentType':'community','topics':['community','stocks'],'symbols':['FPT'],'expectedImpact':{'direction':'negative','confidence':0.72}},
            {'title':'Tin chính thức FPT công bố BCTC','url':'https://example.com/g','source':'HOSE','publishedAt':'2026-10-08T02:00:00+00:00','contentType':'official','topics':['company'],'symbols':['FPT']},
        ]
        out=ni.build_viewpoint_sentiment(rows,current,72)
        self.assertTrue(out['separatedFromBreaking'])
        self.assertEqual(out['expert']['total'],1)
        self.assertEqual(out['expert']['positive'],1)
        self.assertEqual(out['community']['total'],1)
        self.assertEqual(out['community']['negative'],1)
        self.assertEqual(out['expert']['topSymbols'][0]['symbol'],'FPT')

    def test_24hmoney_community_is_classified_separately(self):
        current=datetime(2026,10,8,3,0,tzinfo=timezone.utc)
        raw='''<html><body><div>10 phút</div><div>#Cộng đồng</div><a href="/news/fpt-cong-dong-c1a1.html">FPT cổ phiếu được cộng đồng nhà đầu tư thảo luận sôi động</a></body></html>'''
        rows=ni.parse_24hmoney_live(raw,current,COMPANIES,ALIASES)
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]['contentType'],'community')
        self.assertEqual(rows[0]['sourceTier'],'community')
        self.assertLess(rows[0]['sourcePriority'],50)

    def test_plan_parser_extracts_structured_ytd_actual(self):
        raw='''<html><body><h1>FPT</h1><table>
        <tr><th>Năm</th><th>Quý</th><th colspan="3">Doanh thu</th><th colspan="3">Lợi nhuận trước thuế</th><th colspan="3">Lợi nhuận sau thuế</th></tr>
        <tr><th></th><th></th><th>Kế hoạch năm</th><th>Doanh thu</th><th>%</th><th>Kế hoạch năm</th><th>Lợi nhuận</th><th>%</th><th>Kế hoạch năm</th><th>Lợi nhuận</th><th>%</th></tr>
        <tr><td>2026</td><td>2</td><td>58,580</td><td>13,789</td><td>23.54</td><td>11,629</td><td>2,910</td><td>25.03</td><td>9,303</td><td>2,568</td><td>27.6</td></tr>
        <tr><td>1</td><td>12,480</td><td>21.3</td><td>2,804</td><td>24.11</td><td>2,487</td><td>26.74</td></tr>
        <tr><td>Luỹ kế</td><td>26,269</td><td>44.84</td><td>5,714</td><td>49.14</td><td>5,055</td><td>54.34</td></tr>
        <tr><td>2025</td><td>4</td><td>75,400</td><td>20,225</td><td>26.82</td><td>13,395</td><td>3,498</td><td>26.12</td><td>10,716</td><td>2,503</td><td>23.35</td></tr>
        <tr><td>Cả năm</td><td>70,113</td><td>92.99</td><td>13,039</td><td>97.34</td><td>9,369</td><td>87.43</td></tr>
        </table></body></html>'''
        rows,status=bp.parse_plan_html(raw,'FPT','https://24hmoney.vn/stock/FPT/ke-hoach-kinh-doanh',reference_year=2026)
        self.assertEqual(status['status'],'ok')
        self.assertEqual(status['years'],[2026,2025])
        revenue=next(x for x in rows if x['year']==2026 and x['metric']=='revenue')
        pretax=next(x for x in rows if x['year']==2026 and x['metric']=='pretaxProfit')
        net=next(x for x in rows if x['year']==2026 and x['metric']=='netProfit')
        self.assertEqual(revenue['plan'],58580.0)
        self.assertEqual(revenue['actual'],26269.0)
        self.assertEqual(revenue['completionPct'],44.84)
        self.assertEqual(revenue['actualBasis'],'ytd')
        self.assertEqual(revenue['throughQuarter'],2)
        self.assertEqual(pretax['actual'],5714.0)
        self.assertEqual(net['actual'],5055.0)
        self.assertEqual(net['unit'],'billion_vnd')
        prior=next(x for x in rows if x['year']==2025 and x['metric']=='revenue')
        self.assertEqual(prior['actualBasis'],'full_year')
        self.assertEqual(prior['actual'],70113.0)

    def test_plan_parser_rejects_unrelated_future_year_noise(self):
        raw='''<html><body>FPT Kế hoạch kinh doanh <script>const x=[2034,2038,2039]</script></body></html>'''
        rows,status=bp.parse_plan_html(raw,'FPT','https://24hmoney.vn/stock/FPT/ke-hoach-kinh-doanh',reference_year=2026)
        self.assertEqual(rows,[])
        self.assertNotEqual(status['status'],'ok')


    def test_mixed_legacy_and_certified_story_never_claims_first_seen(self):
        base={'title':'Fed điều chỉnh lãi suất','publishedAt':'2026-11-03T04:30:00+00:00',
              'symbols':[],'impactTag':'FED','sourcePriority':80}
        old={**base,'source':'Earlier','publisher':'Earlier','url':'https://source.example/old',
             'collectorFirstSeenBasis':'LEGACY_UNCERTIFIED'}
        new={**base,'source':'New','publisher':'New','url':'https://source.example/new',
             'collectorFirstSeenBasis':'COLLECTOR_RECEIPT',
             'collectorFirstSeenAt':'2026-11-03T08:40:00+00:00'}
        _,stories=ni.cluster_stories([old,new])
        self.assertEqual(len(stories),1)
        self.assertIsNone(stories[0]['firstSeenAt'])
        self.assertEqual(stories[0]['firstSeenBasis'],'LEGACY_UNCERTIFIED')

    def test_independent_collector_receipts_in_stories(self):
        base={'title':'Giá dầu Brent tăng mạnh','publishedAt':'2026-11-03T04:30:00+00:00',
              'symbols':[],'impactTag':'DẦU','sourcePriority':80}
        a={**base,'source':'A','publisher':'A','url':'https://source.example/a',
           'collectorFirstSeenBasis':'COLLECTOR_RECEIPT',
           'collectorFirstSeenAt':'2026-11-03T08:42:00+00:00'}
        b={**base,'source':'B','publisher':'B','url':'https://source.example/b',
           'collectorFirstSeenBasis':'COLLECTOR_RECEIPT',
           'collectorFirstSeenAt':'2026-11-03T08:47:00+00:00'}
        _,stories=ni.cluster_stories([a,b])
        self.assertEqual(len(stories),1)
        self.assertEqual(stories[0]['firstSeenAt'],'2026-11-03T08:42:00+00:00')
        self.assertEqual(stories[0]['firstSeenBasis'],'COLLECTOR_RECEIPT')

if __name__=='__main__':
    unittest.main()
