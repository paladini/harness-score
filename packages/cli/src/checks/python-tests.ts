import type { ScanContext } from '../types.js';
import { own } from './stacks.js';

/** File names that pytest, `python -m unittest` or Django's runner collect by default. */
const PY_TEST_FILE_RE = /(^|\/)(test_[^/]+|[^/]+_test|tests?)\.py$/;
/** Examples and fixtures say nothing about the repository's own tests. */
const NOT_OWN_RE =
  /(^|\/)(examples?|samples?|fixtures?|testdata|templates?|demos?|site-packages|\.?venv|\.[^/]+)\//i;
/** Folders that pytest projects keep tests in: `tests/`, `testsuite/`, `api_test/`, `test-unit/`. */
const TEST_DIR_RE = /(^|\/)(tests?|testing|testsuites?|unittests?|[^/]+[-_]tests?|tests?[-_][^/]+)\//i;
const PY_MANIFEST_RE =
  /^(requirements?([-_/][^/]+)?\/?[^/]*\.txt|setup\.(py|cfg)|pyproject\.toml|Pipfile|environment[^/]*\.ya?ml|noxfile\.py|Makefile|\.travis\.yml|\.github\/workflows\/[^/]+\.ya?ml)$/;
/** A repository with thousands of test files needs only one of them as evidence. */
const MAX_TEST_FILES = 200;

const UNITTEST_IMPORT_RE = /^[ \t]*(?:import|from)[ \t]+(?:unittest|django\.test|rest_framework\.test)\b/m;
const TEST_CASE_CLASS_RE = /^class[ \t]+\w+[ \t]*\([^)\n]*TestCase\b/m;
const TEST_METHOD_RE = /^[ \t]+(?:async[ \t]+)?def[ \t]+test\w*[ \t]*\(/m;
const PYTEST_IMPORT_RE = /^[ \t]*(?:import|from)[ \t]+pytest\b/m;
const PYTEST_FUNCTION_RE = /^(?:[ \t]+)?(?:async[ \t]+)?def[ \t]+test_\w+[ \t]*\(/m;
/** Something that can fail: `assert`, `self.assertEqual`, `pytest.raises`, `mock.assert_called_once`, `np.testing.assert_equal`. */
const ASSERTION_RE =
  /^[ \t]*assert\b|\bself\.(?:assert|fail)\w*\(|\bpytest\.(?:raises|warns|fail)\b|\bassert_\w+\(/m;

function declaresPytest(ctx: ScanContext): boolean {
  return ctx
    .matching(PY_MANIFEST_RE)
    .some((path) =>
      (ctx.read(path) ?? '').split(/\r?\n/).some((line) => /\bpytest\b/.test(line.replace(/(^|\s)#.*$/, ''))),
    );
}

/**
 * Python tests need no configuration file: pytest and `python -m unittest` find them by name. A file name alone
 * is not enough (`test_model.py` is often a script), so the file must define a test, and its framework must be
 * imported in that file or, for pytest, declared by the repository. Outside a test folder the file must also
 * assert something: `client_test.py` or `test_demo.py` there is often a script that calls a running server.
 */
export function pythonTestEvidence(ctx: ScanContext): string | null {
  if (/^\[tool:pytest\]/m.test(ctx.read('setup.cfg') ?? '')) return 'pytest configuration in setup.cfg';
  const files = own(ctx.matching(PY_TEST_FILE_RE)).filter((path) => !NOT_OWN_RE.test(path));
  let declared: boolean | undefined;
  for (const path of files.slice(0, MAX_TEST_FILES)) {
    const content = ctx.read(path);
    if (!content) continue;
    if (!TEST_DIR_RE.test(path) && !ASSERTION_RE.test(content)) continue;
    if (
      UNITTEST_IMPORT_RE.test(content) &&
      TEST_CASE_CLASS_RE.test(content) &&
      TEST_METHOD_RE.test(content)
    ) {
      return `unittest test case (python -m unittest built-in), e.g. ${path}`;
    }
    if (!PYTEST_FUNCTION_RE.test(content)) continue;
    if (PYTEST_IMPORT_RE.test(content)) return `pytest test functions, e.g. ${path}`;
    declared ??= declaresPytest(ctx);
    if (declared) return `pytest declared, with test functions, e.g. ${path}`;
  }
  return null;
}
