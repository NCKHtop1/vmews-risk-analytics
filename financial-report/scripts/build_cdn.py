"""Bundle the production entry point so a cold CDN needs only one HTML request."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

def build():
    front = ROOT / 'frontend'
    metric_path=front/'metrics.js'
    definitions=json.dumps(json.loads((ROOT/'config/derived_metrics.json').read_text()),ensure_ascii=False,separators=(',',':'))
    metric_path.write_text(re.sub(r'const definitions=/\* METRIC_DEFINITIONS \*/.*?;\n',lambda _: 'const definitions=/* METRIC_DEFINITIONS */'+definitions+';\n',metric_path.read_text()))
    checks=json.dumps(json.loads((ROOT/'config/ratio_checks.json').read_text()),ensure_ascii=False,separators=(',',':'))
    metric_path.write_text(re.sub(r'const checks=/\* RATIO_CHECKS \*/.*?;\n',lambda _: 'const checks=/* RATIO_CHECKS */'+checks+';\n',metric_path.read_text()))
    html = (front / 'index.html').read_text()
    html = html.replace('href="favicon.svg"', 'href="frontend/favicon.svg"')
    html = html.replace('<link rel="stylesheet" href="fonts.css">', '<style>' + (front / 'fonts.css').read_text() + '</style>')
    html = html.replace('<link rel="stylesheet" href="style.css">', '<style>' + (front / 'style.css').read_text() + '</style>')
    html = html.replace('<link rel="stylesheet" href="market.css">', '<style>' + (front / 'market.css').read_text() + '</style>')
    html = html.replace('<link rel="stylesheet" href="risk-monitor.css">', '<style>' + (front / 'risk-monitor.css').read_text() + '</style>')
    html = html.replace('<link rel="stylesheet" href="portfolio-intelligence.css">', '<style>' + (front / 'portfolio-intelligence.css').read_text() + '</style>')
    html = html.replace('<link rel="stylesheet" href="portfolio-advisor.css">', '<style>' + (front / 'portfolio-advisor.css').read_text() + '</style>')
    html = html.replace('<link rel="stylesheet" href="responsive-system.css">', '<style>' + (front / 'responsive-system.css').read_text() + '</style>')
    for filename in ('xlsx.js','metrics.js','chart-inspect.js','dashboard.js','vendor/lightweight-charts-5.0.9.js','chart-math.js','market-data.js','chart-engine.js','news-impact-reviewed.js','market.js','technical-scanner.js','strategy-engine.js','strategy-intelligence-core.js','alert-center.js','strategy-intelligence.js','alpha-radar.js','portfolio-rebalance-core.js','portfolio-intelligence.js','portfolio-policy-ui.js','portfolio-help.js','portfolio-advisor-ui.js','risk-monitor.js','section-collapse.js','workspace-tabs.js','insights.js','macro-dashboard.js','macro.js','liquidity-derivatives.js','derivatives-market.js','ownership-convergence.js','ownership-intelligence.js','knowledge-base.js','question-policy.js','research-agent.js','research-ai.js','app.js','google-signin.js','responsive-navigation.js'):
        html = html.replace('<script defer src="'+filename+'"></script>', '')
    datasets = {p.stem: json.loads(p.read_text()) for p in (ROOT / 'data').glob('*.json') if p.stem in ('MBB','VIC','FPT','VCB')}
    boot = {'companies': json.loads((ROOT / 'data/companies.json').read_text()), 'datasets': datasets}
    payload = json.dumps(boot, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')
    scripts = '<script id="financial-bootstrap" type="application/json">' + payload + '</script>'
    scripts += '<script>' + (front / 'xlsx.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'metrics.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'chart-inspect.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'dashboard.js').read_text() + '</script>'
    for filename in ('vendor/lightweight-charts-5.0.9.js','chart-math.js','market-data.js','chart-engine.js'):
        scripts += '<script data-config="./frontend/chart-config.json">' + (front / filename).read_text() + '</script>'
    scripts += '<script>' + (front / 'news-impact-reviewed.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'market.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'technical-scanner.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'strategy-engine.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'strategy-intelligence-core.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'alert-center.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'strategy-intelligence.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'alpha-radar.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'portfolio-rebalance-core.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'portfolio-intelligence.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'portfolio-policy-ui.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'portfolio-help.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'portfolio-advisor-ui.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'risk-monitor.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'section-collapse.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'workspace-tabs.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'insights.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'macro-dashboard.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'macro.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'liquidity-derivatives.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'derivatives-market.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'ownership-convergence.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'ownership-intelligence.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'knowledge-base.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'question-policy.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'research-agent.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'research-ai.js').read_text() + '</script>'
    scripts += '<script data-base="./data/">' + (front / 'app.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'google-signin.js').read_text() + '</script>'
    scripts += '<script>' + (front / 'responsive-navigation.js').read_text() + '</script>'
    html = html.replace('</body>', scripts + '</body>')
    (ROOT / 'index.html').write_text(html)
    print('CDN build:', len(datasets), 'companies;', len(html.encode()), 'bytes')

if __name__ == '__main__':
    build()


