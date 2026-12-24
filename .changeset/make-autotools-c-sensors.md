---
'harness-score': minor
---

**Recognize C projects built with Make or autotools.** C/C++ was only detected through `CMakeLists.txt`, `meson.build`, Conan or vcpkg, so Lua, jq, zstd, Redis and git earned no compiler credit for SNS-03 and no test credit for SNS-01.

- A root `Makefile`, `GNUmakefile`, `configure.ac` or `Makefile.am` identifies a C/C++ project when at least three non-vendored `.c`/`.cc`/`.cpp`/`.cxx` files exist. A bare `Makefile` only counts when no other ecosystem manifest (`package.json`, `pyproject.toml`, `go.mod`, a .NET project and so on) owns the root, because many JavaScript and Python repositories use a Makefile as a task runner. Autotools files are C-specific and need no such guard.
- SNS-01 passes on a `check:`, `test:`, `tests:` or `unittest:` target in the root Makefile, or `TESTS =` / `check-local:` in `Makefile.am`.
- SNS-03 gives the usual compiler-enforced credit to these projects, as for CMake projects.

- **Scores:** C repositories using Make or autotools can gain up to 8 points in Sensors & Feedback (measured against 1.16.0: jq 30% to 37% and Redis 34% to 40%, both including the other corrections in this release, zstd 31% to 37%, Lua 16% to 20%). No repository loses points.
