import type { ScanContext } from '../types.js';

/**
 * Sensor evidence for stacks that have no dedicated branch in sensors.ts:
 * Swift, Dart/Flutter, C/C++, Elixir, Scala and Terraform. Every function is
 * pure filesystem reading (manifest names and a few config files), no tool is run.
 */
export type StackEcosystem = 'swift' | 'dart' | 'cpp' | 'elixir' | 'scala' | 'terraform';

export function detectStackEcosystems(ctx: ScanContext): StackEcosystem[] {
  const found: StackEcosystem[] = [];
  if (ctx.has('Package.swift') || ctx.matching(/(^|\/)[^/]+\.xcodeproj\/project\.pbxproj$/).length > 0) {
    found.push('swift');
  }
  if (ctx.has('pubspec.yaml')) found.push('dart');
  if (
    ctx.has('CMakeLists.txt') ||
    ctx.has('meson.build') ||
    ctx.has('conanfile.txt') ||
    ctx.has('conanfile.py') ||
    ctx.has('vcpkg.json') ||
    ctx.matching(/\.vcxproj$/).length > 0
  ) {
    found.push('cpp');
  }
  if (ctx.has('mix.exs')) found.push('elixir');
  if (ctx.matching(/^(build\.sbt|build\.sc|build\.mill(\.scala)?)$/).length > 0) found.push('scala');
  if (ctx.matching(/\.tf$/).length > 0) found.push('terraform');
  return found;
}

/** Vendored third-party trees: their own build and style files say nothing about this repository. */
const VENDORED_RE = /(^|\/)(deps|third[-_]?party|vendor|vendored|external|extern|node_modules)\//i;

function own(paths: string[]): string[] {
  return paths.filter((p) => !VENDORED_RE.test(p));
}

const STATIC: StackEcosystem[] = ['swift', 'dart', 'cpp', 'scala'];

function mentions(ctx: ScanContext, path: string, re: RegExp): boolean {
  const content = ctx.read(path);
  return content !== null && re.test(content);
}

export function stackTestEvidence(ctx: ScanContext): string[] {
  const out: string[] = [];
  const eco = detectStackEcosystems(ctx);
  if (eco.includes('swift')) {
    if (mentions(ctx, 'Package.swift', /\.testTarget\s*\(/))
      out.push('Swift testTarget in Package.swift (swift test)');
    else if (ctx.matching(/(^|\/)[^/]+\.xctestplan$/).length > 0) out.push('Xcode test plan (.xctestplan)');
    else if (ctx.matching(/^Tests\/.+\.swift$/).length > 0) out.push('Swift Tests/ directory (swift test)');
  }
  if (eco.includes('dart')) {
    const dep = mentions(ctx, 'pubspec.yaml', /^\s+(test|flutter_test|integration_test):/m);
    if (dep || ctx.matching(/^test\/.+_test\.dart$/).length > 0)
      out.push('Dart test package / test/ directory (dart test)');
  }
  if (eco.includes('cpp')) {
    const cmake = own(ctx.matching(/(^|\/)CMakeLists\.txt$|\.cmake$/)).find((p) =>
      /\b(enable_testing|add_test|gtest_discover_tests|catch_discover_tests|include\(\s*CTest\s*\))/i.test(
        ctx.read(p) ?? '',
      ),
    );
    if (cmake) out.push(`CTest in ${cmake} (ctest)`);
    const meson = own(ctx.matching(/(^|\/)meson\.build$/)).find((p) =>
      /^\s*test\s*\(/m.test(ctx.read(p) ?? ''),
    );
    if (meson) out.push(`meson test() in ${meson}`);
  }
  if (eco.includes('elixir') && ctx.matching(/(^|\/)test\/.+_test\.exs$/).length > 0) {
    out.push('ExUnit test/*_test.exs (mix test built-in)');
  }
  if (eco.includes('scala')) {
    const lib =
      /scalatest|munit|utest|specs2|zio-test|weaver|scalacheck|mill\.scalalib\.TestModule|TestModule/;
    const build = ctx
      .matching(/^(build\.sbt|build\.sc|build\.mill(\.scala)?)$/)
      .find((p) => lib.test(ctx.read(p) ?? ''));
    if (build) out.push(`Scala test framework in ${build}`);
    else if (ctx.matching(/(Spec|Suite|Tests?)\.scala$/).length > 0)
      out.push('Scala test sources (sbt/mill test)');
  }
  if (eco.includes('terraform') && ctx.matching(/\.tftest\.(hcl|json)$/).length > 0) {
    out.push('Terraform native tests (*.tftest.hcl, terraform test)');
  }
  return out;
}

export function stackLintEvidence(ctx: ScanContext): string[] {
  const out: string[] = [];
  const add = (re: RegExp, label: string) => {
    const m = own(ctx.matching(re));
    if (m.length > 0) out.push(`${label} (${m[0]})`);
  };
  add(/(^|\/)\.swiftlint\.ya?ml$/, 'SwiftLint');
  add(/(^|\/)\.clang-tidy$/, 'clang-tidy');
  add(/(^|\/)(\.cppcheck|cppcheck\.cfg|\.cpplint|CPPLINT\.cfg)$/, 'C/C++ linter');
  add(/(^|\/)\.credo\.exs$/, 'Credo');
  add(/(^|\/)(\.scalafix\.conf|scalastyle-config\.xml)$/, 'Scala linter');
  add(/(^|\/)(\.tflint\.hcl|\.tfsec\/.+|\.checkov\.ya?ml|\.trivy\.ya?ml)$/, 'Terraform linter/scanner');
  const dart = ctx.read('analysis_options.yaml');
  if (dart !== null && ctx.has('pubspec.yaml')) out.push('Dart analyzer (analysis_options.yaml)');
  if (ctx.has('mix.exs') && mentions(ctx, 'mix.exs', /:credo\b/)) out.push('credo in mix.exs');
  return out;
}

export function stackTypeEvidence(ctx: ScanContext): string[] {
  const out: string[] = [];
  const eco = detectStackEcosystems(ctx);
  const staticLangs = eco.filter((e) => STATIC.includes(e));
  if (staticLangs.length > 0)
    out.push(`statically typed language(s): ${staticLangs.join(', ')} (compiler-enforced)`);
  if (eco.includes('dart') && ctx.has('analysis_options.yaml'))
    out.push('Dart analyzer (analysis_options.yaml)');
  if (
    eco.includes('elixir') &&
    (ctx.has('.dialyzer_ignore.exs') || mentions(ctx, 'mix.exs', /:dialyxir\b|dialyzer:/))
  ) {
    out.push('Dialyzer / dialyxir in mix.exs');
  }
  return out;
}

export function stackFormatEvidence(ctx: ScanContext): string[] {
  const out: string[] = [];
  const eco = detectStackEcosystems(ctx);
  const add = (re: RegExp, label: string) => {
    const m = own(ctx.matching(re));
    if (m.length > 0) out.push(`${label} (${m[0]})`);
  };
  add(/(^|\/)(\.swiftformat|\.swift-format)$/, 'swift format');
  add(/(^|\/)\.clang-format$/, 'clang-format');
  add(/(^|\/)\.scalafmt\.conf$/, 'scalafmt');
  add(/(^|\/)\.formatter\.exs$/, 'mix format');
  if (eco.includes('dart')) out.push('dart format (built into Dart SDK)');
  if (eco.includes('terraform')) out.push('terraform fmt (built into Terraform CLI)');
  return out;
}
