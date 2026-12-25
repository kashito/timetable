"""One SSH session per maintenance run. No payload or app deployment."""
import json
import os
from pathlib import Path
from deploy import run_remote_python, EXPECTED_ROOT

if __name__ == '__main__':
    apply = os.environ.get('APPLY') == 'true'
    source = Path(__file__).with_name('retention.py').read_text(encoding='utf-8')
    source += '\nprint(json.dumps(maintain(Path(%r), %r)))\n' % (EXPECTED_ROOT, apply)
    report = json.loads(run_remote_python(source.encode()))
    if report['applied'] != apply:
        raise RuntimeError('Remote mode mismatch')
    print(json.dumps(report))
    if report['warning']:
        raise SystemExit('Storage warning: inspect the aggregate counts before the next cycle')
