import React, { useState, useEffect, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { 
  Eye, 
  EyeOff, 
  AlertTriangle, 
  Users, 
  Activity,
  Camera,
  Monitor,
  Zap
} from 'lucide-react';
import { toast } from 'sonner';

const AdminMonitoring = () => {
  const [activeSessions, setActiveSessions] = useState([]);
  const [selectedSession, setSelectedSession] = useState(null);
  const [wsConnections, setWsConnections] = useState({});
  const [realTimeViolations, setRealTimeViolations] = useState([]);
  const [monitoringEnabled, setMonitoringEnabled] = useState(false);
  const [sessionStats, setSessionStats] = useState({});

  useEffect(() => {
    loadActiveSessions();
    const interval = setInterval(loadActiveSessions, 5000); // Refresh every 5 seconds
    return () => clearInterval(interval);
  }, []);

  const loadActiveSessions = async () => {
    try {
      const response = await fetch('/api/sessions', {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      const sessions = await response.json();
      const active = sessions.filter(s => s.status === 'active');
      setActiveSessions(active);
      
      // Update session stats
      const stats = {
        total: active.length,
        withViolations: active.filter(s => s.violations_count > 0).length,
        criticalViolations: active.filter(s => s.violations_count > 5).length
      };
      setSessionStats(stats);
    } catch (error) {
      console.error('Failed to load active sessions:', error);
    }
  };

  const connectToSession = (sessionId) => {
    if (wsConnections[sessionId]) {
      wsConnections[sessionId].close();
    }

    const ws = new WebSocket(`ws://localhost:8000/ws/admin/${sessionId}`);
    
    ws.onopen = () => {
      console.log(`Connected to admin monitoring for session ${sessionId}`);
      setWsConnections(prev => ({ ...prev, [sessionId]: ws }));
    };

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === 'violation_detected' && data.violations.length > 0) {
        setRealTimeViolations(prev => [
          ...data.violations.map(v => ({ 
            ...v, 
            sessionId: data.session_id, 
            timestamp: data.timestamp,
            evidence_frame: data.evidence_frame,
            user_id: data.user_id
          })),
          ...prev.slice(0, 20) // Keep last 20 violations
        ]);
        
        // Show critical violations as toast with evidence
        data.violations.forEach(violation => {
          if (violation.severity === 'critical' || violation.severity === 'high') {
            toast.error(`${violation.severity.toUpperCase()}: ${violation.description} (Session: ${data.session_id.substring(0, 8)})`, {
              duration: 8000
            });
          }
        });
      }
    };

    ws.onclose = () => {
      console.log(`Disconnected from session ${sessionId}`);
      setWsConnections(prev => {
        const newConnections = { ...prev };
        delete newConnections[sessionId];
        return newConnections;
      });
    };

    ws.onerror = (error) => {
      console.error(`WebSocket error for session ${sessionId}:`, error);
    };
  };

  const disconnectFromSession = (sessionId) => {
    if (wsConnections[sessionId]) {
      wsConnections[sessionId].close();
    }
  };

  const toggleMonitoring = () => {
    if (monitoringEnabled) {
      // Disconnect from all sessions
      Object.keys(wsConnections).forEach(sessionId => {
        disconnectFromSession(sessionId);
      });
      setRealTimeViolations([]);
    } else {
      // Connect to admin monitoring endpoint
      const adminId = `admin_${Date.now()}`;
      connectToAdminMonitoring(adminId);
    }
    setMonitoringEnabled(!monitoringEnabled);
  };
  
  const connectToAdminMonitoring = (adminId) => {
    const ws = new WebSocket(`ws://localhost:8000/ws/admin/${adminId}`);
    
    ws.onopen = () => {
      console.log('Connected to admin monitoring');
      setWsConnections(prev => ({ ...prev, [adminId]: ws }));
    };

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === 'violation_detected' && data.violations.length > 0) {
        setRealTimeViolations(prev => [
          ...data.violations.map(v => ({ 
            ...v, 
            sessionId: data.session_id, 
            timestamp: data.timestamp,
            evidence_frame: data.evidence_frame,
            user_id: data.user_id
          })),
          ...prev.slice(0, 50) // Keep last 50 violations
        ]);
        
        // Show critical violations as toast
        data.violations.forEach(violation => {
          if (violation.severity === 'critical' || violation.severity === 'high') {
            toast.error(`${violation.severity.toUpperCase()}: ${violation.description} (Session: ${data.session_id.substring(0, 8)})`, {
              duration: 8000
            });
          }
        });
      }
    };

    ws.onclose = () => {
      console.log('Disconnected from admin monitoring');
      setWsConnections(prev => {
        const newConnections = { ...prev };
        delete newConnections[adminId];
        return newConnections;
      });
    };

    ws.onerror = (error) => {
      console.error('Admin WebSocket error:', error);
    };
  };

  const getSeverityColor = (severity) => {
    switch (severity) {
      case 'critical': return 'bg-red-500';
      case 'high': return 'bg-orange-500';
      case 'medium': return 'bg-yellow-500';
      default: return 'bg-blue-500';
    }
  };

  const getSeverityTextColor = (severity) => {
    switch (severity) {
      case 'critical': return 'text-red-700';
      case 'high': return 'text-orange-700';
      case 'medium': return 'text-yellow-700';
      default: return 'text-blue-700';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold text-gray-900 mb-2">Real-Time Monitoring</h2>
          <p className="text-gray-600">Monitor active exam sessions in real-time</p>
        </div>
        <Button
          onClick={toggleMonitoring}
          className={`${monitoringEnabled ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'}`}
        >
          {monitoringEnabled ? (
            <>
              <EyeOff className="w-4 h-4 mr-2" />
              Stop Monitoring
            </>
          ) : (
            <>
              <Eye className="w-4 h-4 mr-2" />
              Start Monitoring
            </>
          )}
        </Button>
      </div>

      {/* Stats Overview */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Active Sessions</p>
                <p className="text-2xl font-bold">{sessionStats.total || 0}</p>
              </div>
              <Activity className="w-8 h-8 text-blue-600" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Sessions with Violations</p>
                <p className="text-2xl font-bold">{sessionStats.withViolations || 0}</p>
              </div>
              <AlertTriangle className="w-8 h-8 text-orange-600" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Critical Sessions</p>
                <p className="text-2xl font-bold">{sessionStats.criticalViolations || 0}</p>
              </div>
              <Zap className="w-8 h-8 text-red-600" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Active Sessions */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Monitor className="w-5 h-5" />
            Active Sessions ({activeSessions.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {activeSessions.length === 0 ? (
            <div className="text-center py-8">
              <Monitor className="w-12 h-12 text-gray-400 mx-auto mb-4" />
              <p className="text-gray-500">No active sessions</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {activeSessions.map((session) => (
                <Card key={session.id} className="border-l-4 border-l-blue-500">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="font-medium">Session {session.id.substring(0, 8)}</h3>
                      <Badge variant={session.violations_count > 0 ? 'destructive' : 'secondary'}>
                        {session.violations_count} violations
                      </Badge>
                    </div>
                    <p className="text-sm text-gray-600 mb-3">
                      Started: {new Date(session.started_at).toLocaleString()}
                    </p>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => connectToSession(session.id)}
                        disabled={wsConnections[session.id]}
                      >
                        <Camera className="w-3 h-3 mr-1" />
                        Monitor
                      </Button>
                      {wsConnections[session.id] && (
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => disconnectFromSession(session.id)}
                        >
                          Disconnect
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Real-Time Violations */}
      {monitoringEnabled && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5" />
              Real-Time Violations ({realTimeViolations.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            {realTimeViolations.length === 0 ? (
              <div className="text-center py-8">
                <AlertTriangle className="w-12 h-12 text-green-400 mx-auto mb-4" />
                <p className="text-gray-500">No violations detected</p>
              </div>
            ) : (
              <div className="space-y-3 max-h-96 overflow-y-auto">
                {realTimeViolations.map((violation, idx) => (
                  <Alert key={idx} className={`border-l-4 ${getSeverityColor(violation.severity)}`}>
                    <AlertTriangle className="h-4 w-4" />
                    <AlertDescription>
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1">
                          <p className="font-medium">{violation.description}</p>
                          <p className="text-sm text-gray-600">
                            Session: {violation.sessionId?.substring(0, 8)} | 
                            Confidence: {(violation.confidence * 100).toFixed(1)}% |
                            {new Date(violation.timestamp).toLocaleTimeString()}
                          </p>
                          {violation.bounding_boxes && violation.bounding_boxes.length > 0 && (
                            <p className="text-xs text-gray-500 mt-1">
                              Objects detected: {violation.bounding_boxes.length}
                            </p>
                          )}
                          {violation.metrics && Object.keys(violation.metrics).length > 0 && (
                            <div className="mt-2 text-xs text-gray-500">
                              {violation.metrics.mar_outer && (
                                <p>Speech MAR: {violation.metrics.mar_outer?.toFixed(3)}</p>
                              )}
                              {violation.metrics.average_deviation && (
                                <p>Gaze deviation: {violation.metrics.average_deviation?.toFixed(2)}</p>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-col items-end gap-2">
                          <Badge className={getSeverityTextColor(violation.severity)}>
                            {violation.severity.toUpperCase()}
                          </Badge>
                          {violation.evidence_frame && (
                            <img 
                              src={`data:image/jpeg;base64,${violation.evidence_frame}`}
                              alt="Violation Evidence"
                              className="w-24 h-18 object-cover rounded border"
                              title="Click to view full evidence"
                            />
                          )}
                        </div>
                      </div>
                    </AlertDescription>
                  </Alert>
                ))
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default AdminMonitoring;

