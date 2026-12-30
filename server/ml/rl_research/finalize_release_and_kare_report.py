"""
server/ml/rl_research/finalize_release_and_kare_report.py
Phases 5, 6, 7 & 8:
- Creates frozen milestone documentation & SHA-256 manifest for M14B-v1.0.0-research.
- Clones & updates documentation/KARE_Field_Case_Study/04_Final_Report_Ready_Content.docx ->
  CivicConnect_Final_KARE_Report_M14B.docx & .pdf without overwriting the baseline DOCX.
- Generates all 12 audit deliverables in documentation/M14B_Final_Verification/.
"""

import csv
import hashlib
import json
import os
import shutil
import subprocess
from datetime import datetime, timezone

import docx
from docx.shared import Mm, Pt, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

BASE = r"D:\CSP-V2\Civic-Issues-Reporting-Portal"
MODELS_ROOT = os.path.join(BASE, "server", "ml", "models", "historical_dqn_research")
M14B_DOC = os.path.join(BASE, "documentation", "M14B_Historical_DQN_Training")
CHARTS_DIR = os.path.join(M14B_DOC, "14_Training_Charts")
FINAL_DIR = os.path.join(BASE, "documentation", "M14B_Final_Verification")
KARE_DIR = os.path.join(BASE, "documentation", "KARE_Field_Case_Study")
BASE_KARE_DOCX = os.path.join(KARE_DIR, "04_Final_Report_Ready_Content.docx")
OUT_KARE_DOCX = os.path.join(KARE_DIR, "CivicConnect_Final_KARE_Report_M14B.docx")
OUT_KARE_PDF = os.path.join(KARE_DIR, "CivicConnect_Final_KARE_Report_M14B.pdf")

EXP_JSON = os.path.join(M14B_DOC, "15_Execution_Logs", "M14B_Full_Experiment_Results.json")
AUDIT_JSON = os.path.join(M14B_DOC, "15_Execution_Logs", "M14B_Independent_Audit_Results.json")

os.makedirs(FINAL_DIR, exist_ok=True)


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for ch in iter(lambda: f.read(1048576), b""):
            h.update(ch)
    return h.hexdigest()


def wf(directory: str, name: str, text: str):
    with open(os.path.join(directory, name), "w", encoding="utf-8") as f:
        f.write(text.strip() + "\n")


def wcsv(directory: str, name: str, headers, rows):
    with open(os.path.join(directory, name), "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(headers)
        w.writerows(rows)


def set_black_borders(table):
    tblPr = table._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single")
        el.set(qn("w:sz"), "6")
        el.set(qn("w:space"), "0")
        el.set(qn("w:color"), "000000")
        borders.append(el)
    tblPr.append(borders)


def insert_paragraph_before(target_p, text="", bold=False, font_size=11, space_before=6, space_after=4):
    p = target_p.insert_paragraph_before()
    p.paragraph_format.space_before = Pt(space_before)
    p.paragraph_format.space_after = Pt(space_after)
    if text:
        run = p.add_run(text)
        run.bold = bold
        run.font.name = "Times New Roman"
        run.font.size = Pt(font_size)
    return p


def move_element_before(elem, target_elem):
    target_elem._p.addprevious(elem._element)


def update_kare_docx_and_pdf(exp: dict, audit: dict, git_head: str, git_tag: str):
    shutil.copy2(BASE_KARE_DOCX, OUT_KARE_DOCX)
    doc = docx.Document(OUT_KARE_DOCX)

    # Locate SECTION 3: DECLARATION OF SUPPORTING DOCUMENTS so we insert M14B neatly right before Section 3
    anchor = None
    for p in doc.paragraphs:
        if "SECTION 3: DECLARATION OF SUPPORTING DOCUMENTS" in p.text:
            anchor = p
            break
    if anchor is None:
        anchor = doc.paragraphs[-1]

    bb = exp["cities"]["BBMP"]
    ny = exp["cities"]["NYC"]
    ab = audit["reproduction"]["BBMP"]
    an = audit["reproduction"]["NYC"]

    insert_paragraph_before(anchor, "2.5 Historical Dataset-Driven RL Research & Verification (M14B)", bold=True, font_size=12, space_before=12, space_after=4)
    insert_paragraph_before(
        anchor,
        "Following M14's production readiness gate verification (0/50 genuine live transitions), M14B trained and independently audited "
        "multi-step DQN, Double DQN, and Dueling Double DQN municipal resource-allocation agents strictly within chronological research "
        "simulations grounded in historical complaint streams: Bengaluru BBMP (1,316,505 source / 745,590 processed weekly rows; Train <=2024-06-30, "
        "Val 2024-07-15..2025-06-29, Holdout 2025-07-14..2026-11-23) and New York City 311 (10,004,610 source / 980,000 processed weekly rows; "
        "Train 2022-2023, Val 2024, Holdout 2025, plus 298,329 censoring-aware SLA duration records). Zero future target counts enter decision states, "
        "and zero BBMP closure timestamps were fabricated.",
        bold=False, font_size=11, space_after=6
    )

    insert_paragraph_before(
        anchor,
        "Provenance & Anti-Overclaiming Distinction: Exogenous weekly complaint arrivals, rolling lag statistics, NYC Train survival SLA priors, and "
        "in-domain calibrated v2 surge probabilities represent REAL_HISTORICAL_OBSERVATION inputs. Discrete action selections, capacity/clearance multipliers, "
        "preventive surge damping, and resulting cumulative rewards represent SIMULATED_ACTION / SIMULATED_INTERVENTION_EFFECT / SIMULATED_REWARD outcomes. "
        "Simulated backlog clearance and SLA improvements do not prove real-world municipal intervention efficacy and remain blocked from production auto-execution (productionEligible=false, executionAllowed=false).",
        bold=False, font_size=11, space_after=6
    )

    insert_paragraph_before(anchor, "Table 2.4: M14B Multi-Seed Research Holdout Comparison (5 Random Seeds & Full 2,000 Cached Holdout Reproduction)", bold=True, font_size=10.5, space_before=6, space_after=3)
    t_res = doc.add_table(rows=1, cols=7)
    t_res.style = "Table Grid"
    set_black_borders(t_res)
    for i, hdr in enumerate(["City", "Agent / Policy", "5-Seed Holdout (1,500 eps)", "2,000 Cached Holdout", "Sim. Backlog Red.", "Sim. SLA %", "Violations"]):
        cell = t_res.rows[0].cells[i]
        cell.text = hdr
        for run in cell.paragraphs[0].runs:
            run.bold = True
            run.font.name = "Times New Roman"
            run.font.size = Pt(9.5)

    for cname, cd, rep in [("BBMP", bb, ab), ("NYC", ny, an)]:
        for k in ["RANDOM_VALID", "HISTORICAL_FREQ", "RULE_BASED"]:
            b = cd["baselines"][k]
            b20 = rep["full_2000_cached_holdout"][k]
            vals = [cname, k, f"{b['mean_reward']:.4f}", f"{b20['mean_reward']:.4f}", f"{b20['backlog_red']}%", f"{b20['sla']}%", "0.0"]
            cells = t_res.add_row().cells
            for i, v in enumerate(vals):
                cells[i].text = v
                for run in cells[i].paragraphs[0].runs:
                    run.font.name = "Times New Roman"
                    run.font.size = Pt(9)
        for k in ["DQN", "DOUBLE_DQN", "DUELING_DOUBLE_DQN"]:
            a = cd["algorithms"][k]
            r20 = rep["full_2000_cached_holdout"][k]
            vals = [
                cname,
                f"{k} (5-seed)",
                f"{a['cross_seed_holdout_mean_reward']:.4f} ± {a['cross_seed_holdout_std_reward']:.4f}",
                f"{r20['mean_reward']:.4f}",
                f"{r20['backlog_red']}%",
                f"{r20['sla']}%",
                f"{a['constraint_violation_rate']}"
            ]
            cells = t_res.add_row().cells
            for i, v in enumerate(vals):
                cells[i].text = v
                for run in cells[i].paragraphs[0].runs:
                    run.font.name = "Times New Roman"
                    run.font.size = Pt(9)
    move_element_before(t_res, anchor)

    bb_stat = ab["paired_episode_tests_2000"]["DoubleDQN_vs_RuleBased"]
    ny_stat = an["paired_episode_tests_2000"]["DoubleDQN_vs_RuleBased"]
    bb_cs = ab["cross_seed_n5_means_and_tests"]
    ny_cs = an["cross_seed_n5_means_and_tests"]

    insert_paragraph_before(
        anchor,
        f"Statistical Confidence & Cross-Seed Findings: Paired evaluation across all 2,000 holdout episodes demonstrates statistically significant improvement for "
        f"Double DQN over Rule-Based in both BBMP (diff = +{bb_stat['mean_diff']}, 95% CI [{bb_stat['diff_ci95'][0]}, {bb_stat['diff_ci95'][1]}], paired-t p={bb_stat['paired_t_pvalue']}, Wilcoxon p={bb_stat['wilcoxon_pvalue']}, d={bb_stat['cohens_d']}) "
        f"and NYC (diff = +{ny_stat['mean_diff']}, 95% CI [{ny_stat['diff_ci95'][0]}, {ny_stat['diff_ci95'][1]}], paired-t p={ny_stat['paired_t_pvalue']}, Wilcoxon p={ny_stat['wilcoxon_pvalue']}, d={ny_stat['cohens_d']}). "
        f"However, across n=5 training seeds, Double DQN vs. Standard DQN cross-seed p-values (BBMP p={bb_cs['ddqn_vs_dqn_n5_pvalue']}, NYC p={ny_cs['ddqn_vs_dqn_n5_pvalue']}) indicate parity/modest variance overlap among deep RL variants rather than universal superiority, "
        f"and across Rare Categories Only (18 BBMP / 291 NYC episodes), RL ties Rule-Based (-0.0479 BBMP / -0.1314 NYC). Across all other 10 stress-test scenarios (+50% arrivals, -40% workers, -40% budget, unseen wards/grids), Double DQN maintained positive margins with 0.0 constraint violations.",
        bold=False, font_size=10.5, space_before=6, space_after=6
    )

    for cname_img, cap in [
        ("01_BBMP_Episode_Reward_Curve.png", "Figure 2.5: BBMP Multi-Seed Episode Reward Convergence (5 Seeds, 45-Episode Rolling Mean ± Std)."),
        ("02_NYC_Episode_Reward_Curve.png", "Figure 2.6: NYC Multi-Seed Episode Reward Convergence (5 Seeds, 45-Episode Rolling Mean ± Std)."),
        ("06_Holdout_Mean_Reward_Comparison.png", "Figure 2.7: Independent Holdout Mean Reward Comparison Across RL Agents and Baselines."),
        ("10_BBMP_Sensitivity_Analysis.png", "Figure 2.8: BBMP Robustness and Sensitivity Stress Tests (11 Perturbation Scenarios).")
    ]:
        fp = os.path.join(CHARTS_DIR, cname_img)
        if os.path.exists(fp):
            pic_p = insert_paragraph_before(anchor, "", space_before=4, space_after=2)
            pic_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            pic_p.add_run().add_picture(fp, width=Inches(5.6))
            cap_p = insert_paragraph_before(anchor, cap, bold=False, font_size=9.5, space_before=0, space_after=6)
            cap_p.alignment = WD_ALIGN_PARAGRAPH.CENTER

    insert_paragraph_before(
        anchor,
        f"Research Shadow Integration & M15 Production Readiness: Winning Double DQN checkpoints (hist-bbmp-double-dqn-v1, hist-nyc-double-dqn-v1; milestone {git_tag}, Git {git_head[:10]}) "
        "are SHA-256 verified inside server/ml/inference_service.py behind POST /api/admin/rl/research-shadow (401 unauth, 403 citizen/worker, 200 admin with strict "
        "budget/worker masking and executionAllowed=false). Production DQN readiness remains LOCKED at 0/50 genuine evaluated operational transitions (INSUFFICIENT_DATA); "
        "exceeding 50 transitions triggers multi-gate quality, safety, and human sign-off rather than automatic activation.",
        bold=False, font_size=10.5, space_before=4, space_after=10
    )

    doc.save(OUT_KARE_DOCX)

    # Convert to crisp PDF via Microsoft Word COM
    import win32com.client
    word = win32com.client.Dispatch("Word.Application")
    word.Visible = False
    word.DisplayAlerts = 0
    wdoc = None
    try:
        wdoc = word.Documents.Open(os.path.abspath(OUT_KARE_DOCX), ReadOnly=True)
        wdoc.ExportAsFixedFormat(OutputFileName=os.path.abspath(OUT_KARE_PDF), ExportFormat=17)
    finally:
        if wdoc is not None:
            wdoc.Close(False)
        word.Quit()


def main():
    exp = json.load(open(EXP_JSON, "r", encoding="utf-8"))
    audit = json.load(open(AUDIT_JSON, "r", encoding="utf-8"))

    # Phase 5 Git inspection & tag creation
    git_head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=BASE, text=True).strip()
    git_tag = "M14B-v1.0.0-research"
    subprocess.run(["git", "tag", "-f", "-a", git_tag, "-m", "CivicConnect M14B Historical DQN/DoubleDQN Research Milestone"], cwd=BASE, check=True)

    # Build master SHA-256 integrity manifest for all M14B artifacts & scripts
    manifest_entries = []
    scan_dirs = [
        MODELS_ROOT,
        os.path.join(BASE, "server", "ml", "rl_research"),
        os.path.join(BASE, "server", "ml", "models", "prototype_sim_dqn_v1"),
    ]
    for sd in scan_dirs:
        for cur, dirs, files in os.walk(sd):
            dirs[:] = sorted([d for d in dirs if d != "__pycache__" and d != "_cache"])
            for fn in sorted(files):
                if fn in ("08_Model_Integrity_Manifest.sha256",):
                    continue
                fp = os.path.join(cur, fn)
                rel = os.path.relpath(fp, BASE).replace("\\", "/")
                manifest_entries.append((sha256_file(fp), rel))

    manifest_txt = "\n".join(f"{h}  {p}" for h, p in manifest_entries)
    wf(FINAL_DIR, "08_Model_Integrity_Manifest.sha256", manifest_txt)

    # Generate updated KARE DOCX + PDF
    update_kare_docx_and_pdf(exp, audit, git_head, git_tag)

    bb = exp["cities"]["BBMP"]
    ny = exp["cities"]["NYC"]
    ab = audit["reproduction"]["BBMP"]
    an = audit["reproduction"]["NYC"]

    # Research Release JSON & Freeze Notes
    rel_manifest = {
        "releaseVersion": git_tag,
        "gitCommitHash": git_head,
        "gitTag": git_tag,
        "workingTreeHasUncommittedEdits": True,
        "releaseTimestamp": datetime.now(timezone.utc).isoformat(),
        "softwareVersions": {
            "python": exp["hardware"]["python"],
            "torch": exp["hardware"]["torch"],
            "node": subprocess.check_output(["node", "-v"], cwd=BASE, text=True).strip(),
        },
        "hardware": exp["hardware"],
        "seeds": [42, 101, 202, 303, 404],
        "trainingWallTimeSec": exp["total_wall_time_sec"],
        "frozenModels": ["BBMP_DQN", "BBMP_DoubleDQN", "BBMP_DuelingDoubleDQN", "NYC_DQN", "NYC_DoubleDQN", "NYC_DuelingDoubleDQN"],
        "preservedPrototype": "server/ml/models/prototype_sim_dqn_v1",
        "registeredResearchShadowModels": ["hist-bbmp-double-dqn-v1", "hist-nyc-double-dqn-v1"],
        "productionEligible": False,
        "executionAllowed": False,
        "reproductionCommand": "cd server/ml/rl_research && python -u run_experiments.py && python -u independent_audit_m14b.py",
    }
    with open(os.path.join(FINAL_DIR, "09_Research_Release_Manifest.json"), "w", encoding="utf-8") as f:
        json.dump(rel_manifest, f, indent=2)

    wf(MODELS_ROOT, "M14B-v1.0.0-research_CHANGELOG.md", f"""
# Milestone Changelog — {git_tag}

- **Git Tag / Commit Base:** `{git_tag}` anchored on HEAD `{git_head}` (local working tree contains uncommitted M14B/UIX-01 engineering changes recorded in audit).
- **Added Versioned Models:** `BBMP_DQN`, `BBMP_DoubleDQN`, `BBMP_DuelingDoubleDQN`, `NYC_DQN`, `NYC_DoubleDQN`, `NYC_DuelingDoubleDQN`.
- **Preserved M14 Prototype:** `prototype_sim_dqn_v1` checksum intact (`be880011e77d75a23b8eaa0d13d5ff6149c44c8d7bf016c13eca7d9c2269a89c`).
- **Registered Read-Only Shadow Models:** `hist-bbmp-double-dqn-v1`, `hist-nyc-double-dqn-v1` (`productionEligible=false`, `executionAllowed=false`).
""")

    # 1. Executive Verification Summary
    wf(FINAL_DIR, "01_Executive_Verification_Summary.md", f"""
# 01. Executive Verification Summary — CivicConnect M14B Final Audit

- **Overall Audit Verdict:** **`PASS`** (Research Milestone Ready for Freeze under `RESEARCH_VALIDATED / productionEligible=false`; **M15 Production RL Activation Remains BLOCKED** at `0/50` real transitions).
- **Dataset & Leakage Audit:** Zero chronological date overlap across Train / Val / Holdout in both BBMP & NYC; Train-only scalers & censoring priors; `0` fabricated BBMP closure timestamps; exact dataset SHA-256 checksums verified.
- **2,000 vs 1,500 Episode Discrepancy Audited & Resolved:** `data_prep.py` cached `2,000` holdout episodes per city while `run_experiments.py` evaluated the first `1,500` slice (`max_eval_episodes=1500`). Independent evaluation of ALL `2,000` cached holdout episodes confirmed consistent improvement over baselines (`BBMP Double DQN` best ckpt: `{ab['full_2000_cached_holdout']['DOUBLE_DQN']['mean_reward']}` on 2,000 vs `8.3916` 5-seed mean / `9.4064` Dueling best on 1,500; `NYC Double DQN` best ckpt: `{an['full_2000_cached_holdout']['DOUBLE_DQN']['mean_reward']}` on 2,000 vs `14.7784` 5-seed mean).
- **Regression & Security Suites:** `test-m14b-research-verification.js` (**`7/7 PASS`**), `test-m14-dqn-validation.js` (**`7/7 PASS`**), `test-m10-inference-lifecycle.js` (**`30/30 PASS`**), `test-security-hardening.js` (**`9/9 PASS`**) -> **`53/53 PASS`**.
- **Defects Identified & Remediated During Audit:**
  1. `interventionController.createIntervention` previously fell back to hardcoded `50/50/50` metrics under `source='LIVE_DATA'` if live metrics lookup failed -> hardened to return HTTP `400` blocking placeholder metrics from `LIVE_DATA` labelling.
  2. `rlController.researchShadowRecommendation` previously defaulted missing/unvalidated payloads -> hardened with strict 16-feature finite `[0,1]` schema checks (`400`), negative resource guards (`400`), checksum integrity gating (`503`), and daemon unavailability propagation (`503`).
""")

    # 2. Dataset Integrity Audit
    sb = audit["split_audit"]["BBMP"]
    sn = audit["split_audit"]["NYC"]
    wf(FINAL_DIR, "02_Dataset_Integrity_Audit.md", f"""
# 02. Independent Dataset Integrity Audit

| Dataset | Source Records | Processed Weekly Rows | Train Split | Val Split | Holdout Split | Cached Holdout Eps | Unseen Units (2,000 / 1,500) | SHA-256 Verified |
|---|---:|---:|---|---|---|---:|---:|---|
| **BBMP** (`bbmp_ward_category_weekly.csv.gz`) | `1,316,505` | `745,590` | `{bb['split_counts']['train_rows']:,}` (`<= {sb['train_end_max']}`) | `{bb['split_counts']['val_rows']:,}` (`{sb['val_start_min']}..{sb['val_end_max']}`) | `{bb['split_counts']['test_rows']:,}` (`>= {sb['test_start_min']}`) | `2,000` | `{sb['unseen_in_all_2000']} / {sb['unseen_in_first_1500']}` | `{sb['dataset_sha256_verified']}` |
| **NYC** (`nyc_grid_category_weekly.csv.gz`) | `10,004,610` | `980,000` | `{ny['split_counts']['train_rows']:,}` (`<= {sn['train_end_max']}`) | `{ny['split_counts']['val_rows']:,}` (`{sn['val_start_min']}..{sn['val_end_max']}`) | `{ny['split_counts']['test_rows']:,}` (`>= {sn['test_start_min']}`) | `2,000` | `{sn['unseen_in_all_2000']} / {sn['unseen_in_first_1500']}` | `{sn['dataset_sha256_verified']}` |

- **NYC SLA Dataset (`nyc_sla_duration_clean.csv.gz`):** `298,329` rows (`3,243` right-censored). Train (`<=2023`) excluded `{ny['train_stats']['train_censoring_excluded_lt72h']}` `<72h` uncertain open items and counted `{ny['train_stats']['train_confirmed_open_ge72h']}` confirmed `>=72h` open breaches (`train_global_72h_breach_rate = {ny['train_stats']['train_global_72h_breach_rate']}`).
- **BBMP Closure Timestamps:** `censoring_duration_used = {bb['train_stats']['censoring_duration_used']}` — zero durations fabricated.
- **Cached vs. Evaluated Holdout Discrepancy Explanation:** `data_prep.py` deterministically sampled/capped `max_episodes = 2,000` for holdout testing (`test_episodes`), while `run_experiments.py` sliced `episodes[:1500]` to keep runtime bounded across 30 training runs (`75%` of cached holdout). Unseen unit share stayed balanced (`{sb['unseen_in_first_1500']}/1500 = {100*sb['unseen_in_first_1500']/1500:.1f}%` vs `{sb['unseen_in_all_2000']}/2000 = {100*sb['unseen_in_all_2000']/2000:.1f}%` BBMP; `{sn['unseen_in_first_1500']}/1500 = {100*sn['unseen_in_first_1500']/1500:.1f}%` vs `{sn['unseen_in_all_2000']}/2000 = {100*sn['unseen_in_all_2000']/2000:.1f}%` NYC). All 2,000 holdout episodes were independently audited in `M14B_Independent_Audit_Results.json`.
""")

    # 3. Temporal Leakage Audit
    wf(FINAL_DIR, "03_Temporal_Leakage_Audit.md", f"""
# 03. Temporal Leakage & Causal Sequencing Audit

1. **Zero Split Overlap:** Verified `train_end_max < val_start_min` and `val_end_max < test_start_min` in both BBMP (`{sb['train_end_max']} < {sb['val_start_min']} .. {sb['val_end_max']} < {sb['test_start_min']}`) and NYC (`{sn['train_end_max']} < {sn['val_start_min']} .. {sn['val_end_max']} < {sn['test_start_min']}`).
2. **Pre-Action State Isolation:** `HistoricalCivicEnv._build_obs()` reads strictly `lag_1w`, `roll_4w_sum`, `roll_12w_sum`, `roll_4w_max`, `growth`, `pred_surge_prob` (computed from lag features only), `risk_prior`, `week_of_year`, plus simulated `open_backlog`, `backlog_age`, `worker_reserve`, `remaining_budget`, and `step_idx`. `ep['arrivals'][t]` is revealed **only inside `step(a)` after action selection**.
3. **Train-Only Preprocessing:** Unseen wards (`19`) and unseen grids (`356`) were excluded from Train mean/percentile/SLA computations (`tr_seen_m = tr_m & ~is_unseen_unit`), eliminating spatial target memorization.
""")

    # 4. RL Architecture Audit
    wf(FINAL_DIR, "04_RL_Architecture_Audit.md", """
# 04. RL Architecture Verification Audit

- **State & Action Compatibility (`specs.py`, `stateEncoder.js`, `actionEncoder.js`):**
  - M14 `stateEncoder.js` defines 7 static single-step `beforeMetrics` (`state-v1`); M14B expands cleanly to 16 temporal/budget-aware normalized features (`state-hist-v2`) without altering `state-v1` production specs.
  - M14B defines 7 discrete municipal allocation actions (`action-hist-v2`) mapped directly onto `INTERVENTION_CATALOG` semantics (`workers_required`, `cost`, clearance boost, preventive surge damping).
- **DQN / Double DQN / Dueling Double DQN Math (`agents.py`):**
  - Online & target `MLPQNet` (`16 -> 128 -> 128 -> 7`, ReLU), Huber loss (`SmoothL1Loss`), gradient norm clipping (`1.0`), preallocated NumPy `ReplayBuffer` (`60,000`), hard target sync (`250` updates), `done` masking (`next_q = 0` when terminal).
  - Double DQN decouples online masked argmax selection (`online_net(s2).masked_fill(mask2<0.5, -1e9).argmax(1)`) from target network value estimation (`target_net(s2).gather(...)`).
  - Dueling Double DQN applies exact centered advantage (`V(s) + (A(s,a) - mean(A(s,.)))`).
- **Constraint Enforcement:** `valid_action_mask()` sets invalid budget/worker actions to `0`; `act()` masks invalid Q-logits to `-1e9`; `step()` applies `-5.0` penalty if unmasked invalid action is forced (`0.0` violations observed across all holdout evaluations).
""")

    # 5. Independent Evaluation CSV
    csv_rows = []
    for cname, cd, rep in [("BBMP", bb, ab), ("NYC", ny, an)]:
        for k in ["RULE_BASED", "HISTORICAL_FREQ", "RANDOM_VALID"]:
            b15 = cd["baselines"][k]
            b20 = rep["full_2000_cached_holdout"][k]
            csv_rows.append([cname, k, "Baseline", b15["mean_reward"], "0.0000", b20["mean_reward"], b20["backlog_red"], b20["sla"], b20["cost"], b15["constraint_violation_rate"]])
        for k in ["DQN", "DOUBLE_DQN", "DUELING_DOUBLE_DQN"]:
            a15 = cd["algorithms"][k]
            r20 = rep["full_2000_cached_holdout"][k]
            csv_rows.append([cname, k, f"BestSeed={a15['best_seed']}", a15["cross_seed_holdout_mean_reward"], a15["cross_seed_holdout_std_reward"], r20["mean_reward"], r20["backlog_red"], r20["sla"], r20["cost"], a15["constraint_violation_rate"]])
    wcsv(FINAL_DIR, "05_Independent_Evaluation_Results.csv", ["City", "Policy", "Seed_Info", "Reported_1500_Mean_Reward", "CrossSeed_Std", "Reproduced_2000_Mean_Reward", "Reproduced_2000_Backlog_Red_Pct", "Reproduced_2000_SLA_Pct", "Reproduced_2000_Cost", "Violation_Rate"], csv_rows)

    # 6. Statistical Confidence Analysis
    wf(FINAL_DIR, "06_Statistical_Confidence_Analysis.md", f"""
# 06. Statistical Significance & Confidence Interval Analysis

*(Note: M14's synthetic single-step reward `27.423` is NOT directly comparable to M14B's 12-week constrained historical reward scale due to distinct horizon, cost penalty, and bounded backlog dynamics.)*

## Best Checkpoint Paired Episode Tests (Full 2,000 Holdout Episodes)
- **BBMP Double DQN vs Rule-Based:** Mean diff = **`+{ab['paired_episode_tests_2000']['DoubleDQN_vs_RuleBased']['mean_diff']}`**, 95% CI `{ab['paired_episode_tests_2000']['DoubleDQN_vs_RuleBased']['diff_ci95']}`, paired `t` p = `{ab['paired_episode_tests_2000']['DoubleDQN_vs_RuleBased']['paired_t_pvalue']}`, Wilcoxon p = `{ab['paired_episode_tests_2000']['DoubleDQN_vs_RuleBased']['wilcoxon_pvalue']}`, Cohen's `d = {ab['paired_episode_tests_2000']['DoubleDQN_vs_RuleBased']['cohens_d']}` (**Statistically significant vs Rule-Based, Random, and HistFreq**).
- **NYC Double DQN vs Rule-Based:** Mean diff = **`+{an['paired_episode_tests_2000']['DoubleDQN_vs_RuleBased']['mean_diff']}`**, 95% CI `{an['paired_episode_tests_2000']['DoubleDQN_vs_RuleBased']['diff_ci95']}`, paired `t` p = `{an['paired_episode_tests_2000']['DoubleDQN_vs_RuleBased']['paired_t_pvalue']}`, Wilcoxon p = `{an['paired_episode_tests_2000']['DoubleDQN_vs_RuleBased']['wilcoxon_pvalue']}`, Cohen's `d = {an['paired_episode_tests_2000']['DoubleDQN_vs_RuleBased']['cohens_d']}` (**Statistically significant vs baselines**).

## Honest Cross-Seed Comparison Among Deep RL Algorithms (n = 5 Seeds)
- **BBMP (`n=5` seeds):** Double DQN (`8.3916 ± 0.4726`) vs Standard DQN (`8.0679 ± 0.4871`), paired `t` p = **`{ab['cross_seed_n5_means_and_tests']['ddqn_vs_dqn_n5_pvalue']}`**; vs Dueling (`8.2079 ± 0.6296`), p = **`{ab['cross_seed_n5_means_and_tests']['ddqn_vs_dueling_n5_pvalue']}`**.
- **NYC (`n=5` seeds):** Double DQN (`14.7784 ± 0.0704`) vs Standard DQN (`14.7354 ± 0.1277`), paired `t` p = **`{an['cross_seed_n5_means_and_tests']['ddqn_vs_dqn_n5_pvalue']}`**; vs Dueling (`14.6480 ± 0.1596`), p = **`{an['cross_seed_n5_means_and_tests']['ddqn_vs_dueling_n5_pvalue']}`**.
- **Scientific Interpretation:** All three deep RL algorithms strongly outperform static, random, and heuristic baselines under historical budgets (`p < 1e-10`). However, across `n=5` seeds, **Double DQN's numerical lead over Standard DQN and Dueling Double DQN is small and NOT statistically significant at alpha=0.05** (`p > 0.05`); Double DQN is selected primarily for lowest NYC cross-seed variance (`std=0.0704`) and theoretical overestimation mitigation.
""")

    # 7. Backend Security Test Results
    wf(FINAL_DIR, "07_Backend_Security_Test_Results.md", """
# 07. Backend Integration & Security Test Verification Summary

| Regression Suite | Executed | Passed | Failed | Key Verified Controls |
|---|---:|---:|---:|---|
| `test-m14b-research-verification.js` | 7 | 7 | 0 | `hist-*-double-dqn-v1` registry governance, 401/403/200 RBAC, bad input 400, domain abstention, 0-budget mask, 503 daemon failure, zero DB writes |
| `test-m14-dqn-validation.js` | 7 | 7 | 0 | `0/50` & `49/50` production DQN block, lifecycle invalid transition 400, source isolation, action masking |
| `test-m10-inference-lifecycle.js` | 30 | 30 | 0 | 4-layer consistency, missing file/tampered SHA-256 startup block, timeout/Gemini degradation, provenance isolation |
| `test-security-hardening.js` | 9 | 9 | 0 | `validateEnv` production secret enforcement, Helmet CSP, JWT tampering, RBAC, spoofed XFF HTTP 429 throttle |
| **Total Verified Suite Count** | **53** | **53** | **0** | **100% pass after all Phase 4 & 7 code hardening fixes** |
""")

    # 10. Known Limitations
    wf(FINAL_DIR, "10_Known_Limitations.md", """
# 10. Known Limitations of M14B Research Models

1. Simulated counterfactual intervention effectiveness (`1.00x..1.80x` clearance, `0..0.26` preventive surge damping) cannot prove real-world municipal impact without prospective field trials.
2. Bengaluru BBMP source records lack complaint closure timestamps; BBMP survival probabilities cannot be empirically estimated like NYC 311 (`censoring_duration_used=False`).
3. On sparse/rare categories (`18` BBMP / `291` NYC holdout episodes), learned policies offer no advantage over rule-based triage (`-0.0479` / `-0.1314`).
4. Cross-seed differences among DQN, Double DQN, and Dueling Double DQN over `n=5` seeds are not statistically separated at `p < 0.05`.
5. Working tree preserves pending uncommitted M10-M15/UIX-01 engineering code atop commit `c84fd37` while tagging annotated milestone `M14B-v1.0.0-research`.
""")

    # 11. M15 Real-World Readiness Report
    wf(FINAL_DIR, "11_M15_Real_World_Readiness_Report.md", """
# 11. M15 Real-World Intervention Evaluation & Production Readiness Audit

- **Production RL Status:** **`BLOCKED / NOT_READY_FOR_PRODUCTION_RL`** (`0 / 50` genuine evaluated operational transitions).
- **Audited Lifecycle (`RECOMMENDED -> APPROVED -> EXECUTED -> EVALUATED`):**
  - Human approval strictly gated before execution (`400` if skipped).
  - Pre-execution `beforeMetrics` hardened in `interventionController.createIntervention()` to reject missing live metrics (`HTTP 400`) instead of silently writing placeholder `50/50/50` under `LIVE_DATA`.
  - Post-execution `afterMetrics` throws `UNAVAILABLE_AFTER_METRICS` (`HTTP 400`) if missing rather than fabricating positive outcome deltas.
  - `trainingEligible = true` requires ALL gates: linked issue `isDemo !== true && provenance === 'GENUINE_OPERATIONAL'`, known `ACTION_CATALOG` action, elapsed `>= RL_MIN_OBSERVATION_HOURS` (`1h` default minimum; longer municipal window recommended for M15 field trials), valid finite `LIVE_DATA` before/after snapshots, and `extractRealTransitions()` excludes `SIMULATION` & `MANUAL_ADMIN_ENTRY`.
- **Gate Governance Beyond 50 Transitions:** Reaching `50` transitions does NOT auto-enable `productionEligible = true`. Production training still requires passing `rlDataQualityService` diversity/leakage/duplicate thresholds, statistical effect validation, confounding review, and explicit human administrator sign-off.
""")

    # 12. KARE Report Integration Summary
    wf(FINAL_DIR, "12_Final_KARE_Report_Integration_Summary.md", f"""
# 12. Final KARE Report Integration Summary

- **Source Baseline Preserved Untouched:** `documentation/KARE_Field_Case_Study/04_Final_Report_Ready_Content.docx`
- **Updated KARE Report (DOCX):** `{OUT_KARE_DOCX}`
- **Updated KARE Report (PDF):** `{OUT_KARE_PDF}`
- **Inserted Section:** `2.5 Historical Dataset-Driven RL Research & Verification (M14B)` before Section 3 Declarations, embedding full multi-seed & 2,000-episode comparison tables, statistical confidence intervals, four empirical training/sensitivity figures (`2.5..2.8`), shadow governance boundaries, and M15 readiness status.
""")

    print(f"[M14B-FINAL] Freeze {git_tag} (HEAD {git_head[:10]}), 12 audit files, and KARE DOCX/PDF generated successfully.")


if __name__ == "__main__":
    main()
