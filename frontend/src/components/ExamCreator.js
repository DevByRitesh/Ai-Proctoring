import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { examAPI } from '@/utils/api';
import { toast } from 'sonner';
import { Plus, X, Trash2 } from 'lucide-react';

const ExamCreator = ({ onClose, onSuccess }) => {
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    duration_minutes: 60,
    start_time: '',
    end_time: '',
    questions: []
  });
  const [currentQuestion, setCurrentQuestion] = useState({
    text: '',
    options: ['', '', '', '']
  });
  const [loading, setLoading] = useState(false);

  const handleAddQuestion = () => {
    if (!currentQuestion.text || currentQuestion.options.some(opt => !opt)) {
      toast.error('Please fill in all question fields');
      return;
    }
    setFormData({
      ...formData,
      questions: [...formData.questions, currentQuestion]
    });
    setCurrentQuestion({ text: '', options: ['', '', '', ''] });
    toast.success('Question added');
  };

  const handleRemoveQuestion = (index) => {
    setFormData({
      ...formData,
      questions: formData.questions.filter((_, idx) => idx !== index)
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (formData.questions.length === 0) {
      toast.error('Please add at least one question');
      return;
    }

    setLoading(true);
    try {
      await examAPI.create(formData);
      toast.success('Exam created successfully!');
      onSuccess();
    } catch (error) {
      toast.error('Failed to create exam');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" data-testid="exam-creator-modal">
      <Card className="w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Create New Exam</CardTitle>
          <Button variant="ghost" size="sm" onClick={onClose} data-testid="close-exam-creator">
            <X className="w-4 h-4" />
          </Button>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Basic Info */}
            <div className="space-y-4">
              <div>
                <Label htmlFor="title">Exam Title</Label>
                <Input
                  id="title"
                  value={formData.title}
                  onChange={(e) => setFormData({...formData, title: e.target.value})}
                  required
                  data-testid="exam-title-input"
                  placeholder="e.g., Mathematics Final Exam"
                />
              </div>

              <div>
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  value={formData.description}
                  onChange={(e) => setFormData({...formData, description: e.target.value})}
                  required
                  data-testid="exam-description-input"
                  placeholder="Brief description of the exam"
                />
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div>
                  <Label htmlFor="duration">Duration (minutes)</Label>
                  <Input
                    id="duration"
                    type="number"
                    value={formData.duration_minutes}
                    onChange={(e) => setFormData({...formData, duration_minutes: parseInt(e.target.value)})}
                    required
                    min={1}
                    data-testid="exam-duration-input"
                  />
                </div>
                <div>
                  <Label htmlFor="start_time">Start Time</Label>
                  <Input
                    id="start_time"
                    type="datetime-local"
                    value={formData.start_time}
                    onChange={(e) => setFormData({...formData, start_time: e.target.value})}
                    required
                    data-testid="exam-start-time-input"
                  />
                </div>
                <div>
                  <Label htmlFor="end_time">End Time</Label>
                  <Input
                    id="end_time"
                    type="datetime-local"
                    value={formData.end_time}
                    onChange={(e) => setFormData({...formData, end_time: e.target.value})}
                    required
                    data-testid="exam-end-time-input"
                  />
                </div>
              </div>
            </div>

            {/* Add Question Section */}
            <div className="border-t pt-6">
              <h3 className="font-semibold mb-4">Add Question</h3>
              <div className="space-y-3">
                <div>
                  <Label>Question Text</Label>
                  <Textarea
                    value={currentQuestion.text}
                    onChange={(e) => setCurrentQuestion({...currentQuestion, text: e.target.value})}
                    placeholder="Enter your question"
                    data-testid="question-text-input"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Answer Options</Label>
                  {currentQuestion.options.map((option, idx) => (
                    <Input
                      key={idx}
                      value={option}
                      onChange={(e) => {
                        const newOptions = [...currentQuestion.options];
                        newOptions[idx] = e.target.value;
                        setCurrentQuestion({...currentQuestion, options: newOptions});
                      }}
                      placeholder={`Option ${idx + 1}`}
                      data-testid={`question-option-${idx}-input`}
                    />
                  ))}
                </div>
                <Button
                  type="button"
                  onClick={handleAddQuestion}
                  variant="outline"
                  className="w-full"
                  data-testid="add-question-button"
                >
                  <Plus className="w-4 h-4 mr-2" /> Add Question
                </Button>
              </div>
            </div>

            {/* Questions List */}
            {formData.questions.length > 0 && (
              <div className="border-t pt-6">
                <h3 className="font-semibold mb-4">Questions Added ({formData.questions.length})</h3>
                <div className="space-y-3" data-testid="questions-list">
                  {formData.questions.map((q, idx) => (
                    <div key={idx} className="p-4 bg-gray-50 rounded-lg flex justify-between items-start">
                      <div className="flex-1">
                        <p className="font-medium" data-testid={`added-question-${idx}`}>{idx + 1}. {q.text}</p>
                        <ul className="mt-2 space-y-1 text-sm text-gray-600">
                          {q.options.map((opt, optIdx) => (
                            <li key={optIdx} data-testid={`added-question-${idx}-option-${optIdx}`}>• {opt}</li>
                          ))}
                        </ul>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRemoveQuestion(idx)}
                        data-testid={`remove-question-${idx}`}
                      >
                        <Trash2 className="w-4 h-4 text-red-600" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Submit Button */}
            <div className="flex gap-3 pt-6 border-t">
              <Button type="button" variant="outline" onClick={onClose} className="flex-1">
                Cancel
              </Button>
              <Button 
                type="submit" 
                disabled={loading}
                className="flex-1 bg-blue-600 hover:bg-blue-700"
                data-testid="create-exam-submit"
              >
                {loading ? 'Creating...' : 'Create Exam'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};

export default ExamCreator;