import io, json, pathlib, subprocess, sys, tempfile, unittest
from openpyxl import load_workbook
ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from backend.excel_builder import ExcelBuilder

def sample(n=10):
    years=list(range(2026-n,2026))
    sections=[{'id':name,'name':name,'rows':[{'id':name+'_value',
      'label':name,'unit':'%' if name=='ratios' else 'triệu đồng',
      'values':{str(y):i+10 for i,y in enumerate(years)}}]}
      for name in ('balance_sheet','income_statement','cash_flow','ratios')]
    return {'symbol':'FPT','name':'FPT','years':years,'periodType':'year','sections':sections}

class TenYearExportTest(unittest.TestCase):
    def test_ten_year_python_xlsx_has_financial_and_ratio_tabs(self):
        d=sample()
        b=ExcelBuilder().build_bytes(d,d['years'],['balance_sheet','ratios'])
        w=load_workbook(io.BytesIO(b),read_only=True)
        self.assertEqual(w.sheetnames,['BCTC','Chi_so'])
        self.assertEqual([w['BCTC'].cell(4,i).value for i in range(2,12)],d['years'])
        self.assertEqual(w['Chi_so'].cell(6,11).value,19)

    def test_over_ten_years_rejected_in_both_exporters(self):
        d=sample(11)
        with self.assertRaisesRegex(ValueError,'10'):
            ExcelBuilder().build_bytes(d,d['years'],['balance_sheet'])
        js="""const fs=require('fs'),vm=require('vm');
vm.runInThisContext(fs.readFileSync(process.argv[1],'utf8'));
const d=JSON.parse(process.argv[2]);
try{FinancialXlsx.workbook(d,d.years,['balance_sheet']);process.exitCode=2;}
catch(e){if(!e.message.includes('10 năm'))process.exitCode=3;}"""
        p=subprocess.run(['node','-e',js,str(ROOT/'frontend/xlsx.js'),json.dumps(d)],
                         capture_output=True,text=True,timeout=20)
        self.assertEqual(p.returncode,0,p.stderr)

if __name__=='__main__':unittest.main()
