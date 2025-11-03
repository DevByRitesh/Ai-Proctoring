export interface User {
  id: string;
  email: string;
  full_name: string;
  role: 'admin' | 'student';
  face_verified?: boolean;
  face_samples_count?: number;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  full_name: string;
  role: 'admin' | 'student';
}

export interface AuthResponse {
  access_token: string;
  user: User;
}