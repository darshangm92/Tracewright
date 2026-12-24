// GEN-01 Assemble the generation input from settings and the recording. Pure: shared by the job and the panel estimate.
import { MAX_CASES_MIN, MAX_CASES_MAX } from '../shared/constants.js';
import { masking } from '../shared/dual.js';
import { withoutFakePaths } from '../shared/fake-path.js';
import { effectiveSiteConfig } from '../shared/settings.js';
import { splitLoginSteps, withoutLoginSnapshots } from '../shared/automation.js';
import { recordIdEvidence } from '../shared/record-ids.js';
import { recordRefs, sendableText, withoutCreatedIds } from '../shared/record-refs.js';
import { buildTestCasePrompt } from './prompts/testcases.js';
import { effectivePacks } from './prompts/packs/index.js';
import { estimateRun } from './llm/usage.js';
import { parseStory } from '../shared/criteria.js';
import { computeDistribution } from '../shared/distribution.js';
import { planBatches } from '../shared/batching.js';
import { traceability } from '../shared/criteria.js';
import { nextId } from '../shared/testcases.js';
import { AVOID_TITLES_MAX } from '../shared/constants.js';

/** SF-04 Context used for generation: the newest snapshot's context and page title, then the user's corrections. */
export function generationContext(recording) {
  if (!recording) return null;
  const snaps = recording.snapshots || [];
  const snap = snaps[snaps.length - 1];
  return {
    ...(snap ? { ...snap.context, pageTitle: snap.title || '' } : {}),
    lang: recording.lang || (snap && snap.context && snap.context.lang) || '',
    ...(recording.contextOverride || {}),
  };
}

/** GEN-02 options with bounds applied. */
export function generationOptions(settings) {
  const g = settings.generation;
  return {
    language: g.language,
    maxCases: Math.min(MAX_CASES_MAX, Math.max(MAX_CASES_MIN, Math.round(Number(g.maxCases) || 15))),
    coverage: g.coverage && g.coverage.length ? g.coverage : ['Functional'],
    priorities: g.priorities && g.priorities.length ? g.priorities : ['High'],
    detail: g.detail || 'standard',
  };
}

/**
 * GEN-01 / GEN-04 / SEC-02 / LLM-08 / owner decision 17 Build the masked messages and the pre-flight estimate.
 * Recorded login steps are removed before anything is sent, as for scripts (AUTO-05); the prompt states that every
 * case starts authenticated.
 * GEN-10 / SF-10: the recording's story and the user's role are added.
 * @param {any} settings merged settings
 * @param {any} stored current recording
 * GEN-06: the run is split into batches (`batches[]`, each with its own messages and estimate; `estimate` is the
 * total). `extras.batchIndex` picks the batch whose messages are returned as `system` and `user`, and
 * `extras.avoidTitles` lists the titles generated so far for batch 2 onward. GEN-03: `settings.generation.sections`
 * removes the snapshot, errors or prompt pack sections.
 * @param {{focus?:{criteria:string[], avoidTitles:string[], startId:number}, sections?:object,
 *          maskSeed?:{placeholder:string, value:string}[]|null, batchIndex?:number, avoidTitles?:string[]}} [extras]
 */
export function buildGenerationRequest(settings, stored, extras = {}) {
  const recording = withoutLoginSnapshots(stored, effectiveSiteConfig(settings).login); // decision 159
  const context = generationContext(recording);
  const selected = new Set(settings.packs.selected || []);
  const packs = effectivePacks(settings.packs.overrides, settings.packs.custom).filter((p) => selected.has(p.id));
  const options = generationOptions(settings);
  const focus = extras.focus && extras.focus.criteria && extras.focus.criteria.length ? extras.focus : null;
  // GEN-10 uncovered-criteria run: one case per uncovered criterion (plan assumption 15).
  if (focus) options.maxCases = Math.min(MAX_CASES_MAX, Math.max(1, focus.criteria.length));
  const story = parseStory(recording && recording.story ? recording.story.text : '');
  const login = splitLoginSteps(recording ? recording.events : [], effectiveSiteConfig(settings).login);
  const sections = { ...((settings.generation && settings.generation.sections) || {}), ...(extras.sections || {}) };
  const startId = focus ? focus.startId : 1;
  const fullDist = computeDistribution(options.maxCases, options.coverage, options.priorities);
  // GEN-06: the uncovered-criteria run is one batch (one case per criterion).
  // GEN-06 "Retry failed batch": the failed batch's own ID range and distribution slice (`extras.batchSpec`).
  const spec = extras.batchSpec || null;
  const plan = spec ? [{ index: spec.index, firstId: spec.firstId, count: spec.count, byType: spec.byType, byPriority: spec.byPriority }]
    : focus ? planBatches(options.maxCases, options.maxCases, fullDist, startId) : planBatches(options.maxCases, settings.generation.batchSize, fullDist, startId);
  const totalBatches = spec ? spec.total : plan.length;
  const promptFor = (b, avoidTitles) => buildTestCasePrompt({
    // GEN-03 "Errors" section toggle (REC-10 steps).
    events: sections.errors === false ? login.kept.filter((e) => e.type !== 'consoleError' && e.type !== 'netError') : login.kept,
    loginStepsRemoved: login.removed.length,
    context,
    snapshots: recording ? recording.snapshots : [],
    packs,
    promptMode: settings.generation.promptMode,
    customPrompt: settings.generation.customPrompt,
    systemOverride: settings.generation.systemPromptOverride,
    options,
    story,
    runningUser: recording ? recording.runningUser : null,
    focus: focus ? { criteria: focus.criteria, avoidTitles: focus.avoidTitles || [] } : null,
    startId: b.firstId,
    sections,
    ...(totalBatches > 1 ? {
      options: { ...options, maxCases: b.count },
      distribution: { byType: b.byType, byPriority: b.byPriority },
      batch: { index: b.index, total: totalBatches },
      avoidTitles: avoidTitles || [],
    } : {}),
  });
  // Owner decision 11: an appended run reuses the earlier run's placeholders (seed), like automation does.
  const masker = masking.createMasker({ detectors: settings.masking.detectors, seed: extras.maskSeed || [] });
  // Decision 100: the IDs of records this recording created are replaced in the finished messages.
  const createdRecords = recordIdEvidence((recording && recording.events) || [], effectiveSiteConfig(settings)).created;
  const refs = recordRefs(createdRecords);
  const sendable = (prompt) => {
    const user = masker.maskText(sendableText(withoutFakePaths(prompt.user), refs)); // decisions 86 and 100
    // Owner decisions 9 and 11: an Advanced system prompt is user-typed text, so it is masked like the user message
    // (after it, so placeholder numbers in the user message do not depend on the override).
    const system = prompt.systemReplaced ? masker.maskText(withoutCreatedIds(prompt.system, refs)) : prompt.system;
    return { system, user };
  };
  const estimateFor = (m, count) => estimateRun({
    system: m.system, user: m.user, cases: count, detail: options.detail, model: settings.model, pricing: settings.pricing, tpmLimits: settings.tpmLimits,
  });
  const batches = plan.map((b) => {
    const prompt = promptFor(b, []);
    const m = sendable(prompt);
    return { ...b, ...m, estimate: estimateFor(m, b.count), prompt };
  });
  const pick = spec ? 0 : Math.min(Math.max(0, extras.batchIndex || 0), batches.length - 1);
  let chosen = batches[pick];
  if (extras.avoidTitles && extras.avoidTitles.length && totalBatches > 1) {
    const prompt = promptFor(plan[pick], extras.avoidTitles.slice(-AVOID_TITLES_MAX));
    const m = sendable(prompt);
    chosen = { ...plan[pick], ...m, estimate: estimateFor(m, plan[pick].count), prompt };
  }
  const total = batches.reduce((acc, b) => ({
    inputTokens: acc.inputTokens + b.estimate.inputTokens,
    outputTokens: acc.outputTokens + b.estimate.outputTokens,
    costUsd: acc.costUsd == null || b.estimate.costUsd == null ? null : acc.costUsd + b.estimate.costUsd,
  }), { inputTokens: 0, outputTokens: 0, costUsd: 0 });
  const first = batches[0].estimate;
  const tpm = first.tpmLimit;
  const estimate = {
    ...total,
    priceKnown: first.priceKnown,
    priceVerified: first.priceVerified,
    // LLM-10 / decision 49: a local model's estimate reads "$0.00 (local model)".
    local: !!first.local,
    tpmLimit: tpm,
    // LLM-08: calls are sequential, so the per-minute limit applies to the largest single call.
    tpmWarning: batches.some((b) => b.estimate.tpmWarning),
    calls: batches.length,
  };
  // Owner decision 9: the Advanced prefill is the built-in prompt for the whole run (every batch's user message
  // still states its own count and ID range).
  const wholeRun = plan.length > 1 ? buildTestCasePrompt({ events: login.kept, context, options, startId, story, focus: null }).builtInSystem : batches[0].prompt.builtInSystem;
  return {
    system: chosen.system,
    builtInSystem: wholeRun,
    systemReplaced: chosen.prompt.systemReplaced,
    user: chosen.user,
    context,
    options,
    distribution: fullDist,
    excludedEvents: chosen.prompt.excludedEvents,
    loginStepsRemoved: login.removed.length,
    criteria: story.criteria,
    startId,
    estimate,
    batchEstimate: chosen.estimate,
    batch: { index: chosen.index, firstId: chosen.firstId, count: chosen.count, byType: chosen.byType, byPriority: chosen.byPriority },
    batches: batches.map((b) => ({ index: b.index, firstId: b.firstId, count: b.count, byType: b.byType, byPriority: b.byPriority, system: b.system, user: b.user, estimate: b.estimate })),
    sections: { snapshot: sections.snapshot !== false, packs: sections.packs !== false, errors: sections.errors !== false },
    maskedValues: masker.entries().length,
    // Owner decision 11: kept locally with the results to restore values; never sent.
    maskMap: masker.mapping(),
    // Decision 100: kept locally with the results, so later requests about these cases are cleaned as well.
    createdRecords,
  };
}

/**
 * GEN-10 The focus of an "uncovered criteria" run: the criteria no case covers, the titles to avoid and the next id.
 * Shared by the job and the panel's budget estimate. Returns null when every criterion is covered.
 */
export function uncoveredFocus(results, recording) {
  if (!results || !results.testCases || !results.testCases.length) return null;
  const criteria = parseStory(recording && recording.story ? recording.story.text : '').criteria;
  const uncovered = traceability(criteria, results.testCases).uncovered;
  if (!uncovered.length) return null;
  return { criteria: uncovered, avoidTitles: results.testCases.map((c) => c.title), startId: Number(nextId(results.testCases).slice(3)) };
}
