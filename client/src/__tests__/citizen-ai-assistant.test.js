/**
 * client/src/__tests__/citizen-ai-assistant.test.js
 * Unit and integration tests for Citizen AI Assistant React component.
 */

import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { BrowserRouter } from 'react-router-dom';
import CitizenAIAssistant from '../components/citizen/CitizenAIAssistant';
import api from '../services/api';

jest.mock('../services/api');

const renderWithRouter = (ui) => {
  return render(<BrowserRouter>{ui}</BrowserRouter>);
};

describe('CitizenAIAssistant Component', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('renders initial welcome screen with quick prompt cards', () => {
    renderWithRouter(<CitizenAIAssistant />);

    expect(screen.getByText('Citizen AI Assistant')).toBeInTheDocument();
    expect(screen.getByText(/Smart complaint drafting, tracking, municipal SLAs, and civic guidance/i)).toBeInTheDocument();
    expect(screen.getByText('How can I assist your civic reporting today?')).toBeInTheDocument();

    // Verify quick prompts
    expect(screen.getByText('Improve Complaint Draft')).toBeInTheDocument();
    expect(screen.getByText('Check My Reported Issues')).toBeInTheDocument();
    expect(screen.getByText('Turnaround Times & SLAs')).toBeInTheDocument();
    expect(screen.getByText('Evidence & Photo Tips')).toBeInTheDocument();
    expect(screen.getByText('Issue Status Stages')).toBeInTheDocument();
    expect(screen.getByText('Check for Duplicates')).toBeInTheDocument();
  });

  test('submitting a quick prompt calls /citizen/ai-assistant/chat and renders response with diff card', async () => {
    const mockApiResponse = {
      data: {
        success: true,
        conversationId: 'cit-conv-123',
        intent: 'IMPROVE_ISSUE_DESCRIPTION',
        answer: 'I have reviewed your draft and prepared clear, factual suggestions for the Roads department.',
        improvedReport: {
          originalTitle: 'pothole',
          improvedTitle: 'Roads: Deep pothole on Main St near 4th Ave',
          originalDescription: 'pothole gets worse after rain',
          improvedDescription: 'Summary: Deep pothole on Main St near 4th Ave.\n\nDetails: Becomes worse after rain.\n\nRequested Action: Department inspection and repair.',
          suggestedDepartment: 'Roads',
          suggestedCategory: 'Roads',
          factualDiffs: ['Preserved all original observations', 'Zero invented details'],
          clarityTips: ['Providing a wide photo helps crews locate the issue.']
        },
        issues: [],
        duplicates: [],
        suggestedActions: ['Apply improved description to your draft', 'Upload photographic evidence'],
        evidenceGuidance: ['Take a wide photo showing nearby street signs.'],
        followUpSuggestions: ['What department should I submit this to?']
      }
    };

    api.post.mockResolvedValueOnce(mockApiResponse);

    renderWithRouter(<CitizenAIAssistant />);

    // Click quick prompt
    const improveBtn = screen.getByText('Improve Complaint Draft');
    fireEvent.click(improveBtn);

    // Verify API called
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/citizen/ai-assistant/chat', expect.objectContaining({
        message: expect.stringContaining('Help me improve this complaint description')
      }));
    });

    // Verify response and diff card rendered
    await waitFor(() => {
      expect(screen.getByText(/I have reviewed your draft and prepared clear, factual suggestions/i)).toBeInTheDocument();
      expect(screen.getByText(/AI-assisted draft — review the suggested changes before applying/i)).toBeInTheDocument();
      expect(screen.getByText('Roads: Deep pothole on Main St near 4th Ave')).toBeInTheDocument();
      expect(screen.getByText(/Use in New Report/i)).toBeInTheDocument();
      expect(screen.getByText('What department should I submit this to?')).toBeInTheDocument();
    });
  });

  test('renders user issues status cards when returned by assistant', async () => {
    const mockApiResponse = {
      data: {
        success: true,
        conversationId: 'cit-conv-456',
        intent: 'MY_ISSUES',
        answer: 'You have submitted 1 recent issue.',
        issues: [
          {
            issueId: 'iss-999',
            title: 'Water pipe leak near park',
            department: 'Water',
            status: 'in_progress',
            locationName: 'Oak Street & 5th Ave',
            createdAt: new Date().toISOString()
          }
        ],
        duplicates: [],
        suggestedActions: ['View full details on My Issues page'],
        followUpSuggestions: ['How long will my open issues take to resolve?']
      }
    };

    api.post.mockResolvedValueOnce(mockApiResponse);

    renderWithRouter(<CitizenAIAssistant />);

    const checkIssuesBtn = screen.getByText('Check My Reported Issues');
    fireEvent.click(checkIssuesBtn);

    await waitFor(() => {
      expect(screen.getByText('You have submitted 1 recent issue.')).toBeInTheDocument();
      expect(screen.getByText('Your Recent Reports')).toBeInTheDocument();
      expect(screen.getByText('Water pipe leak near park')).toBeInTheDocument();
      expect(screen.getByText('in_progress')).toBeInTheDocument();
    });
  });

  test('switches to Smart Draft Improver tab and enhances report', async () => {
    const mockImproveResponse = {
      data: {
        success: true,
        originalTitle: 'dark street',
        improvedTitle: 'Streetlight failures: Dark street along Elm Ave',
        originalDescription: 'streetlight out for three days',
        improvedDescription: 'Summary: Streetlight out for three days along Elm Ave.\n\nRequested Action: Department inspection and repair.',
        suggestedCategory: 'Streetlight failures',
        suggestedDepartment: 'Streetlight failures',
        factualDiffs: ['Preserved timeline: 3 days', 'Structured into summary and requested action'],
        clarityTips: ['Note pole number if visible on the post.']
      }
    };

    api.post.mockResolvedValueOnce(mockImproveResponse);

    renderWithRouter(<CitizenAIAssistant />);

    // Switch to Improver tab
    const improverTabBtn = screen.getByText(/Smart Draft Improver/i);
    fireEvent.click(improverTabBtn);

    expect(screen.getByText('Smart Complaint Enhancement Tool')).toBeInTheDocument();

    // Fill form
    const titleInput = screen.getByPlaceholderText(/e.g. big hole in street/i);
    fireEvent.change(titleInput, { target: { value: 'dark street' } });

    const descInput = screen.getByPlaceholderText(/Water is leaking out of the pipe/i);
    fireEvent.change(descInput, { target: { value: 'streetlight out for three days' } });

    // Submit
    const enhanceBtn = screen.getByText(/Enhance Complaint Draft/i);
    fireEvent.click(enhanceBtn);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/citizen/ai-assistant/improve-report', {
        title: 'dark street',
        description: 'streetlight out for three days',
        category: 'Roads'
      });
    });

    await waitFor(() => {
      expect(screen.getByText('Streetlight failures: Dark street along Elm Ave')).toBeInTheDocument();
      expect(screen.getByText(/Use This in New Report/i)).toBeInTheDocument();
    });
  });

  test('clicking follow-up suggestion sends follow-up query', async () => {
    const firstResponse = {
      data: {
        success: true,
        conversationId: 'cit-conv-followup',
        intent: 'SLA_EXPLANATION',
        answer: 'Road repair turnaround is 3-5 business days.',
        followUpSuggestions: ['What if the pothole is urgent?'],
        suggestedActions: ['Check status']
      }
    };

    const secondResponse = {
      data: {
        success: true,
        conversationId: 'cit-conv-followup',
        intent: 'SLA_EXPLANATION',
        answer: 'Urgent road hazards have an expedited 24-48 hour turnaround.',
        followUpSuggestions: [],
        suggestedActions: []
      }
    };

    api.post.mockResolvedValueOnce(firstResponse).mockResolvedValueOnce(secondResponse);

    renderWithRouter(<CitizenAIAssistant />);

    // Click quick turnaround prompt
    fireEvent.click(screen.getByText('Turnaround Times & SLAs'));

    await waitFor(() => {
      expect(screen.getByText('Road repair turnaround is 3-5 business days.')).toBeInTheDocument();
      expect(screen.getByText('What if the pothole is urgent?')).toBeInTheDocument();
    });

    // Click follow-up chip
    fireEvent.click(screen.getByText('What if the pothole is urgent?'));

    await waitFor(() => {
      expect(screen.getByText('Urgent road hazards have an expedited 24-48 hour turnaround.')).toBeInTheDocument();
    });
  });

  test('handles API error with friendly feedback alert', async () => {
    api.post.mockRejectedValueOnce({
      response: { data: { message: 'Citizen assistant rate limit reached' } }
    });

    renderWithRouter(<CitizenAIAssistant />);

    fireEvent.click(screen.getByText('Check for Duplicates'));

    await waitFor(() => {
      expect(screen.getByText('Citizen assistant rate limit reached')).toBeInTheDocument();
    });
  });
});

