import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { violationAPI, sessionAPI } from '@/utils/api';
import { toast } from 'sonner';
import { AlertTriangle, Clock, XCircle } from 'lucide-react';

const ViolationsViewer = () => {
  const [violationsByStudent, setViolationsByStudent] = useState({});
  const [students, setStudents] = useState([]); // [{student_id, sessions: [id], count}]
  const [selectedStudent, setSelectedStudent] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadStudentsAndViolations();
  }, []);

  useEffect(() => {
    if (selectedStudent) {
      loadViolationsForStudent(selectedStudent);
    }
  }, [selectedStudent]);

  const loadStudentsAndViolations = async () => {
    try {
      const sessionsRes = await sessionAPI.getAll();
      const sessions = sessionsRes.data || [];
      const studentIdToSessions = sessions.reduce((acc, s) => {
        if (!acc[s.student_id]) acc[s.student_id] = [];
        acc[s.student_id].push(s.id);
        return acc;
      }, {});
      const studentsArr = Object.entries(studentIdToSessions).map(([student_id, sess]) => ({ student_id, sessions: sess }));
      setStudents(studentsArr);

      // Load violations grouped by student (initially for all students)
      const result = {};
      for (const s of studentsArr) {
        const all = await Promise.all(
          s.sessions.map((sid) => violationAPI.getAll(sid).then(r => r.data).catch(() => []))
        );
        result[s.student_id] = all.flat();
      }
      setViolationsByStudent(result);
    } catch (error) {
      toast.error('Failed to load sessions/violations');
    } finally {
      setLoading(false);
    }
  };

  const loadViolationsForStudent = async (studentId) => {
    try {
      const student = students.find(s => s.student_id === studentId);
      if (!student) return;
      const all = await Promise.all(
        student.sessions.map((sid) => violationAPI.getAll(sid).then(r => r.data).catch(() => []))
      );
      setViolationsByStudent(prev => ({ ...prev, [studentId]: all.flat() }));
    } catch (error) {
      toast.error('Failed to load student violations');
    }
  };

  const getSeverityColor = (severity) => {
    switch (severity) {
      case 'critical':
        return 'bg-red-100 border-red-500 text-red-900';
      case 'high':
        return 'bg-orange-100 border-orange-500 text-orange-900';
      case 'medium':
        return 'bg-yellow-100 border-yellow-500 text-yellow-900';
      default:
        return 'bg-blue-100 border-blue-500 text-blue-900';
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  const renderViolationCard = (violation) => (
    <div
      key={violation.id}
      className={`p-4 rounded-lg border-l-4 ${getSeverityColor(violation.severity)}`}
      data-testid={`violation-${violation.id}`}
    >
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <div className="flex items-center gap-3 mb-2">
            <span className="px-2 py-1 rounded text-xs font-medium bg-white" data-testid={`violation-type-${violation.id}`}>
              {violation.type.replace(/_/g, ' ').toUpperCase()}
            </span>
            <span className="px-2 py-1 rounded text-xs font-medium bg-white" data-testid={`violation-severity-${violation.id}`}>
              {violation.severity.toUpperCase()}
            </span>
          </div>
          <p className="font-medium mb-1" data-testid={`violation-description-${violation.id}`}>
            {violation.description}
          </p>
          <div className="flex items-center gap-4 text-sm opacity-75">
            <span className="flex items-center gap-1" data-testid={`violation-timestamp-${violation.id}`}>
              <Clock className="w-3 h-3" />
              {new Date(violation.timestamp).toLocaleString()}
            </span>
            <span data-testid={`violation-session-${violation.id}`}>Session: {violation.session_id.substring(0, 8)}</span>
          </div>
          {violation.speech_metrics && Object.keys(violation.speech_metrics).length > 0 && (
            <div className="mt-2 p-2 bg-gray-100 rounded text-xs">
              <p className="font-medium">Speech Detection Metrics:</p>
              <p>MAR Outer: {violation.speech_metrics.mar_outer?.toFixed(3)}</p>
              <p>MAR Inner: {violation.speech_metrics.mar_inner?.toFixed(3)}</p>
              <p>Lip Distance: {violation.speech_metrics.lip_distance?.toFixed(1)}px</p>
              {violation.speech_metrics.confidence !== undefined && (
                <p>Confidence: {Number(violation.speech_metrics.confidence).toFixed(2)}</p>
              )}
            </div>
          )}
          {violation.gaze_metrics && Object.keys(violation.gaze_metrics).length > 0 && (
            <div className="mt-2 p-2 bg-gray-100 rounded text-xs">
              <p className="font-medium">Gaze Detection Metrics:</p>
              <p>Left Offset: {violation.gaze_metrics.left_offset?.[0]?.toFixed(2)}, {violation.gaze_metrics.left_offset?.[1]?.toFixed(2)}</p>
              <p>Right Offset: {violation.gaze_metrics.right_offset?.[0]?.toFixed(2)}, {violation.gaze_metrics.right_offset?.[1]?.toFixed(2)}</p>
              <p>Threshold: {violation.gaze_metrics.threshold?.toFixed(2)}</p>
            </div>
          )}
          {violation.head_metrics && Object.keys(violation.head_metrics).length > 0 && (
            <div className="mt-2 p-2 bg-gray-100 rounded text-xs">
              <p className="font-medium">Head Movement Metrics:</p>
              <p>Yaw Std: {violation.head_metrics.yaw_std?.toFixed(2)}</p>
              <p>Threshold: {violation.head_metrics.threshold?.toFixed(2)}</p>
            </div>
          )}
          {violation.bounding_boxes && violation.bounding_boxes.length > 0 && (
            <div className="mt-2 p-2 bg-gray-100 rounded text-xs">
              <p className="font-medium">Detected Objects: {violation.bounding_boxes.length}</p>
            </div>
          )}
        </div>
        {violation.evidence_url && (
          <img
            src={violation.evidence_url}
            alt="Evidence"
            className="w-24 h-24 object-cover rounded"
            data-testid={`violation-evidence-${violation.id}`}
          />
        )}
      </div>
    </div>
  );

  return (
    <div>
      <div className="mb-8">
        <h2 className="text-3xl font-bold text-gray-900 mb-2">Violations Monitor</h2>
        <p className="text-gray-600">Track detected proctoring violations, grouped by student</p>
      </div>

      {/* Student filter */}
      <div className="mb-4 flex items-center gap-3">
        <label className="text-sm text-gray-700">Filter by student</label>
        <select
          className="border rounded px-2 py-1 text-sm"
          value={selectedStudent}
          onChange={(e) => setSelectedStudent(e.target.value)}
        >
          <option value="">All students</option>
          {students.map(s => (
            <option key={s.student_id} value={s.student_id}>{s.student_id.substring(0,8)}</option>
          ))}
        </select>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5" />
            Violations
          </CardTitle>
        </CardHeader>
        <CardContent>
          {Object.keys(violationsByStudent).length === 0 && (
            <div className="text-center py-12">
              <XCircle className="w-12 h-12 text-gray-400 mx-auto mb-4" />
              <p className="text-gray-500">No violations detected</p>
            </div>
          )}

          {/* Render grouped by student */}
          {Object.entries(violationsByStudent)
            .filter(([studentId]) => !selectedStudent || selectedStudent === studentId)
            .map(([studentId, vios]) => (
            <div key={studentId} className="mb-6">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-lg font-semibold">Student: {studentId.substring(0,8)}</h3>
                <span className="text-sm text-gray-600">{vios.length} violations</span>
              </div>
              {vios.length === 0 ? (
                <div className="text-sm text-gray-500">No violations</div>
              ) : (
                <div className="space-y-3" data-testid="violations-list">
                  {vios.map(renderViolationCard)}
                </div>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
};

export default ViolationsViewer;