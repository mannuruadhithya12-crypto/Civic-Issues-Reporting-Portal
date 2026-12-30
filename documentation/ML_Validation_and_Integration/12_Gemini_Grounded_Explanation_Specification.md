# 12. Gemini Grounded Explanation Specification (M7)

- **Function:** `explainValidatedModelOutput` in `server/services/gemini/predictionIntelligence.js`.
- **Zero-PII Quarantine:** Strips `email`, `phone`, user identifiers, and reporter text before building prompts; retains only `city`, `ward`, `borough`, `category`, `agency`, and `task`.
- **Strict Grounding:** Prompt contains only verified `modelRouterService` outputs (`calibratedProbability`, `rawProbability`, `decisionThreshold`, `abstain`, `riskLevel`), registry metadata (`approvalStatus`, `metrics`, `limitations`), and `PREDICTION_RESPONSE_SCHEMA` requiring `"Hypothesis:"` prefixes on contributing causes.
- **Governance Boundary:** Returns `governanceBoundary: "EXPLANATION_ONLY_NO_AUTO_EXECUTION_OR_APPROVAL"` and degrades cleanly (`available: false`) if Gemini is disabled or times out.
