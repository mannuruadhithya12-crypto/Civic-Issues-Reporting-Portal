import React, { useContext } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, AuthContext } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import Home from "./pages/Home";
import PublicLandingPage from "./pages/PublicLandingPage";
import SubmitIssue from "./pages/SubmitIssue";
import IssuesList from "./pages/IssuesList";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Profile from "./pages/Profile";
import AdminDashboard from "./pages/AdminDashboard";
import WorkerDashboard from "./pages/WorkerDashboard";
import MyTasks from "./pages/worker/MyTasks";
import TaskDetails from "./pages/worker/TaskDetails";
import TaskExecutionWizard from "./pages/worker/TaskExecutionWizard";
import TaskHistory from "./pages/worker/TaskHistory";
import WorkerProfile from "./pages/worker/WorkerProfile";
import WorkerNotifications from "./pages/worker/WorkerNotifications";
import WorkerHelp from "./pages/worker/WorkerHelp";
import WorkerMap from "./pages/worker/WorkerMap";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import CivicMap from "./pages/CivicMap";
import Notifications from "./pages/Notifications";
import Settings from "./pages/Settings";
import HelpSupport from "./pages/HelpSupport";
import IssueDetails from "./pages/IssueDetails";
import CitizenAIAssistant from "./components/citizen/CitizenAIAssistant";
import WorkerAIAssistant from "./components/worker/WorkerAIAssistant";

import CitizenLayout from "./layouts/CitizenLayout";
import WorkerLayout from "./layouts/WorkerLayout";
import AdminLayout from "./layouts/AdminLayout";
import { DataModeProvider } from "./context/DataModeContext";
import { RealTimeProvider } from "./context/RealTimeContext";
import { DemoDataBanner } from "./components/common/DataModeControls";

const RootRoute = () => {
  const { user, loading } = useContext(AuthContext);
  if (loading) return <div style={{ padding: 32, textAlign: 'center', fontFamily: 'Inter, sans-serif' }}>Loading CivicConnect...</div>;
  if (!user) return <PublicLandingPage />;
  if (user.role === 'admin') return <Navigate to="/admin" replace />;
  if (user.role === 'worker') return <Navigate to="/worker" replace />;
  return <CitizenLayout><Home /></CitizenLayout>;
};

const PrivateRoute = ({ children }) => {
  const { user, loading } = useContext(AuthContext);
  if (loading) return <div style={{ padding: 32, textAlign: 'center', fontFamily: 'Inter, sans-serif' }}>Loading...</div>;
  return user ? children : <Navigate to="/login" />;
};

const RoleProtectedRoute = ({ children, allowedRoles }) => {
  const { user, loading } = useContext(AuthContext);
  if (loading) return <div style={{ padding: 32, textAlign: 'center', fontFamily: 'Inter, sans-serif' }}>Loading...</div>;
  if (!user) return <Navigate to="/login" />;
  if (!allowedRoles.includes(user.role)) return <Navigate to="/" />;
  return children;
};

function AppContent() {
  return (
    <>
      <DemoDataBanner />
      <Routes>
        {/* Public / Citizen Routes */}
        <Route path="/" element={<RootRoute />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/signup" element={<Navigate to="/register" replace />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password/:token" element={<ResetPassword />} />
        <Route
          path="/submit"
          element={
            <PrivateRoute>
              <CitizenLayout><SubmitIssue /></CitizenLayout>
            </PrivateRoute>
          }
        />
        <Route
          path="/report"
          element={
            <PrivateRoute>
              <CitizenLayout><SubmitIssue /></CitizenLayout>
            </PrivateRoute>
          }
        />
        <Route
          path="/issues"
          element={
            <CitizenLayout><IssuesList /></CitizenLayout>
          }
        />
        <Route
          path="/issues/:id"
          element={
            <CitizenLayout><IssueDetails /></CitizenLayout>
          }
        />
        <Route
          path="/map"
          element={
            <CitizenLayout><CivicMap /></CitizenLayout>
          }
        />
        <Route
          path="/notifications"
          element={
            <PrivateRoute>
              <CitizenLayout><Notifications /></CitizenLayout>
            </PrivateRoute>
          }
        />
        <Route
          path="/settings"
          element={
            <PrivateRoute>
              <CitizenLayout><Settings /></CitizenLayout>
            </PrivateRoute>
          }
        />
        <Route
          path="/help"
          element={
            <CitizenLayout><HelpSupport /></CitizenLayout>
          }
        />
        <Route
          path="/profile"
          element={
            <PrivateRoute>
              <CitizenLayout><Profile /></CitizenLayout>
            </PrivateRoute>
          }
        />
        <Route
          path="/assistant"
          element={
            <PrivateRoute>
              <CitizenLayout><CitizenAIAssistant /></CitizenLayout>
            </PrivateRoute>
          }
        />

        {/* Admin Routes */}
        <Route
          path="/admin/*"
          element={
            <RoleProtectedRoute allowedRoles={['admin']}>
              <AdminLayout>
                <Routes>
                  <Route path="/" element={<AdminDashboard />} />
                  <Route path="/civic" element={<AdminDashboard initialCenter="civic" />} />
                  <Route path="/citizens" element={<AdminDashboard initialCenter="citizens" />} />
                  <Route path="/report" element={<AdminDashboard initialCenter="report" />} />
                  <Route path="/workers" element={<AdminDashboard initialCenter="workers" />} />
                  <Route path="/intelligence" element={<AdminDashboard initialCenter="intelligence" />} />
                  <Route path="/ai-analyst" element={<AdminDashboard initialCenter="aiAnalyst" />} />
                  <Route path="/interventions" element={<AdminDashboard initialCenter="interventions" />} />
                  <Route path="/adaptive" element={<AdminDashboard initialCenter="adaptive" />} />
                  <Route path="/rl" element={<AdminDashboard initialCenter="rl" />} />

                  <Route path="/live-map" element={<AdminDashboard initialCenter="liveMap" />} />
                  <Route path="/live_map" element={<AdminDashboard initialCenter="liveMap" />} />
                  <Route path="/live" element={<AdminDashboard initialCenter="live" />} />
                  <Route path="/reports" element={<AdminDashboard initialCenter="reports" />} />
                  <Route path="/notifications" element={<AdminDashboard initialCenter="notifications" />} />
                  <Route path="/settings" element={<AdminDashboard initialCenter="settings" />} />
                  <Route path="/audit" element={<AdminDashboard initialCenter="audit" />} />
                  <Route path="/help" element={<AdminDashboard initialCenter="help" />} />
                </Routes>
              </AdminLayout>
            </RoleProtectedRoute>
          }
        />

        {/* Worker Routes */}
        <Route
          path="/worker/*"
          element={
            <RoleProtectedRoute allowedRoles={['worker']}>
              <WorkerLayout>
                <Routes>
                  <Route path="/" element={<WorkerDashboard />} />
                  <Route path="/tasks" element={<MyTasks />} />
                  <Route path="/map" element={<WorkerMap />} />
                  <Route path="/tasks/:id" element={<TaskDetails />} />
                  <Route path="/tasks/:id/execute" element={<TaskExecutionWizard />} />
                  <Route path="/assistant" element={<WorkerAIAssistant />} />
                  <Route path="/history" element={<TaskHistory />} />
                  <Route path="/profile" element={<WorkerProfile />} />
                  <Route path="/notifications" element={<WorkerNotifications />} />
                  <Route path="/help" element={<WorkerHelp />} />
                </Routes>
              </WorkerLayout>
            </RoleProtectedRoute>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

function App() {
  return (
    <ThemeProvider>
      <DataModeProvider>
        <AuthProvider>
          <RealTimeProvider>
            <Router>
              <AppContent />
            </Router>
          </RealTimeProvider>
        </AuthProvider>
      </DataModeProvider>
    </ThemeProvider>
  );
}

export default App;
