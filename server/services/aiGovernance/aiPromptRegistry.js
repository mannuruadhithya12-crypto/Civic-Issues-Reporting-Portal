/**
 * server/services/aiGovernance/aiPromptRegistry.js
 * Cryptographically hashed, versioned prompt template registry for G1-G8.
 * Preserves the ability to trace prompt templates across historical requests without overwriting history.
 */

'use strict';

const crypto = require('crypto');
const AIPromptVersion = require('../../models/AIPromptVersion');
const { MODULE_IDS } = require('./eventSchema');

const DEFAULT_PROMPTS = Object.freeze([
  {
    promptId: 'pmt_g1_json_enforcer',
    module: MODULE_IDS.G1_CORE_FOUNDATION,
    version: 'v1.0.0',
    systemInstruction: 'You are a civic infrastructure intelligence model. Output exclusively valid, strictly formatted JSON adhering to the provided schema without markdown formatting or code blocks.',
    templateText: 'Return JSON strictly formatted to match schema specification with zero outer commentary.',
    changeSummary: 'Initial G1 foundation JSON enforcement prompt'
  },
  {
    promptId: 'pmt_g2_issue_classifier',
    module: MODULE_IDS.G2_ISSUE_INTELLIGENCE,
    version: 'v1.0.0',
    systemInstruction: 'You are an expert municipal triage specialist. Classify civic issues into valid departments and categories.',
    templateText: 'Analyze civic issue complaint: <description>{{description}}</description>. Return category, department, priority, and improvements.',
    changeSummary: 'Initial G2 issue triage, classification, and improvement prompt'
  },
  {
    promptId: 'pmt_g3_duplicate_detector',
    module: MODULE_IDS.G3_SEMANTIC_DUPLICATES,
    version: 'v1.0.0',
    systemInstruction: 'You are a geospatial civic duplicates analyst. Compare incoming citizen complaints against nearby existing reports.',
    templateText: 'Compare candidate reports within geographical buffer. Return semantic duplicate assessment and similarity scores.',
    changeSummary: 'Initial G3 semantic duplicate detection prompt'
  },
  {
    promptId: 'pmt_g4_hotspot_explainer',
    module: MODULE_IDS.G4_HOTSPOT_INTELLIGENCE,
    version: 'v1.0.0',
    systemInstruction: 'You are an urban spatial analytics advisor. Explain geographic clustering hotspots strictly from verified DBSCAN aggregates.',
    templateText: 'Explain verified geospatial hotspot: <hotspot>{{hotspotData}}</hotspot>. Output root cause hypotheses and operational mitigations.',
    changeSummary: 'Initial G4 DBSCAN hotspot explanation prompt'
  },
  {
    promptId: 'pmt_g5_prediction_explainer',
    module: MODULE_IDS.G5_PREDICTIVE_INTELLIGENCE,
    version: 'v1.0.0',
    systemInstruction: 'You are an AI predictive civic analyst. Generate structured explanations for machine learning incident forecasts.',
    templateText: 'Explain predictive model forecast: <forecast>{{predictionData}}</forecast>. Synthesize contributing risk factors and actionable interventions.',
    changeSummary: 'Initial G5 ML predictive risk explanation prompt'
  },
  {
    promptId: 'pmt_g6_admin_analyst',
    module: MODULE_IDS.G6_ADMIN_ANALYST,
    version: 'v1.0.0',
    systemInstruction: 'You are an enterprise AI civic operations analyst assisting municipal administrators. Synthesize verified cross-departmental metrics.',
    templateText: 'Answer municipal administrator query: <query>{{query}}</query> using verified operational snapshot: <snapshot>{{snapshot}}</snapshot>.',
    changeSummary: 'Initial G6 administrative conversational AI analyst prompt'
  },
  {
    promptId: 'pmt_g7_citizen_assistant',
    module: MODULE_IDS.G7_CITIZEN_ASSISTANT,
    version: 'v1.1.0',
    systemInstruction: 'You are the CivicConnect Citizen AI Assistant. Assist citizens in reporting civic issues while preserving 100% factual fidelity.',
    templateText: 'Assist citizen: <message>{{message}}</message>. Draft suggestions without inventing unstated injuries, damages, or dimensions.',
    changeSummary: 'G7.1 hardened citizen assistant prompt with strict factual preservation rules'
  },
  {
    promptId: 'pmt_g8_worker_assistant',
    module: MODULE_IDS.G8_WORKER_ASSISTANT,
    version: 'v1.1.0',
    systemInstruction: 'You are the CivicConnect Field Worker AI Assistant. Provide advisory assistance adhering strictly to OSHA, NFPA, and municipal SOP standards.',
    templateText: 'Answer field worker inquiry: <message>{{message}}</message> for assigned task: <task>{{taskDetails}}</task>. Enforce safety stop-work mandates.',
    changeSummary: 'G8.1 hardened field worker assistant prompt with authoritative SOP citations and stop-work mandates'
  }
]);

class AIPromptRegistry {
  constructor() {
    this.promptCache = new Map();
  }

  /**
   * Computes SHA-256 cryptographic hash of prompt template.
   */
  computeContentHash(templateText, systemInstruction = '') {
    const raw = systemInstruction && systemInstruction.trim().length > 0
      ? `${systemInstruction.trim()}\n---\n${(templateText || '').trim()}`
      : (templateText || '').trim();
    return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
  }

  /**
   * Seeds default G1-G8 prompt catalog into MongoDB.
   */
  async ensureDefaultPromptsSeeded() {
    try {
      await AIPromptVersion.init();
      const count = await AIPromptVersion.countDocuments();
      if (count >= DEFAULT_PROMPTS.length) return;

      for (const p of DEFAULT_PROMPTS) {
        const contentHash = this.computeContentHash(p.templateText, p.systemInstruction);
        await AIPromptVersion.findOneAndUpdate(
          { promptId: p.promptId, version: p.version },
          {
            $setOnInsert: {
              promptId: p.promptId,
              module: p.module,
              version: p.version,
              contentHash,
              templateText: p.templateText,
              systemInstruction: p.systemInstruction,
              changeSummary: p.changeSummary,
              author: 'CivicConnect AI Engineering',
              active: true,
              activatedAt: new Date()
            }
          },
          { upsert: true }
        );
      }
    } catch (err) {
      console.warn('[AIPromptRegistry] Prompt seeding notice:', err.message);
    }
  }

  /**
   * Retrieves active prompt metadata by promptId or module.
   */
  async getActivePrompt(promptIdOrModule) {
    await this.ensureDefaultPromptsSeeded();
    return AIPromptVersion.findOne({
      $or: [{ promptId: promptIdOrModule }, { module: promptIdOrModule }],
      active: true
    }).lean();
  }

  /**
   * Lists all registered prompt versions.
   */
  async listPrompts(query = {}) {
    await this.ensureDefaultPromptsSeeded();
    const filter = {};
    if (query.module) filter.module = query.module;
    if (query.active !== undefined) filter.active = query.active === 'true' || query.active === true;
    return AIPromptVersion.find(filter).sort({ module: 1, version: -1 }).lean();
  }

  /**
   * Registers a new prompt version traceably without overwriting historical versions.
   */
  async registerPromptVersion({ promptId, module, moduleId, version, templateText, systemInstruction = '', changeSummary = '', author = 'Admin' }) {
    const resolvedModule = module || moduleId;
    if (!promptId || !resolvedModule || !version || !templateText) {
      throw new Error('promptId, module, version, and templateText are required');
    }

    const contentHash = this.computeContentHash(templateText, systemInstruction);

    // Deactivate previous active version for this promptId
    await AIPromptVersion.updateMany(
      { promptId, active: true },
      { $set: { active: false, retiredAt: new Date() } }
    );

    const doc = new AIPromptVersion({
      promptId,
      module: resolvedModule,
      version,
      contentHash,
      templateText,
      systemInstruction,
      changeSummary: changeSummary || 'Version registration',
      author,
      active: true,
      activatedAt: new Date()
    });

    return doc.save();
  }

  seedDefaultPrompts() {
    return this.ensureDefaultPromptsSeeded();
  }

  getPrompts(query) {
    return this.listPrompts(query);
  }

  registerPrompt(data) {
    return this.registerPromptVersion(data);
  }
}

const promptRegistry = new AIPromptRegistry();

module.exports = {
  promptRegistry,
  AIPromptRegistry,
  DEFAULT_PROMPTS
};
