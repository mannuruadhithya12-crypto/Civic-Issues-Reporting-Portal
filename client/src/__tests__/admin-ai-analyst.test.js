/**
 * client/src/__tests__/admin-ai-analyst.test.js
 * Unit and integration tests for Admin AI Analyst React component.
 */

import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import AdminAIAnalyst from '../components/admin/AdminAIAnalyst';
import api from '../services/api';

jest.mock('../services/api');

describe('AdminAIAnalyst Component', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('renders initial welcome screen with quick question cards', () => {
    render(<AdminAIAnalyst />);

    expect(screen.getByText('Admin AI Analyst')).toBeInTheDocument();
    expect(screen.getByText('● Operational')).toBeInTheDocument();
    expect(screen.getByText('Gemini 2.5 Flash')).toBeInTheDocument();
    expect(screen.getByText(/Welcome to CivicConnect Admin AI Analyst/i)).toBeInTheDocument();

    // Verify quick questions are displayed
    expect(screen.getByText('Overall Civic Situation')).toBeInTheDocument();
    expect(screen.getByText('Department Workload & Backlog')).toBeInTheDocument();
    expect(screen.getByText('Geographic Hotspots')).toBeInTheDocument();
    expect(screen.getByText('SLA Risk & Breaches')).toBeInTheDocument();
    expect(screen.getByText('Predictive Intelligence')).toBeInTheDocument();
    expect(screen.getByText('Top Administrative Priorities')).toBeInTheDocument();
  });

  test('submitting a quick question calls /admin/ai-analyst/chat and renders structured response', async () => {
    const mockApiResponse = {
      data: {
        success: true,
        conversationId: 'test-conv-123',
        intent: 'DEPARTMENT_WORKLOAD',
        answer: {
          summary: 'Roads department currently carries the highest unresolved backlog with 42 open issues.',
          keyFindings: [
            'Roads has 42 open issues (15 urgent priority).',
            'Water department has 12 issues nearing SLA breach.'
          ],
          supportingMetrics: [
            { label: 'Highest Backlog', value: 'Roads (42)', context: 'Unresolved work orders' },
            { label: 'Critical Tickets', value: '15', context: 'High severity potholes' }
          ],
          insights: [
            'Hypothesis: Recent monsoon rainfall caused elevated asphalt erosion.'
          ],
          recommendations: [
            'Recommendation: Deploy 2 additional repair crews to Roads sector 4.'
          ],
          limitations: [
            'Metrics reflect verified complaints submitted through platform channels.'
          ],
          followUpSuggestions: [
            'Which department has the highest SLA breach risk?',
            'What are the recommended interventions for Roads?'
          ]
        },
        sources: [
          { source: 'Department Workload Service', description: 'Active tickets per department' }
        ],
        followUpSuggestions: [
          'Which department has the highest SLA breach risk?'
        ],
        metadata: {
          model: 'gemini-2.5-flash',
          latencyMs: 380,
          cached: false
        }
      }
    };

    api.post.mockResolvedValueOnce(mockApiResponse);

    render(<AdminAIAnalyst />);

    // Click quick question
    const workloadBtn = screen.getByText('Department Workload & Backlog');
    fireEvent.click(workloadBtn);

    // Verify API called with appropriate payload
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/admin/ai-analyst/chat', expect.objectContaining({
        message: expect.stringContaining('highest unresolved workload'),
        conversationId: null,
        filters: expect.objectContaining({ period: '30d', department: 'all' })
      }));
    });

    // Verify structured answer rendered
    await waitFor(() => {
      expect(screen.getByText(/Roads department currently carries the highest unresolved backlog/i)).toBeInTheDocument();
      expect(screen.getByText('Roads has 42 open issues (15 urgent priority).')).toBeInTheDocument();
      expect(screen.getByText('Highest Backlog')).toBeInTheDocument();
      expect(screen.getByText('Roads (42)')).toBeInTheDocument();
      expect(screen.getByText(/Hypothesis: Recent monsoon rainfall caused elevated asphalt erosion/i)).toBeInTheDocument();
      expect(screen.getByText(/Deploy 2 additional repair crews to Roads sector 4/i)).toBeInTheDocument();
      expect(screen.getByText(/✓ Department Workload Service/i)).toBeInTheDocument();
      expect(screen.getByText('Which department has the highest SLA breach risk?')).toBeInTheDocument();
    });
  });

  test('clicking a follow-up suggestion triggers follow-up consultation', async () => {
    const mockFirstResponse = {
      data: {
        success: true,
        conversationId: 'test-conv-456',
        intent: 'HOTSPOT_ANALYSIS',
        answer: {
          summary: 'Two dominant geographic hotspots detected in Sector 7 and Metro Station.',
          keyFindings: ['Hotspot 1 has 18 waste accumulation reports.'],
          supportingMetrics: [{ label: 'Hotspots', value: '2', context: 'DBSCAN clusters' }],
          insights: ['Hypothesis: Waste pickup delays on Tuesdays.'],
          recommendations: ['Recommendation: Dispatch sanitation supervisor.'],
          limitations: ['Excludes unmapped reports.'],
          followUpSuggestions: ['What are the dominant complaint types in Sector 7?']
        },
        sources: [{ source: 'DBSCAN Geospatial Clustering' }]
      }
    };

    const mockFollowUpResponse = {
      data: {
        success: true,
        conversationId: 'test-conv-456',
        intent: 'HOTSPOT_ANALYSIS',
        answer: {
          summary: 'Sector 7 complaints consist of 85% uncollected garbage bins.',
          keyFindings: ['15 out of 18 complaints are Garbage Overflow.'],
          supportingMetrics: [{ label: 'Garbage Reports', value: '15', context: 'Sector 7' }],
          insights: ['Hypothesis: Commercial market trash overflow.'],
          recommendations: ['Recommendation: Increase bin capacity.'],
          limitations: [],
          followUpSuggestions: []
        },
        sources: [{ source: 'DBSCAN Geospatial Clustering' }]
      }
    };

    api.post
      .mockResolvedValueOnce(mockFirstResponse)
      .mockResolvedValueOnce(mockFollowUpResponse);

    render(<AdminAIAnalyst />);

    // Type and send custom inquiry
    const textarea = screen.getByPlaceholderText(/Ask anything about municipal issues/i);
    fireEvent.change(textarea, { target: { value: 'Show me the active hotspots' } });
    fireEvent.keyDown(textarea, { key: 'Enter', code: 'Enter' });

    // Wait for first response
    await waitFor(() => {
      expect(screen.getByText(/What are the dominant complaint types in Sector 7/i)).toBeInTheDocument();
    });

    // Click follow-up pill
    const followUpBtn = screen.getByText(/What are the dominant complaint types in Sector 7/i);
    fireEvent.click(followUpBtn);

    // Verify follow-up sent with preserved conversationId
    await waitFor(() => {
      expect(api.post).toHaveBeenLastCalledWith('/admin/ai-analyst/chat', expect.objectContaining({
        message: 'What are the dominant complaint types in Sector 7?',
        conversationId: 'test-conv-456'
      }));
      expect(screen.getByText(/Sector 7 complaints consist of 85% uncollected garbage bins/i)).toBeInTheDocument();
    });
  });

  test('displays error alert when backend request fails', async () => {
    api.post.mockRejectedValueOnce({
      response: {
        data: { message: 'Gemini rate limit or quota exceeded. Please try again shortly.' }
      }
    });

    render(<AdminAIAnalyst />);

    const textarea = screen.getByPlaceholderText(/Ask anything about municipal issues/i);
    fireEvent.change(textarea, { target: { value: 'Give me a summary' } });
    fireEvent.keyDown(textarea, { key: 'Enter', code: 'Enter' });

    await waitFor(() => {
      expect(screen.getByText(/Gemini rate limit or quota exceeded/i)).toBeInTheDocument();
    });
  });

  test('new consultation button resets conversation and returns to welcome screen', async () => {
    api.post.mockResolvedValueOnce({
      data: {
        success: true,
        conversationId: 'conv-to-reset',
        intent: 'GENERAL_OVERVIEW',
        answer: { summary: 'Overview complete', keyFindings: [], supportingMetrics: [], insights: [], recommendations: [], limitations: [], followUpSuggestions: [] }
      }
    });
    api.delete.mockResolvedValueOnce({ data: { success: true } });

    render(<AdminAIAnalyst />);

    const textarea = screen.getByPlaceholderText(/Ask anything about municipal issues/i);
    fireEvent.change(textarea, { target: { value: 'Status check' } });
    fireEvent.keyDown(textarea, { key: 'Enter', code: 'Enter' });

    await waitFor(() => {
      expect(screen.getByText('Overview complete')).toBeInTheDocument();
    });

    // Click New Consultation
    const resetBtn = screen.getByTitle('Start a new consultation');
    fireEvent.click(resetBtn);

    // Returns to welcome screen
    await waitFor(() => {
      expect(screen.getByText(/Welcome to CivicConnect Admin AI Analyst/i)).toBeInTheDocument();
      expect(screen.queryByText('Overview complete')).not.toBeInTheDocument();
    });
  });
});
