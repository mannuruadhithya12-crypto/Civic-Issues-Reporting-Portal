/**
 * client/src/__tests__/worker-ai-assistant.test.js
 * Unit and integration tests for Worker AI Assistant React component.
 */

import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { BrowserRouter } from 'react-router-dom';
import WorkerAIAssistant from '../components/worker/WorkerAIAssistant';
import { AuthContext } from '../context/AuthContext';
import api from '../services/api';

jest.mock('../services/api');

const mockWorker = {
  _id: 'worker-101',
  name: 'Sam Fieldwork',
  role: 'worker',
  department: 'Roads',
  dutyStatus: 'on_duty'
};

const renderWithContext = (ui, authValue = { user: mockWorker }) => {
  return render(
    <AuthContext.Provider value={authValue}>
      <BrowserRouter>{ui}</BrowserRouter>
    </AuthContext.Provider>
  );
};

describe('WorkerAIAssistant Component', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    api.get.mockImplementation((url) => {
      if (url === '/worker/ai-assistant/tasks') {
        return Promise.resolve({
          data: {
            success: true,
            tasks: [
              {
                _id: 'task-001',
                title: 'Pothole on 4th Main',
                department: 'Roads',
                priority: 'urgent',
                status: 'assigned',
                locationName: '4th Main Road, Ward 12'
              }
            ]
          }
        });
      }
      if (url === '/worker/ai-assistant/conversations') {
        return Promise.resolve({
          data: {
            success: true,
            conversations: []
          }
        });
      }
      return Promise.resolve({ data: {} });
    });
  });

  test('renders header, worker badge, disclaimer and quick prompt chips', async () => {
    renderWithContext(<WorkerAIAssistant />);

    expect(screen.getByText('Field Worker AI Assistant')).toBeInTheDocument();
    expect(screen.getByText('Sam Fieldwork')).toBeInTheDocument();
    expect(screen.getByText('Roads')).toBeInTheDocument();
    expect(screen.getByText('● Active Duty')).toBeInTheDocument();

    // Verify disclaimer
    expect(screen.getByText(/AI-assisted draft — review the suggested changes before applying/i)).toBeInTheDocument();

    // Verify prompt chips
    expect(screen.getByText('📋 My Assigned Tasks')).toBeInTheDocument();
    expect(screen.getByText('⚡ Which Task First?')).toBeInTheDocument();
    expect(screen.getByText('📍 Navigate to Site')).toBeInTheDocument();
    expect(screen.getByText('🧰 Tools & Materials')).toBeInTheDocument();
    expect(screen.getByText('⚠️ Safety Precautions')).toBeInTheDocument();
    expect(screen.getByText('✅ Draft Completion')).toBeInTheDocument();
  });

  test('loads and displays assigned tasks in sidebar queue', async () => {
    renderWithContext(<WorkerAIAssistant />);

    await waitFor(() => {
      expect(screen.getByText('Pothole on 4th Main')).toBeInTheDocument();
      expect(screen.getByText('4th Main Road, Ward 12')).toBeInTheDocument();
    });
  });

  test('clicking prompt chip sends chat request and renders assistant response with navigation card', async () => {
    api.post.mockResolvedValueOnce({
      data: {
        success: true,
        conversationId: 'conv-test-123',
        intent: 'NAVIGATION_GUIDANCE',
        answer: {
          summary: 'Task location is 4th Main Road, Ward 12. Navigation link is available.',
          keyFindings: ['Coordinates: [Latitude 12.9716, Longitude 77.5946]'],
          recommendations: ['Follow Google Maps directions to the site.'],
          safetyWarnings: []
        },
        navigation: {
          taskId: 'task-001',
          locationName: '4th Main Road, Ward 12',
          lat: 12.9716,
          lng: 77.5946,
          googleMapsUrl: 'https://www.google.com/maps/dir/?api=1&destination=12.9716,77.5946',
          coordinatesValid: true
        }
      }
    });

    renderWithContext(<WorkerAIAssistant />);

    // Wait for assigned tasks to load and select first task
    await waitFor(() => {
      expect(screen.getByText('Pothole on 4th Main')).toBeInTheDocument();
    });

    const navChip = screen.getByText('📍 Navigate to Site');
    fireEvent.click(navChip);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/worker/ai-assistant/chat', expect.objectContaining({
        message: 'Navigate to my assigned issue',
        taskId: 'task-001'
      }));
    });

    await waitFor(() => {
      expect(screen.getByText(/Task location is 4th Main Road/i)).toBeInTheDocument();
      expect(screen.getByText(/Coordinates: \[Latitude 12.9716, Longitude 77.5946\]/i)).toBeInTheDocument();
      expect(screen.getByText('Open Navigation')).toBeInTheDocument();
    });
  });

  test('renders completion draft card with original notes and copy button', async () => {
    api.post.mockResolvedValueOnce({
      data: {
        success: true,
        conversationId: 'conv-draft-456',
        intent: 'COMPLETION_REPORT_DRAFT',
        answer: {
          summary: 'Generated completion report draft.',
          keyFindings: ['Field repair complete.'],
          recommendations: ['Attach photos before submitting.']
        },
        completionDraft: {
          originalNotes: 'Pothole filled with cold asphalt mix, leveled flush',
          suggestedSummary: 'Field repair work executed for Pothole on 4th Main. Surface flush with surrounding grade.',
          workPerformed: ['Pothole filled with cold asphalt mix', 'Tamped down firmly'],
          evidenceChecklist: ['Clear photo of completed repair', 'Wide angle street context'],
          disclaimer: 'Advisory draft — review before submitting. Does not update issue status.'
        }
      }
    });

    renderWithContext(<WorkerAIAssistant />);

    const compChip = screen.getByText('✅ Draft Completion');
    fireEvent.click(compChip);

    await waitFor(() => {
      expect(screen.getByText(/Work Completion Report Draft/i)).toBeInTheDocument();
      expect(screen.getByText('Pothole filled with cold asphalt mix, leveled flush')).toBeInTheDocument();
      expect(screen.getByText(/Field repair work executed for Pothole on 4th Main/i)).toBeInTheDocument();
      expect(screen.getByText('Copy Summary')).toBeInTheDocument();
    });
  });

  test('renders supervisor escalation advisory card for blocked tasks', async () => {
    api.post.mockResolvedValueOnce({
      data: {
        success: true,
        conversationId: 'conv-esc-789',
        intent: 'BLOCKED_TASK_ESCALATION',
        answer: {
          summary: 'Prepared an escalation advisory draft.',
          keyFindings: ['Access blocked.'],
          recommendations: ['Contact coordinator.']
        },
        escalationDraft: {
          taskId: 'task-001',
          taskTitle: 'Pothole on 4th Main',
          category: 'SITE_INACCESSIBLE',
          urgency: 'HIGH',
          reason: 'Site access gate locked with heavy chain',
          suggestedMessage: 'ESCALATION ADVISORY for Task #task-001: Gate locked. Contact property management.'
        }
      }
    });

    renderWithContext(<WorkerAIAssistant />);

    const blockChip = screen.getByText('🚨 Report Blocked Task');
    fireEvent.click(blockChip);

    await waitFor(() => {
      expect(screen.getByText(/Supervisor Escalation Advisory/i)).toBeInTheDocument();
      expect(screen.getByText(/ESCALATION ADVISORY for Task #task-001/i)).toBeInTheDocument();
      expect(screen.getByText('Copy Escalation')).toBeInTheDocument();
    });
  });

  test('handles API failure gracefully with service notice', async () => {
    api.post.mockRejectedValueOnce({
      response: { data: { message: 'Worker assistant rate limit exceeded' } }
    });

    renderWithContext(<WorkerAIAssistant />);

    const input = screen.getByPlaceholderText(/Ask about tasks/i);
    fireEvent.change(input, { target: { value: 'What should I do?' } });
    fireEvent.submit(input.closest('form'));

    await waitFor(() => {
      expect(screen.getByText(/Service Notice: Worker assistant rate limit exceeded/i)).toBeInTheDocument();
    });
  });
});
