import axios from 'axios';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || 'http://localhost:8000';
// Remove trailing slash to prevent double slashes
const cleanBackendUrl = BACKEND_URL.replace(/\/$/, '');
export const API = `${cleanBackendUrl}/api`;

// Set token from localStorage
const token = localStorage.getItem('token');
if (token) {
  axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
}

export const examAPI = {
  getAll: () => axios.get(`${API}/exams`),
  getById: (id) => axios.get(`${API}/exams/${id}`),
  create: (data) => axios.post(`${API}/exams`, data),
  delete: (id) => axios.delete(`${API}/exams/${id}`),
};

export const sessionAPI = {
  getAll: () => axios.get(`${API}/sessions`),
  getById: (id) => axios.get(`${API}/sessions/${id}`),
  create: (data) => axios.post(`${API}/sessions`, data),
  end: (id) => axios.patch(`${API}/sessions/${id}/end`),
};

export const violationAPI = {
  getAll: (sessionId) => {
    const params = sessionId ? `?session_id=${sessionId}` : '';
    return axios.get(`${API}/violations${params}`);
  },
};

export const statsAPI = {
  get: () => axios.get(`${API}/stats`),
};

export const faceAPI = {
  addSample: (data) => axios.post(`${API}/face/add-sample`, data),
  trainModel: () => axios.post(`${API}/face/train-model`),
  verify: (data) => axios.post(`${API}/face/verify`, data),
};

export default axios;