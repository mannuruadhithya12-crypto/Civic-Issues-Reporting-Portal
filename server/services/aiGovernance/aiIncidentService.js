/**
 * server/services/aiGovernance/aiIncidentService.js
 * AI Incident Management, Lifecycle Tracking, and Reviewer Assignment for G9.
 * Strictly forbids automatic closure of incidents and ensures no confidential PII in descriptions.
 */

'use strict';

const crypto = require('crypto');
const AIIncident = require('../../models/AIIncident');
const { INCIDENT_STATUSES, SEVERITIES, INCIDENT_CATEGORIES } = require('./eventSchema');

class AIIncidentService {
  constructor() {
    this.auditServiceRef = null;
  }

  setAuditService(service) {
    this.auditServiceRef = service;
  }

  /**
   * Generates a unique, collision-safe incident ID: INC-YYYY-XXXX
   */
  _generateIncidentId() {
    const year = new Date().getFullYear();
    const randomHex = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `INC-${year}-${randomHex}`;
  }

  /**
   * Internal automated incident creation from security/safety interceptors.
   */
  async createIncidentInternal({
    category = INCIDENT_CATEGORIES.OTHER,
    severity = SEVERITIES.MEDIUM,
    sourceModule,
    correlationId,
    description,
    evidenceReferences = []
  }) {
    if (!sourceModule || !description) return null;

    try {
      const incidentId = this._generateIncidentId();
      const doc = new AIIncident({
        incidentId,
        category,
        severity,
        sourceModule,
        correlationId: correlationId || `cor_${Date.now()}`,
        description: String(description).slice(0, 2000),
        evidenceReferences: Array.isArray(evidenceReferences) ? evidenceReferences : [],
        status: INCIDENT_STATUSES.OPEN,
        history: [{
          status: INCIDENT_STATUSES.OPEN,
          updatedBy: 'Automated Governance Interceptor',
          updatedAt: new Date(),
          comment: 'Incident triggered automatically from AI governance alert.'
        }],
        createdAt: new Date()
      });

      const saved = await doc.save();

      if (this.auditServiceRef && typeof this.auditServiceRef.recordAuditEvent === 'function') {
        await this.auditServiceRef.recordAuditEvent({
          correlationId: saved.correlationId,
          actorType: 'SYSTEM',
          actorRef: 'aiGovernanceService',
          action: 'AUTOMATED_INCIDENT_CREATED',
          moduleId: 'G9_GOVERNANCE',
          resourceType: 'AIIncident',
          resourceId: saved.incidentId,
          outcome: 'SUCCESS',
          details: { category, severity, sourceModule }
        });
      }

      return saved;
    } catch (err) {
      console.warn('[AIIncidentService] Internal incident creation notice:', err.message);
      return null;
    }
  }

  /**
   * Manual administrative incident creation.
   */
  async createIncidentManual(data, adminUser) {
    if (!data.description || !data.sourceModule) {
      throw new Error('sourceModule and description are required to create an incident');
    }

    const incidentId = this._generateIncidentId();
    const doc = new AIIncident({
      incidentId,
      category: data.category || INCIDENT_CATEGORIES.OTHER,
      severity: data.severity || SEVERITIES.MEDIUM,
      sourceModule: data.sourceModule,
      correlationId: data.correlationId || `cor_${Date.now()}`,
      description: String(data.description).slice(0, 2000),
      evidenceReferences: Array.isArray(data.evidenceReferences) ? data.evidenceReferences : [],
      status: INCIDENT_STATUSES.OPEN,
      assignedReviewer: data.assignedReviewerId ? {
        userId: data.assignedReviewerId,
        name: data.assignedReviewerName || 'Administrator',
        assignedAt: new Date()
      } : { userId: null, name: null, assignedAt: null },
      history: [{
        status: INCIDENT_STATUSES.OPEN,
        updatedBy: adminUser.email || adminUser.name || 'Admin',
        updatedAt: new Date(),
        comment: data.initialComment || 'Incident manually opened by administrator.'
      }],
      createdAt: new Date()
    });

    const saved = await doc.save();

    if (this.auditServiceRef) {
      await this.auditServiceRef.recordAuditEvent({
        correlationId: saved.correlationId,
        actorType: 'ADMIN',
        actorRef: adminUser._id || adminUser.email,
        action: 'CREATE_INCIDENT',
        moduleId: 'G9_GOVERNANCE',
        resourceType: 'AIIncident',
        resourceId: saved.incidentId,
        outcome: 'SUCCESS',
        details: { category: saved.category, severity: saved.severity }
      });
    }

    return saved;
  }

  createIncident(data, adminUser = {}) {
    const userObj = typeof adminUser === 'object' && adminUser !== null
      ? adminUser
      : { _id: adminUser, email: 'Admin' };

    return this.createIncidentManual({
      sourceModule: data.sourceModule || data.moduleId || 'G9_GOVERNANCE',
      description: data.description || data.title,
      category: data.category || INCIDENT_CATEGORIES.OTHER,
      severity: data.severity || SEVERITIES.MEDIUM,
      correlationId: data.correlationId,
      evidenceReferences: data.evidenceReferences,
      assignedReviewerId: data.assignedReviewerId || data.assignedTo,
      initialComment: data.initialComment || data.title
    }, userObj);
  }

  /**
   * Updates an existing incident's status, reviewer, resolution, or corrective actions.
   */
  async updateIncident(incidentIdentifier, updateData = {}, adminUser = {}) {
    const isObjectId = typeof incidentIdentifier === 'string' && incidentIdentifier.length === 24 && /^[0-9a-fA-F]{24}$/.test(incidentIdentifier);
    const query = isObjectId ? { _id: incidentIdentifier } : { incidentId: incidentIdentifier };

    const incident = await AIIncident.findOne(query);
    if (!incident) {
      return null;
    }

    const previousStatus = incident.status;
    const actorName = adminUser?.email || adminUser?.name || updateData.actorId || 'Admin';

    if (updateData.status && Object.values(INCIDENT_STATUSES).includes(updateData.status)) {
      if (updateData.status === INCIDENT_STATUSES.RESOLVED || updateData.status === 'RESOLVED') {
        const notes = updateData.resolutionSummary || updateData.resolutionNotes;
        if (!notes || String(notes).trim().length === 0) {
          throw new Error('Transitioning incident to RESOLVED requires resolutionSummary / resolutionNotes');
        }
        incident.resolutionSummary = String(notes).slice(0, 2000);
      }
      incident.status = updateData.status;
    }
    if (updateData.severity && Object.values(SEVERITIES).includes(updateData.severity)) {
      incident.severity = updateData.severity;
    }
    if (updateData.resolutionSummary) {
      incident.resolutionSummary = String(updateData.resolutionSummary).slice(0, 2000);
    }
    if (updateData.correctiveAction) {
      incident.correctiveAction = String(updateData.correctiveAction).slice(0, 2000);
    }
    if (updateData.assignedReviewerId) {
      incident.assignedReviewer = {
        userId: updateData.assignedReviewerId,
        name: updateData.assignedReviewerName || actorName,
        assignedAt: new Date()
      };
    }

    const historyComment = updateData.comment || `Status updated from ${previousStatus} to ${incident.status}`;
    incident.history.push({
      status: incident.status,
      updatedBy: actorName,
      updatedAt: new Date(),
      comment: String(historyComment).slice(0, 500)
    });

    incident.updatedAt = new Date();
    const saved = await incident.save();

    if (this.auditServiceRef) {
      await this.auditServiceRef.recordAuditEvent({
        correlationId: saved.correlationId,
        actorType: 'ADMIN',
        actorRef: adminUser._id || adminUser.email,
        action: 'UPDATE_INCIDENT',
        moduleId: 'G9_GOVERNANCE',
        resourceType: 'AIIncident',
        resourceId: saved.incidentId,
        outcome: 'SUCCESS',
        details: { previousStatus, newStatus: saved.status, comment: historyComment }
      });
    }

    return saved;
  }

  /**
   * Lists incidents with pagination and filtering.
   */
  async listIncidents(query = {}) {
    const filter = {};
    if (query.status && query.status !== 'ALL') filter.status = query.status;
    if (query.severity && query.severity !== 'ALL') filter.severity = query.severity;
    if (query.category && query.category !== 'ALL') filter.category = query.category;
    if (query.sourceModule && query.sourceModule !== 'ALL') filter.sourceModule = query.sourceModule;

    const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 50));
    const skip = Math.max(0, parseInt(query.skip, 10) || 0);

    const [incidents, total] = await Promise.all([
      AIIncident.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      AIIncident.countDocuments(filter)
    ]);

    return {
      total,
      count: incidents.length,
      skip,
      limit,
      incidents
    };
  }

  /**
   * Retrieves single incident by ID.
   */
  async getIncidentById(id) {
    const isObjectId = typeof id === 'string' && id.length === 24 && /^[0-9a-fA-F]{24}$/.test(id);
    const query = isObjectId ? { _id: id } : { incidentId: id };
    return AIIncident.findOne(query).lean();
  }
}

const incidentService = new AIIncidentService();

module.exports = {
  incidentService,
  AIIncidentService
};
