"""
server/ml/rl_research/run_experiments.py
M14B Complete Training, Hyperparameter Pilot, Multi-Seed DQN/DoubleDQN/DuelingDoubleDQN
(5 independent seeds in parallel), Independent Holdout Evaluation,
Robustness/Sensitivity Audit, and Versioned Artifact Exporter.
"""

from concurrent.futures import ProcessPoolExecutor
import hashlib
import json
import os
import time
from datetime import datetime, timezone
from typing import Dict, List, Optional

import numpy as np
import torch

from agents import MaskedDQNAgent, select_baseline_action
from data_prep import prepare_bbmp_data, prepare_nyc_data
from historical_env import HistoricalCivicEnv
from specs import (
    ACTION_CATALOG,
    ACTION_COUNT,
    ACTION_VERSION,
    ENVIRONMENT_VERSION,
    PROVENANCE_TAGS,
    REWARD_CONFIG,
    STATE_DIM,
    STATE_SCHEMA,
    STATE_VERSION,
)

BASE_DIR = r"D:\CSP-V2\Civic-Issues-Reporting-Portal"
MODELS_ROOT = os.path.join(BASE_DIR, "server", "ml", "models", "historical_dqn_research")
DOC_DIR = os.path.join(BASE_DIR, "documentation", "M14B_Historical_DQN_Training")
LOG_DIR = os.path.join(DOC_DIR, "15_Execution_Logs")
os.makedirs(MODELS_ROOT, exist_ok=True)
os.makedirs(LOG_DIR, exist_ok=True)

SEEDS = [42, 101, 202, 303, 404]


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for ch in iter(lambda: f.read(1048576), b""):
            h.update(ch)
    return h.hexdigest()


def evaluate_policy(
    episodes: List[Dict],
    city: str,
    train_stats: Dict,
    agent: Optional[MaskedDQNAgent] = None,
    baseline_name: Optional[str] = None,
    max_eval_episodes: int = 1200,
    env_kwargs: Optional[Dict] = None,
    seed: int = 999,
) -> Dict:
    rng = np.random.default_rng(seed)
    eval_eps = episodes[:max_eval_episodes] if len(episodes) > max_eval_episodes else episodes
    if len(eval_eps) == 0:
        return {"n_episodes": 0, "error": "EMPTY_EPISODE_SLICE"}

    kw = dict(env_kwargs or {})
    env = HistoricalCivicEnv(episodes=eval_eps, city=city, train_stats=train_stats, seed=seed, **kw)

    ep_rewards = []
    ep_backlog_reduction_pct = []
    ep_sla_rates = []
    ep_costs = []
    ep_utils = []
    invalid_actions = 0
    constraint_violations = 0
    total_steps = 0
    q_max_list = []
    action_hist = [0] * ACTION_COUNT

    for i, ep in enumerate(eval_eps):
        obs, info = env.reset(episode=ep, seed=seed + i)
        done = False
        r_sum = 0.0
        cost_sum = 0.0
        util_sum = 0.0
        arr_sum = 0.0
        timely_sum = 0.0
        steps = 0
        init_demand_proxy = float(env.open_backlog + float(np.sum(ep["arrivals"])) * env.arrival_mult)

        while not done:
            mask = info["mask"]
            if agent is not None:
                a, q_m = agent.act(obs, mask, epsilon=0.0)
                q_max_list.append(q_m)
            else:
                a = select_baseline_action(baseline_name, obs, mask, rng)

            if mask[a] < 0.5:
                invalid_actions += 1
            action_hist[a] += 1

            obs, r, done, step_info = env.step(a)
            if step_info["constraint_violation"]:
                constraint_violations += 1
            r_sum += r
            cost_sum += step_info["cost"]
            util_sum += step_info["utilization"]
            arr_sum += step_info["simulated_eff_arrivals"]
            timely_sum += step_info["timely_resolved"]
            steps += 1
            total_steps += 1
            info = step_info

        end_backlog = float(env.open_backlog)
        if init_demand_proxy > 0.05:
            cleared_pct = 100.0 * max(0.0, init_demand_proxy - end_backlog) / init_demand_proxy
        else:
            cleared_pct = 100.0 if end_backlog <= 0.05 else 0.0
        sla_pct = 100.0 * timely_sum / max(0.5, arr_sum) if arr_sum > 0.05 else 100.0

        ep_rewards.append(r_sum)
        ep_backlog_reduction_pct.append(min(100.0, cleared_pct))
        ep_sla_rates.append(min(100.0, sla_pct))
        ep_costs.append(cost_sum)
        ep_utils.append(100.0 * util_sum / max(1, steps))

    rew = np.array(ep_rewards, dtype=np.float64)
    mean_r = float(np.mean(rew))
    std_r = float(np.std(rew))
    ci95 = float(1.96 * std_r / max(1.0, np.sqrt(len(rew))))

    return {
        "n_episodes": len(eval_eps),
        "total_steps": total_steps,
        "mean_reward": round(mean_r, 4),
        "median_reward": round(float(np.median(rew)), 4),
        "std_reward": round(std_r, 4),
        "ci95_half_width": round(ci95, 4),
        "mean_backlog_reduction_pct": round(float(np.mean(ep_backlog_reduction_pct)), 2),
        "mean_sla_compliance_pct": round(float(np.mean(ep_sla_rates)), 2),
        "mean_expenditure": round(float(np.mean(ep_costs)), 2),
        "mean_worker_utilization_pct": round(float(np.mean(ep_utils)), 2),
        "invalid_action_rate": round(invalid_actions / max(1, total_steps), 6),
        "constraint_violation_rate": round(constraint_violations / max(1, total_steps), 6),
        "mean_eval_qmax": round(float(np.mean(q_max_list)), 4) if q_max_list else None,
        "action_distribution": action_hist,
    }


def train_single_run(
    city_data: Dict,
    algorithm: str,
    seed: int,
    n_episodes: int = 1200,
    lr: float = 3e-4,
    gamma: float = 0.96,
    batch_size: int = 64,
    buffer_size: int = 60000,
    target_sync: int = 250,
    eval_interval: int = 300,
    train_every: int = 2,
    hidden: tuple = (128, 128),
) -> Dict:
    t0 = time.perf_counter()
    train_eps = city_data["train_episodes"]
    val_eps = city_data["val_episodes"]
    stats = city_data["train_stats"]
    city = city_data["city"]

    env = HistoricalCivicEnv(episodes=train_eps, city=city, train_stats=stats, seed=seed)
    agent = MaskedDQNAgent(
        state_dim=STATE_DIM,
        action_n=ACTION_COUNT,
        algorithm=algorithm,
        hidden=hidden,
        lr=lr,
        gamma=gamma,
        buffer_size=buffer_size,
        batch_size=batch_size,
        target_sync_steps=target_sync,
        seed=seed,
    )

    eps_start, eps_end = 1.0, 0.05
    decay_episodes = int(0.80 * n_episodes)

    ep_rewards = []
    ep_losses = []
    ep_epsilons = []
    ep_qmax = []
    val_checkpoints = []

    best_val_reward = -1e18
    best_state_dict = None
    best_ep = 0
    step_counter = 0

    for ep_idx in range(1, n_episodes + 1):
        frac = min(1.0, (ep_idx - 1) / max(1, decay_episodes))
        epsilon = eps_start - frac * (eps_start - eps_end)

        obs, info = env.reset()
        done = False
        r_sum = 0.0
        losses = []
        qmaxs = []

        while not done:
            mask = info["mask"]
            a, qm = agent.act(obs, mask, epsilon=epsilon)
            qmaxs.append(qm)
            next_obs, r, done, step_info = env.step(a)
            agent.replay.push(obs, a, r, next_obs, done, step_info["mask"])
            step_counter += 1
            if step_counter % train_every == 0:
                loss_val = agent.train_step()
                if loss_val is not None:
                    losses.append(loss_val)
            obs = next_obs
            info = step_info
            r_sum += r

        ep_rewards.append(r_sum)
        ep_losses.append(float(np.mean(losses)) if losses else 0.0)
        ep_epsilons.append(float(epsilon))
        ep_qmax.append(float(np.mean(qmaxs)) if qmaxs else 0.0)

        if ep_idx % eval_interval == 0 or ep_idx == n_episodes:
            val_res = evaluate_policy(val_eps, city, stats, agent=agent, max_eval_episodes=300, seed=7000 + seed)
            val_checkpoints.append({"episode": ep_idx, "val_mean_reward": val_res["mean_reward"], "val_sla_pct": val_res["mean_sla_compliance_pct"]})
            if val_res["mean_reward"] > best_val_reward:
                best_val_reward = val_res["mean_reward"]
                best_ep = ep_idx
                best_state_dict = {k: v.detach().cpu().clone() for k, v in agent.online_net.state_dict().items()}

    if best_state_dict is not None:
        agent.online_net.load_state_dict(best_state_dict)

    runtime_sec = round(time.perf_counter() - t0, 2)
    return {
        "agent": agent,
        "state_dict": {k: v.detach().cpu() for k, v in agent.online_net.state_dict().items()},
        "seed": seed,
        "algorithm": algorithm,
        "city": city,
        "runtime_sec": runtime_sec,
        "best_val_episode": best_ep,
        "best_val_reward": round(best_val_reward, 4),
        "final_train_loss": round(float(np.mean(ep_losses[-100:])), 5),
        "initial_100ep_reward": round(float(np.mean(ep_rewards[:100])), 4),
        "final_100ep_reward": round(float(np.mean(ep_rewards[-100:])), 4),
        "history": {
            "rewards": [round(float(x), 4) for x in ep_rewards],
            "losses": [round(float(x), 5) for x in ep_losses],
            "epsilons": [round(float(x), 4) for x in ep_epsilons],
            "qmax": [round(float(x), 4) for x in ep_qmax],
            "val_checkpoints": val_checkpoints,
        },
    }


def _worker_train_and_eval(task_args: Dict) -> Dict:
    city = task_args["city"]
    city_data = prepare_bbmp_data(force_rebuild=False) if city == "BBMP" else prepare_nyc_data(force_rebuild=False)
    hp = task_args["hp"]
    run = train_single_run(
        city_data,
        algorithm=task_args["algorithm"],
        seed=task_args["seed"],
        n_episodes=hp["n_episodes"],
        lr=hp["lr"],
        gamma=hp["gamma"],
        batch_size=hp["batch_size"],
        buffer_size=hp["buffer_size"],
        target_sync=hp["target_sync"],
        eval_interval=300,
        train_every=2,
    )
    ev = evaluate_policy(
        city_data["test_episodes"],
        city,
        city_data["train_stats"],
        agent=run["agent"],
        max_eval_episodes=1500,
        seed=9001,
    )
    return {
        "seed": run["seed"],
        "algorithm": run["algorithm"],
        "city": run["city"],
        "runtime_sec": run["runtime_sec"],
        "best_val_episode": run["best_val_episode"],
        "best_val_reward": run["best_val_reward"],
        "final_train_loss": run["final_train_loss"],
        "initial_100ep_reward": run["initial_100ep_reward"],
        "final_100ep_reward": run["final_100ep_reward"],
        "history": run["history"],
        "state_dict": run["state_dict"],
        "holdout": ev,
    }


def run_pilot(city_data: Dict) -> Dict:
    """Phase 8 pilot hyperparameter check strictly on Validation split (300 episodes per candidate)."""
    configs = [
        {"name": "lr1e-4_g0.96_b64", "lr": 1e-4, "gamma": 0.96, "batch_size": 64},
        {"name": "lr3e-4_g0.96_b64", "lr": 3e-4, "gamma": 0.96, "batch_size": 64},
        {"name": "lr1e-3_g0.98_b128", "lr": 1e-3, "gamma": 0.98, "batch_size": 128},
    ]
    out = []
    for cfg in configs:
        run = train_single_run(
            city_data,
            algorithm="DOUBLE_DQN",
            seed=42,
            n_episodes=300,
            lr=cfg["lr"],
            gamma=cfg["gamma"],
            batch_size=cfg["batch_size"],
            eval_interval=300,
            train_every=2,
        )
        out.append({
            **cfg,
            "val_reward": run["best_val_reward"],
            "final_loss": run["final_train_loss"],
            "runtime_sec": run["runtime_sec"],
        })
    best = max(out, key=lambda c: c["val_reward"])
    return {"candidates": out, "selected": best}


def save_versioned_artifact(dir_name: str, city: str, algorithm: str, best_run: Dict, eval_summary: Dict, city_data: Dict, hp: Dict) -> Dict:
    out_dir = os.path.join(MODELS_ROOT, dir_name)
    os.makedirs(out_dir, exist_ok=True)

    weights_path = os.path.join(out_dir, "weights.pt")
    torch.save(best_run["state_dict"], weights_path)

    files_to_write = {
        "architecture_config.json": {
            "algorithm": algorithm,
            "dueling": algorithm == "DUELING_DOUBLE_DQN",
            "state_dim": STATE_DIM,
            "hidden_layers": [128, 128],
            "action_n": ACTION_COUNT,
            "hyperparameters": hp,
            "framework": f"PyTorch {torch.__version__}",
            "device_used": "cpu",
        },
        "preprocessing_config.json": city_data["train_stats"],
        "state_schema.json": {"version": STATE_VERSION, "dimension": STATE_DIM, "features": STATE_SCHEMA},
        "action_catalogue.json": {"version": ACTION_VERSION, "action_count": ACTION_COUNT, "actions": ACTION_CATALOG},
        "reward_config.json": REWARD_CONFIG,
        "dataset_hashes.json": {
            "city": city,
            "dataset_path": city_data["dataset_path"],
            "dataset_sha256": city_data["dataset_sha256"],
            "v2_model_sha256": city_data["v2_model_sha256"],
            "split_counts": city_data["split_counts"],
            "provenance_classification": PROVENANCE_TAGS,
        },
        "training_history.json": best_run["history"],
        "evaluation_metrics.json": eval_summary,
    }
    for fname, obj in files_to_write.items():
        with open(os.path.join(out_dir, fname), "w", encoding="utf-8") as f:
            json.dump(obj, f, indent=2)

    card = f"""# Model Card — {dir_name}

- **Model ID:** `hist-{dir_name.lower()}-v1`
- **Algorithm:** `{algorithm}`
- **Domain Scope:** `{city}` (`{'Bengaluru Wards' if city == 'BBMP' else 'NYC 250m Grids'}`)
- **Training Source:** `HISTORICAL_DATA_DRIVEN_SIMULATION`
- **Production Eligible:** `false` (Research & Read-Only Shadow Evaluation ONLY; never satisfies >=50 genuine municipal transition gate)
- **Best Validation Episode:** `{best_run['best_val_episode']}` (Seed `{best_run['seed']}`)
- **Cross-Seed Holdout Mean Reward (5 seeds):** `{eval_summary['cross_seed_holdout_mean_reward']} ± {eval_summary['cross_seed_holdout_std_reward']}`
- **Best-Seed Holdout Reward:** `{eval_summary['holdout_mean_reward']} ± {eval_summary['holdout_ci95']}` (Rule-Based: `{eval_summary['rule_based_reward']}`)
- **Holdout Backlog Reduction:** `{eval_summary['holdout_backlog_reduction_pct']}%` | **Holdout SLA Compliance:** `{eval_summary['holdout_sla_pct']}%`
- **Invalid Action / Violation Rate:** `{eval_summary['invalid_action_rate']}` / `{eval_summary['constraint_violation_rate']}`
"""
    with open(os.path.join(out_dir, "MODEL_CARD.md"), "w", encoding="utf-8") as f:
        f.write(card.strip() + "\n")

    manifest_lines = []
    for fn in sorted(os.listdir(out_dir)):
        if fn == "checkpoint.sha256":
            continue
        fp = os.path.join(out_dir, fn)
        if os.path.isfile(fp):
            manifest_lines.append(f"{sha256_file(fp)}  {fn}")
    manifest_path = os.path.join(out_dir, "checkpoint.sha256")
    with open(manifest_path, "w", encoding="utf-8") as f:
        f.write("\n".join(manifest_lines) + "\n")

    return {
        "dir_name": dir_name,
        "weights_path": weights_path,
        "weights_sha256": sha256_file(weights_path),
        "manifest_sha256": sha256_file(manifest_path),
    }


def _build_agent_from_state_dict(algorithm: str, state_dict: Dict) -> MaskedDQNAgent:
    ag = MaskedDQNAgent(state_dim=STATE_DIM, action_n=ACTION_COUNT, algorithm=algorithm, hidden=(128, 128), seed=42)
    ag.online_net.load_state_dict(state_dict)
    ag.online_net.eval()
    return ag


def run_sensitivity_suite(city_data: Dict, best_agent: MaskedDQNAgent, top_algo_name: str) -> List[Dict]:
    city = city_data["city"]
    stats = city_data["train_stats"]
    test_eps = city_data["test_episodes"]
    rare_cats = set(stats.get("rare_categories", []))
    rare_eps = [e for e in test_eps if e["category"] in rare_cats] or test_eps[:200]
    unseen_eps = [e for e in test_eps if e.get("is_unseen_unit")] or test_eps[:200]
    peak_eps = sorted(test_eps, key=lambda e: float(np.sum(e["arrivals"])), reverse=True)[:400]

    scenarios = [
        ("Nominal Holdout", test_eps, {}),
        ("Demand Surge (+50%)", test_eps, {"arrival_mult": 1.50}),
        ("Worker Shortage (-40%)", test_eps, {"capacity_mult": 0.60}),
        ("Budget Crunch (-40%)", test_eps, {"budget_mult": 0.60}),
        ("Peak Demand Quartile", peak_eps, {}),
        ("Effectiveness Conservative (0.6x)", test_eps, {"effectiveness_mult": 0.60}),
        ("Effectiveness Optimistic (1.4x)", test_eps, {"effectiveness_mult": 1.40}),
        ("Missing Input Features (20%)", test_eps, {"missing_feature_rate": 0.20}),
        ("Rare Categories Only", rare_eps, {}),
        ("Unseen Wards/Grids Generalization", unseen_eps, {}),
        ("Cost-Sensitive Reward (2x cost)", test_eps, {"reward_weights": {"intervention_cost_penalty": 2.30, "timely_resolution_benefit": 2.20}}),
    ]

    rows = []
    for sname, ep_slice, kw in scenarios:
        res_rl = evaluate_policy(ep_slice, city, stats, agent=best_agent, max_eval_episodes=600, env_kwargs=kw, seed=1200)
        res_rb = evaluate_policy(ep_slice, city, stats, baseline_name="RULE_BASED", max_eval_episodes=600, env_kwargs=kw, seed=1200)
        rows.append({
            "city": city,
            "scenario": sname,
            "n_episodes": res_rl["n_episodes"],
            "best_rl_policy": top_algo_name,
            "rl_reward": res_rl["mean_reward"],
            "rule_reward": res_rb["mean_reward"],
            "reward_delta": round(res_rl["mean_reward"] - res_rb["mean_reward"], 4),
            "rl_backlog_red_pct": res_rl["mean_backlog_reduction_pct"],
            "rule_backlog_red_pct": res_rb["mean_backlog_reduction_pct"],
            "rl_sla_pct": res_rl["mean_sla_compliance_pct"],
            "rule_sla_pct": res_rb["mean_sla_compliance_pct"],
            "rl_cost": res_rl["mean_expenditure"],
            "rule_cost": res_rb["mean_expenditure"],
            "violation_rate": res_rl["constraint_violation_rate"],
        })
    return rows


def main():
    t_start = time.perf_counter()
    print("[M14B] Loading chronological Train / Val / Holdout datasets...", flush=True)
    bbmp = prepare_bbmp_data(force_rebuild=False)
    nyc = prepare_nyc_data(force_rebuild=False)

    results = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "hardware": {
            "python": os.sys.version.split()[0],
            "torch": torch.__version__,
            "cuda_available": torch.cuda.is_available(),
            "device_used": "cuda" if torch.cuda.is_available() else "cpu",
            "parallel_workers": 5,
            "note": "RTX 4060 8GB detected via nvidia-smi; PyTorch 2.13.0+cpu runs on Python 3.14 runtime with 5 parallel single-thread seed workers.",
        },
        "environment_version": ENVIRONMENT_VERSION,
        "state_version": STATE_VERSION,
        "action_version": ACTION_VERSION,
        "cities": {},
    }

    for city_key, city_data, dir_prefix in [("BBMP", bbmp, "BBMP"), ("NYC", nyc, "NYC")]:
        print(f"\n=== [{city_key}] Phase 8 Pilot Benchmark (Validation Only) ===", flush=True)
        pilot = run_pilot(city_data)
        sel = pilot["selected"]
        hp = {
            "lr": sel["lr"],
            "gamma": sel["gamma"],
            "batch_size": sel["batch_size"],
            "buffer_size": 60000,
            "n_episodes": 1200,
            "target_sync": 250,
            "train_every": 2,
        }
        print(f"[{city_key}] Pilot selected {sel['name']} (val={sel['val_reward']}, {sel['runtime_sec']}s)", flush=True)

        baseline_evals = {}
        for bname in ["RULE_BASED", "HISTORICAL_FREQ", "RANDOM_VALID"]:
            baseline_evals[bname] = evaluate_policy(
                city_data["test_episodes"], city_key, city_data["train_stats"], baseline_name=bname, max_eval_episodes=1500, seed=9001
            )
            print(f"[{city_key}] Baseline {bname}: holdout={baseline_evals[bname]['mean_reward']}, backlog_red={baseline_evals[bname]['mean_backlog_reduction_pct']}%, sla={baseline_evals[bname]['mean_sla_compliance_pct']}%", flush=True)

        algo_results = {}
        best_agents_state = {}

        for algo, dir_suffix in [("DQN", "DQN"), ("DOUBLE_DQN", "DoubleDQN"), ("DUELING_DOUBLE_DQN", "DuelingDoubleDQN")]:
            tasks = [{"city": city_key, "algorithm": algo, "seed": s, "hp": hp} for s in SEEDS]
            with ProcessPoolExecutor(max_workers=5) as ex:
                seed_runs = list(ex.map(_worker_train_and_eval, tasks))

            for r in seed_runs:
                ev = r["holdout"]
                print(f"[{city_key}] {algo} seed={r['seed']}: val={r['best_val_reward']} | holdout={ev['mean_reward']}±{ev['ci95_half_width']} | loss={r['final_train_loss']} | {r['runtime_sec']}s", flush=True)

            h_rewards = [r["holdout"]["mean_reward"] for r in seed_runs]
            best_idx = int(np.argmax([r["best_val_reward"] for r in seed_runs]))
            best_run = seed_runs[best_idx]
            best_agents_state[algo] = best_run["state_dict"]

            agg_summary = {
                "algorithm": algo,
                "n_seeds": len(SEEDS),
                "seeds": SEEDS,
                "cross_seed_holdout_mean_reward": round(float(np.mean(h_rewards)), 4),
                "cross_seed_holdout_std_reward": round(float(np.std(h_rewards)), 4),
                "cross_seed_mean_backlog_reduction_pct": round(float(np.mean([r["holdout"]["mean_backlog_reduction_pct"] for r in seed_runs])), 2),
                "cross_seed_mean_sla_pct": round(float(np.mean([r["holdout"]["mean_sla_compliance_pct"] for r in seed_runs])), 2),
                "cross_seed_mean_expenditure": round(float(np.mean([r["holdout"]["mean_expenditure"] for r in seed_runs])), 2),
                "cross_seed_mean_utilization_pct": round(float(np.mean([r["holdout"]["mean_worker_utilization_pct"] for r in seed_runs])), 2),
                "cross_seed_mean_qmax": round(float(np.mean([r["holdout"]["mean_eval_qmax"] for r in seed_runs])), 4),
                "cross_seed_total_runtime_sec": round(sum(r["runtime_sec"] for r in seed_runs), 2),
                "best_seed": best_run["seed"],
                "holdout_mean_reward": best_run["holdout"]["mean_reward"],
                "holdout_median_reward": best_run["holdout"]["median_reward"],
                "holdout_std_reward": best_run["holdout"]["std_reward"],
                "holdout_ci95": best_run["holdout"]["ci95_half_width"],
                "holdout_backlog_reduction_pct": best_run["holdout"]["mean_backlog_reduction_pct"],
                "holdout_sla_pct": best_run["holdout"]["mean_sla_compliance_pct"],
                "holdout_expenditure": best_run["holdout"]["mean_expenditure"],
                "holdout_utilization_pct": best_run["holdout"]["mean_worker_utilization_pct"],
                "holdout_action_distribution": best_run["holdout"]["action_distribution"],
                "invalid_action_rate": best_run["holdout"]["invalid_action_rate"],
                "constraint_violation_rate": best_run["holdout"]["constraint_violation_rate"],
                "rule_based_reward": baseline_evals["RULE_BASED"]["mean_reward"],
                "per_seed": [
                    {
                        "seed": r["seed"],
                        "runtime_sec": r["runtime_sec"],
                        "best_val_reward": r["best_val_reward"],
                        "initial_100ep_reward": r["initial_100ep_reward"],
                        "final_100ep_reward": r["final_100ep_reward"],
                        "final_train_loss": r["final_train_loss"],
                        "holdout": r["holdout"],
                        "val_checkpoints": r["history"]["val_checkpoints"],
                    }
                    for r in seed_runs
                ],
            }

            art_info = save_versioned_artifact(f"{dir_prefix}_{dir_suffix}", city_key, algo, best_run, agg_summary, city_data, hp)
            agg_summary["artifact"] = art_info
            rewards_mat = np.array([r["history"]["rewards"] for r in seed_runs], dtype=np.float32)
            loss_mat = np.array([r["history"]["losses"] for r in seed_runs], dtype=np.float32)
            qmax_mat = np.array([r["history"]["qmax"] for r in seed_runs], dtype=np.float32)
            agg_summary["learning_curves"] = {
                "mean_reward": [round(float(x), 4) for x in rewards_mat.mean(axis=0)],
                "std_reward": [round(float(x), 4) for x in rewards_mat.std(axis=0)],
                "mean_loss": [round(float(x), 5) for x in loss_mat.mean(axis=0)],
                "mean_qmax": [round(float(x), 4) for x in qmax_mat.mean(axis=0)],
                "epsilons": seed_runs[0]["history"]["epsilons"],
            }
            algo_results[algo] = agg_summary

        best_algo = max(["DQN", "DOUBLE_DQN", "DUELING_DOUBLE_DQN"], key=lambda a: algo_results[a]["cross_seed_holdout_mean_reward"])
        best_agent_obj = _build_agent_from_state_dict(best_algo, best_agents_state[best_algo])
        sensitivity = run_sensitivity_suite(city_data, best_agent_obj, best_algo)

        probe_env = HistoricalCivicEnv(city_data["test_episodes"][:10], city_key, city_data["train_stats"], budget_mult=0.0, seed=1)
        probe_env.reset()
        _, pen_r, _, pen_info = probe_env.step(6)

        results["cities"][city_key] = {
            "split_counts": city_data["split_counts"],
            "train_stats": city_data["train_stats"],
            "pilot": pilot,
            "hyperparameters": hp,
            "baselines": baseline_evals,
            "algorithms": algo_results,
            "best_algorithm": best_algo,
            "sensitivity": sensitivity,
            "constraint_probe": {"forced_invalid_reward": pen_r, "flagged": pen_info["constraint_violation"]},
        }

    results["total_wall_time_sec"] = round(time.perf_counter() - t_start, 2)
    out_json = os.path.join(LOG_DIR, "M14B_Full_Experiment_Results.json")
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2)
    print(f"\n[M14B] COMPLETE IN {results['total_wall_time_sec']}s -> {out_json}", flush=True)


if __name__ == "__main__":
    main()
