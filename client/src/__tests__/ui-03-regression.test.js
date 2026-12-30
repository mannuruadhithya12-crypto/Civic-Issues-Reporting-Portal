import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import api from '../services/api';

// Mock Leaflet cleanly for JSDOM (plain functions survive CRA resetMocks: true)
jest.mock('leaflet', () => {
    function TileLayer() {}
    return {
        TileLayer,
        map: () => ({
            setView: () => {},
            fitBounds: () => {},
            eachLayer: () => {},
            removeLayer: () => {},
            invalidateSize: () => {},
            remove: () => {}
        }),
        tileLayer: () => ({ addTo: () => ({}) }),
        circleMarker: () => ({ addTo: () => ({ bindPopup: () => {}, bindTooltip: () => {}, on: () => {} }) }),
        latLngBounds: () => ({})
    };
});

jest.mock('leaflet/dist/leaflet.css', () => ({}));
jest.mock('../services/api');

import WorkerDashboard from '../pages/WorkerDashboard';
import WorkerProfile from '../pages/worker/WorkerProfile';
import SettingsAuditCenter from '../components/admin/SettingsAuditCenter';

describe('UI-03 & UI-2.0 Data Integrity Regressions', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('WorkerDashboard displays real worker identity, zeroed counts when empty, and no hardcoded fake % strings', async () => {
        api.get.mockResolvedValue({
            data: {
                stats: {
                    assignedTasks: 2,
                    totalTasks: 4,
                    inProgress: 1,
                    completed: 2,
                    urgentTasks: 1,
                    overdueCount: 0,
                    completionRate: 50
                },
                todayTasks: [
                    {
                        _id: 'issue000001',
                        title: 'Pothole repair on Outer Ring Road',
                        category: 'Roads',
                        department: 'Roads & Infrastructure',
                        priority: 'high',
                        status: 'assigned',
                        location: { address: 'Outer Ring Road, Bengaluru', coordinates: [77.6387, 12.9352] },
                        sla: { deadline: new Date(Date.now() + 86400000).toISOString(), isBreached: false }
                    }
                ],
                nearbyTasks: [],
                recentActivity: [],
                worker: { name: 'Rajesh Kumar', department: 'Roads & Infrastructure', dutyStatus: 'on_duty' }
            }
        });

        render(
            <AuthContext.Provider value={{ user: { _id: 'w1', name: 'Rajesh Kumar', role: 'worker', department: 'Roads & Infrastructure' } }}>
                <MemoryRouter>
                    <WorkerDashboard />
                </MemoryRouter>
            </AuthContext.Provider>
        );

        await waitFor(() => {
            expect(screen.getByText(/Welcome, Rajesh Kumar/i)).toBeInTheDocument();
        });

        expect(screen.getByText('50% overall completion')).toBeInTheDocument();
        expect(screen.queryByText(/42%/)).not.toBeInTheDocument();
        expect(screen.queryByText(/67%/)).not.toBeInTheDocument();
        // Ensure category badge does not default to Street Light
        expect(screen.queryByText('Street Light')).not.toBeInTheDocument();
        expect(screen.getByText('Roads')).toBeInTheDocument();
    });

    test('WorkerProfile renders accurate RK initials and omits fabricated 4.8 rating', async () => {
        api.get.mockResolvedValue({ data: [] });

        render(
            <AuthContext.Provider value={{
                user: { _id: 'w123456', name: 'Rajesh Kumar', email: 'worker@civic.gov', role: 'worker', department: 'Roads' },
                updateUser: jest.fn()
            }}>
                <MemoryRouter>
                    <WorkerProfile />
                </MemoryRouter>
            </AuthContext.Provider>
        );

        await waitFor(() => {
            expect(screen.getByText('RK')).toBeInTheDocument();
        });
        expect(screen.queryByText(/4\.8/)).not.toBeInTheDocument();
        expect(screen.queryByText(/#WK-4AD1/)).not.toBeInTheDocument();
    });

    test('SettingsAuditCenter respects RL governance floor of 50 transitions', async () => {
        api.get.mockImplementation((url) => {
            if (url === '/admin/settings') {
                return Promise.resolve({
                    data: {
                        slaHours: { urgent: 4, high: 12, medium: 24, low: 48 },
                        optimizationDefaults: { totalWorkers: 10, totalVehicles: 5, totalBudget: 5000, workingHours: 8 },
                        safetyThresholds: { minRequiredRLTransitions: 50, maxBudgetPerIntervention: 10000, minEvaluationDelayHours: 24 },
                        supportContact: {},
                        governancePolicy: { minRLTransitionsFloor: 50, rlGateLocked: true }
                    }
                });
            }
            if (url === '/admin/gemini/diagnostics') {
                return Promise.resolve({ data: { enabled: true, model: 'gemini-2.5-flash' } });
            }
            return Promise.resolve({ data: [] });
        });

        render(
            <MemoryRouter>
                <SettingsAuditCenter initialTab="rl" />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText(/Min Production RL Transitions \(Floor: 50\)/i)).toBeInTheDocument();
        });
    });
});
