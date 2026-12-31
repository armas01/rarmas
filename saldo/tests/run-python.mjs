// Runs the Python tests in the same Python the page uses, so no local Python is needed.
import { py } from './python.mjs';

py.globals.set('pattern', process.argv[2] ?? 'test_*.py');
const failed = py.runPython(`
import sys, unittest
result = unittest.TextTestRunner(stream=sys.stdout, verbosity=1).run(unittest.defaultTestLoader.discover('/work/tests', pattern=pattern))
len(result.failures) + len(result.errors) + (result.testsRun == 0)
`);
process.exit(failed ? 1 : 0);
