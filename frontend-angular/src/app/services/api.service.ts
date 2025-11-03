import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Exam, Session, Violation } from '../models/exam.model';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class ApiService {
  private readonly API_URL = `${environment.backendUrl}/api`;

  constructor(private http: HttpClient) {}

  // Exam API
  getExams(): Observable<Exam[]> {
    return this.http.get<Exam[]>(`${this.API_URL}/exams`);
  }

  getExam(id: string): Observable<Exam> {
    return this.http.get<Exam>(`${this.API_URL}/exams/${id}`);
  }

  createExam(exam: Partial<Exam>): Observable<Exam> {
    return this.http.post<Exam>(`${this.API_URL}/exams`, exam);
  }

  deleteExam(id: string): Observable<void> {
    return this.http.delete<void>(`${this.API_URL}/exams/${id}`);
  }

  // Session API
  getSessions(): Observable<Session[]> {
    return this.http.get<Session[]>(`${this.API_URL}/sessions`);
  }

  getSession(id: string): Observable<Session> {
    return this.http.get<Session>(`${this.API_URL}/sessions/${id}`);
  }

  createSession(session: Partial<Session>): Observable<Session> {
    return this.http.post<Session>(`${this.API_URL}/sessions`, session);
  }

  endSession(id: string): Observable<Session> {
    return this.http.patch<Session>(`${this.API_URL}/sessions/${id}/end`, {});
  }

  // Violation API
  getViolations(sessionId?: string): Observable<Violation[]> {
    const params = sessionId ? `?session_id=${sessionId}` : '';
    return this.http.get<Violation[]>(`${this.API_URL}/violations${params}`);
  }

  deleteViolation(violationId: string): Observable<any> {
    return this.http.delete(`${this.API_URL}/violations/${violationId}`);
  }

  // Stats API
  getStats(): Observable<any> {
    return this.http.get<any>(`${this.API_URL}/stats`);
  }

  // Face API
  addFaceSample(data: { image_data: string; sample_number: number }): Observable<any> {
    return this.http.post<any>(`${this.API_URL}/face/add-sample`, data);
  }

  trainFaceModel(): Observable<any> {
    return this.http.post<any>(`${this.API_URL}/face/train-model`, {});
  }

  verifyFace(data: { image_data: string }): Observable<any> {
    return this.http.post<any>(`${this.API_URL}/face/verify`, data);
  }

  // Challenge-Response Anti-Spoofing
  startLivenessChallenge(): Observable<any> {
    return this.http.post<any>(`${this.API_URL}/face/start-challenge`, {});
  }

  processChallengeFrame(data: { image_data: string }): Observable<any> {
    return this.http.post<any>(`${this.API_URL}/face/challenge-frame`, data);
  }

  verifyFaceAfterChallenge(data: { image_data: string }): Observable<any> {
    return this.http.post<any>(`${this.API_URL}/face/verify-after-challenge`, data);
  }

  // Enhanced Proctoring
  analyzeFrame(data: { session_id: string; frame_data: string }): Observable<any> {
    return this.http.post<any>(`${this.API_URL}/proctoring/analyze`, data);
  }
}