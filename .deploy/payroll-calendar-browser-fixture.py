"""Start an isolated synthetic PHP payroll site for the browser test."""
import os
import shutil
import subprocess
from pathlib import Path
import test_lesson_creation as fixture
from test_payroll_adjustments import PayrollAdjustmentsTests

x=PayrollAdjustmentsTests()
x.setUpClass()
try:
    x.setUp()
    for name in ['payroll.php','admin_page_guard.php','payroll-adjustments.css','payroll-calendar.css','staff-auth.js',
                 'payroll-adjustments.js','workspace-ui.css','workspace-ui.js','admin-page-cache.js','recording-tools.css',
                 'recording-tools.js','codex-memos.js','test-result-links.js']:
        shutil.copyfile(fixture.ROOT/name,x.root/name)
    reference='Synthetic reference teacher'
    x.write('site_private_settings.php',dict(schema=1,initialAdminName='検証管理者',payrollExcludedNames=[reference],teacherToneRules=[]))
    values=[
        ('2026-10-05',1,x.a,'小5'),('2026/10/05',1,x.b,'小5'),('2026-10-05',2,reference,'小5'),
        ('2026-10-06',1,x.a,'相談'),('2026-10-06',1,x.b,'小5'),('2026-11-01',1,x.a,'小5'),
    ]
    rows=[]
    for i,(date,slot,teacher,cls) in enumerate(values):
        row=fixture.row(slot);row.update(日付=date,担当講師=teacher,クラス=cls,_追加ID=f'daily-{i}')
        if i==0:row['終了']='16:40'
        rows.append(row)
    x.write('added_lessons.json',rows)
    x.write('lesson_groups.json',{})
    x.write('payroll_rates.json',[dict(teacher=t,category='',amount=rate,**{'class':'小5'}) for t,rate in [(x.a,1000),(x.b,900),(reference,3500)]])
    status,model=x.request('payroll_adjustments_api.php?from=2026-10-01&to=2026-10-31&teacher=Synthetic+teacher+A')
    assert status==200,model
    group=x.group(model,'小学生',1000)
    code,result=x.save(model,{group['id']:7})
    assert code==200 and result['finalCount']==8,result
    before=x.snapshot()
    cp=subprocess.run(['node',str(Path(__file__).with_name('payroll-calendar-browser.cjs'))],
                      env=dict(os.environ,PAYROLL_CALENDAR_URL=x.url,PAYROLL_CALENDAR_PASSWORD=x.password))
    assert x.snapshot()==before
    if cp.returncode:
        print((x.root/'server.log').read_text()[-3500:])
        raise SystemExit(cp.returncode)
finally:
    x.tearDownClass()
