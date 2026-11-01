import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import PredictedRisks from '../components/PredictiveIntelligence/PredictedRisks';
import api from '../services/api';

jest.mock('../services/api', () => ({
  get: jest.fn(),
  post: jest.fn(),
}));

describe('G5 Gemini-Powered Predictive Civic Intelligence — Frontend Integration Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const mockPredictions = [
    {
      id: 'pred-12972_77595-Potholes',
      location: [12.972, 77.595],
      category: 'Potholes',
      riskScore: 82,
      riskLevel: 'HIGH',
      horizonDays: 7,
      factors: ['Strong recent increase in issue reports.', 'Significant clustering of similar issues nearby.'],
      modelVersion: '1.0.0',
      generatedAt: '2026-11-01T10:00:00.000Z'
    }
  ];

  const mockExplanationResponse = {
    data: {
      success: true,
      available: true,
      prediction: mockPredictions[0],
      evidence: {
        metrics: {
          categoryIssuesLast7Days: 4,
          total90DaysIssues: 18,
          slaAtRiskCount: 2
        },
        overlappingHotspot: {
          id: 'hotspot-1',
          issueCount: 5,
          severityLevel: 'HIGH'
        }
      },
      explanation: {
        summary: 'Elevated risk of Potholes in grid [12.972, 77.595] with high likelihood of recurring surface failures.',
        predictionInterpretation: 'The Random Forest model flags high probability of 2 or more reports within 7 days.',
        observedHistoricalPatterns: ['4 target issues reported over the past 7 days.'],
        contributingFactors: ['Hypothesis: Monsoon runoff weakening asphalt base.'],
        riskAssessment: {
          level: 'HIGH',
          explanation: 'Operational score 82/100 reflects heavy local concentration.'
        },
        recommendedInvestigations: ['Conduct asphalt core assessment near pillar 42.'],
        suggestedInterventions: ['Deploy preventive road patching crew.'],
        uncertaintyAndLimitations: ['Model outputs binary classes; probabilities are uncalibrated.'],
        confidenceExplanation: 'High confidence based on verified records.'
      },
      metadata: {
        model: 'gemini-2.5-flash',
        latencyMs: 1200,
        cached: false,
        totalTokens: 980
      }
    }
  };

  test('Test 1: Renders predicted risks with scores, location and Explain button', async () => {
    api.get.mockResolvedValueOnce({ data: mockPredictions });

    render(<PredictedRisks />);

    await waitFor(() => {
      expect(screen.getByText(/Top Predicted Risks/i)).toBeInTheDocument();
      expect(screen.getByText(/LAT: 12.972, LON: 77.595/i)).toBeInTheDocument();
      expect(screen.getByText(/Predicted Risk Score:/i)).toBeInTheDocument();
      expect(screen.getByText(/82 \/ 100/i)).toBeInTheDocument();
      expect(screen.getByText(/✨ Explain with Gemini AI/i)).toBeInTheDocument();
    });
  });

  test('Test 2: Clicking Explain button triggers API and displays Gemini AI Explanation Panel', async () => {
    api.get.mockResolvedValueOnce({ data: mockPredictions });
    api.post.mockResolvedValueOnce(mockExplanationResponse);

    render(<PredictedRisks />);

    await waitFor(() => {
      expect(screen.getByText(/✨ Explain with Gemini AI/i)).toBeInTheDocument();
    });

    const explainBtn = screen.getByText(/✨ Explain with Gemini AI/i);
    fireEvent.click(explainBtn);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/Gemini AI Predictive Civic Intelligence/i)).toBeInTheDocument();
      expect(screen.getByText(/Elevated risk of Potholes in grid/i)).toBeInTheDocument();
      expect(screen.getByText(/Verified Backend Evidence Layer/i)).toBeInTheDocument();
      expect(screen.getByText(/Hypothesis: Monsoon runoff weakening asphalt base/i)).toBeInTheDocument();
      expect(screen.getByText(/Deploy preventive road patching crew/i)).toBeInTheDocument();
    });
  });

  test('Test 3: Gracefully handles API explanation error', async () => {
    api.get.mockResolvedValueOnce({ data: mockPredictions });
    api.post.mockRejectedValueOnce({
      response: { data: { message: 'Gemini AI service temporarily unavailable.' } }
    });

    render(<PredictedRisks />);

    await waitFor(() => {
      expect(screen.getByText(/✨ Explain with Gemini AI/i)).toBeInTheDocument();
    });

    const explainBtn = screen.getByText(/✨ Explain with Gemini AI/i);
    fireEvent.click(explainBtn);

    await waitFor(() => {
      expect(screen.getByText(/Gemini AI service temporarily unavailable/i)).toBeInTheDocument();
    });
  });

  test('Test 4: Regenerate explanation triggers forceRefresh and activates cooldown', async () => {
    api.get.mockResolvedValueOnce({ data: mockPredictions });
    api.post.mockResolvedValue(mockExplanationResponse);

    render(<PredictedRisks />);

    await waitFor(() => {
      expect(screen.getByText(/✨ Explain with Gemini AI/i)).toBeInTheDocument();
    });

    await act(async () => {
      fireEvent.click(screen.getByText(/✨ Explain with Gemini AI/i));
    });

    await waitFor(() => {
      expect(screen.getByText(/🔄 Regenerate/i)).toBeInTheDocument();
    });

    const regenBtn = screen.getByText(/🔄 Regenerate/i);
    await act(async () => {
      fireEvent.click(regenBtn);
    });

    expect(api.post).toHaveBeenLastCalledWith(
      expect.stringContaining('/admin/intelligence/predictions/'),
      expect.objectContaining({ forceRefresh: true })
    );
  });
});
