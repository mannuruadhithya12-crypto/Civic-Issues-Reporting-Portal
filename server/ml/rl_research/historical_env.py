"""
server/ml/rl_research/historical_env.py
Gymnasium-compatible research simulation environment grounded in real historical
BBMP & NYC 311 complaint arrival sequences.
- Zero future target leakage into decision state vector s_t.
- Supports action masking, budget & worker constraints, and sensitivity perturbations.
"""

import math
from typing import Dict, List, Optional, Tuple

import numpy as np

from specs import ACTION_CATALOG, ACTION_COUNT, REWARD_CONFIG, STATE_DIM


class HistoricalCivicEnv:
    """Reproducible research environment driven by chronological historical weekly arrivals."""

    def __init__(
        self,
        episodes: List[Dict],
        city: str,
        train_stats: Dict,
        horizon: int = 12,
        initial_budget: float = 36000.0,
        weekly_worker_pool: float = 6.0,
        effectiveness_mult: float = 1.0,
        arrival_mult: float = 1.0,
        capacity_mult: float = 1.0,
        budget_mult: float = 1.0,
        missing_feature_rate: float = 0.0,
        reward_weights: Optional[Dict] = None,
        seed: int = 42,
    ):
        self.episodes = episodes
        self.city = city.upper()
        self.train_stats = train_stats
        self.horizon = horizon
        self.base_budget = float(initial_budget) * float(budget_mult)
        self.weekly_worker_pool = float(weekly_worker_pool) * float(capacity_mult)
        self.effectiveness_mult = float(effectiveness_mult)
        self.arrival_mult = float(arrival_mult)
        self.capacity_mult = float(capacity_mult)
        self.missing_feature_rate = float(missing_feature_rate)
        self.weights = dict(REWARD_CONFIG["weights"])
        if reward_weights:
            self.weights.update(reward_weights)
        self.rng = np.random.default_rng(seed)

        self.observation_dim = STATE_DIM
        self.action_n = ACTION_COUNT
        self.p95_weekly = float(max(2.0, train_stats.get("p95_weekly", 6.0)))
        self.global_breach = float(train_stats.get("train_global_72h_breach_rate", 0.25))

        self.ep: Optional[Dict] = None
        self.t: int = 0
        self.open_backlog: float = 0.0
        self.backlog_age: float = 0.0
        self.remaining_budget: float = self.base_budget
        self.worker_reserve: float = self.weekly_worker_pool
        self.preventive_carryover: float = 0.0
        self.prev_was_surge: int = 0
        self.done: bool = True

    def reset(self, episode: Optional[Dict] = None, seed: Optional[int] = None) -> Tuple[np.ndarray, Dict]:
        if seed is not None:
            self.rng = np.random.default_rng(seed)
        if episode is None:
            idx = int(self.rng.integers(0, len(self.episodes)))
            self.ep = self.episodes[idx]
        else:
            self.ep = episode

        self.t = 0
        # Initial backlog seeded strictly from lag_1w historical backlog proxy (never current week target)
        lag1_0 = float(self.ep["lag_1w"][0])
        self.open_backlog = float(max(0.0, 0.35 * lag1_0))
        self.backlog_age = 1.0 if self.open_backlog > 0.1 else 0.0
        self.remaining_budget = self.base_budget
        self.worker_reserve = max(1.0, self.weekly_worker_pool)
        self.preventive_carryover = 0.0
        self.prev_was_surge = 1 if lag1_0 >= 2.0 else 0
        self.done = False

        obs = self._build_obs()
        return obs, {"mask": self.valid_action_mask(), "city": self.city, "unit": self.ep["unit"], "category": self.ep["category"]}

    def valid_action_mask(self) -> np.ndarray:
        mask = np.zeros(ACTION_COUNT, dtype=np.float32)
        for a in ACTION_CATALOG:
            if a["id"] == 0:
                mask[0] = 1.0
            elif a["cost"] <= self.remaining_budget + 1e-6 and a["workers_required"] <= self.worker_reserve + 1e-6:
                mask[a["id"]] = 1.0
        return mask

    def _base_cap(self) -> float:
        return max(1.2, float(self.ep["unit_scale"]) * self.capacity_mult)

    def _build_obs(self) -> np.ndarray:
        t = min(self.t, self.horizon - 1)
        scale_w = max(2.0, self.p95_weekly)
        base_cap = self._base_cap()
        lag1 = float(self.ep["lag_1w"][t])
        r4 = float(self.ep["roll_4w_sum"][t]) / 4.0
        r12 = float(self.ep["roll_12w_sum"][t]) / 12.0
        rmax = float(self.ep["roll_4w_max"][t])
        woy = int(self.ep["week_of_year"][t])
        angle = 2.0 * math.pi * (woy / 52.0)

        vec = np.array([
            np.clip(self.open_backlog / (scale_w * 2.5), 0.0, 1.0),
            np.clip(lag1 / scale_w, 0.0, 1.0),
            np.clip(float(self.ep["hist_freq"]) / scale_w, 0.0, 1.0),
            np.clip(r4 / scale_w, 0.0, 1.0),
            np.clip(r12 / scale_w, 0.0, 1.0),
            np.clip(float(self.ep["cat_share"]), 0.0, 1.0),
            np.clip(rmax / (scale_w * 1.5), 0.0, 1.0),
            np.clip(self.backlog_age / 6.0, 0.0, 1.0),
            np.clip(float(self.ep["pred_surge_prob"][t]), 0.0, 1.0),
            np.clip(float(self.ep["risk_prior"][t]), 0.0, 1.0),
            np.clip(self.worker_reserve / max(1.0, self.weekly_worker_pool), 0.0, 1.0),
            np.clip(self.remaining_budget / max(1.0, self.base_budget), 0.0, 1.0),
            np.clip((self.open_backlog + lag1) / (2.5 * base_cap), 0.0, 1.0),
            0.5 * (math.sin(angle) + 1.0),
            0.5 * (math.cos(angle) + 1.0),
            np.clip(t / max(1, self.horizon - 1), 0.0, 1.0),
        ], dtype=np.float32)

        if self.missing_feature_rate > 0.0:
            drop = self.rng.random(STATE_DIM) < self.missing_feature_rate
            # Preserve progress and remaining budget awareness minimally; mask historical obs
            drop[11] = False
            drop[15] = False
            vec[drop] = 0.0
        return vec

    def step(self, action_id: int) -> Tuple[np.ndarray, float, bool, Dict]:
        if self.done:
            raise RuntimeError("step() called on finished episode")

        mask = self.valid_action_mask()
        is_valid = (0 <= action_id < ACTION_COUNT) and (mask[action_id] == 1.0)
        constraint_violation = not is_valid
        action = ACTION_CATALOG[action_id] if is_valid else ACTION_CATALOG[0]

        cost = 0.0 if constraint_violation else float(action["cost"])
        self.remaining_budget = max(0.0, self.remaining_budget - cost)
        # Worker capacity temporarily tightens with heavy actions and partially recovers next week
        workers_used = 1.0 if constraint_violation else float(action["workers_required"])
        eff_mult = self.effectiveness_mult

        base_cap = self._base_cap()
        eff_cap = (base_cap + (0.0 if constraint_violation else action["capacity_boost"] * eff_mult)) * (
            1.0 if constraint_violation else action["clearance_multiplier"]
        )

        # Reveal exogenous real historical arrival AFTER action commitment
        raw_arrival = float(self.ep["arrivals"][self.t]) * self.arrival_mult
        damp = 0.0 if constraint_violation else min(0.35, action["surge_damping"] * eff_mult)
        carried_damp = min(0.20, self.preventive_carryover)
        arrival_damp_factor = (1.0 - min(0.42, damp + 0.5 * carried_damp)) if raw_arrival >= 2.0 else 1.0
        eff_arrival = max(0.0, raw_arrival * arrival_damp_factor)

        total_demand = self.open_backlog + eff_arrival
        resolved = min(total_demand, eff_cap)
        new_backlog = max(0.0, total_demand - resolved)

        # Strict anti-double-counting resolution accounting:
        # 1) backlog_cleared counts ONLY prior standing open_backlog removed
        backlog_cleared = max(0.0, self.open_backlog - min(self.open_backlog, new_backlog))
        # 2) new_cleared counts ONLY current-week arrivals cleared promptly
        new_cleared = max(0.0, resolved - backlog_cleared)
        new_cleared = min(new_cleared, eff_arrival)

        if self.city == "NYC":
            base_timely_rate = float(np.clip(1.0 - float(self.ep["risk_prior"][self.t]) * 0.45, 0.30, 0.96))
        else:
            base_timely_rate = 0.65
        sla_prob = float(np.clip(base_timely_rate + (0.0 if constraint_violation else action["sla_bonus"] * eff_mult), 0.25, 0.99))
        timely_resolved = new_cleared * sla_prob

        # Normalized & smoothly bounded reward terms (prevents extreme single-ward outlier spikes from destabilizing Q-targets)
        norm_denom = max(2.0, float(self.ep["unit_scale"]))
        w = self.weights
        backlog_ben = w["backlog_reduction_benefit"] * min(2.5, backlog_cleared / norm_denom)
        timely_ben = w["timely_resolution_benefit"] * min(2.5, timely_resolved / norm_denom) + (0.95 if new_backlog <= 0.15 else 0.0)

        # Recurrence benefit ONLY when surge threat existed and was mitigated or dampened
        surge_occurred = raw_arrival >= 2.0
        recurrence_ben = 0.0
        if (surge_occurred or self.prev_was_surge) and new_backlog < max(self.open_backlog, 0.5 * raw_arrival):
            recurrence_ben = w["recurrence_reduction_benefit"] * min(1.5, (raw_arrival - eff_arrival + backlog_cleared) / norm_denom)
        if surge_occurred and new_backlog >= 2.0:
            recurrence_ben -= 0.45 * w["recurrence_reduction_benefit"] * min(1.5, new_backlog / norm_denom)

        cost_pen = w["intervention_cost_penalty"] * (cost / 6000.0)
        delay_pen = w["delay_penalty"] * min(2.5, ((new_backlog * (1.0 + 0.25 * self.backlog_age)) / norm_denom))
        overload_ratio = min(2.5, max(0.0, (total_demand - eff_cap) / max(1.0, base_cap)))
        overload_pen = w["overload_penalty"] * overload_ratio
        viol_pen = w["constraint_violation_penalty"] if constraint_violation else 0.0

        reward = float(backlog_ben + timely_ben + recurrence_ben - cost_pen - delay_pen - overload_pen - viol_pen)

        # State transitions
        self.backlog_age = (self.backlog_age + 1.0) if new_backlog > 0.25 else 0.0
        self.open_backlog = new_backlog
        self.preventive_carryover = 0.14 if (not constraint_violation and action["surge_damping"] >= 0.18) else 0.0
        self.prev_was_surge = 1 if (surge_occurred and new_backlog >= 1.5) else 0

        # Worker pool recovers each week minus carryover fatigue from heavy 5-worker pushes
        fatigue = max(0.0, workers_used - 3.0) * 0.5
        self.worker_reserve = float(max(1.0, self.weekly_worker_pool - fatigue))

        self.t += 1
        self.done = self.t >= self.horizon
        next_obs = self._build_obs() if not self.done else np.zeros(STATE_DIM, dtype=np.float32)

        info = {
            "mask": self.valid_action_mask() if not self.done else np.zeros(ACTION_COUNT, dtype=np.float32),
            "action_executed": action["id"],
            "constraint_violation": constraint_violation,
            "raw_historical_arrivals": raw_arrival,
            "simulated_eff_arrivals": eff_arrival,
            "resolved": resolved,
            "timely_resolved": timely_resolved,
            "new_backlog": new_backlog,
            "cost": cost,
            "workers_used": workers_used,
            "utilization": min(1.5, workers_used / max(1.0, self.weekly_worker_pool)),
        }
        return next_obs, reward, self.done, info
