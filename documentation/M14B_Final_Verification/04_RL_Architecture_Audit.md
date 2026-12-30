# 04. RL Architecture Verification Audit

- **State & Action Compatibility (`specs.py`, `stateEncoder.js`, `actionEncoder.js`):**
  - M14 `stateEncoder.js` defines 7 static single-step `beforeMetrics` (`state-v1`); M14B expands cleanly to 16 temporal/budget-aware normalized features (`state-hist-v2`) without altering `state-v1` production specs.
  - M14B defines 7 discrete municipal allocation actions (`action-hist-v2`) mapped directly onto `INTERVENTION_CATALOG` semantics (`workers_required`, `cost`, clearance boost, preventive surge damping).
- **DQN / Double DQN / Dueling Double DQN Math (`agents.py`):**
  - Online & target `MLPQNet` (`16 -> 128 -> 128 -> 7`, ReLU), Huber loss (`SmoothL1Loss`), gradient norm clipping (`1.0`), preallocated NumPy `ReplayBuffer` (`60,000`), hard target sync (`250` updates), `done` masking (`next_q = 0` when terminal).
  - Double DQN decouples online masked argmax selection (`online_net(s2).masked_fill(mask2<0.5, -1e9).argmax(1)`) from target network value estimation (`target_net(s2).gather(...)`).
  - Dueling Double DQN applies exact centered advantage (`V(s) + (A(s,a) - mean(A(s,.)))`).
- **Constraint Enforcement:** `valid_action_mask()` sets invalid budget/worker actions to `0`; `act()` masks invalid Q-logits to `-1e9`; `step()` applies `-5.0` penalty if unmasked invalid action is forced (`0.0` violations observed across all holdout evaluations).
