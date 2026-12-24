import type { Check } from '../types.js';
import { agentChecks } from './agents.js';
import { ciChecks } from './ci.js';
import { contextChecks } from './context.js';
import { hookChecks } from './hooks.js';
import { hygieneChecks } from './hygiene.js';
import { withPackages } from './packages.js';
import { sensorChecks } from './sensors.js';
import { skillChecks } from './skills.js';

/** Ordered catalog of all built-in maturity checks. */
export const ALL_CHECKS: Check[] = [
  ...contextChecks,
  ...skillChecks,
  ...agentChecks,
  ...hookChecks,
  // SNS-05 already looks at every test file in the tree; the others also retry inside workspace packages.
  ...sensorChecks.map((c) => (c.id === 'SNS-05' ? c : withPackages(c))),
  ...ciChecks,
  ...hygieneChecks,
];
