# 05. Critical Investigation: 99.92% LinearSVC Department Routing Leakage

![LinearSVC Ablation Chart](Evaluation_Charts/04_LinearSVC_Routing_Ablation.png)

## 1. Root Cause of 99.92% Accuracy
In the NYC 311 training set (`119,626` complaints across `494` unique `descriptor` values), **`98.58%` of unique descriptors map deterministically 1-to-1 to a single agency**. Thus, LinearSVC is primarily replicating NYC 311's structured intake taxonomy lookup rather than understanding arbitrary citizen prose.

## 2. Six Ablation Experiments
| Ablation | Test Size | Accuracy | Macro-F1 | Weighted-F1 | Finding |
|---|---:|---:|---:|---:|---|
| 1. `descriptor` only | 67,355 | 0.9981 | 0.9637 | 0.9981 | Descriptor carries ~99.8% taxonomy signal |
| 2. `location_type` only | 67,355 | 0.8543 | 0.6831 | 0.8323 | Secondary structural signal |
| 3. Full structured intake | 67,355 | 0.9992 | 0.9976 | 0.9992 | Exact benchmark reproduction |
| 4. Agency terms scrubbed | 67,355 | 0.998 | 0.9628 | 0.998 | Taxonomy phrase specificity persists even without acronyms |
| 5. Unseen descriptors held out (`GroupShuffleSplit`) | 76,190 | 0.9362 | 0.8423 | 0.9315 | Drops ~15.5 points in Macro-F1 when generalizing to novel phrasing |
| 6. Borough + Time metadata only | 67,355 | 0.3849 | 0.1223 | 0.4143 | Metadata alone cannot route |

**Classification Verdict:** `nyc-structured-routing-v2` is formally classified as **`STRUCTURED_INTAKE_ROUTING`** (research/taxonomy reference only) and blocked by `modelRouterService` from processing arbitrary Bengaluru free-text descriptions.
