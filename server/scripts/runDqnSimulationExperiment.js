/**
 * server/scripts/runDqnSimulationExperiment.js
 * M14.8 Controlled DQN Training Experiment in Strictly Isolated Simulation Environment.
 *
 * Governance guarantees:
 * - Zero writes to MongoDB production/operational InterventionOutcome or RLModel collections.
 * - Fixed reproducible seed (20261227) and strict separation between train (120) and eval (60) scenarios.
 * - Benchmarks Masked DQN vs Random Valid-Action Baseline vs Rule-Based Impact-per-Cost Baseline.
 * - Labels saved prototype artifact explicitly as PROTOTYPE_ONLY — SIMULATION_TRAINED — NOT_PRODUCTION_APPROVED.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const tf = require('@tensorflow/tfjs');
const DQNAgent = require('../ml/reinforcementLearning/dqn/dqnAgent');
const DQN_CONFIG = require('../ml/reinforcementLearning/dqn/dqnConfig');
const STATE_SPECIFICATION = require('../ml/reinforcementLearning/stateSpecification');
const stateEncoder = require('../ml/reinforcementLearning/stateEncoder');
const { ACTION_CATALOG, generateActionMask } = require('../ml/reinforcementLearning/actionEncoder');
const { INTERVENTION_CATALOG, DEFAULT_INTERVENTIONS } = require('../config/interventionOptimization');

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CATEGORIES = ['Potholes', 'Garbage overflow', 'Water leakage', 'Streetlight failures', 'Drainage issues'];

function createScenario(rng, idx) {
  const category = CATEGORIES[idx % CATEGORIES.length];
  const severity = 25 + Math.floor(rng() * 75);
  const priorityScore = Math.min(100, Math.round(severity * (0.85 + rng() * 0.25)));
  const riskScore = Math.min(100, Math.round(severity * (0.80 + rng() * 0.30)));
  const slaRisk = rng() > 0.45 ? 100 : (rng() > 0.4 ? 75 : 35);
  const openIssues = 1 + Math.floor(rng() * 14);
  const recurringCount = Math.floor(rng() * 6);
  const hotspotLevel = Math.floor(rng() * 10);
  const departmentWorkload = Math.floor(rng() * 90);

  const availableResources = {
    workers: 2 + Math.floor(rng() * 8),
    vehicles: 1 + Math.floor(rng() * 4),
    budget: 450 + Math.floor(rng() * 2500),
    workingHours: 4 + Math.floor(rng() * 12)
  };

  const beforeMetrics = {
    priorityScore, riskScore, slaRisk, openIssues, recurringCount, hotspotLevel, departmentWorkload
  };
  const state = stateEncoder.encodeState({ beforeMetrics }).vector;
  const { mask } = generateActionMask(category, availableResources);

  return { id: `sim-${idx}`, category, beforeMetrics, state, mask, availableResources };
}

function getActionImpactMeta(category, actionType) {
  const list = INTERVENTION_CATALOG[category] || DEFAULT_INTERVENTIONS;
  const match = list.find(x => x.type === actionType);
  if (match) return match.impactScore || 65;
  return 0; // Incompatible category
}

// Synthetic counterfactual reward for simulation research ONLY (never exported as live transitions)
function simulateStep(scenario, actionId, rng) {
  if (scenario.mask[actionId] !== 1) {
    return { reward: -50, constraintViolation: true, nextState: scenario.state };
  }
  const action = ACTION_CATALOG[actionId];
  const impactScore = getActionImpactMeta(scenario.category, action.type);
  const urgencyMultiplier = scenario.beforeMetrics.slaRisk >= 75 ? 1.25 : 0.90;
  const hotspotBonus = scenario.beforeMetrics.hotspotLevel >= 5 ? 8 : 0;

  // Higher-impact valid actions solve higher severity/SLA incidents more effectively, minus cost penalty
  const effectiveRiskReduction = (impactScore * 0.45 * urgencyMultiplier) + hotspotBonus;
  const slaGain = scenario.beforeMetrics.slaRisk >= 75 ? (impactScore >= 80 ? 35 : 15) : 5;
  const costPenalty = action.estimatedCost / 45.0;
  const noise = (rng() - 0.5) * 4.0;
  const reward = Number((effectiveRiskReduction + slaGain - costPenalty + noise).toFixed(3));

  const nextMetrics = {
    ...scenario.beforeMetrics,
    priorityScore: Math.max(0, scenario.beforeMetrics.priorityScore - effectiveRiskReduction * 0.6),
    riskScore: Math.max(0, scenario.beforeMetrics.riskScore - effectiveRiskReduction * 0.7),
    slaRisk: Math.max(0, scenario.beforeMetrics.slaRisk - slaGain),
    openIssues: Math.max(0, scenario.beforeMetrics.openIssues - 1)
  };
  const nextState = stateEncoder.encodeState({ beforeMetrics: nextMetrics }).vector;
  return { reward, constraintViolation: false, nextState };
}

function selectRuleBasedAction(scenario) {
  let bestId = null;
  let bestRatio = -Infinity;
  for (let i = 0; i < ACTION_CATALOG.length; i++) {
    if (scenario.mask[i] !== 1) continue;
    const act = ACTION_CATALOG[i];
    const imp = getActionImpactMeta(scenario.category, act.type);
    const ratio = imp / Math.max(1, act.estimatedCost);
    if (ratio > bestRatio) {
      bestRatio = ratio;
      bestId = i;
    }
  }
  return bestId;
}

function selectRandomValidAction(scenario, rng) {
  const valid = [];
  for (let i = 0; i < scenario.mask.length; i++) {
    if (scenario.mask[i] === 1) valid.push(i);
  }
  if (valid.length === 0) return null;
  return valid[Math.floor(rng() * valid.length)];
}

async function runExperiment() {
  const t0 = Date.now();
  const rng = mulberry32(20261227);

  // Build strict non-overlapping train (120) & evaluation (60) scenarios
  const trainScenarios = [];
  const evalScenarios = [];
  for (let i = 0; i < 120; i++) trainScenarios.push(createScenario(rng, i));
  for (let i = 0; i < 60; i++) evalScenarios.push(createScenario(rng, 1000 + i));

  // Filter to scenarios having at least 1 valid masked action
  const trainPool = trainScenarios.filter(s => s.mask.some(m => m === 1));
  const evalPool = evalScenarios.filter(s => s.mask.some(m => m === 1));

  const agent = new DQNAgent(STATE_SPECIFICATION.dimension, ACTION_CATALOG.length);
  const episodes = 150;
  const history = [];

  for (let ep = 0; ep < episodes; ep++) {
    const sc = trainPool[ep % trainPool.length];
    const actRes = agent.act(sc.state, sc.mask, true);
    const simOut = simulateStep(sc, actRes.recommendedActionId, rng);

    agent.storeExperience(sc.state, actRes.recommendedActionId, simOut.reward, simOut.nextState, true, sc.mask, sc.mask, { simId: sc.id });
    const loss = await agent.trainStep();
    agent.decayEpsilon();

    const maxQ = tf.tidy(() => {
      const st = tf.tensor2d([sc.state], [1, STATE_SPECIFICATION.dimension]);
      const q = agent.onlineNetwork.predict(st).squeeze().arraySync();
      const validQ = q.filter((_, idx) => sc.mask[idx] === 1);
      return validQ.length ? Math.max(...validQ) : 0;
    });

    const recentRewards = history.slice(-9).map(h => h.reward).concat([simOut.reward]);
    const movAvg10 = recentRewards.reduce((a, b) => a + b, 0) / recentRewards.length;

    history.push({
      episode: ep + 1,
      reward: simOut.reward,
      movingAvg10Reward: Number(movAvg10.toFixed(3)),
      loss: loss !== null ? Number(loss.toFixed(4)) : null,
      meanMaxQ: Number(maxQ.toFixed(3)),
      epsilon: Number(agent.epsilon.toFixed(4)),
      bufferSize: agent.replayBuffer.size(),
      invalidAction: simOut.constraintViolation ? 1 : 0
    });
  }

  // Evaluate all 3 policies on identical unseen 60-scenario evaluation split
  function evaluatePolicy(name, pickerFn) {
    let totalReturn = 0;
    let invalidCount = 0;
    const actionDist = {};
    for (const sc of evalPool) {
      const aid = pickerFn(sc);
      if (aid === null || sc.mask[aid] !== 1) {
        invalidCount++;
        continue;
      }
      const actionName = ACTION_CATALOG[aid].type;
      actionDist[actionName] = (actionDist[actionName] || 0) + 1;
      const out = simulateStep(sc, aid, mulberry32(999 + sc.state.length));
      totalReturn += out.reward;
    }
    return {
      policy: name,
      evalScenarios: evalPool.length,
      meanReturn: Number((totalReturn / Math.max(1, evalPool.length)).toFixed(3)),
      totalReturn: Number(totalReturn.toFixed(2)),
      invalidActionRate: Number((invalidCount / Math.max(1, evalPool.length)).toFixed(4)),
      constraintViolationRate: Number((invalidCount / Math.max(1, evalPool.length)).toFixed(4)),
      actionDistribution: actionDist
    };
  }

  const evalRng = mulberry32(777);
  const dqnEval = evaluatePolicy('DQN_PROTOTYPE_SIMULATION', (sc) => agent.act(sc.state, sc.mask, false).recommendedActionId);
  const randomEval = evaluatePolicy('RANDOM_VALID_ACTION_BASELINE', (sc) => selectRandomValidAction(sc, evalRng));
  const ruleEval = evaluatePolicy('RULE_BASED_IMPACT_PER_COST_BASELINE', (sc) => selectRuleBasedAction(sc));

  // Save explicitly labeled simulation prototype checkpoint in isolated folder
  const protoDir = path.resolve(__dirname, '..', 'ml', 'models', 'prototype_sim_dqn_v1');
  const ckptSha = await agent.save(protoDir);
  fs.writeFileSync(path.join(protoDir, 'PROTOTYPE_WARNING.txt'),
    'PROTOTYPE_ONLY - SIMULATION_TRAINED - NOT_PRODUCTION_APPROVED\nDo not promote without >=50 genuine live eligible transitions and human review.\n');

  const benchmark = {
    experimentId: 'M14_SIM_BENCHMARK_20261227',
    classification: 'PROTOTYPE_ONLY — SIMULATION_TRAINED — NOT_PRODUCTION_APPROVED',
    productionEligible: false,
    seed: 20261227,
    executedAt: new Date().toISOString(),
    runtimeMs: Date.now() - t0,
    config: {
      stateDim: STATE_SPECIFICATION.dimension,
      actionDim: ACTION_CATALOG.length,
      trainScenarios: trainPool.length,
      evalScenarios: evalPool.length,
      episodes,
      batchSize: DQN_CONFIG.BATCH_SIZE,
      minReplaySize: DQN_CONFIG.MIN_REPLAY_SIZE,
      gamma: DQN_CONFIG.GAMMA
    },
    checkpointArtifact: {
      directory: 'server/ml/models/prototype_sim_dqn_v1',
      modelJsonSha256: ckptSha.modelJsonSha256,
      weightsSha256: ckptSha.weightsSha256,
      status: 'PROTOTYPE_ONLY'
    },
    trainingSummary: {
      bufferUtilizationPct: Number(((agent.replayBuffer.size() / DQN_CONFIG.REPLAY_BUFFER_SIZE) * 100).toFixed(2)),
      finalEpsilon: Number(agent.epsilon.toFixed(4)),
      initial10EpAvgReward: history.slice(0, 10).reduce((a, b) => a + b.reward, 0) / 10,
      final10EpAvgReward: history.slice(-10).reduce((a, b) => a + b.reward, 0) / 10,
      validLossesCount: history.filter(h => h.loss !== null).length,
      finalLoss: history.filter(h => h.loss !== null).slice(-1)[0]?.loss ?? null
    },
    evaluationComparison: [dqnEval, ruleEval, randomEval],
    episodeHistory: history
  };

  const outPath = path.resolve(__dirname, '..', '..', 'documentation', 'M14_Production_DQN_Training', '09_Training_Benchmark_Results.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(benchmark, null, 2));
  console.log('=== M14 CONTROLLED SIMULATION EXPERIMENT COMPLETE ===');
  console.log(JSON.stringify({
    classification: benchmark.classification,
    runtimeMs: benchmark.runtimeMs,
    evaluationComparison: benchmark.evaluationComparison.map(c => ({ policy: c.policy, meanReturn: c.meanReturn, invalidActionRate: c.invalidActionRate }))
  }, null, 2));
}

runExperiment().catch((err) => {
  console.error('Simulation experiment failed:', err);
  process.exit(1);
});
