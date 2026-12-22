"""Execute defensive unit tests and strict probes in the same inspected container."""
import json
import sys
import unittest
from acceptance import report
from tempfile import TemporaryDirectory
from rbp import Lab, verify

def main():
    suite=unittest.defaultTestLoader.discover('tests')
    result=unittest.TextTestRunner(stream=sys.stderr, verbosity=2).run(suite)
    tests={'run':result.testsRun,'failures':len(result.failures),'errors':len(result.errors),
           'skipped':len(result.skipped),'unexpected_successes':len(result.unexpectedSuccesses),
           'expected_failures':len(result.expectedFailures),'successful':result.wasSuccessful()}
    runtime=report(strict=True)
    with TemporaryDirectory() as directory:
        lab = Lab(directory, persistent=True, isolated=True)
        try:
            lab.approve("ALL")
            regression = lab.execute(lab.start("ALL"))
        finally:
            lab.close()
    print(json.dumps({'tests':tests,'runtime':runtime,'rbp':regression},indent=2))
    return 0 if (result.wasSuccessful() and tests['run']>=55 and not any(tests[k] for k in
        ('failures','errors','skipped','unexpected_successes','expected_failures'))
        and runtime['acceptance']=='PASS' and verify(regression) and regression['status']=='PASS') else 1

if __name__=='__main__': sys.exit(main())
