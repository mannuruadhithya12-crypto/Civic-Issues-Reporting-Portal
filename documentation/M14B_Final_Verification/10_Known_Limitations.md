# 10. Known Limitations of M14B Research Models

1. Simulated counterfactual intervention effectiveness (`1.00x..1.80x` clearance, `0..0.26` preventive surge damping) cannot prove real-world municipal impact without prospective field trials.
2. Bengaluru BBMP source records lack complaint closure timestamps; BBMP survival probabilities cannot be empirically estimated like NYC 311 (`censoring_duration_used=False`).
3. On sparse/rare categories (`18` BBMP / `291` NYC holdout episodes), learned policies offer no advantage over rule-based triage (`-0.0479` / `-0.1314`).
4. Cross-seed differences among DQN, Double DQN, and Dueling Double DQN over `n=5` seeds are not statistically separated at `p < 0.05`.
5. Working tree preserves pending uncommitted M10-M15/UIX-01 engineering code atop commit `c84fd37` while tagging annotated milestone `M14B-v1.0.0-research`.
