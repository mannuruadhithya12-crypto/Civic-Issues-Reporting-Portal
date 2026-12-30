"""
server/ml/rl_research/specs.py
Versioned State Schema (state-hist-v2), Finite Municipal Action Catalogue (action-hist-v2),
Reward Formulation Config, and Provenance Tagging for M14B Historical Simulation Research.
"""

from typing import Dict, List

PROVENANCE_TAGS = {
    "REAL_HISTORICAL_OBSERVATION": "Observed directly from BBMP or NYC 311 historical timestamps, counts, categories, and durations.",
    "SIMULATED_ACTION": "Discrete municipal allocation decision chosen by RL/baseline policy in research simulator.",
    "SIMULATED_INTERVENTION_EFFECT": "Parameterized assumption of capacity/clearance/preventive impact; NOT a measured municipal outcome.",
    "SIMULATED_REWARD": "Deterministic scalar objective over simulated backlog, SLA, recurrence, overload, and expenditure."
}

STATE_VERSION = "state-hist-v2"
ACTION_VERSION = "action-hist-v2"
ENVIRONMENT_VERSION = "hist-env-v2"

STATE_SCHEMA: List[Dict] = [
    {"index": 0, "name": "norm_open_backlog", "provenance": "SIMULATED_BACKLOG", "range": [0.0, 1.0], "description": "Simulated open backlog at start of week t normalized by p95 backlog scale"},
    {"index": 1, "name": "norm_new_complaints_prev_week", "provenance": "REAL_HISTORICAL_OBSERVATION", "range": [0.0, 1.0], "description": "Lag-1w real complaints in week t-1 normalized by Train weekly p95"},
    {"index": 2, "name": "norm_hist_frequency", "provenance": "REAL_HISTORICAL_OBSERVATION", "range": [0.0, 1.0], "description": "Train-split mean weekly arrival rate for this ward/grid-category pair"},
    {"index": 3, "name": "norm_roll_4w_demand", "provenance": "REAL_HISTORICAL_OBSERVATION", "range": [0.0, 1.0], "description": "Rolling 4-week complaint average prior to week t"},
    {"index": 4, "name": "norm_roll_12w_demand", "provenance": "REAL_HISTORICAL_OBSERVATION", "range": [0.0, 1.0], "description": "Rolling 12-week complaint average prior to week t"},
    {"index": 5, "name": "norm_category_share", "provenance": "REAL_HISTORICAL_OBSERVATION", "range": [0.0, 1.0], "description": "Category proportion of historical Train unit complaints"},
    {"index": 6, "name": "norm_recurrence_freq", "provenance": "REAL_HISTORICAL_OBSERVATION", "range": [0.0, 1.0], "description": "Recent 4-week peak recurrence intensity prior to week t"},
    {"index": 7, "name": "norm_unresolved_age_weeks", "provenance": "SIMULATED_BACKLOG", "range": [0.0, 1.0], "description": "Simulated average age (in weeks) of carried unresolved backlog / 6"},
    {"index": 8, "name": "pred_surge_prob", "provenance": "REAL_HISTORICAL_OBSERVATION", "range": [0.0, 1.0], "description": "In-domain v2 calibrated surge probability computed strictly from lag <= t-1 features"},
    {"index": 9, "name": "validated_risk_score", "provenance": "REAL_HISTORICAL_OBSERVATION", "range": [0.0, 1.0], "description": "Composite domain risk (BBMP surge+ward density; NYC grid risk + Train SLA delay prior)"},
    {"index": 10, "name": "norm_worker_capacity", "provenance": "SIMULATED_INTERVENTION_EFFECT", "range": [0.0, 1.0], "description": "Simulated remaining crew capacity ratio available for week t"},
    {"index": 11, "name": "norm_remaining_budget", "provenance": "SIMULATED_INTERVENTION_EFFECT", "range": [0.0, 1.0], "description": "Simulated remaining episode budget ratio for horizon planning"},
    {"index": 12, "name": "norm_dept_workload", "provenance": "SIMULATED_BACKLOG", "range": [0.0, 1.0], "description": "Load-to-base-capacity ratio (backlog + lag_1w) / (2.5 * base_cap)"},
    {"index": 13, "name": "week_sin", "provenance": "REAL_HISTORICAL_OBSERVATION", "range": [0.0, 1.0], "description": "Cyclical sine of decision ISO week_of_year"},
    {"index": 14, "name": "week_cos", "provenance": "REAL_HISTORICAL_OBSERVATION", "range": [0.0, 1.0], "description": "Cyclical cosine of decision ISO week_of_year"},
    {"index": 15, "name": "episode_progress", "provenance": "SIMULATED_ACTION", "range": [0.0, 1.0], "description": "Current decision week index / episode horizon length"},
]

STATE_DIM = len(STATE_SCHEMA)

# Compatible with CivicConnect INTERVENTION_CATALOG resource semantics (workers, cost, boost parameters)
ACTION_CATALOG: List[Dict] = [
    {
        "id": 0,
        "key": "MAINTAIN_BASELINE",
        "name": "Maintain Current Resource Allocation",
        "workers_required": 1,
        "vehicles_required": 0,
        "cost": 0.0,
        "capacity_boost": 0.0,
        "clearance_multiplier": 1.00,
        "surge_damping": 0.00,
        "sla_bonus": 0.00,
        "catalog_alignment": "DEFAULT_BASELINE",
    },
    {
        "id": 1,
        "key": "ASSIGN_EXTRA_WORKERS",
        "name": "Assign Additional Available Workers",
        "workers_required": 3,
        "vehicles_required": 1,
        "cost": 6000.0,
        "capacity_boost": 3.5,
        "clearance_multiplier": 1.45,
        "surge_damping": 0.04,
        "sla_bonus": 0.14,
        "catalog_alignment": "temporary_repair / extra_collection / blockage_removal",
    },
    {
        "id": 2,
        "key": "PRIORITIZE_CATEGORY_TRIAGE",
        "name": "Prioritize Eligible High-Risk Category",
        "workers_required": 2,
        "vehicles_required": 1,
        "cost": 3500.0,
        "capacity_boost": 1.8,
        "clearance_multiplier": 1.25,
        "surge_damping": 0.06,
        "sla_bonus": 0.24,
        "catalog_alignment": "bulb_replacement / electrical_repair / standard_resolution",
    },
    {
        "id": 3,
        "key": "SCHEDULE_PREVENTIVE_MAINT",
        "name": "Schedule Preventive Maintenance",
        "workers_required": 2,
        "vehicles_required": 1,
        "cost": 5000.0,
        "capacity_boost": 1.4,
        "clearance_multiplier": 1.15,
        "surge_damping": 0.26,
        "sla_bonus": 0.10,
        "catalog_alignment": "container_deployment / collection_frequency_increase",
    },
    {
        "id": 4,
        "key": "ALLOCATE_INSPECTION_CAPACITY",
        "name": "Allocate Additional Inspection Capacity",
        "workers_required": 1,
        "vehicles_required": 1,
        "cost": 1500.0,
        "capacity_boost": 1.1,
        "clearance_multiplier": 1.16,
        "surge_damping": 0.10,
        "sla_bonus": 0.12,
        "catalog_alignment": "inspection",
    },
    {
        "id": 5,
        "key": "REALLOCATE_DEPT_RESOURCES",
        "name": "Reallocate Available Departmental Resources",
        "workers_required": 3,
        "vehicles_required": 1,
        "cost": 4500.0,
        "capacity_boost": 2.9,
        "clearance_multiplier": 1.36,
        "surge_damping": 0.08,
        "sla_bonus": 0.16,
        "catalog_alignment": "leak_repair / cross_ward_rebalance",
    },
    {
        "id": 6,
        "key": "SCHEDULE_TARGETED_INTERVENTION",
        "name": "Schedule Targeted Full Engineering Intervention",
        "workers_required": 5,
        "vehicles_required": 2,
        "cost": 12000.0,
        "capacity_boost": 5.5,
        "clearance_multiplier": 1.80,
        "surge_damping": 0.22,
        "sla_bonus": 0.28,
        "catalog_alignment": "full_repair / cleaning",
    },
]

ACTION_COUNT = len(ACTION_CATALOG)

REWARD_CONFIG: Dict = {
    "version": "reward-sim-v2",
    "weights": {
        "backlog_reduction_benefit": 2.20,
        "timely_resolution_benefit": 1.60,
        "recurrence_reduction_benefit": 1.40,
        "intervention_cost_penalty": 1.15,
        "delay_penalty": 1.45,
        "overload_penalty": 1.25,
        "constraint_violation_penalty": 5.00,
    },
    "anti_hacking_guarantees": [
        "Each unit of backlog can only contribute once to backlog_reduction_benefit upon decrement from unresolved queue.",
        "Finite 12-week budget constrains overuse of expensive actions (cost 4500-12000 vs episode budget 36000).",
        "Constraint violations (cost > remaining budget or workers > available pool) incur fixed -5.0 penalty and zero capacity effect."
    ],
}
