export interface Exam {
  id: string;
  title: string;
  description: string;
  duration_minutes: number;
  start_time: string;
  end_time: string;
  questions?: Question[];
}

export interface Question {
  id: string;
  text: string;
  options: string[];
  correct_answer: number;
}

export interface Session {
  id: string;
  exam_id: string;
  student_id: string;
  status: 'active' | 'completed' | 'terminated';
  start_time: string;
  started_at?: string;
  end_time?: string;
  ended_at?: string;
  violations_count?: number;
}

export interface Violation {
  id: string;
  session_id: string;
  type: string;
  description: string;
  timestamp: string;
  severity: string;
  confidence?: number;
  evidence_path?: string;
  evidence_url?: string;
  speech_metrics?: any;
  gaze_metrics?: any;
  head_metrics?: any;
  bounding_boxes?: any[];
}