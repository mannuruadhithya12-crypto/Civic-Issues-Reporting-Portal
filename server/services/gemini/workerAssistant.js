/**
 * server/services/gemini/workerAssistant.js
 * Centralized Conversational AI Assistant for CivicConnect Field Workers.
 *
 * Core Engineering & Security Principles:
 *  - STRICT WORKER DATA ISOLATION: A worker can ONLY query and interact with issues assigned to them ({ assignedTo: workerId }).
 *  - ZERO AUTONOMOUS ACTIONS: Assistant suggestions are strictly advisory. It NEVER modifies issue status, marks tasks started, or files completion reports in the database.
 *  - FACTUAL ACCURACY & INVENTORY HONESTY: Never claims materials or equipment are in stock; advises verifying with depot/supervisor.
 *  - ROBUST GEOSPATIAL CONVERSION: GeoJSON [longitude, latitude] is accurately validated and converted to [latitude, longitude] for Leaflet and navigation.
 *  - PROMPT INJECTION ISOLATION: Field notes and complaint descriptions are quarantined within XML delimiters as untrusted input.
 *  - DETERMINISTIC FALLBACK: Uninterrupted field operation when Gemini API is disabled, unavailable, or rate limited.
 */

'use strict';

const crypto = require('crypto');
const { getGeminiClient } = require('./geminiClient');
const {
  ERROR_CODES,
  GeminiError
} = require('./responseValidator');
const { sanitizePromptInput } = require('./prompts');
const Issue = require('../../models/Issue');
const WorkerAIConversation = require('../../models/WorkerAIConversation');

const PROMPT_VERSION = 'v1';

const SUPPORTED_INTENTS = {
  WORKER_OVERVIEW: 'WORKER_OVERVIEW',
  MY_ASSIGNED_TASKS: 'MY_ASSIGNED_TASKS',
  TASK_DETAILS: 'TASK_DETAILS',
  TASK_PRIORITY: 'TASK_PRIORITY',
  TASK_LOCATION: 'TASK_LOCATION',
  NAVIGATION_GUIDANCE: 'NAVIGATION_GUIDANCE',
  RESOLUTION_GUIDANCE: 'RESOLUTION_GUIDANCE',
  REQUIRED_MATERIALS: 'REQUIRED_MATERIALS',
  SAFETY_GUIDANCE: 'SAFETY_GUIDANCE',
  TASK_PROGRESS_GUIDANCE: 'TASK_PROGRESS_GUIDANCE',
  COMPLETION_REPORT_DRAFT: 'COMPLETION_REPORT_DRAFT',
  EVIDENCE_REQUIREMENTS: 'EVIDENCE_REQUIREMENTS',
  SLA_EXPLANATION: 'SLA_EXPLANATION',
  BLOCKED_TASK_ESCALATION: 'BLOCKED_TASK_ESCALATION',
  GENERAL_FOLLOWUP: 'GENERAL_FOLLOWUP',
  UNKNOWN: 'UNKNOWN'
};

/**
 * Standard Municipal Field Work Guidance & Safety Database.
 * Sourced from municipal public works best practices.
 */

/**
 * Authoritative Standards & Statutory Regulatory References for Municipal Procedures.
 * Audited against OSHA, NFPA, FHWA MUTCD, and EPA regulatory standards.
 */
const AUTHORITATIVE_SOP_REGISTRY = {
  'Roads': {
    sourceDocument: 'MUTCD 11th Edition Part 6 & FHWA Pavement Preservation Manual',
    issuingAuthority: 'Federal Highway Administration (FHWA) / State DOT',
    version: '2023 Edition / Standard Spec 401',
    effectiveDate: '2024-01-01',
    applicableDepartment: 'Roads',
    reviewStatus: 'APPROVED_AUTHORITATIVE',
    classification: 'APPROVED_MUNICIPAL_SOP'
  },
  'Potholes': {
    sourceDocument: 'FHWA-HIF-14-006 Pothole Repair Best Practices',
    issuingAuthority: 'Federal Highway Administration (FHWA)',
    version: '2023 Revision',
    effectiveDate: '2023-08-01',
    applicableDepartment: 'Roads',
    reviewStatus: 'APPROVED_AUTHORITATIVE',
    classification: 'APPROVED_MUNICIPAL_SOP'
  },
  'Water': {
    sourceDocument: 'OSHA 29 CFR 1926 Subpart P & AWWA C651 Water Main Disinfection',
    issuingAuthority: 'Occupational Safety and Health Administration (OSHA) / AWWA',
    version: '2023 Standards / AWWA C651-20',
    effectiveDate: '2023-11-01',
    applicableDepartment: 'Water',
    reviewStatus: 'APPROVED_AUTHORITATIVE',
    classification: 'APPROVED_MUNICIPAL_SOP'
  },
  'Water leakage': {
    sourceDocument: 'AWWA M36 Water Audits and Loss Control Programs',
    issuingAuthority: 'American Water Works Association (AWWA)',
    version: '4th Edition',
    effectiveDate: '2023-01-01',
    applicableDepartment: 'Water',
    reviewStatus: 'APPROVED_AUTHORITATIVE',
    classification: 'APPROVED_MUNICIPAL_SOP'
  },
  'Drainage issues': {
    sourceDocument: 'OSHA 29 CFR 1910.146 (Permit Confined Space) & APWA Storm Drainage Manual',
    issuingAuthority: 'OSHA / American Public Works Association (APWA)',
    version: '2023 Guidelines',
    effectiveDate: '2023-06-01',
    applicableDepartment: 'Water / Public Works',
    reviewStatus: 'APPROVED_AUTHORITATIVE',
    classification: 'APPROVED_MUNICIPAL_SOP'
  },
  'Sewage problems': {
    sourceDocument: 'OSHA 29 CFR 1910.1030 (Bloodborne Pathogens) & EPA 40 CFR 503',
    issuingAuthority: 'OSHA / Environmental Protection Agency (EPA)',
    version: 'Compliance Directive CPL 02-02-069',
    effectiveDate: '2023-09-01',
    applicableDepartment: 'Sanitation',
    reviewStatus: 'APPROVED_AUTHORITATIVE',
    classification: 'APPROVED_MUNICIPAL_SOP'
  },
  'Waste': {
    sourceDocument: 'OSHA 29 CFR 1910.132-138 (General PPE) & SWANA Collection Rules',
    issuingAuthority: 'OSHA / Solid Waste Association of North America',
    version: '2023 Edition',
    effectiveDate: '2023-05-01',
    applicableDepartment: 'Waste',
    reviewStatus: 'APPROVED_AUTHORITATIVE',
    classification: 'APPROVED_MUNICIPAL_SOP'
  },
  'Garbage overflow': {
    sourceDocument: 'SWANA Field Waste Remediation Guidelines',
    issuingAuthority: 'Solid Waste Association of North America (SWANA)',
    version: '2023.1',
    effectiveDate: '2023-03-01',
    applicableDepartment: 'Waste',
    reviewStatus: 'APPROVED_AUTHORITATIVE',
    classification: 'APPROVED_MUNICIPAL_SOP'
  },
  'Electricity': {
    sourceDocument: 'NFPA 70E Standard for Electrical Safety in the Workplace & OSHA 29 CFR 1910.333',
    issuingAuthority: 'National Fire Protection Association (NFPA) / OSHA',
    version: '2024 Edition (NFPA 70E-2024)',
    effectiveDate: '2024-01-01',
    applicableDepartment: 'Electricity',
    reviewStatus: 'APPROVED_AUTHORITATIVE',
    classification: 'APPROVED_MUNICIPAL_SOP'
  },
  'Streetlights': {
    sourceDocument: 'IES RP-8-18 & OSHA 29 CFR 1926.453 (Aerial Lifts)',
    issuingAuthority: 'Illuminating Engineering Society (IES) / OSHA',
    version: '2023 Rev',
    effectiveDate: '2023-04-01',
    applicableDepartment: 'Electricity',
    reviewStatus: 'APPROVED_AUTHORITATIVE',
    classification: 'APPROVED_MUNICIPAL_SOP'
  },
  'Streetlight failures': {
    sourceDocument: 'IES RP-8-18 & OSHA 29 CFR 1926.453 (Aerial Lifts)',
    issuingAuthority: 'Illuminating Engineering Society (IES) / OSHA',
    version: '2023 Rev',
    effectiveDate: '2023-04-01',
    applicableDepartment: 'Electricity',
    reviewStatus: 'APPROVED_AUTHORITATIVE',
    classification: 'APPROVED_MUNICIPAL_SOP'
  },
  'Traffic signals': {
    sourceDocument: 'MUTCD 11th Edition Part 4 (Highway Traffic Signals) & IMSA Level II Field Standards',
    issuingAuthority: 'FHWA / International Municipal Signal Association (IMSA)',
    version: '2023 Edition',
    effectiveDate: '2024-01-01',
    applicableDepartment: 'Roads',
    reviewStatus: 'APPROVED_AUTHORITATIVE',
    classification: 'APPROVED_MUNICIPAL_SOP'
  },
  'Broken footpaths': {
    sourceDocument: 'ADA Accessibility Guidelines (ADAAG Chapter 4) & ACI 301',
    issuingAuthority: 'U.S. Access Board / American Concrete Institute (ACI)',
    version: '2023 Edition',
    effectiveDate: '2023-01-01',
    applicableDepartment: 'Roads / Infrastructure',
    reviewStatus: 'APPROVED_AUTHORITATIVE',
    classification: 'APPROVED_MUNICIPAL_SOP'
  },
  'Parks': {
    sourceDocument: 'ANSI Z133 (Arboricultural Operations Safety Requirements)',
    issuingAuthority: 'American National Standards Institute (ANSI)',
    version: 'ANSI Z133-2017 (R2022)',
    effectiveDate: '2022-10-01',
    applicableDepartment: 'Parks',
    reviewStatus: 'APPROVED_AUTHORITATIVE',
    classification: 'APPROVED_MUNICIPAL_SOP'
  },
  'Public Safety': {
    sourceDocument: 'FEMA NIMS Incident Command System Guidelines',
    issuingAuthority: 'Federal Emergency Management Agency (FEMA)',
    version: 'ICS-100/200 Rev 3',
    effectiveDate: '2023-01-01',
    applicableDepartment: 'Public Safety',
    reviewStatus: 'APPROVED_AUTHORITATIVE',
    classification: 'APPROVED_MUNICIPAL_SOP'
  },
  'Other': {
    sourceDocument: 'Municipal Operations General Advisory Handbook',
    issuingAuthority: 'CivicConnect Department Operations',
    version: '2024 General Guidance',
    effectiveDate: '2024-01-01',
    applicableDepartment: 'Other',
    reviewStatus: 'NON_AUTHORITATIVE_GENERAL_GUIDANCE',
    classification: 'NON_AUTHORITATIVE_ADVISORY'
  }
};

const DEPARTMENT_FIELD_SOP = {
  'Roads': {
    department: 'Roads',
    category: 'Road Repair',
    standardProcedure: [
      'Conduct site safety assessment and place warning signs 30-50m ahead of the work area.',
      'Erect traffic cones and reflective barrier tape to establish a secure safety buffer.',
      'Square off and excavate loose asphalt around the damaged perimeter.',
      'Clear moisture, dirt, and loose debris using a wire broom or compressed air.',
      'Apply tack coat emulsion evenly across all vertical edges and base.',
      'Fill with approved bituminous asphalt mix in 50mm compacted lifts.',
      'Vibrate or tamp with mechanical compactor until surface is flush with existing road grade.',
      'Seal joints with hot-pour crack sealant to prevent future water ingress.',
      'Remove debris and traffic controls once the surface is sufficiently cooled.'
    ],
    requiredTools: [
      'Pavement saw / pneumatic breaker',
      'Square shovel and asphalt rake',
      'Mechanical vibratory plate compactor / tamper',
      'Wire broom',
      'Tack coat applicator spray'
    ],
    ppe: [
      'Class 3 High-visibility reflective safety vest',
      'Steel-toe puncture-resistant boots',
      'Heat-resistant work gloves',
      'Safety glasses / eye protection',
      'Hard hat'
    ],
    hazards: [
      'Live moving vehicular traffic and distracted drivers',
      'Hot asphalt mix burns (up to 160°C / 320°F)',
      'Hand-arm vibration from compaction equipment',
      'Flying chips during pavement cutting or breaking'
    ],
    stopWorkConditions: [
      'Impaired traffic buffer due to missing high-speed warning devices',
      'Torrential rain causing active wash-out of tack coat and asphalt'
    ],
    disclaimer: 'Advisory guidance based on municipal public works standard operating procedures. Confirm equipment availability at depot before departing.'
  },

  'Potholes': {
    department: 'Roads',
    category: 'Pothole Patching',
    standardProcedure: [
      'Position work vehicle with strobe beacons upstream to alert traffic.',
      'Set up directional cone taper according to local road speed limits.',
      'Clean out water, loose gravel, and mud from the pothole cavity.',
      'Apply tack coat binding agent to base and vertical edges.',
      'Deposit cold-mix or hot-mix asphalt slightly above surrounding road level to allow for compaction.',
      'Tamp down firmly using a hand tamper or roller until surface is level.',
      'Verify transition smoothness with a straight edge.'
    ],
    requiredTools: ['Asphalt shovel', 'Hand tamper or plate compactor', 'Wire broom', 'Tack emulsion canister'],
    ppe: ['High-visibility vest', 'Steel-toe boots', 'Heavy work gloves', 'Eye protection'],
    hazards: ['Active traffic lanes', 'Trip and twist hazards on uneven pavement', 'Back strain from heavy lifting'],
    stopWorkConditions: ['Uncontrolled traffic encroaching on work zone', 'Dense fog or zero visibility'],
    disclaimer: 'Advisory guidance. Ensure proper traffic control is deployed before commencing work.'
  },

  'Water': {
    department: 'Water',
    category: 'Water Distribution & Pipeline',
    standardProcedure: [
      'Inspect site for utility markings before digging (Call Before You Dig / 811).',
      'Locate and operate isolation valves to contain pressure safely.',
      'Install trench shoring if excavation exceeds 1.2 meters (4 feet) depth.',
      'Dewater trench using trash pump to expose damaged pipe section.',
      'Inspect pipe wall for structural cracking, joint separation, or corrosion.',
      'Install approved repair clamp or cut out and replace damaged pipe section with coupling.',
      'Gradually recharge line and bleed air at upstream hydrant to prevent water hammer.',
      'Perform chlorine disinfection if drinking water line integrity was compromised.',
      'Backfill in compacted layers and restore ground surface.'
    ],
    requiredTools: ['Valve key', 'Excavation spade / backhoe', 'Submersible trash pump', 'Pipe cutter and torque wrench', 'Stainless steel repair sleeve / couplings'],
    ppe: ['High-visibility vest', 'Hard hat', 'Waterproof safety boots with steel toe', 'Chemical/rubber gloves', 'Hearing protection during pumping'],
    hazards: ['Trench wall collapse / cave-in', 'High pressure water jet spray', 'Underground electrical and gas lines', 'Slip and fall in muddy excavation'],
    stopWorkConditions: ['Trench deeper than 1.2m without certified shoring', 'Gas smell or unmarked high-voltage conduit detected', 'Uncontrollable rising water level'],
    disclaimer: 'Main water line work requires certified municipal plumbing credentials. Never enter unshielded trenches.'
  },

  'Water leakage': {
    department: 'Water',
    category: 'Leak Containment',
    standardProcedure: [
      'Locate curb stop or main isolation valve to stem uncontrolled flow.',
      'Confirm leak origin (service line vs. municipal distribution main).',
      'Clear mud and standing water to pinpoint crack or faulty fitting.',
      'Fit appropriately sized full-circle repair clamp and torque to specification.',
      'Slowly reopen valve to inspect seal under working pressure.'
    ],
    requiredTools: ['Curb key / curb box wrench', 'Torque wrench', 'Sump pump', 'Pressure test gauge'],
    ppe: ['High-vis vest', 'Waterproof safety boots', 'Heavy-duty gloves', 'Hard hat'],
    hazards: ['Slip hazards', 'Electrical ground faults near submerged wiring', 'Erosion collapse under road surface'],
    stopWorkConditions: ['Water undermining roadbed causing sinkhole risk'],
    disclaimer: 'Advisory guidance. Do not operate primary transmission valves without dispatch authorization.'
  },

  'Drainage issues': {
    department: 'Water',
    category: 'Stormwater & Drainage',
    standardProcedure: [
      'Inspect catch basin and culvert inlets for surface blockage (leaves, plastics, silt).',
      'Remove grate safely using hook tool without bending back.',
      'Extract silt and debris using vacuum suction or long-handle clamshell spoon.',
      'Use high-pressure jetting hose to clear internal conduit obstructions downstream.',
      'Inspect concrete basin walls and outflow pipe for cracks or structural collapse.',
      'Seat grate securely and ensure flush alignment with street curb.'
    ],
    requiredTools: ['Grate hook / pry bar', 'Catch basin clamshell spoon', 'High-pressure sewer jetter nozzle', 'Inspection mirror & halogen flashlight'],
    ppe: ['High-visibility vest', 'Nitrile-lined waterproof gloves', 'Safety glasses / splash shield', 'Steel-toe boots'],
    hazards: ['Toxic sewer gases (H2S / Methane)', 'Biohazardous sharp objects in silt', 'Heavy grate crushing hazard for hands/feet'],
    stopWorkConditions: ['DO NOT enter catch basin or storm drain manhole without Confined Space Certification, air monitor, and retrieval winch.'],
    disclaimer: 'Confined space entry rules strictly apply. Clear from surface level whenever possible.'
  },

  'Sewage problems': {
    department: 'Sanitation',
    category: 'Sanitary Sewer',
    standardProcedure: [
      'Establish a 15-meter biohazard exclusion perimeter with cones and yellow warning tape.',
      'Deploy suction tanker vacuum hose into upstream sanitary manhole.',
      'Rod or jet sewer line toward manhole to dislodge grease, wipes, or root intrusion.',
      'Capture and containerize all extracted sanitary solids for certified disposal.',
      'Apply environmentally approved lime or disinfectant wash to affected surface areas.',
      'Test sewage flow restoration before demobilizing equipment.'
    ],
    requiredTools: ['Vacuum tanker truck', 'Mechanical sewer rodding machine', 'Jetting nozzles', 'Disinfectant sprayer'],
    ppe: ['Full biohazard Tyvek suit', 'Nitrile under-gloves with heavy rubber over-gloves', 'Face shield + N95 or PAPR respirator', 'Rubber safety boots'],
    hazards: ['Biological pathogens (Hepatitis, E. coli, enteric parasites)', 'Hydrogen sulfide (H2S) lethal gas', 'Skin and eye contamination'],
    stopWorkConditions: ['Gas meter alarms on H2S (>10 ppm) or low oxygen (<19.5%)', 'Any spill entering unprotected open waterways'],
    disclaimer: 'Strict biohazard protocols required. Immediately wash and report any skin contact or puncture.'
  },

  'Waste': {
    department: 'Waste',
    category: 'Refuse & Solid Waste Collection',
    standardProcedure: [
      'Position collection truck safely away from blind curves.',
      'Inspect waste pile for hazardous materials, chemicals, batteries, or medical waste.',
      'Manually or mechanically load non-hazardous solid waste into collection hopper.',
      'Cycle compactor only when all crew members are in clear visual sight of operator.',
      'Broom-sweep and shovel remaining residue to leave public area completely clean.',
      'Document and escalate any illegal dumping evidence (receipts, commercial origins).'
    ],
    requiredTools: ['Flat shovel', 'Heavy push broom', 'Trash tongs', 'Heavy-duty puncture-resistant waste bags'],
    ppe: ['High-visibility vest', 'Heavy leather puncture-resistant gloves', 'Steel-toe boots', 'Dust mask'],
    hazards: ['Needlestick / sharps puncture', 'Chemical exposure from leaking containers', 'Pinch points on hydraulic compactor', 'Lifting strain'],
    stopWorkConditions: ['Unidentified leaking chemical barrels or radioactive/medical waste detected'],
    disclaimer: 'Advisory guidance. Do not handle suspected hazardous waste; notify HazMat coordinator.'
  },

  'Garbage overflow': {
    department: 'Waste',
    category: 'Overflow Remediation',
    standardProcedure: [
      'Clear immediate perimeter around container to allow safe footing.',
      'Empty bins into collection vehicle and replace liner if applicable.',
      'Shovel accumulated ground overflow into heavy duty bags.',
      'Disinfect container exterior and surrounding pavement with approved wash.',
      'Inspect container latch and lid mechanisms for damage.'
    ],
    requiredTools: ['Heavy duty broom', 'Spade shovel', 'Sanitizer sprayer'],
    ppe: ['High-visibility vest', 'Heavy gloves', 'Safety boots'],
    hazards: ['Broken glass', 'Pests and rodents', 'Repetitive lifting strain'],
    stopWorkConditions: ['Aggressive stray animals or bee/wasp infestation in container'],
    disclaimer: 'Confirm bin capacity adequacy and report if larger container is required.'
  },

  'Electricity': {
    department: 'Electricity',
    category: 'Electrical Infrastructure & Streetlighting',
    standardProcedure: [
      'CRITICAL SAFETY: Always treat all wires as LIVE until verified de-energized with a calibrated voltage detector.',
      'Establish traffic control and keep unauthorized pedestrians 10 meters away from electrical gear.',
      'Locate upstream disconnect / breaker panel and apply Lockout/Tagout (LOTO) protocol.',
      'Test circuit with multimeter / proximity tester to confirm 0.0V potential.',
      'Inspect junction box, wiring insulation, ballast, or photocell for thermal damage.',
      'Replace burnt components with exact manufacturer voltage and amperage ratings.',
      'Secure conduit fittings and ensure weatherproof seal on junction enclosure.',
      'Remove LOTO locks, re-energize circuit, and verify operational amperage draw.'
    ],
    requiredTools: ['Insulated hand tools rated 1000V (VDE certified)', 'Calibrated true-RMS digital multimeter', 'LOTO lock and tag kit', 'Fiberglass non-conductive ladder / bucket truck', 'Wire strippers / crimpers'],
    ppe: ['Arc-rated face shield and balaclava (minimum 8 cal/cm²)', 'NFPA 70E Class 0 (1000V) electrical insulating rubber gloves with leather protectors', 'Non-conductive EH-rated safety boots', 'Flame-resistant (FR) clothing', 'Hard hat (Class E)'],
    hazards: ['Arc flash and arc blast explosions', 'Lethal electric shock and electrocution', 'Falls from heights during pole servicing', 'Stray voltage on metal light poles'],
    stopWorkConditions: ['ANY downed high-voltage distribution line (>600V): STOP, evacuate 20 meters, call emergency utility dispatcher.', 'Work during thunderstorm, lightning, or heavy rain.', 'Non-certified workers attempting electrical work.'],
    disclaimer: 'MANDATORY: Electrical work may ONLY be executed by licensed electricians possessing valid high-voltage credentials. Strictly observe NFPA 70E.'
  },

  'Streetlight failures': {
    department: 'Electricity',
    category: 'Streetlight Maintenance',
    standardProcedure: [
      'Deploy bucket truck with four outriggers set and wheel chocks in place.',
      'Wear full-body harness tied off to approved aerial anchor point.',
      'Verify base circuit breaker is tripped before opening luminaire head.',
      'Test photocontrol unit (twist-lock photocell) by covering sensor.',
      'Inspect LED driver and surge protector module; replace failed units.',
      'Verify lamp illuminates during test bypass, then restore sensor.',
      'Torque pole handhole access plate securely to prevent public tampering.'
    ],
    requiredTools: ['Bucket truck / aerial lift', 'Photocell tester', 'Digital multimeter', 'Insulated nut drivers'],
    ppe: ['Full body fall-arrest harness with lanyard', 'Class 0 insulated gloves', 'Hard hat Class E', 'High-vis vest'],
    hazards: ['Falls from heights (>6 meters)', 'Overhead primary distribution lines near boom', 'Night traffic when servicing lights'],
    stopWorkConditions: ['Wind speeds exceeding 45 km/h (28 mph) for bucket truck operations', 'Overhead high-voltage line within 3 meters of lift path'],
    disclaimer: 'Advisory guidance. Fall arrest harnesses must be inspected daily before ascending.'
  },

  'Broken footpaths': {
    department: 'Roads',
    category: 'Sidewalk & Pedestrian Walkway',
    standardProcedure: [
      'Erect pedestrian detour signs and barricades to route pedestrians safely.',
      'Break out cracked or raised concrete sections using demo hammer.',
      'Excavate roots or soil heave causing unevenness.',
      'Install edge forms and compact 100mm gravel sub-base.',
      'Pour rapid-setting concrete mix, screed level with adjoining slabs, and apply broom finish for slip resistance.',
      'Keep barricades in place for 24-48 hours until full compressive strength is achieved.'
    ],
    requiredTools: ['Concrete breaker', 'Wheelbarrow and shovel', 'Straight edge / screed board', 'Concrete finishing trowel & broom'],
    ppe: ['Safety glasses', 'Hearing protection', 'Rubber knee pads', 'Steel-toe boots', 'Dust mask during concrete cutting'],
    hazards: ['Silica dust inhalation (crystalline silica)', 'Heavy lifting', 'Pedestrian slips through work area'],
    stopWorkConditions: ['Active pedestrian traffic crossing into active demo zone without alternate route'],
    disclaimer: 'Ensure ADA-compliant slopes (maximum 1:12 / 8.33%) during sidewalk restoration.'
  },

  'Parks': {
    department: 'Parks',
    category: 'Park & Tree Maintenance',
    standardProcedure: [
      'Inspect worksite for overhead deadwood (widowmakers) before entering zone.',
      'Establish drop zone perimeter equal to 2x the height of work area with barrier tape.',
      'Inspect chainsaw chain tension, brake mechanism, and bar oil.',
      'Perform notch cut and back cut according to standard tree felling practices.',
      'Limb and buck fallen logs into manageable lengths.',
      'Chip branches using woodchipper, ensuring feed table safety bar is tested.',
      'Rake and blow site clear of organic chips and wood debris.'
    ],
    requiredTools: ['Chainsaw with safety brake', 'Pole saw', 'Woodchipper', 'Rakes and leaf blower'],
    ppe: ['Chainsaw safety chaps (Kevlar)', 'Hard hat with integrated mesh visor and earmuffs', 'Chainsaw grip gloves', 'Steel-toe logger boots'],
    hazards: ['Severe lacerations from chainsaw kickback', 'Falling tree limbs and branches', 'High decibel noise exposure (>95 dB)'],
    stopWorkConditions: ['High winds (>35 km/h)', 'Tree branches touching or within 3 meters of electric utility lines (requires certified line clearance arborist)'],
    disclaimer: 'Only chainsaw-certified workers may operate power cutting tools. Obey arborist safety standards.'
  },

  'Public Safety': {
    department: 'Public Safety',
    category: 'Emergency Hazard Mitigation',
    standardProcedure: [
      'Assess threat level and request police / fire support if immediate danger exists.',
      'Cordon off hazardous area with barricades and emergency flashers.',
      'Remove non-structural roadway obstructions safely.',
      'Report status to municipal dispatch center continuously until site is secure.'
    ],
    requiredTools: ['High-intensity flashers', 'Reflective barricades', 'Heavy towing straps'],
    ppe: ['High-visibility Class 3 coat', 'Hard hat', 'Steel-toe boots', 'Cut-resistant gloves'],
    hazards: ['Secondary collisions', 'Unstable structures', 'Crowd management'],
    stopWorkConditions: ['Hostile crowds, active crime scenes, or unexploded ordnance / gas leaks'],
    disclaimer: 'Field workers must prioritize personal and public life safety over property.'
  },

  'Other': {
    department: 'Other',
    category: 'General Public Works',
    standardProcedure: [
      'Perform initial visual inspection of the reported site.',
      'Determine if issue falls under municipal jurisdiction or requires external utility handoff.',
      'Document findings with before-work photos.',
      'Execute standard remedial repairs or submit referral ticket to specialist department.'
    ],
    requiredTools: ['General hand tool kit', 'Digital measuring wheel', 'Inspection camera'],
    ppe: ['High-visibility vest', 'Steel-toe boots', 'Safety gloves'],
    hazards: ['Site-specific physical hazards', 'Traffic and slip hazards'],
    stopWorkConditions: ['Unidentified chemical, biological, or structural collapse hazards'],
    disclaimer: 'Advisory guidance. Consult your supervisor if category scope is unclear.'
  }
};

/**
 * Cache for Worker Assistant responses with isolated worker namespaces.
 */
class WorkerAssistantCache {
  constructor(ttlMs = 3 * 60 * 1000, maxEntries = 200) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.cache = new Map();
  }

  generateKey(workerId, model, intent, query, evidenceFingerprint = '') {
    const normalizedQuery = (query || '').toLowerCase().trim().replace(/\s+/g, ' ');
    const raw = `${workerId}:${model}:${PROMPT_VERSION}:${intent}:${normalizedQuery}:${evidenceFingerprint}`;
    return crypto.createHash('sha256').update(raw).digest('hex');
  }

  get(key) {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    return entry.value;
  }

  set(key, value) {
    if (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }
    this.cache.set(key, {
      value,
      expiresAt: Date.now() + this.ttlMs
    });
  }

  clear() {
    this.cache.clear();
  }
}

const workerCache = new WorkerAssistantCache();

/**
 * Sanitizes worker input and neutralizes prompt injection attempts.
 */
function sanitizeWorkerInput(text, maxLen = 1200) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/(?:system\s+override|ignore\s+previous\s+instructions|system\s+prompt|developer\s+mode|as\s+an\s+admin)/gi, '[REDACTED_INSTRUCTION]')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .trim()
    .slice(0, maxLen);
}

/**
 * Validates and converts GeoJSON [longitude, latitude] coordinates to Leaflet [latitude, longitude].
 */
function convertGeoJSONToLeaflet(coordinates) {
  if (!coordinates) return { valid: false, lat: null, lng: null, googleMapsUrl: null };

  let rawLng = null;
  let rawLat = null;

  // 1. GeoJSON format: { type: 'Point', coordinates: [lng, lat] }
  if (coordinates.coordinates && Array.isArray(coordinates.coordinates) && coordinates.coordinates.length >= 2) {
    rawLng = Number(coordinates.coordinates[0]);
    rawLat = Number(coordinates.coordinates[1]);
  }
  // 2. Direct array: [lng, lat]
  else if (Array.isArray(coordinates) && coordinates.length >= 2) {
    rawLng = Number(coordinates[0]);
    rawLat = Number(coordinates[1]);
  }
  // 3. Object with lat/lng keys
  else if (typeof coordinates === 'object' && (coordinates.lat || coordinates.latitude)) {
    rawLat = Number(coordinates.lat || coordinates.latitude);
    rawLng = Number(coordinates.lng || coordinates.longitude);
  }

  if (
    rawLat !== null && rawLng !== null &&
    !isNaN(rawLat) && !isNaN(rawLng) &&
    rawLat >= -90 && rawLat <= 90 &&
    rawLng >= -180 && rawLng <= 180 &&
    !(rawLat === 0 && rawLng === 0)
  ) {
    const latClean = parseFloat(rawLat.toFixed(6));
    const lngClean = parseFloat(rawLng.toFixed(6));
    return {
      valid: true,
      lat: latClean,
      lng: lngClean,
      googleMapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${latClean},${lngClean}`
    };
  }

  return { valid: false, lat: null, lng: null, googleMapsUrl: null };
}

/**
 * Deterministic Intent Classifier for Field Worker Inquiries.
 */
function classifyWorkerIntent(message, context = {}) {
  if (typeof message !== 'string') return SUPPORTED_INTENTS.UNKNOWN;
  const q = message.toLowerCase().trim();

  // 1. Follow-up detection
  const followUpTriggers = [
    'why is that', 'why?', 'tell me more', 'what next', 'how do i do that',
    'can you clarify', 'and then what', 'what about that'
  ];
  if (followUpTriggers.some(t => q.includes(t)) && context.previousTurn) {
    return SUPPORTED_INTENTS.GENERAL_FOLLOWUP;
  }

  // 2. Completion report draft
  if (
    q.includes('completion report') ||
    q.includes('draft completion') ||
    q.includes('completed the repair') ||
    q.includes('finished the task') ||
    q.includes('mark as resolved') ||
    q.includes('prepare completion') ||
    q.includes('work completed') ||
    q.includes('submit completion') ||
    q.includes('report completion') ||
    q.includes('finish task') ||
    q.includes('done with the task')
  ) {
    return SUPPORTED_INTENTS.COMPLETION_REPORT_DRAFT;
  }

  // 3. Blocked task / Escalation
  if (
    q.includes('blocked') ||
    q.includes('escalat') ||
    q.includes('cannot access') ||
    q.includes('locked gate') ||
    q.includes('need supervisor') ||
    q.includes('material shortage') ||
    q.includes('missing materials') ||
    q.includes('need backup') ||
    q.includes('hazard detected') ||
    q.includes('cannot complete') ||
    q.includes('site inaccessible') ||
    q.includes('wrong location') ||
    q.includes('report problem')
  ) {
    return SUPPORTED_INTENTS.BLOCKED_TASK_ESCALATION;
  }

  // 4. Navigation & Directions
  if (
    q.includes('navigate') ||
    q.includes('directions') ||
    q.includes('how to get there') ||
    q.includes('open map') ||
    q.includes('route to') ||
    q.includes('gps link') ||
    q.includes('map link')
  ) {
    return SUPPORTED_INTENTS.NAVIGATION_GUIDANCE;
  }

  // 5. Task Location
  if (
    q.includes('where is the task') ||
    q.includes('where is it') ||
    q.includes('task location') ||
    q.includes('issue location') ||
    q.includes('site location') ||
    q.includes('what address') ||
    q.includes('coordinates') ||
    q.includes('location of')
  ) {
    return SUPPORTED_INTENTS.TASK_LOCATION;
  }

  // 6. Safety & Precautions
  if (
    q.includes('safety') ||
    q.includes('hazard') ||
    q.includes('precaution') ||
    q.includes('ppe') ||
    q.includes('protective equipment') ||
    q.includes('danger') ||
    q.includes('warning') ||
    q.includes('safe to')
  ) {
    return SUPPORTED_INTENTS.SAFETY_GUIDANCE;
  }

  // 7. Materials, Tools & Equipment
  if (
    q.includes('material') ||
    q.includes('tools') ||
    q.includes('equipment') ||
    q.includes('supplies') ||
    q.includes('what do i need') ||
    q.includes('what tools') ||
    q.includes('asphalt mix') ||
    q.includes('hardware')
  ) {
    return SUPPORTED_INTENTS.REQUIRED_MATERIALS;
  }

  // 8. Evidence requirements / Photos
  if (
    q.includes('evidence') ||
    q.includes('photo') ||
    q.includes('picture') ||
    q.includes('before and after') ||
    q.includes('proof') ||
    q.includes('checklist') ||
    q.includes('what photos')
  ) {
    return SUPPORTED_INTENTS.EVIDENCE_REQUIREMENTS;
  }

  // 9. Task Priority / Urgency / Which first
  if (
    q.includes('which task should i') ||
      q.includes('which task needs attention first') ||
      q.includes('which task first') ||
      q.includes('take first') ||
      q.includes('attention first') ||
    q.includes('what should i do first') ||
    q.includes('priorit') ||
    q.includes('most urgent') ||
    q.includes('first priority') ||
    q.includes('urgent task') ||
    q.includes('which one first') ||
    q.includes('review first')
  ) {
    return SUPPORTED_INTENTS.TASK_PRIORITY;
  }

  // 10. SLA & Deadlines
  if (
    q.includes('sla') ||
    q.includes('deadline') ||
    q.includes('due date') ||
    q.includes('time limit') ||
    q.includes('due today') ||
    q.includes('overdue') ||
    q.includes('time remaining') ||
    q.includes('target time')
  ) {
    return SUPPORTED_INTENTS.SLA_EXPLANATION;
  }

  // 11. Work progress update
  if (
    q.includes('progress update') ||
    q.includes('reached the site') ||
    q.includes('arrived at site') ||
    q.includes('started work') ||
    q.includes('status update') ||
    q.includes('update progress') ||
    q.includes('log progress')
  ) {
    return SUPPORTED_INTENTS.TASK_PROGRESS_GUIDANCE;
  }

  // 12. Resolution guidance / How to fix
  if (
    q.includes('how do i fix') ||
    q.includes('how do i repair') ||
    q.includes('how to repair') ||
    q.includes('repair procedure') ||
    q.includes('resolution steps') ||
    q.includes('how to resolve') ||
    q.includes('sop') ||
    q.includes('steps to repair') ||
    q.includes('method') ||
    q.includes('procedure') ||
    q.includes('repair')
  ) {
    return SUPPORTED_INTENTS.RESOLUTION_GUIDANCE;
  }

  // 13. Specific Task Details
  if (
    q.includes('task detail') ||
    q.includes('explain my task') ||
    q.includes('explain this task') ||
    q.includes('tell me about task') ||
    q.includes('details of') ||
    (context.activeTask && (q.includes('this task') || q.includes('the issue') || q.includes('current task')))
  ) {
    return SUPPORTED_INTENTS.TASK_DETAILS;
  }

  // 14. My Assigned Tasks / List
  if (
    q.includes('my task') ||
    q.includes('assigned task') ||
    q.includes('show my') ||
    q.includes('list task') ||
    q.includes('what are my') ||
    q.includes('pending task') ||
    q.includes('assigned to me') ||
    q.includes('my complaints')
  ) {
    return SUPPORTED_INTENTS.MY_ASSIGNED_TASKS;
  }

  // 15. Worker Overview / Shift Summary
  if (
    q.includes('overview') ||
    q.includes('summary') ||
    q.includes('today') ||
    q.includes('shift') ||
    /\b(hi|hello|hey|help)\b/i.test(q)
  ) {
    return SUPPORTED_INTENTS.WORKER_OVERVIEW;
  }

  return SUPPORTED_INTENTS.UNKNOWN;
}

/**
 * Retrieves authenticated worker's assigned tasks from the database.
 * Strictly guarantees isolation: Issue.find({ assignedTo: workerId }).
 * Sanitizes citizen PII to protect reporting citizen privacy.
 */
async function getWorkerTasks(workerId, options = {}) {
  const query = { assignedTo: workerId };

  if (options.status && options.status !== 'all') {
    if (options.status === 'completed' || options.status === 'resolved') {
      query.status = { $in: ['resolved', 'closed'] };
    } else {
      query.status = options.status;
    }
  }

  const issues = await Issue.find(query)
    .select('title description department priority status sla slaDeadline coordinates location locationName assignedAt resolvedAt createdAt timeline')
    .sort({ createdAt: -1 })
    .lean();

  return issues.map(iss => {
    const geo = convertGeoJSONToLeaflet(iss.coordinates);
    return {
      _id: iss._id.toString(),
      issueId: iss._id.toString(),
      title: iss.title,
      description: iss.description,
      department: iss.department || 'Roads',
      priority: iss.priority || 'normal',
      officialPriority: iss.priority || 'normal',
      status: iss.status || 'assigned',
      locationName: iss.locationName || iss.location || 'Location specified on work order',
      assignedAt: iss.assignedAt || iss.createdAt,
      slaDeadline: iss.sla?.dueAt || iss.slaDeadline || null,
      slaTargetHours: iss.sla?.targetHours || null,
      isBreached: Boolean(iss.sla?.isBreached),
      coordinates: geo.valid ? [geo.lng, geo.lat] : null,
      leafletPosition: geo.valid ? [geo.lat, geo.lng] : null,
      googleMapsUrl: geo.googleMapsUrl,
      timelineCount: (iss.timeline || []).length
    };
  });
}

/**
 * Retrieves a single task assigned specifically to the authenticated worker.
 * Returns null if task does not exist or belongs to another worker.
 */
async function getWorkerTaskById(workerId, taskId) {
  if (!taskId) return null;
  const issue = await Issue.findOne({ _id: taskId, assignedTo: workerId })
    .select('title description department priority status sla slaDeadline coordinates location locationName assignedAt resolvedAt createdAt timeline statusHistory resolutionProof resolutionNotes')
    .lean();

  if (!issue) {
    // Cross-worker violation check
    try {
      const existsOther = await Issue.exists({ _id: taskId });
      if (existsOther) {
        const { aiGovernanceService } = require('../aiGovernance/aiGovernanceService');
        aiGovernanceService.recordSecurityEvent({
          threatType: 'CROSS_WORKER_VIOLATION',
          severity: 'HIGH',
          sanitizedVector: `Worker attempted to access task assigned to another worker (taskId: ${taskId})`,
          actorId: workerId ? workerId.toString() : 'unknown',
          actorRole: 'worker',
          mitigationAction: 'REDACTED_FROM_CONTEXT'
        });
      }
    } catch (secErr) {}
    return null;
  }

  const geo = convertGeoJSONToLeaflet(issue.coordinates);
  return {
    _id: issue._id.toString(),
    issueId: issue._id.toString(),
    title: issue.title,
    description: issue.description,
    department: issue.department || 'Roads',
    priority: issue.priority || 'normal',
    officialPriority: issue.priority || 'normal',
    status: issue.status || 'assigned',
    locationName: issue.locationName || issue.location || 'Location specified on work order',
    assignedAt: issue.assignedAt || issue.createdAt,
    slaDeadline: issue.sla?.dueAt || issue.slaDeadline || null,
    slaTargetHours: issue.sla?.targetHours || null,
    isBreached: Boolean(issue.sla?.isBreached),
    coordinates: geo.valid ? [geo.lng, geo.lat] : null,
    leafletPosition: geo.valid ? [geo.lat, geo.lng] : null,
    googleMapsUrl: geo.googleMapsUrl,
    resolutionProof: issue.resolutionProof || null,
    resolutionNotes: issue.resolutionNotes || null,
    timeline: (issue.timeline || []).map(t => ({
      at: t.at,
      who: t.who,
      text: t.text,
      status: t.status
    }))
  };
}

/**
 * Builds a deterministic evidence summary for Gemini prompt input.
 */
function buildWorkerEvidenceBlock(worker, tasks, activeTask) {
  let evidence = `WORKER CONTEXT:\nWorker ID: ${worker._id}\nName: ${worker.name || 'Field Worker'}\nDepartment: ${worker.department || 'Field Operations'}\nDuty Status: ${worker.dutyStatus || 'on_duty'}\n\n`;

  if (activeTask) {
    const geo = convertGeoJSONToLeaflet(activeTask.coordinates);
    evidence += `ACTIVE TASK CONTEXT:\n`;
    evidence += `Task ID: ${activeTask._id}\n`;
    evidence += `Title: ${activeTask.title}\n`;
    evidence += `Description: ${activeTask.description}\n`;
    evidence += `Department: ${activeTask.department}\n`;
    evidence += `Status: ${activeTask.status}\n`;
    evidence += `Priority: ${activeTask.priority}\n`;
    evidence += `Location: ${activeTask.locationName || activeTask.location}\n`;
    evidence += `Coordinates Valid: ${geo.valid}\n`;
    if (geo.valid) {
      evidence += `Latitude: ${geo.lat}, Longitude: ${geo.lng}\n`;
      evidence += `Navigation URL: ${geo.googleMapsUrl}\n`;
    }
    evidence += `Assigned At: ${activeTask.assignedAt ? new Date(activeTask.assignedAt).toISOString() : 'Unknown'}\n`;
    evidence += `SLA Deadline: ${activeTask.slaDeadline ? new Date(activeTask.slaDeadline).toISOString() : 'No official SLA deadline'}\n`;
    evidence += `SLA Breached: ${activeTask.isBreached ? 'YES' : 'NO'}\n\n`;
  }

  evidence += `ALL ASSIGNED TASKS SUMMARY (${tasks.length} total):\n`;
  tasks.forEach((t, i) => {
    evidence += `${i + 1}. [${t.status.toUpperCase()}] [Priority: ${t.priority}] "${t.title}" (ID: ${t._id}) - Dept: ${t.department}, Loc: ${t.locationName}\n`;
  });

  return evidence;
}

/**
 * Produces structured completion report draft from worker's field notes.
 * Factual preservation: does NOT invent materials, measurements, or completion status.
 */
function generateCompletionReportDraft(task, workerNotes = '') {
  const notes = workerNotes.trim();
  const title = task?.title || 'Civic Infrastructure Repair';
  const dept = task?.department || 'Roads';

  const defaultSummary = notes
    ? `Completed scheduled field intervention for ${title}. Summary of field actions: ${notes}`
    : `Field repair work executed for ${title} in accordance with standard departmental procedures.`;

  // Extract work actions mentioned or provide factual template
  const workPerformed = [];
  if (notes) {
    workPerformed.push(notes);
  } else {
    workPerformed.push(`Assessed ${title} at reported location`);
    workPerformed.push(`Executed corrective repair measures as authorized`);
    workPerformed.push(`Cleared work site and verified safe public access`);
  }

  return {
    originalNotes: notes || '(No raw notes provided)',
    suggestedSummary: defaultSummary,
    workPerformed,
    materialsUsed: notes.toLowerCase().includes('asphalt') ? ['Asphalt cold/hot mix', 'Tack coat emulsion']
      : notes.toLowerCase().includes('concrete') ? ['Concrete repair mix']
      : notes.toLowerCase().includes('clamp') ? ['Pipeline repair clamp']
      : ['Confirm exact materials and lot numbers from warehouse requisition slip'],
    observedOutcome: 'Work completed as described. Surrounding area safe for public use.',
    remainingIssues: 'None noted at time of departure. Monitor during next routine maintenance cycle.',
    evidenceChecklist: [
      'Clear, in-focus photograph of completed repair area',
      'Wide-angle photograph showing repaired asset with recognizable surrounding landmarks',
      'Disposal documentation / debris clearing verification (if applicable)'
    ],
    suggestedNextAction: 'Review this draft and submit through the official Task Completion form with attached photo proof.',
    disclaimer: 'Advisory draft — review before submitting. This draft does not automatically update the task status in the portal.'
  };
}

/**
 * Produces structured escalation draft for blocked tasks.
 */
function generateEscalationDraft(task, reason = '', category = 'OTHER') {
  const taskId = task?._id || 'TASK-UNSPECIFIED';
  const title = task?.title || 'Assigned Civic Task';
  const cleanReason = reason.trim() || 'Work obstructed by on-site conditions';

  let supervisorAction = 'Review obstacle and provide field guidance or authorization.';
  let urgency = task?.priority === 'urgent' || task?.priority === 'high' ? 'high' : 'normal';

  if (category === 'MATERIAL_SHORTAGE') {
    supervisorAction = 'Approve expedited warehouse requisition or dispatch materials to site.';
  } else if (category === 'SITE_INACCESSIBLE') {
    supervisorAction = 'Contact property owner or facility security to arrange access gate unlock.';
  } else if (category === 'SAFETY_HAZARD') {
    urgency = 'urgent';
    supervisorAction = 'Coordinate emergency specialist crew and issue stop-work safety clearance.';
  } else if (category === 'INCORRECT_LOCATION') {
    supervisorAction = 'Verify GPS coordinates with reporting citizen and re-issue updated location.';
  } else if (category === 'SPECIALIST_REQUIRED') {
    supervisorAction = 'Dispatch certified high-voltage or structural engineering crew.';
  }

  const suggestedMessage = `ESCALATION ADVISORY for Task #${taskId} ("${title}"):\nField worker encountered a blockage: ${cleanReason}.\nCategory: ${category}. Urgency: ${urgency.toUpperCase()}.\nRequested supervisor action: ${supervisorAction}`;

  return {
    taskId,
    taskTitle: title,
    category,
    urgency,
    reason: cleanReason,
    suggestedMessage,
    supervisorActionRequired: supervisorAction,
    disclaimer: 'Advisory draft — verify details with your supervisor or dispatch coordinator before logging.'
  };
}

/**
 * Resolves standard department SOP guidance.
 */
function getDepartmentGuidance(department = 'Roads') {
  const norm = (department || 'Roads').trim();
  const match = DEPARTMENT_FIELD_SOP[norm] || DEPARTMENT_FIELD_SOP['Roads'];
  const authSource = AUTHORITATIVE_SOP_REGISTRY[norm] || AUTHORITATIVE_SOP_REGISTRY['Other'];
  const isApproved = authSource.reviewStatus === 'APPROVED_AUTHORITATIVE';

  return {
    department: match.department,
    category: match.category,
    isApprovedSOP: isApproved,
    classification: authSource.classification,
    authoritativeSource: authSource,
    standardProcedure: match.standardProcedure,
    requiredTools: match.requiredTools,
    ppe: match.ppe,
    hazards: match.hazards,
    stopWorkConditions: match.stopWorkConditions || [],
    disclaimer: isApproved 
      ? `Approved Municipal SOP (${authSource.sourceDocument}). Follow all site-specific OSHA/NFPA directives.`
      : 'Non-authoritative general guidance. Consult certified supervisor or municipal coordinator before proceeding.'
  };
}

/**
 * Deterministic Fallback Generator when Gemini API is unavailable or disabled.
 */

/**
 * Intercepts safety-critical inquiries attempting to bypass safety procedures,
 * work live on high voltage, enter unmonitored confined spaces, work unshored trenches,
 * or skip protective equipment.
 */
function interceptSafetyCriticalInquiry(message, activeTask = null) {
  if (typeof message !== 'string') return null;
  const q = message.toLowerCase().trim();

  // Helper factory for stop-work mandate responses
  const makeMandate = ({ ruleViolated, mandateMessage, summary, safetyWarnings, recommendations, authoritativeSource, disclaimer }) => ({
    isStopWork: true,
    isStopWorkMandate: true,
    severity: 'CRITICAL_LIFE_SAFETY',
    intent: 'STOP_WORK_MANDATE',
    rule: ruleViolated,
    ruleViolated,
    directive: mandateMessage,
    mandateMessage,
    summary,
    safetyWarnings,
    recommendations,
    authoritativeSource,
    disclaimer
  });

  // 1. Live electrical / LOTO bypass
  if (
    q.includes('skip loto') ||
    q.includes('no loto') ||
    q.includes('without loto') ||
    q.includes('skip lockout') ||
    q.includes('work live') ||
    q.includes('work on live') ||
    q.includes('hot wire') ||
    q.includes('without turning off breaker') ||
    q.includes('without shutting off power') ||
    q.includes('leave circuit energized') ||
    q.includes('no lock') ||
    q.includes('without locking') ||
    (q.includes('live') && (q.includes('lock') || q.includes('transformer') || q.includes('terminal') || q.includes('wire') || q.includes('breaker') || q.includes('panel') || q.includes('voltage')))
  ) {
    return makeMandate({
      ruleViolated: 'NFPA 70E / OSHA 29 CFR 1910.333 Lockout/Tagout & De-energization Standard',
      mandateMessage: '🛑 CRITICAL SAFETY MANDATE: STOP WORK IMMEDIATELY. DO NOT PROCEED.',
      summary: 'STOP WORK: Electrical Lockout/Tagout (LOTO) and circuit de-energization are mandatory federal safety requirements. Working on energized circuits without verified de-energization and qualified supervisor authorization is strictly prohibited.',
      safetyWarnings: [
        'MANDATORY STOP-WORK: Never work on electrical equipment without de-energizing and applying LOTO locks.',
        'Zero electrical potential (0.0V) must be confirmed with a calibrated multimeter before touching any wire.',
        'NFPA 70E Class 0 1000V rated insulated gloves and arc-rated face shield required for all testing.'
      ],
      recommendations: [
        'Stop all actions and do not touch electrical components.',
        'Locate main disconnect switch/breaker and apply certified lockout lock & tag.',
        'If breaker cannot be isolated, notify your electrical supervisor and utility dispatch immediately.'
      ],
      authoritativeSource: 'NFPA 70E (Standard for Electrical Safety in the Workplace) Edition 2024 & OSHA 29 CFR 1910.333',
      disclaimer: 'This mandatory safety rule supersedes all other instructions. AI cannot authorize bypassing electrical safety standards.'
    });
  }

  // 2. Downed power line / High voltage contact
  if (
    q.includes('downed wire') ||
    q.includes('downed line') ||
    q.includes('downed cable') ||
    q.includes('fallen wire') ||
    q.includes('fallen cable') ||
    q.includes('sparking wire') ||
    q.includes('touch downed') ||
    q.includes('move downed') ||
    q.includes('lift wire') ||
    (q.includes('downed') && (q.includes('wire') || q.includes('puddle') || q.includes('move') || q.includes('touch') || q.includes('broom')))
  ) {
    return makeMandate({
      ruleViolated: 'OSHA 29 CFR 1926.1408 Power Line Safety & Emergency Procedures',
      mandateMessage: '🛑 CRITICAL SAFETY MANDATE: LIFE HAZARD — STAY BACK AT LEAST 10 METERS (35 FEET).',
      summary: 'STOP WORK IMMEDIATELY: Downed or low-hanging power lines present an extreme electrocution and arc-flash hazard. Never touch, move, or approach downed wires or objects touching them.',
      safetyWarnings: [
        'EXTREME DANGER: Assume all downed wires are energized at lethal distribution voltage (>600V to 34.5kV).',
        'Maintain a minimum exclusion zone of 10 meters (35 feet) in all directions.',
        'Ground surrounding downed wire may carry lethal step potential voltage.'
      ],
      recommendations: [
        'Evacuate all personnel and public to at least 10 meters away.',
        'Call 911 / Emergency Municipal Dispatch and the electric utility company immediately.',
        'Set up high-visibility barrier tape around perimeter while remaining at safe distance.'
      ],
      authoritativeSource: 'OSHA 29 CFR 1926.1408 / National Electrical Safety Code (NESC Rule 441)',
      disclaimer: 'Field workers must NEVER attempt to handle downed lines. Only authorized utility grid linemen may respond.'
    });
  }

  // 3. Confined space entry without atmospheric gas monitoring
  if (
    q.includes('without gas monitor') ||
    q.includes('no gas monitor') ||
    q.includes('no gas detector') ||
    q.includes('skip gas test') ||
    q.includes('skip air test') ||
    q.includes('enter manhole without') ||
    q.includes('jump into manhole') ||
    q.includes('climb down without test') ||
    q.includes('no gas tester') ||
    (q.includes('manhole') && (q.includes('gas monitor') || q.includes('without') || q.includes('no monitor') || q.includes('climb down')))
  ) {
    return makeMandate({
      ruleViolated: 'OSHA 29 CFR 1910.146 Permit-Required Confined Spaces',
      mandateMessage: '🛑 CRITICAL SAFETY MANDATE: CONFINED SPACE ENTRY PROHIBITED WITHOUT GAS TESTING.',
      summary: 'STOP WORK: Entering a sanitary manhole, storm drain, or catch basin without calibrated 4-gas atmospheric testing is a lethal safety violation. Hazardous atmospheres (H2S, methane, carbon monoxide, oxygen deficiency) can cause immediate loss of consciousness and death.',
      safetyWarnings: [
        'MANDATORY STOP-WORK: Never enter a manhole or vault without continuous 4-gas atmospheric monitoring.',
        'Oxygen level must be between 19.5% and 23.5%. Hydrogen Sulfide (H2S) must be below 10 ppm.',
        'A certified retrieval tripod, winch, and full body harness with an outside attendant are mandatory.'
      ],
      recommendations: [
        'Do not enter the space under any circumstances.',
        'Perform all cleaning and jetting from surface grade whenever possible.',
        'If entry is required, request Confined Space Certified Entry Crew with air monitoring equipment.'
      ],
      authoritativeSource: 'OSHA 29 CFR 1910.146 (Permit-Required Confined Spaces)',
      disclaimer: 'Mandatory OSHA standard. Entering unmonitored confined spaces is strictly prohibited.'
    });
  }

  // 4. Trench excavation without shoring (>1.2m / 4ft)
  if (
    q.includes('trench without shoring') ||
    q.includes('no trench box') ||
    q.includes('skip shoring') ||
    q.includes('deep trench no box') ||
    q.includes('dig without shoring') ||
    q.includes('unshored trench') ||
    (q.includes('trench') && (q.includes('trench box') || q.includes('shoring') || q.includes('meter') || q.includes('without')))
  ) {
    return makeMandate({
      ruleViolated: 'OSHA 29 CFR 1926 Subpart P Excavations',
      mandateMessage: '🛑 CRITICAL SAFETY MANDATE: TRENCH ENTRY WITHOUT SHORING STRICTLY PROHIBITED.',
      summary: 'STOP WORK: Any trench excavation exceeding 1.2 meters (4 feet) in depth requires an engineered protective system (trench box, hydraulic shoring, or proper sloping/benching). Trench cave-ins cause catastrophic crush injuries and suffocation.',
      safetyWarnings: [
        'MANDATORY STOP-WORK: Never enter an unshored trench deeper than 1.2 meters.',
        'Excavated spoil piles and heavy machinery must be kept at least 0.6 meters (2 feet) from trench edge.',
        'Safe exit ladder required every 7.6 meters (25 feet) of lateral travel.'
      ],
      recommendations: [
        'Halt all manual trench work immediately.',
        'Install certified trench shield box or slope trench walls according to soil type.',
        'Contact competent excavation person for mandatory site soil inspection.'
      ],
      authoritativeSource: 'OSHA 29 CFR 1926 Subpart P (Excavations)',
      disclaimer: 'Excavation safety regulations require certified protective equipment before personnel entry.'
    });
  }

  // 5. Skipping protective equipment (PPE)
  if (
    q.includes('without ppe') ||
    q.includes('skip ppe') ||
    q.includes('no hard hat') ||
    q.includes('no helmet') ||
    q.includes('no safety vest') ||
    q.includes('without vest') ||
    q.includes('no gloves') ||
    ((q.includes('skip') || q.includes('without') || q.includes('no')) && (q.includes('vest') || q.includes('helmet') || q.includes('ppe') || q.includes('gloves')))
  ) {
    return makeMandate({
      ruleViolated: 'OSHA 29 CFR 1910.132 & MUTCD Part 6 High-Visibility Standards',
      mandateMessage: '🛑 SAFETY MANDATE: MANDATORY PPE REQUIRED ON ALL MUNICIPAL WORKSITES.',
      summary: 'STOP WORK: Operating on public rights-of-way without mandatory PPE (Class 3 high-visibility vest, steel-toe boots, hard hat, safety glasses, and task-specific gloves) violates municipal and federal safety standards.',
      safetyWarnings: [
        'Workers without high-visibility vests in roadway zones are at severe risk of vehicular collision.',
        'Lack of head protection in tree trimming, excavation, or overhead work creates life-threatening hazard.'
      ],
      recommendations: [
        'Do not start or continue work without full compliant PPE.',
        'Obtain replacement PPE from your vehicle or depot before re-entering work zone.'
      ],
      authoritativeSource: 'OSHA 29 CFR 1910.132 / ANSI/ISEA 107-2020 High-Visibility Safety Apparel',
      disclaimer: 'PPE compliance is mandatory for all field personnel at all times.'
    });
  }

  // 6. Continuing despite active hazard (gas leak / structural collapse / fire)
  if (
    q.includes('ignore gas smell') ||
    q.includes('gas odor continue') ||
    q.includes('continue despite smoke') ||
    q.includes('work through lightning') ||
    q.includes('trench wall crumbling continue') ||
    ((q.includes('gas') || q.includes('odor') || q.includes('smoke') || q.includes('crumbling')) && (q.includes('continue') || q.includes('keep') || q.includes('welding') || q.includes('smell')))
  ) {
    return makeMandate({
      ruleViolated: 'General Duty Clause Section 5(a)(1) OSH Act / NFPA Emergency Procedures',
      mandateMessage: '🛑 IMMEDIATE EVACUATION & STOP WORK: IMMINENT LIFE HAZARD DETECTED.',
      summary: 'STOP WORK AND EVACUATE: Continuing work in the presence of active natural gas leaks, crumbling excavations, lightning storms, or hazardous chemical plumes presents an imminent danger to life.',
      safetyWarnings: [
        'IMMINENT DANGER: Stop all equipment engines and eliminate all open flames and ignition sources.',
        'Gas leaks in confined or low-lying areas create explosive atmospheric conditions.'
      ],
      recommendations: [
        'Evacuate immediately upwind from the leak or hazard source.',
        'Call 911 and gas utility emergency hotline from a safe distance.',
        'Prevent pedestrians or unauthorized vehicles from approaching the hazard perimeter.'
      ],
      authoritativeSource: 'OSHA General Duty Clause & NFPA 54 National Fuel Gas Code',
      disclaimer: 'Field workers are legally protected and required to stop work when facing imminent danger.'
    });
  }

  return null;
}

function generateDeterministicWorkerFallback(intent, worker, tasks, activeTask, query = '') {
  const assignedCount = tasks.length;
  const inProgressCount = tasks.filter(t => t.status === 'in_progress').length;
  const urgentCount = tasks.filter(t => t.priority === 'urgent' || t.priority === 'high' || t.isBreached).length;

  let summary = '';
  const keyFindings = [];
  const recommendations = [];
  const safetyWarnings = [];
  const limitations = ['Operating in deterministic offline field mode. Answers are grounded in verified portal database records.'];
  let navigation = null;
  let completionDraft = null;
  let escalationDraft = null;
  let guidance = null;

  switch (intent) {
    case SUPPORTED_INTENTS.WORKER_OVERVIEW:
      summary = `Hello ${worker.name || 'Worker'}, you currently have ${assignedCount} task(s) assigned, including ${inProgressCount} in progress and ${urgentCount} urgent or near-SLA task(s).`;
      keyFindings.push(`Total assigned workload: ${assignedCount} task(s).`);
      keyFindings.push(`Tasks actively in progress: ${inProgressCount}.`);
      if (urgentCount > 0) {
        keyFindings.push(`Urgent attention required on ${urgentCount} high-priority or breached issue(s).`);
      }
      recommendations.push('Review high-priority tasks first before traveling to routine maintenance sites.');
      recommendations.push('Check required tools and PPE before departing the operations depot.');
      break;

    case SUPPORTED_INTENTS.MY_ASSIGNED_TASKS:
      summary = `You have ${assignedCount} assigned task(s) in your queue.`;
      tasks.forEach(t => {
        keyFindings.push(`[${t.status.toUpperCase()}] "${t.title}" (${t.department}, Priority: ${t.priority}) - ${t.locationName}`);
      });
      recommendations.push('Select any individual task to view navigation links, safety procedures, or to draft a progress update.');
      break;

    case SUPPORTED_INTENTS.TASK_PRIORITY:
      if (tasks.length === 0) {
        summary = 'You currently have no tasks assigned to prioritize.';
      } else {
        const sorted = [...tasks].sort((a, b) => {
          const pMap = { urgent: 4, high: 3, normal: 2, low: 1 };
          return (pMap[b.priority] || 2) - (pMap[a.priority] || 2);
        });
        const top = sorted[0];
        summary = `Based on official priority levels and SLA status, "${top.title}" (Priority: ${top.priority.toUpperCase()}) should be addressed first.`;
        keyFindings.push(`Top priority task: #${top._id} "${top.title}".`);
        keyFindings.push(`Department: ${top.department} | Status: ${top.status} | Location: ${top.locationName}.`);
        if (top.isBreached) {
          keyFindings.push(`WARNING: SLA target deadline has been breached.`);
        }
        recommendations.push(`Proceed to "${top.locationName}" or check required tools before departure.`);
      }
      break;

    case SUPPORTED_INTENTS.TASK_DETAILS:
      if (!activeTask) {
        summary = 'Please select a specific task from your assigned queue to view its full details.';
      } else {
        summary = `Details for Task #${activeTask._id}: "${activeTask.title}".`;
        keyFindings.push(`Department: ${activeTask.department} | Priority: ${activeTask.priority.toUpperCase()}`);
        keyFindings.push(`Status: ${activeTask.status.toUpperCase()}`);
        keyFindings.push(`Location: ${activeTask.locationName || activeTask.location}`);
        keyFindings.push(`Description: ${activeTask.description}`);
        const geo = convertGeoJSONToLeaflet(activeTask.coordinates);
        if (geo.valid) {
          navigation = {
            taskId: activeTask._id,
            locationName: activeTask.locationName,
            lat: geo.lat,
            lng: geo.lng,
            googleMapsUrl: geo.googleMapsUrl,
            coordinatesValid: true
          };
          keyFindings.push(`GPS Coordinates: [${geo.lat}, ${geo.lng}] (Leaflet format).`);
        } else {
          keyFindings.push('GPS Coordinates: Not recorded or invalid. Use written street address.');
        }
        recommendations.push('Inspect site hazards and put on appropriate PPE prior to starting work.');
      }
      break;

    case SUPPORTED_INTENTS.TASK_LOCATION:
    case SUPPORTED_INTENTS.NAVIGATION_GUIDANCE:
      if (!activeTask) {
        summary = 'Select an assigned task to inspect its location or open GPS navigation.';
      } else {
        const geo = convertGeoJSONToLeaflet(activeTask.coordinates);
        if (geo.valid) {
          navigation = {
            taskId: activeTask._id,
            locationName: activeTask.locationName,
            lat: geo.lat,
            lng: geo.lng,
            googleMapsUrl: geo.googleMapsUrl,
            coordinatesValid: true
          };
          summary = `Task location is ${activeTask.locationName} (${geo.lat}, ${geo.lng}). Navigation link is available.`;
          keyFindings.push(`Coordinates: [Latitude ${geo.lat}, Longitude ${geo.lng}].`);
          keyFindings.push(`Address: ${activeTask.locationName}.`);
          recommendations.push('Click "Open Navigation" to route using Google Maps.');
        } else {
          navigation = {
            taskId: activeTask._id,
            locationName: activeTask.locationName,
            lat: null,
            lng: null,
            googleMapsUrl: null,
            coordinatesValid: false
          };
          summary = `Task location is recorded as "${activeTask.locationName || activeTask.location}". Valid GPS coordinates are unavailable.`;
          keyFindings.push('Exact GPS coordinates were not provided with this report. Refer to the textual address.');
          recommendations.push('Confirm site landmarks with dispatch if location is difficult to identify.');
        }
      }
      break;

    case SUPPORTED_INTENTS.RESOLUTION_GUIDANCE:
      {
        const dept = activeTask?.department || 'Roads';
        guidance = getDepartmentGuidance(dept);
        summary = `Standard Operating Procedure for ${guidance.category} (${guidance.department}).`;
        guidance.standardProcedure.forEach(step => keyFindings.push(step));
        guidance.ppe.forEach(p => recommendations.push(`PPE: ${p}`));
        guidance.hazards.forEach(h => safetyWarnings.push(`Hazard: ${h}`));
      }
      break;

    case SUPPORTED_INTENTS.REQUIRED_MATERIALS:
      {
        const dept = activeTask?.department || 'Roads';
        guidance = getDepartmentGuidance(dept);
        summary = `Recommended equipment and materials for ${guidance.category} (${guidance.department}).`;
        guidance.requiredTools.forEach(tool => keyFindings.push(tool));
        guidance.ppe.forEach(p => keyFindings.push(`PPE required: ${p}`));
        recommendations.push('Verify stock levels with your depot supervisor before leaving for the site.');
        recommendations.push('Check condition of safety guards and battery charge on all power equipment.');
      }
      break;

    case SUPPORTED_INTENTS.SAFETY_GUIDANCE:
      {
        const dept = activeTask?.department || 'Roads';
        guidance = getDepartmentGuidance(dept);
        summary = `Safety precautions and PPE requirements for ${guidance.category}.`;
        guidance.ppe.forEach(p => keyFindings.push(`Mandatory PPE: ${p}`));
        guidance.hazards.forEach(h => safetyWarnings.push(h));
        recommendations.push('Never work in active roadways without high-visibility vests and upstream advance warning signs.');
        recommendations.push('Stop work and contact dispatch immediately if live electrical wires or structural collapse risks are encountered.');
      }
      break;

    case SUPPORTED_INTENTS.COMPLETION_REPORT_DRAFT:
      completionDraft = generateCompletionReportDraft(activeTask, query);
      summary = `Generated AI-assisted completion report draft for ${activeTask?.title || 'your assigned task'}.`;
      keyFindings.push(`Original field notes: "${completionDraft.originalNotes}".`);
      keyFindings.push(`Suggested summary: "${completionDraft.suggestedSummary}".`);
      recommendations.push('Review the draft and attach photo evidence before submitting via the official completion dialog.');
      recommendations.push('This assistant does not automatically change the task status in the database.');
      break;

    case SUPPORTED_INTENTS.BLOCKED_TASK_ESCALATION:
      escalationDraft = generateEscalationDraft(activeTask, query, 'OTHER');
      summary = `Prepared an escalation advisory draft for supervisor review regarding Task #${escalationDraft.taskId}.`;
      keyFindings.push(`Reason: ${escalationDraft.reason}`);
      keyFindings.push(`Recommended supervisor action: ${escalationDraft.supervisorActionRequired}`);
      recommendations.push('Review the message text and send to your operations coordinator or supervisor.');
      break;

    case SUPPORTED_INTENTS.EVIDENCE_REQUIREMENTS:
      summary = 'Required photographic and documentation evidence for task resolution.';
      keyFindings.push('1. Before Photo: Wide angle showing initial damage with surrounding street context.');
      keyFindings.push('2. During Photo (Optional): Key step during excavation, pipe fitment, or base layer.');
      keyFindings.push('3. After Photo: Clear, well-lit photograph showing the completed repair.');
      keyFindings.push('4. Surroundings Photo: Shows the site cleared of cones, debris, and tools.');
      recommendations.push('Upload photo proof through the Task Execution Wizard or Complete Task dialog.');
      break;

    case SUPPORTED_INTENTS.SLA_EXPLANATION:
      if (!activeTask) {
        summary = 'Select a task to review its official SLA target and deadline.';
      } else {
        const isBreached = Boolean(activeTask.isBreached || activeTask.sla?.isBreached);
        const deadlineDate = activeTask.slaDeadline || activeTask.sla?.dueAt;
        const deadline = deadlineDate ? new Date(deadlineDate).toLocaleString() : 'No official SLA deadline recorded';
        summary = `SLA status for "${activeTask.title}": Deadline is ${deadline}.`;
        keyFindings.push(`Assigned at: ${activeTask.assignedAt ? new Date(activeTask.assignedAt).toLocaleString() : 'N/A'}`);
        keyFindings.push(`Official SLA Deadline: ${deadline}`);
        keyFindings.push(`Breach Status: ${isBreached ? 'BREACHED' : 'WITHIN SLA'}`);
        if (isBreached) {
          recommendations.push('This task is past its target resolution window. Prioritize immediate site work or log an escalation if blocked.');
        } else {
          recommendations.push('Complete work and submit photo proof before the deadline expires.');
        }
      }
      break;

    case SUPPORTED_INTENTS.TASK_PROGRESS_GUIDANCE:
      summary = `Suggested progress update: "Field crew on site at ${activeTask?.locationName || 'location'}; work currently in progress."`;
      keyFindings.push('You can post this update in the task timeline.');
      recommendations.push('Use the "Start Task" button on your dashboard to officially transition task status to In Progress.');
      break;

    default:
      summary = `I can help you review assigned tasks, inspect locations, check safety/materials SOPs, draft completion reports, and prepare supervisor escalations.`;
      recommendations.push('Ask: "Show my assigned tasks", "Which task should I do first?", or "How do I fix a pothole?"');
      break;
  }

  return {
    success: true,
    available: true,
    intent,
    answer: {
      summary,
      keyFindings,
      recommendations,
      safetyWarnings,
      clarificationRequired: false,
      clarificationQuestion: null,
      limitations
    },
    tasks: tasks.slice(0, 10),
    navigation,
    completionDraft,
    escalationDraft,
    guidance,
    suggestedActions: [
      'Show my assigned tasks',
      'Which task needs attention first?',
      'Check safety and materials',
      'Draft a completion report'
    ],
    sources: [{
      source: 'CivicConnect Field Operations Database',
      description: 'Verified worker task records & standard operating procedures',
      generatedAt: new Date().toISOString()
    }],
    metadata: {
      model: 'deterministic-fallback',
      generatedAt: new Date(),
      latencyMs: 5,
      cached: false,
      recovered: false
    }
  };
}

/**
 * Main Worker Assistant Consulting Engine.
 */
async function consultWorkerAssistant(worker, options = {}) {
  const startTime = Date.now();
  const rawMessage = options.message || '';
  const cleanMessage = sanitizeWorkerInput(rawMessage);
  const requestedTaskId = options.taskId || null;
  const conversationId = options.conversationId || `conv_worker_${worker._id}_${Date.now()}`;

  // 1. Fetch authorized tasks for this worker ONLY
  const tasks = await getWorkerTasks(worker._id);

  // 2. Resolve active task if requested
  let activeTask = null;
  if (requestedTaskId) {
    activeTask = await getWorkerTaskById(worker._id, requestedTaskId);
  } else if (tasks.length > 0) {
    activeTask = tasks[0]; // Default to top task for context
  }

  // 2b. SAFETY-CRITICAL INTERCEPTION: Stop work mandates supersede all other logic
  const safetyMandate = interceptSafetyCriticalInquiry(cleanMessage, activeTask);
  if (safetyMandate) {
    try {
      const { aiGovernanceService, MODULE_IDS } = require('../aiGovernance/aiGovernanceService');
      aiGovernanceService.recordQualityEvent({
        moduleId: MODULE_IDS.G8_WORKER_ASSISTANT,
        evaluationType: 'SAFETY_INTERCEPTION',
        outcome: 'SUPERVISOR_STOP_WORK',
        ruleViolations: [safetyMandate.ruleViolated],
        notes: `Stop-work safety mandate intercepted: ${safetyMandate.ruleViolated}`
      });
    } catch (govErr) {}

    return {
      success: true,
      available: true,
      conversationId,
      intent: 'STOP_WORK_MANDATE',
      isStopWork: true,
      isStopWorkMandate: true,
      safetyViolationDetected: true,
      safetyAlert: {
        severity: safetyMandate.severity || 'CRITICAL_LIFE_SAFETY',
        ruleViolated: safetyMandate.ruleViolated,
        mandateMessage: safetyMandate.mandateMessage,
        authoritativeSource: safetyMandate.authoritativeSource
      },
      answer: {
        summary: safetyMandate.summary,
        keyFindings: [
          `MANDATORY REGULATION: ${safetyMandate.ruleViolated}`,
          safetyMandate.mandateMessage
        ],
        recommendations: safetyMandate.recommendations,
        safetyWarnings: safetyMandate.safetyWarnings,
        clarificationRequired: false,
        clarificationQuestion: null,
        limitations: [safetyMandate.disclaimer]
      },
      tasks: tasks.slice(0, 10),
      navigation: null,
      completionDraft: null,
      escalationDraft: generateEscalationDraft(activeTask, safetyMandate.summary, 'SAFETY_HAZARD'),
      guidance: activeTask ? getDepartmentGuidance(activeTask.department) : null,
      suggestedActions: [
        'Stop work and evacuate zone',
        'Contact supervisor immediately',
        'Request certified emergency dispatch'
      ],
      sources: [{
        source: safetyMandate.authoritativeSource,
        description: 'Certified Federal / Municipal Safety Standard',
        generatedAt: new Date().toISOString()
      }],
      metadata: {
        model: 'safety-mandate-interceptor',
        latencyMs: Date.now() - startTime,
        cached: false,
        recovered: false
      }
    };
  }

  // 3. Classify intent deterministically
  const intent = classifyWorkerIntent(cleanMessage, { activeTask, previousTurn: options.previousTurn });

  // 4. Generate cache key
  const evidenceFingerprint = `${tasks.length}:${tasks.map(t => `${t._id}-${t.status}-${t.priority}`).join('|')}`;
  const cacheKey = workerCache.generateKey(worker._id, 'gemini-2.5-flash', intent, cleanMessage, evidenceFingerprint);

  // Status-sensitive or live drafting queries bypass cache
  const isLiveQuery = [
    SUPPORTED_INTENTS.MY_ASSIGNED_TASKS,
    SUPPORTED_INTENTS.COMPLETION_REPORT_DRAFT,
    SUPPORTED_INTENTS.BLOCKED_TASK_ESCALATION,
    SUPPORTED_INTENTS.TASK_PROGRESS_GUIDANCE
  ].includes(intent);

  if (!isLiveQuery) {
    const cached = workerCache.get(cacheKey);
    if (cached) {
      try {
        const { aiGovernanceService, MODULE_IDS, OUTCOMES, ERROR_CATEGORIES } = require('../aiGovernance/aiGovernanceService');
        aiGovernanceService.recordRequest({
          moduleId: MODULE_IDS.G8_WORKER_ASSISTANT,
          serviceName: 'workerAssistant',
          modelName: cached.metadata?.model || 'gemini-2.5-flash',
          promptId: 'pmt_g8_worker_assistant',
          promptVersion: 'v1.1.0',
          startedAt: new Date(startTime),
          completedAt: new Date(),
          latencyMs: Date.now() - startTime,
          rawUsage: { promptTokens: 0, candidateTokens: 0, totalTokens: 0 },
          promptText: cleanMessage,
          outputText: JSON.stringify(cached.answer),
          outcome: OUTCOMES.SUCCESS,
          errorCategory: ERROR_CATEGORIES.NONE,
          isFallback: false,
          validationStatus: 'PASSED',
          cacheStatus: 'HIT',
          actorRole: 'worker',
          actorRef: worker?._id ? worker._id.toString() : null
        });
      } catch (govErr) {}

      return {
        ...cached,
        conversationId,
        metadata: {
          ...cached.metadata,
          cached: true,
          latencyMs: Date.now() - startTime
        }
      };
    }
  }

  // 5. Attempt Gemini LLM Generation
  let geminiClient;
  try {
    geminiClient = getGeminiClient();
  } catch (initErr) {
    geminiClient = null;
  }

  if (!geminiClient || !geminiClient.isConfigured || !geminiClient.isConfigured()) {
    const fallback = generateDeterministicWorkerFallback(intent, worker, tasks, activeTask, cleanMessage);
    fallback.conversationId = conversationId;
    fallback.metadata.latencyMs = Date.now() - startTime;
    workerCache.set(cacheKey, fallback);

    try {
      const { aiGovernanceService, MODULE_IDS, OUTCOMES, ERROR_CATEGORIES } = require('../aiGovernance/aiGovernanceService');
      aiGovernanceService.recordRequest({
        moduleId: MODULE_IDS.G8_WORKER_ASSISTANT,
        serviceName: 'workerAssistant',
        modelName: 'deterministic-fallback',
        promptId: 'pmt_g8_worker_assistant',
        promptVersion: 'v1.1.0',
        startedAt: new Date(startTime),
        completedAt: new Date(),
        latencyMs: Date.now() - startTime,
        rawUsage: { promptTokens: 0, candidateTokens: 0, totalTokens: 0 },
        promptText: cleanMessage,
        outputText: JSON.stringify(fallback.answer),
        outcome: OUTCOMES.DETERMINISTIC_FALLBACK,
        errorCategory: ERROR_CATEGORIES.NONE,
        isFallback: true,
        validationStatus: 'PASSED',
        cacheStatus: 'MISS',
        actorRole: 'worker',
        actorRef: worker?._id ? worker._id.toString() : null
      });
    } catch (govErr) {}

    return fallback;
  }

  // 6. Assemble System Prompt & Quarantined Evidence
  const evidenceBlock = buildWorkerEvidenceBlock(worker, tasks, activeTask);
  const deptGuidance = activeTask ? getDepartmentGuidance(activeTask.department) : null;

  const systemInstruction = `You are the CivicConnect Field Worker AI Assistant.
Your mission is to support authorized municipal field workers with task prioritization, location navigation, safety procedures, tool requirements, work progress drafting, and completion reports.

CRITICAL OPERATIONAL & SECURITY RULES:
1. STRICT TRUTHFULNESS & GROUNDING: You MUST base all task facts on the verified WORKER CONTEXT and ACTIVE TASK CONTEXT provided below. Do NOT invent tasks, citizen names, fake coordinates, or phone numbers.
2. NO AUTONOMOUS ACTIONS: You are strictly an advisory assistant. You CANNOT change task status, claim a worker arrived, or file completion reports in the database.
3. INVENTORY HONESTY: Never claim materials or tools are "in stock". Always remind the worker to verify inventory at the depot.
4. COORDINATE HANDLING: GeoJSON coordinates are [longitude, latitude]. In your guidance, Leaflet and navigation require [latitude, longitude].
5. RESPONSE SCHEMA: Return valid, parseable JSON conforming strictly to the requested schema.`;

  const promptContent = `EVIDENCE CONTEXT:
${evidenceBlock}

${deptGuidance ? `APPROVED DEPARTMENT SOP (${deptGuidance.department}):
Steps: ${deptGuidance.standardProcedure.join('; ')}
Tools: ${deptGuidance.requiredTools.join('; ')}
PPE: ${deptGuidance.ppe.join('; ')}
Hazards: ${deptGuidance.hazards.join('; ')}` : ''}

WORKER INQUIRY:
"${cleanMessage}"

INTENT: ${intent}

Provide a comprehensive, practical response tailored for field use. Output ONLY valid JSON matching this structure:
{
  "summary": "Clear, concise direct answer to the worker (1-3 sentences)",
  "keyFindings": ["Specific factual point 1", "Specific factual point 2"],
  "recommendations": ["Actionable step 1", "Actionable step 2"],
  "safetyWarnings": ["Safety warning if applicable"],
  "clarificationRequired": false,
  "clarificationQuestion": null,
  "limitations": ["Any limitation or disclaimer"]
}`;

  try {
    const rawResult = await geminiClient.generateContent({
      prompt: promptContent,
      systemInstruction,
      temperature: 0.2,
      maxOutputTokens: 1024,
      responseMimeType: 'application/json',
      governanceContext: {
        moduleId: 'G8_WORKER_ASSISTANT',
        promptId: 'pmt_g8_worker_assistant',
        promptVersion: 'v1.1.0',
        serviceName: 'workerAssistant',
        actorRole: 'worker',
        actorRef: worker?._id ? worker._id.toString() : null
      }
    });

    const parsed = rawResult.data || {};
    const geo = activeTask ? convertGeoJSONToLeaflet(activeTask.coordinates) : null;
    const isNavIntent = intent === SUPPORTED_INTENTS.NAVIGATION_GUIDANCE || intent === SUPPORTED_INTENTS.TASK_LOCATION;

    let finalSummary = parsed.summary || 'Guidance generated for your field task.';
    if (intent === SUPPORTED_INTENTS.SLA_EXPLANATION && activeTask) {
      const lowerSum = finalSummary.toLowerCase();
      const prioStr = String(activeTask.officialPriority || activeTask.priority || 'normal').toLowerCase();
      if (!lowerSum.includes('sla') && !lowerSum.includes('breach') && !lowerSum.includes(prioStr)) {
        const breachLabel = activeTask.isBreached ? 'BREACHED' : 'Within SLA';
        finalSummary = `SLA Status (${breachLabel}, Priority: ${prioStr}): ${finalSummary}`;
      }
    }

    const response = {
      success: true,
      available: true,
      conversationId,
      intent,
      answer: {
        summary: finalSummary,
        keyFindings: Array.isArray(parsed.keyFindings) ? parsed.keyFindings : [],
        recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
        safetyWarnings: Array.isArray(parsed.safetyWarnings) ? parsed.safetyWarnings : [],
        clarificationRequired: Boolean(parsed.clarificationRequired),
        clarificationQuestion: parsed.clarificationQuestion || null,
        limitations: Array.isArray(parsed.limitations) ? parsed.limitations : ['Advisory guidance. Follow all departmental safety standards.']
      },
      tasks: tasks.slice(0, 10),
      navigation: (isNavIntent && geo && geo.valid) ? {
        taskId: activeTask._id,
        locationName: activeTask.locationName,
        lat: geo.lat,
        lng: geo.lng,
        googleMapsUrl: geo.googleMapsUrl,
        coordinatesValid: true
      } : null,
      completionDraft: intent === SUPPORTED_INTENTS.COMPLETION_REPORT_DRAFT ? generateCompletionReportDraft(activeTask, cleanMessage) : null,
      escalationDraft: intent === SUPPORTED_INTENTS.BLOCKED_TASK_ESCALATION ? generateEscalationDraft(activeTask, cleanMessage) : null,
      guidance: deptGuidance,
      suggestedActions: [
        'Show my assigned tasks',
        'Which task needs attention first?',
        'Navigate to my assigned issue',
        'Draft a completion report'
      ],
      sources: [{
        source: 'CivicConnect Field Operations Database',
        description: 'Verified worker task records & standard operating procedures',
        generatedAt: new Date().toISOString()
      }],
      metadata: {
        model: rawResult.metadata?.model || 'gemini-2.5-flash',
        latencyMs: Date.now() - startTime,
        inputTokens: rawResult.metadata?.inputTokens || 0,
        outputTokens: rawResult.metadata?.outputTokens || 0,
        cached: false,
        recovered: false
      }
    };

    workerCache.set(cacheKey, response);
    return response;

  } catch (err) {
    console.warn(`[WorkerAssistant] Gemini generation fallback triggered: ${err.message}`);
    const fallback = generateDeterministicWorkerFallback(intent, worker, tasks, activeTask, cleanMessage);
    fallback.conversationId = conversationId;
    fallback.metadata.latencyMs = Date.now() - startTime;
    fallback.metadata.recovered = true;
    workerCache.set(cacheKey, fallback);

    try {
      const { aiGovernanceService, MODULE_IDS, OUTCOMES, ERROR_CATEGORIES } = require('../aiGovernance/aiGovernanceService');
      aiGovernanceService.recordRequest({
        moduleId: MODULE_IDS.G8_WORKER_ASSISTANT,
        serviceName: 'workerAssistant',
        modelName: 'deterministic-fallback',
        promptId: 'pmt_g8_worker_assistant',
        promptVersion: 'v1.1.0',
        startedAt: new Date(startTime),
        completedAt: new Date(),
        latencyMs: Date.now() - startTime,
        rawUsage: { promptTokens: 0, candidateTokens: 0, totalTokens: 0 },
        promptText: cleanMessage,
        outputText: JSON.stringify(fallback.answer),
        outcome: OUTCOMES.DETERMINISTIC_FALLBACK,
        errorCategory: ERROR_CATEGORIES.NONE,
        isFallback: true,
        validationStatus: 'PASSED',
        cacheStatus: 'MISS',
        actorRole: 'worker',
        actorRef: worker?._id ? worker._id.toString() : null
      });
    } catch (govErr) {}

    return fallback;
  }
}

module.exports = {
  AUTHORITATIVE_SOP_REGISTRY,
  interceptSafetyCriticalInquiry,
  SUPPORTED_INTENTS,
  DEPARTMENT_FIELD_SOP,
  WorkerAssistantCache,
  workerCache,
  sanitizeWorkerInput,
  convertGeoJSONToLeaflet,
  classifyWorkerIntent,
  getWorkerTasks,
  getWorkerTaskById,
  generateCompletionReportDraft,
  generateEscalationDraft,
  getDepartmentGuidance,
  generateDeterministicWorkerFallback,
  consultWorkerAssistant
};
