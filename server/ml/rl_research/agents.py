"""
server/ml/rl_research/agents.py
PyTorch DQN, Double DQN, and Dueling Double DQN with Experience Replay, Target Networks,
Action-Masked Argmax/Greedy Selection, Gradient Clipping, Huber Loss, and Exact Baselines.
"""

from collections import deque
from typing import Dict, List, Optional, Tuple
import random

import numpy as np
import torch
import torch.nn as nn
import torch.optim as optim

from specs import ACTION_CATALOG

torch.set_num_threads(1)


class MLPQNet(nn.Module):
    def __init__(self, state_dim: int, action_n: int, hidden: Tuple[int, ...] = (128, 128), dueling: bool = False):
        super().__init__()
        self.dueling = dueling
        self.feature = nn.Sequential(
            nn.Linear(state_dim, hidden[0]),
            nn.ReLU(),
            nn.Linear(hidden[0], hidden[1]),
            nn.ReLU(),
        )
        if dueling:
            self.val_head = nn.Linear(hidden[1], 1)
            self.adv_head = nn.Linear(hidden[1], action_n)
        else:
            self.q_head = nn.Linear(hidden[1], action_n)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        h = self.feature(x)
        if self.dueling:
            v = self.val_head(h)
            a = self.adv_head(h)
            return v + (a - a.mean(dim=-1, keepdim=True))
        return self.q_head(h)


class ReplayBuffer:
    def __init__(self, state_dim: int, action_n: int, capacity: int = 60000):
        self.cap = capacity
        self.ptr = 0
        self.size = 0
        self.s = np.zeros((capacity, state_dim), dtype=np.float32)
        self.a = np.zeros(capacity, dtype=np.int64)
        self.r = np.zeros(capacity, dtype=np.float32)
        self.s2 = np.zeros((capacity, state_dim), dtype=np.float32)
        self.done = np.zeros(capacity, dtype=np.float32)
        self.m2 = np.zeros((capacity, action_n), dtype=np.float32)

    def push(self, s, a, r, s2, done, mask2):
        i = self.ptr
        self.s[i] = s
        self.a[i] = int(a)
        self.r[i] = float(r)
        self.s2[i] = s2
        self.done[i] = 1.0 if done else 0.0
        self.m2[i] = mask2
        self.ptr = (self.ptr + 1) % self.cap
        if self.size < self.cap:
            self.size += 1

    def sample(self, batch_size: int, np_rng: np.random.Generator):
        idx = np_rng.integers(0, self.size, size=batch_size)
        return (
            torch.from_numpy(self.s[idx]),
            torch.from_numpy(self.a[idx]),
            torch.from_numpy(self.r[idx]),
            torch.from_numpy(self.s2[idx]),
            torch.from_numpy(self.done[idx]),
            torch.from_numpy(self.m2[idx]),
        )

    def __len__(self) -> int:
        return self.size


class MaskedDQNAgent:
    def __init__(
        self,
        state_dim: int,
        action_n: int,
        algorithm: str = "DOUBLE_DQN",  # DQN | DOUBLE_DQN | DUELING_DOUBLE_DQN
        hidden: Tuple[int, ...] = (128, 128),
        lr: float = 3e-4,
        gamma: float = 0.96,
        buffer_size: int = 60000,
        batch_size: int = 128,
        target_sync_steps: int = 250,
        grad_clip: float = 1.0,
        seed: int = 42,
        device: Optional[str] = None,
    ):
        self.state_dim = state_dim
        self.action_n = action_n
        self.algorithm = algorithm.upper()
        self.gamma = gamma
        self.batch_size = batch_size
        self.target_sync_steps = target_sync_steps
        self.grad_clip = grad_clip
        self.seed = seed

        random.seed(seed)
        np.random.seed(seed)
        torch.manual_seed(seed)
        self.np_rng = np.random.default_rng(seed)

        self.device = torch.device(device if device else ("cuda" if torch.cuda.is_available() else "cpu"))
        dueling = self.algorithm == "DUELING_DOUBLE_DQN"

        self.online_net = MLPQNet(state_dim, action_n, hidden, dueling=dueling).to(self.device)
        self.target_net = MLPQNet(state_dim, action_n, hidden, dueling=dueling).to(self.device)
        self.target_net.load_state_dict(self.online_net.state_dict())
        self.target_net.eval()

        self.optimizer = optim.Adam(self.online_net.parameters(), lr=lr)
        self.loss_fn = nn.SmoothL1Loss()  # Huber loss
        self.replay = ReplayBuffer(state_dim=state_dim, action_n=action_n, capacity=buffer_size)
        self.learn_steps = 0

    def act(self, state: np.ndarray, mask: np.ndarray, epsilon: float = 0.0) -> Tuple[int, float]:
        valid_ids = np.where(mask > 0.5)[0]
        if len(valid_ids) == 0:
            return 0, 0.0
        with torch.no_grad():
            st = torch.tensor(state, dtype=torch.float32, device=self.device).unsqueeze(0)
            q_vals = self.online_net(st).squeeze(0).cpu().numpy()
        masked_q = np.where(mask > 0.5, q_vals, -1e9)
        max_q = float(np.max(masked_q))
        if epsilon > 0.0 and float(self.np_rng.random()) < epsilon:
            return int(self.np_rng.choice(valid_ids)), max_q
        return int(np.argmax(masked_q)), max_q

    def train_step(self) -> Optional[float]:
        if len(self.replay) < max(self.batch_size * 2, 512):
            return None

        s, a, r, s2, done, mask2 = self.replay.sample(self.batch_size, self.np_rng)
        s = s.to(self.device)
        a = a.to(self.device)
        r = r.to(self.device)
        s2 = s2.to(self.device)
        done = done.to(self.device)
        mask2 = mask2.to(self.device)

        q_pred = self.online_net(s).gather(1, a.unsqueeze(1)).squeeze(1)

        with torch.no_grad():
            if self.algorithm in ("DOUBLE_DQN", "DUELING_DOUBLE_DQN"):
                # Online selects valid argmax action; target network evaluates it
                online_q2 = self.online_net(s2).masked_fill(mask2 < 0.5, -1e9)
                next_act = online_q2.argmax(dim=1, keepdim=True)
                next_q = self.target_net(s2).gather(1, next_act).squeeze(1)
            else:
                # Standard DQN max over valid masked target Q values
                target_q2 = self.target_net(s2).masked_fill(mask2 < 0.5, -1e9)
                next_q = target_q2.max(dim=1)[0]

            # Safety guard if terminal mask is all-zero
            next_q = torch.where(done > 0.5, torch.zeros_like(next_q), next_q)
            q_target = r + self.gamma * next_q

        loss = self.loss_fn(q_pred, q_target)
        self.optimizer.zero_grad()
        loss.backward()
        nn.utils.clip_grad_norm_(self.online_net.parameters(), self.grad_clip)
        self.optimizer.step()

        self.learn_steps += 1
        if self.learn_steps % self.target_sync_steps == 0:
            self.target_net.load_state_dict(self.online_net.state_dict())

        return float(loss.item())


# -------------------- Interpretable Baselines --------------------

def select_baseline_action(policy_name: str, state: np.ndarray, mask: np.ndarray, rng: np.random.Generator) -> int:
    valid_ids = np.where(mask > 0.5)[0]
    if len(valid_ids) == 0:
        return 0

    if policy_name == "RANDOM_VALID":
        return int(rng.choice(valid_ids))

    # Feature indices: 0=backlog, 1=lag1, 2=hist_freq, 8=pred_surge_prob, 9=risk_prior, 11=rem_budget, 12=workload, 15=progress
    backlog = float(state[0])
    hist_freq = float(state[2])
    pred_surge = float(state[8])
    workload = float(state[12])
    budget_ratio = float(state[11])

    if policy_name == "HISTORICAL_FREQ":
        # Allocate proportionally to static long-run historical frequency tier
        if hist_freq > 0.55 and 5 in valid_ids:
            return 5
        if hist_freq > 0.30 and 2 in valid_ids:
            return 2
        if hist_freq > 0.15 and 4 in valid_ids:
            return 4
        return 0

    if policy_name == "RULE_BASED":
        # Replicates budget-guarded threshold escalation heuristic
        pressure = 0.5 * backlog + 0.35 * workload + 0.15 * pred_surge
        if pressure >= 0.62 and budget_ratio >= 0.35 and 6 in valid_ids:
            return 6
        if pressure >= 0.42 and 1 in valid_ids:
            return 1
        if pred_surge >= 0.50 and backlog < 0.30 and 3 in valid_ids:
            return 3
        if pressure >= 0.24 and 2 in valid_ids:
            return 2
        if pressure >= 0.14 and 4 in valid_ids:
            return 4
        return 0

    return 0
